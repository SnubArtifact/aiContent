import { Injectable, Logger } from '@nestjs/common';
import { SheetsService } from '@/common/sheets/sheets.service';
import { VertexService } from '@/common/ai/vertex.service';
import { FFmpegService } from './ffmpeg.service';

@Injectable()
export class RenderingService {
  private readonly logger = new Logger(RenderingService.name);

  constructor(
    private sheets: SheetsService,
    private vertex: VertexService,
    private ffmpeg: FFmpegService,
  ) {}

  // Phase 9: Generate narration
  async generateNarration(videoId: string, script: string) {
    this.logger.log(`Generating narration for video ${videoId}`);

    const outputPath = `./output/narration-${videoId}.mp3`;
    await this.vertex.generateNarration(script, outputPath);

    // Update video record
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);
    if (rowIndex !== -1) {
      const video = videos[rowIndex];
      video.narrationPath = outputPath;
      video.updatedAt = new Date().toISOString();
      await this.sheets.updateRow('GeneratedVideos', rowIndex + 1, video);
    }

    return {
      videoId,
      narrationPath: outputPath,
    };
  }

  // Phase 10: Full rendering pipeline
  async renderVideo(videoId: string) {
    this.logger.log(`Rendering video ${videoId}`);

    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) {
      throw new Error(`Video ${videoId} not found`);
    }

    // Get scenes from script
    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    const script = scripts.find((s: any) => s.id === video.scriptId);
    if (!script) {
      throw new Error(`Script not found for video ${videoId}`);
    }

    let scenes;
    try {
      scenes = JSON.parse(script.sceneBreakdown || '[]');
    } catch {
      scenes = [];
    }

    // Convert scenes to clips
    const sceneClips = scenes.map((s: any) => ({
      videoUrl: `mock://veo-clip-${s.sceneNumber}.mp4`,
      duration: s.duration || 5,
      voiceover: s.voiceover || '',
    }));

    // Generate captions from voiceovers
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

    // Render
    const result = await this.ffmpeg.renderFinalVideo(sceneClips, undefined, captions);

    // Update video status
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);
    if (rowIndex !== -1) {
      const v = videos[rowIndex];
      v.status = 'COMPLETED';
      v.videoPath = result.outputPath;
      v.duration = result.duration;
      v.updatedAt = new Date().toISOString();
      await this.sheets.updateRow('GeneratedVideos', rowIndex + 1, v);
    }

    this.logger.log(`✅ Video ${videoId} rendered`);
    return {
      videoId,
      outputPath: result.outputPath,
      duration: result.duration,
      status: 'COMPLETED',
    };
  }

  async getRenderingStatus(videoId: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) return null;
    return {
      id: video.id,
      status: video.status,
      videoPath: video.videoPath,
    };
  }
}
