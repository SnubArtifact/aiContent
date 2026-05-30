import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import { SheetsService } from '@/common/sheets/sheets.service';
import { VeoService } from '@/common/ai/veo.service';
import { GeminiService } from '@/common/ai/gemini.service';
import { VertexService } from '@/common/ai/vertex.service';
import { FFmpegService } from '@/modules/rendering/ffmpeg.service';

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);

  constructor(
    private sheets: SheetsService,
    private veo: VeoService,
    private gemini: GeminiService,
    private vertex: VertexService,
    private ffmpeg: FFmpegService,
  ) {}

  /**
   * Phase 7→10 end-to-end:
   *   1. Generate Veo prompts from script scenes.
   *   2. Kick off Veo clips, await real URLs.
   *   3. Generate narration MP3.
   *   4. ffmpeg: concat clips + mux narration + burn captions.
   *
   * Step 2 is slow (~minutes per scene) and steps 3-4 add another ~30s, so
   * we return as soon as the GeneratedVideos row is created and run the
   * heavy work in the background, updating `status` as it progresses:
   *   QUEUED → VEO_RUNNING → RENDERING → COMPLETED | FAILED
   *
   * Previously the method created the row, called Veo (without polling), and
   * left status='RENDERING' forever. Nothing transitioned it. Now the state
   * machine actually moves.
   */
  async generateFromScript(scriptId: string) {
    this.logger.log(`Generating video from script ${scriptId}`);

    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    const script = scripts.find((s: any) => s.id === scriptId);
    if (!script) throw new Error(`Script ${scriptId} not found`);

    let scenes: any[];
    try {
      scenes = JSON.parse(script.sceneBreakdown || '[]');
    } catch {
      scenes = [];
    }
    if (!Array.isArray(scenes) || scenes.length === 0) {
      throw new Error('Script has no scenes');
    }

    const totalDuration = scenes.reduce(
      (sum: number, s: any) => sum + (s.duration || 5),
      0,
    );
    const videoId = uuidv4();
    const now = new Date().toISOString();

    // Create the row up-front so the caller has an ID to poll.
    await this.sheets.appendRows('GeneratedVideos', [
      [
        videoId,
        scriptId,
        `${script.niche} - ${script.topic}`,
        script.hook || '',
        script.niche,
        '', // videoPath — filled when render completes
        totalDuration,
        1080,
        1920,
        'mp4',
        'QUEUED',
        '', // narrationPath
        '', // backgroundMusicPath
        0,
        0,
        0,
        0,
        0,
        '',
        now,
        now,
      ],
    ]);

    // Spawn the heavy pipeline async. We deliberately don't await it so the
    // HTTP request returns quickly. Errors are caught and written back as
    // status='FAILED'.
    this.runRenderPipeline(videoId, scriptId, script, scenes).catch((e) =>
      this.logger.error(`Pipeline ${videoId} crashed: ${e.message}`),
    );

    return {
      videoId,
      scriptId,
      duration: totalDuration,
      status: 'QUEUED',
      message: 'Video generation started in background — poll GET /api/videos/:id for status',
    };
  }

  private async runRenderPipeline(
    videoId: string,
    scriptId: string,
    script: any,
    scenes: any[],
  ) {
    try {
      // Phase 7: Veo prompts from scenes.
      this.logger.log(`[${videoId}] Generating Veo prompts...`);
      const veoPrompts = await this.gemini.generateVeoPrompts(scenes);

      // Phase 8: Run Veo clips, block for real URLs.
      await this.setStatus(videoId, 'VEO_RUNNING');
      this.logger.log(`[${videoId}] Awaiting ${veoPrompts.length} Veo clips...`);
      const clips = await this.veo.generateScenes(veoPrompts);

      const failed = clips.filter((c: any) => c.status === 'failed');
      if (failed.length > 0) {
        throw new Error(
          `${failed.length}/${clips.length} Veo clips failed: ${failed
            .map((f: any) => f.error)
            .join('; ')}`,
        );
      }

      // Phase 9: Narration MP3.
      await this.setStatus(videoId, 'RENDERING');
      const narrationPath = path.join(
        process.cwd(),
        'output',
        `narration-${videoId}.mp3`,
      );
      const narrationText = scenes
        .map((s: any) => s.voiceover || '')
        .filter(Boolean)
        .join(' ');
      if (narrationText) {
        this.logger.log(`[${videoId}] Generating narration...`);
        await this.vertex.generateNarration(narrationText, narrationPath);
      }

      // Phase 10: ffmpeg.
      const sceneClips = clips.map((c: any, i: number) => ({
        videoUrl: c.videoUrl,
        duration: scenes[i]?.duration || 5,
        voiceover: scenes[i]?.voiceover || '',
      }));
      let currentTime = 0;
      const captions = scenes.map((s: any) => {
        const cap = {
          text: s.voiceover || '',
          start: currentTime,
          end: currentTime + (s.duration || 5),
        };
        currentTime += s.duration || 5;
        return cap;
      });

      this.logger.log(`[${videoId}] Running ffmpeg...`);
      const result = await this.ffmpeg.renderFinalVideo(
        sceneClips,
        narrationText ? narrationPath : undefined,
        captions,
      );

      // Done.
      await this.updateRow(videoId, {
        status: 'COMPLETED',
        videoPath: result.outputPath,
        duration: result.duration,
        narrationPath: narrationText ? narrationPath : '',
      });
      this.logger.log(`✅ [${videoId}] Pipeline complete: ${result.outputPath}`);
    } catch (error: any) {
      this.logger.error(`❌ [${videoId}] Pipeline failed: ${error.message}`);
      await this.updateRow(videoId, {
        status: 'FAILED',
        description: `Error: ${error.message}`.slice(0, 500),
      }).catch(() => {});
    }
  }

  private async setStatus(videoId: string, status: string) {
    await this.updateRow(videoId, { status });
  }

  private async updateRow(videoId: string, patch: Record<string, any>) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const idx = videos.findIndex((v: any) => v.id === videoId);
    if (idx === -1) return;
    const updated = {
      ...videos[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.sheets.updateRow('GeneratedVideos', idx + 1, updated);
  }

  async getVideo(videoId: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    return videos.find((v: any) => v.id === videoId) || null;
  }

  async listVideos(niche?: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    return niche
      ? videos.filter((v: any) => v.niche === niche)
      : videos;
  }

  async updateVideoStatus(videoId: string, status: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);

    if (rowIndex === -1) return null;

    const video = videos[rowIndex];
    video.status = status;
    video.updatedAt = new Date().toISOString();

    await this.sheets.updateRow('GeneratedVideos', rowIndex + 1, video);
    return video;
  }

  async updatePerformance(videoId: string, metrics: {
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    watchTime?: number;
  }) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);

    if (rowIndex === -1) return null;

    const video = videos[rowIndex];
    if (metrics.views !== undefined) video.views = metrics.views;
    if (metrics.likes !== undefined) video.likes = metrics.likes;
    if (metrics.comments !== undefined) video.comments = metrics.comments;
    if (metrics.shares !== undefined) video.shares = metrics.shares;
    if (metrics.watchTime !== undefined) video.watchTime = metrics.watchTime;
    video.updatedAt = new Date().toISOString();

    await this.sheets.updateRow('GeneratedVideos', rowIndex + 1, video);
    return video;
  }
}
