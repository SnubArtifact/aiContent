import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { SheetsService } from '@/common/sheets/sheets.service';
import { GeminiService } from '@/common/ai/gemini.service';
import { WhisperService } from '@/common/ai/whisper.service';

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);

  constructor(
    private sheets: SheetsService,
    private gemini: GeminiService,
    private whisper: WhisperService,
  ) {}

  // Phase 2: Transcribe video audio
  async transcribeVideo(videoId: string, opts: { force?: boolean } = {}) {
    this.logger.log(`Transcribing video ${videoId}`);

    const videos = await this.sheets.getSheetData('Videos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) {
      throw new Error(`Video ${videoId} not found`);
    }

    // Idempotency: skip if we already have a transcript for this video.
    // Without this, re-running the pipeline created duplicate Transcripts
    // rows and burned a Gemini call per re-run.
    if (!opts.force) {
      const existing = await this.sheets.getSheetData('Transcripts');
      const prior = existing.find((t: any) => t.videoId === videoId);
      if (prior) {
        this.logger.log(`Skip transcribe — transcript already exists for ${videoId}`);
        return {
          transcriptId: prior.id,
          videoId,
          fullText: prior.fullText,
          segments: 0,
          skipped: true,
        };
      }
    }

    // Transcribe (uses caption for mock or real Whisper API)
    const result = await this.whisper.transcribe(video.url, video.caption);

    // Save transcript
    const transcriptId = uuidv4();
    const now = new Date().toISOString();
    await this.sheets.appendRows('Transcripts', [[
      transcriptId,
      videoId,
      result.fullText,
      JSON.stringify(result.timestampedText),
      'en',
      result.confidence,
      now,
      now,
    ]]);

    this.logger.log(`Transcript saved for video ${videoId}`);
    return {
      transcriptId,
      videoId,
      fullText: result.fullText,
      segments: result.timestampedText.length,
    };
  }

  // Phase 2: Analyze video frames using Grok to describe scenes from caption+transcript
  async analyzeFrames(videoId: string, opts: { force?: boolean } = {}) {
    this.logger.log(`Analyzing scenes for video ${videoId}`);

    const videos = await this.sheets.getSheetData('Videos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) {
      throw new Error(`Video ${videoId} not found`);
    }

    // Idempotency: skip if frames already exist.
    if (!opts.force) {
      const existing = await this.sheets.getSheetData('Frames');
      const prior = existing.filter((f: any) => f.videoId === videoId);
      if (prior.length > 0) {
        this.logger.log(
          `Skip frames — ${prior.length} already exist for ${videoId}`,
        );
        return { videoId, framesAnalyzed: prior.length, skipped: true };
      }
    }

    // Get transcript for context
    const transcripts = await this.sheets.getSheetData('Transcripts');
    const transcript = transcripts.find((t: any) => t.videoId === videoId);
    const transcriptText = transcript?.fullText || video.caption || '';

    // Use Grok to break video into scene descriptions
    const sceneCount = Math.max(3, Math.ceil(parseFloat(video.duration || 30) / 5));
    const scenePrompt = `Based on this video's caption and transcript, generate ${sceneCount} likely scene descriptions for a ${video.duration}s short-form video.

Caption: ${video.caption}
Transcript: ${transcriptText}
Platform: ${video.platform}

Return ONLY a valid JSON array (no markdown):
[
  {
    "frameNumber": 0,
    "timestamp": 0,
    "sceneDescription": "Detailed scene description",
    "objectsPresent": ["object1", "object2"],
    "emotions": ["confident", "energetic"],
    "cameraAngle": "close-up",
    "textOverlays": ["text shown"],
    "visualStyle": "cinematic"
  }
]`;

    let scenes: any[];
    try {
      scenes = await this.gemini.callJson<any[]>(scenePrompt);
    } catch (e: any) {
      this.logger.error(`Scene analysis failed: ${e.message}`);
      throw e;
    }

    if (!Array.isArray(scenes) || scenes.length === 0) {
      throw new Error('Scene analysis returned empty');
    }

    const now = new Date().toISOString();
    for (const scene of scenes) {
      const frameId = uuidv4();
      await this.sheets.appendRows('Frames', [
        [
          frameId,
          videoId,
          scene.frameNumber || 0,
          scene.timestamp || 0,
          scene.storagePath || '',
          scene.sceneDescription || '',
          JSON.stringify(scene.objectsPresent || []),
          JSON.stringify(scene.emotions || []),
          scene.cameraAngle || '',
          JSON.stringify(scene.textOverlays || []),
          scene.visualStyle || '',
          now,
        ],
      ]);
    }

    return {
      videoId,
      framesAnalyzed: scenes.length,
    };
  }


  // Phase 3: Analyze why a video went viral
  async analyzeVirality(videoId: string, opts: { force?: boolean } = {}) {
    this.logger.log(`Analyzing virality for video ${videoId}`);

    const videos = await this.sheets.getSheetData('Videos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) {
      throw new Error(`Video ${videoId} not found`);
    }

    // Idempotency: skip if already analyzed.
    if (!opts.force) {
      const existing = await this.sheets.getSheetData('ViralAnalysis');
      const prior = existing.find((a: any) => a.videoId === videoId);
      if (prior) {
        this.logger.log(`Skip virality — already analyzed for ${videoId}`);
        return {
          analysisId: prior.id,
          videoId,
          analysis: prior,
          skipped: true,
        };
      }
    }

    // Get transcript
    const transcripts = await this.sheets.getSheetData('Transcripts');
    const transcript = transcripts.find((t: any) => t.videoId === videoId);

    // Get frames
    const frames = await this.sheets.getSheetData('Frames');
    const videoFrames = frames.filter((f: any) => f.videoId === videoId);
    const frameDescriptions = videoFrames.map((f: any) => f.sceneDescription);

    // Analyze with Grok (no mock fallback - real errors only)
    const analysis = await this.gemini.analyzeVideoVirality(
      video.caption,
      transcript?.fullText || video.caption,
      frameDescriptions,
    );

    // Save analysis
    const analysisId = uuidv4();
    const now = new Date().toISOString();
    await this.sheets.appendRows('ViralAnalysis', [[
      analysisId,
      videoId,
      analysis.hookType || 'curiosity',
      JSON.stringify(analysis.emotionTriggers || []),
      analysis.storyStructure || 'problem-solution',
      analysis.curiosityGap || '',
      JSON.stringify(analysis.retentionStrategy || []),
      analysis.editingStyle || 'fast-paced',
      analysis.ctaType || 'follow-for-more',
      analysis.targetAudience || 'general',
      analysis.viralityScore || 75,
      analysis.viralityExplanation || '',
      JSON.stringify(analysis.keyInsights || []),
      now,
      now,
    ]]);

    // Update patterns and hooks
    await this.updateHooks(analysis.hookType, analysis.viralityScore);
    await this.updatePatterns(analysis);

    return {
      analysisId,
      videoId,
      analysis,
    };
  }

  private async updateHooks(hookType: string, viralityScore: number) {
    if (!hookType) return;
    const score = Number(viralityScore) || 0;

    const hooks = await this.sheets.getSheetData('Hooks');
    const rowIndex = hooks.findIndex((h: any) => h.type === hookType);
    const now = new Date().toISOString();

    if (rowIndex !== -1) {
      // Rolling average. Previously this was a silent no-op — the "learning
      // loop" never updated hook frequency or avg score.
      const existing = hooks[rowIndex];
      const prevCount = Number(existing.usageCount) || 0;
      const prevAvg = Number(existing.averageViralityScore) || 0;
      const newCount = prevCount + 1;
      const newAvg = (prevAvg * prevCount + score) / newCount;
      await this.sheets.updateRow('Hooks', rowIndex + 1, {
        ...existing,
        usageCount: newCount,
        averageViralityScore: Math.round(newAvg * 100) / 100,
        updatedAt: now,
      });
      return;
    }

    // Add new hook
    const hookId = uuidv4();
    await this.sheets.appendRows('Hooks', [[
      hookId,
      hookType,
      `Hook pattern: ${hookType}`,
      JSON.stringify([]),
      1,
      score,
      now,
      now,
    ]]);
  }

  // Generic "increment usage + rolling avg" helper for Patterns. Reads the
  // sheet once per call, so the cache layer matters here.
  private async upsertPattern(
    name: string,
    category: string,
    description: string,
    implementation: string,
    score: number,
  ) {
    if (!name) return;
    const patterns = await this.sheets.getSheetData('Patterns');
    const rowIndex = patterns.findIndex(
      (p: any) => p.name === name && p.category === category,
    );
    const now = new Date().toISOString();

    if (rowIndex !== -1) {
      const existing = patterns[rowIndex];
      const prevCount = Number(existing.usageCount) || 0;
      const prevAvg = Number(existing.averageViralityScore) || 0;
      const newCount = prevCount + 1;
      const newAvg = (prevAvg * prevCount + score) / newCount;
      await this.sheets.updateRow('Patterns', rowIndex + 1, {
        ...existing,
        usageCount: newCount,
        averageViralityScore: Math.round(newAvg * 100) / 100,
        updatedAt: now,
      });
      return;
    }

    const patternId = uuidv4();
    await this.sheets.appendRows('Patterns', [[
      patternId,
      name,
      category,
      description,
      implementation,
      score,
      1,
      now,
      now,
    ]]);
  }

  private async updatePatterns(analysis: any) {
    const score = Number(analysis.viralityScore) || 75;

    if (analysis.storyStructure) {
      await this.upsertPattern(
        analysis.storyStructure,
        'story-structure',
        `Story structure pattern: ${analysis.storyStructure}`,
        analysis.viralityExplanation || '',
        score,
      );
    }

    if (analysis.retentionStrategy && Array.isArray(analysis.retentionStrategy)) {
      for (const strategy of analysis.retentionStrategy) {
        if (!strategy) continue;
        await this.upsertPattern(
          strategy,
          'retention',
          `Retention strategy: ${strategy}`,
          '',
          score,
        );
      }
    }
  }

  async getAnalysisStatus(videoId: string) {
    const videos = await this.sheets.getSheetData('Videos');
    const video = videos.find((v: any) => v.id === videoId);

    if (!video) return null;

    const transcripts = await this.sheets.getSheetData('Transcripts');
    const analyses = await this.sheets.getSheetData('ViralAnalysis');
    const frames = await this.sheets.getSheetData('Frames');

    return {
      video,
      transcript: transcripts.find((t: any) => t.videoId === videoId),
      analysis: analyses.find((a: any) => a.videoId === videoId),
      frames: frames.filter((f: any) => f.videoId === videoId),
    };
  }

  // Run full analysis pipeline for a video
  async processVideo(videoId: string) {
    this.logger.log(`Running full pipeline for video ${videoId}`);

    const transcribeResult = await this.transcribeVideo(videoId);
    const framesResult = await this.analyzeFrames(videoId);
    const viralityResult = await this.analyzeVirality(videoId);

    // Update video status
    const videos = await this.sheets.getSheetData('Videos');
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);
    if (rowIndex !== -1) {
      const video = videos[rowIndex];
      video.status = 'ANALYZED';
      video.updatedAt = new Date().toISOString();
      await this.sheets.updateRow('Videos', rowIndex + 1, video);
    }

    return {
      videoId,
      transcript: transcribeResult,
      frames: framesResult,
      virality: viralityResult,
    };
  }
}
