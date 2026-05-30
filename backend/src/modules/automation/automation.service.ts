import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CollectorService } from '@modules/collector/collector.service';
import { AnalysisService } from '@modules/analysis/analysis.service';
import { ScriptService } from '@modules/script/script.service';
import { VideoService } from '@modules/video/video.service';
import { RenderingService } from '@modules/rendering/rendering.service';
import { SheetsService } from '@/common/sheets/sheets.service';

@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);
  private automationEnabled = false;
  private isProcessing = false;

  // Global pipeline mutex. ALL entry points (cron + manual) acquire this
  // before running work that hits Gemini or Sheets. Without it, a manual
  // run-pipeline button click could overlap with the 2-min auto-analyze
  // cron and double the API load — directly causing the quota cascade.
  private pipelineLock = false;
  private async withLock<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (this.pipelineLock) {
      throw new Error(
        `Pipeline already running (${label} rejected) — only one job runs at a time`,
      );
    }
    this.pipelineLock = true;
    this.isProcessing = true;
    try {
      return await fn();
    } finally {
      this.pipelineLock = false;
      this.isProcessing = false;
    }
  }
  private async tryWithLock<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<T | null> {
    if (this.pipelineLock) {
      this.logger.log(`⏭️  [AUTO] ${label} skipped — pipeline busy`);
      return null;
    }
    return this.withLock(label, fn);
  }
  private lastRunStats = {
    lastCollectionAt: null as string | null,
    lastAnalysisAt: null as string | null,
    lastGenerationAt: null as string | null,
    videosCollected: 0,
    videosAnalyzed: 0,
    scriptsGenerated: 0,
    videosGenerated: 0,
    errors: [] as string[],
  };

  constructor(
    private collector: CollectorService,
    private analysis: AnalysisService,
    private scriptService: ScriptService,
    private videoService: VideoService,
    private rendering: RenderingService,
    private sheets: SheetsService,
  ) {}

  enableAutomation() {
    this.automationEnabled = true;
    this.logger.log('🤖 Automation ENABLED');
    return { enabled: true };
  }

  disableAutomation() {
    this.automationEnabled = false;
    this.logger.log('⏸️  Automation DISABLED');
    return { enabled: false };
  }

  getStatus() {
    return {
      enabled: this.automationEnabled,
      processing: this.isProcessing,
      stats: this.lastRunStats,
    };
  }

  // Auto-collect every 30 minutes
  @Cron(CronExpression.EVERY_30_MINUTES)
  async autoCollect() {
    if (!this.automationEnabled) return;
    await this.tryWithLock('autoCollect', async () => {
      this.logger.log('🤖 [AUTO] Starting collection cycle');
      try {
        const niches = ['fitness', 'business', 'lifestyle'];
        let totalCollected = 0;

        for (const niche of niches) {
          try {
            const result = await this.collector.collectAll(niche, 5);
            totalCollected += result.videoIds.length;
          } catch (e: any) {
            this.logger.error(`Collection ${niche} failed: ${e.message}`);
            this.lastRunStats.errors.push(`Collect ${niche}: ${e.message}`);
          }
        }

        this.lastRunStats.lastCollectionAt = new Date().toISOString();
        this.lastRunStats.videosCollected += totalCollected;
        this.logger.log(`✅ [AUTO] Collected ${totalCollected} videos`);
      } catch (error: any) {
        this.logger.error(`❌ [AUTO] Collection error: ${error.message}`);
        this.lastRunStats.errors.push(error.message);
      }
    });
  }

  // Auto-analyze every 2 minutes - processes ALL unanalyzed (no batch limit)
  @Cron('*/2 * * * *')
  async autoAnalyze() {
    if (!this.automationEnabled) return;
    await this.tryWithLock('autoAnalyze', async () => {
      try {
        const videos = await this.sheets.getSheetData('Videos');
        const unanalyzed = videos.filter((v: any) => v.status === 'COLLECTED');

        if (unanalyzed.length === 0) return;

        this.logger.log(`🤖 [AUTO] Analyzing ${unanalyzed.length} videos`);

        for (const video of unanalyzed) {
          try {
            await this.analysis.processVideo(video.id);
            this.lastRunStats.videosAnalyzed++;
          } catch (error: any) {
            const msg = error?.message || '';
            // Transient: quota / rate / network / timeout. Leave video as
            // COLLECTED so a future cycle retries it. The old code marked
            // every error FAILED — one bad quota window killed videos
            // permanently.
            const isTransient =
              error?.name === 'SheetsQuotaError' ||
              /429/.test(msg) ||
              /quota/i.test(msg) ||
              /rate/i.test(msg) ||
              /ETIMEDOUT|ECONNRESET|ENOTFOUND/i.test(msg);

            this.logger.error(
              `Failed to analyze ${video.id} (${isTransient ? 'transient' : 'permanent'}): ${msg}`,
            );
            this.lastRunStats.errors.push(
              `Analyze ${video.id}: ${msg}`,
            );

            if (isTransient) {
              this.logger.warn(
                'Transient failure — aborting cycle, video stays COLLECTED for retry',
              );
              break;
            }

            // Permanent failure (invalid JSON from Gemini, missing fields,
            // etc) — mark FAILED so we don't retry forever.
            try {
              const allVideos = await this.sheets.getSheetData('Videos');
              const idx = allVideos.findIndex((v: any) => v.id === video.id);
              if (idx !== -1) {
                const v = allVideos[idx];
                v.status = 'FAILED';
                v.updatedAt = new Date().toISOString();
                await this.sheets.updateRow('Videos', idx + 1, v);
              }
            } catch {}
          }
        }

        this.lastRunStats.lastAnalysisAt = new Date().toISOString();
        this.logger.log(`✅ [AUTO] Analysis cycle complete`);
      } catch (error: any) {
        this.logger.error(`❌ [AUTO] Analysis error: ${error.message}`);
        this.lastRunStats.errors.push(error.message);
      }
    });
  }

  // Auto-generate scripts every hour
  @Cron(CronExpression.EVERY_HOUR)
  async autoGenerateScripts() {
    if (!this.automationEnabled) return;
    await this.tryWithLock('autoGenerateScripts', async () => {
      this.logger.log('🤖 [AUTO] Starting script generation cycle');

      // Previously this used hardcoded (niche, topic) pairs and ignored
      // everything the analyzer had learned. Now we derive topics from the
      // top-scoring discovered hooks and patterns so the "learning loop"
      // actually closes.
      const niches = ['fitness', 'business', 'lifestyle'];
      const topics = await this.deriveTopicsForNiches(niches);

      let generated = 0;
      for (const { niche, topic } of topics) {
        try {
          await this.scriptService.generateScript({
            niche,
            topic,
            targetAudience: 'general audience',
            videoLength: 30,
          });
          generated++;
        } catch (error: any) {
          this.logger.error(`Failed to generate script: ${error.message}`);
          this.lastRunStats.errors.push(`Script ${niche}: ${error.message}`);
        }
      }

      this.lastRunStats.lastGenerationAt = new Date().toISOString();
      this.lastRunStats.scriptsGenerated += generated;
      this.logger.log(`✅ [AUTO] Generated ${generated} scripts`);
    });
  }

  /**
   * Pick a topic per niche, biased toward the highest-scoring discovered
   * hook + story-structure pattern. Falls back to a hardcoded seed for the
   * first run when no patterns exist yet.
   */
  private async deriveTopicsForNiches(
    niches: string[],
  ): Promise<Array<{ niche: string; topic: string }>> {
    const fallback: Record<string, string> = {
      fitness: 'morning workout routine',
      business: 'productivity hack',
      lifestyle: 'self improvement tip',
    };

    let topHook: any = null;
    let topPattern: any = null;
    try {
      const hooks = await this.sheets.getSheetData('Hooks');
      const patterns = await this.sheets.getSheetData('Patterns');

      // Sort by avg virality score desc; require usageCount >= 1 (any).
      const byScore = (a: any, b: any) =>
        (Number(b.averageViralityScore) || 0) -
        (Number(a.averageViralityScore) || 0);

      topHook = [...hooks].sort(byScore)[0];
      topPattern = [...patterns]
        .filter((p) => p.category === 'story-structure')
        .sort(byScore)[0];

      if (topHook)
        this.logger.log(
          `Top hook: ${topHook.type} (avg ${topHook.averageViralityScore}, n=${topHook.usageCount})`,
        );
      if (topPattern)
        this.logger.log(
          `Top story structure: ${topPattern.name} (avg ${topPattern.averageViralityScore}, n=${topPattern.usageCount})`,
        );
    } catch (e: any) {
      this.logger.warn(
        `Could not read Hooks/Patterns for topic derivation: ${e.message}`,
      );
    }

    return niches.map((niche) => {
      if (topHook && topPattern) {
        return {
          niche,
          topic: `a ${niche} short using a ${topHook.type} hook and ${topPattern.name} structure (top-performing pattern in our dataset, avg virality ${topPattern.averageViralityScore})`,
        };
      }
      if (topHook) {
        return {
          niche,
          topic: `a ${niche} short opening with a ${topHook.type} hook`,
        };
      }
      return { niche, topic: fallback[niche] || `${niche} content` };
    });
  }

  // Run full pipeline immediately
  async runFullPipeline(niche: string = 'fitness', limit: number = 5) {
    return this.withLock('runFullPipeline', () =>
      this._runFullPipeline(niche, limit),
    );
  }

  private async _runFullPipeline(niche: string, limit: number) {
    this.logger.log(`🚀 Running FULL pipeline for niche: ${niche}`);

    const results = {
      collected: 0,
      analyzed: 0,
      scriptsGenerated: 0,
      videosGenerated: 0,
      errors: [] as string[],
    };

    // Phase 1: Collect
    this.logger.log('Step 1/4: Collecting videos...');
    try {
      const collectResult = await this.collector.collectAll(niche, limit);
      results.collected = collectResult.videoIds.length;

      // Phase 2-3: Analyze each
      this.logger.log('Step 2/4: Analyzing videos...');
      for (const videoId of collectResult.videoIds) {
        try {
          await this.analysis.processVideo(videoId);
          results.analyzed++;
        } catch (error: any) {
          results.errors.push(`Analysis ${videoId}: ${error.message}`);
          this.logger.error(`Analysis failed: ${error.message}`);
        }
      }
    } catch (error: any) {
      results.errors.push(`Collection: ${error.message}`);
      this.logger.error(`Collection failed: ${error.message}`);
    }

    // Phase 6: Generate script
    this.logger.log('Step 3/4: Generating viral script...');
    let scriptId: string | null = null;
    try {
      const script = await this.scriptService.generateScript({
        niche,
        topic: `viral ${niche} content`,
        targetAudience: 'general',
        videoLength: 30,
      });
      results.scriptsGenerated++;
      scriptId = script.scriptId;
    } catch (error: any) {
      results.errors.push(`Script: ${error.message}`);
      this.logger.error(`Script generation failed: ${error.message}`);
    }

    // Phase 7-8: Generate video from script
    if (scriptId) {
      this.logger.log('Step 4/4: Generating AI video...');
      try {
        await this.videoService.generateFromScript(scriptId);
        results.videosGenerated++;
      } catch (error: any) {
        results.errors.push(`Video gen: ${error.message}`);
        this.logger.error(`Video generation failed: ${error.message}`);
      }
    }

    this.lastRunStats.videosCollected += results.collected;
    this.lastRunStats.videosAnalyzed += results.analyzed;
    this.lastRunStats.scriptsGenerated += results.scriptsGenerated;
    this.lastRunStats.videosGenerated += results.videosGenerated;
    this.lastRunStats.lastCollectionAt = new Date().toISOString();
    this.lastRunStats.lastAnalysisAt = new Date().toISOString();
    this.lastRunStats.lastGenerationAt = new Date().toISOString();
    this.lastRunStats.errors = [
      ...this.lastRunStats.errors,
      ...results.errors,
    ].slice(-20);

    this.logger.log(`✅ Pipeline complete: ${JSON.stringify(results)}`);
    return results;
  }

  // Process ALL unanalyzed videos right now
  async analyzeAll() {
    return this.withLock('analyzeAll', () => this._analyzeAll());
  }

  private async _analyzeAll() {
    const videos = await this.sheets.getSheetData('Videos');
    const unanalyzed = videos.filter((v: any) => v.status === 'COLLECTED');

    this.logger.log(`Analyzing ${unanalyzed.length} videos...`);

    const results = {
      total: unanalyzed.length,
      success: 0,
      failed: 0,
      errors: [] as string[],
    };

    for (const video of unanalyzed) {
      try {
        await this.analysis.processVideo(video.id);
        results.success++;
      } catch (error: any) {
        results.failed++;
        results.errors.push(`${video.id}: ${error.message}`);
      }
    }

    return results;
  }

  async collectAndAnalyze(niche: string = 'fitness', limit: number = 5) {
    return this.withLock('collectAndAnalyze', () =>
      this._collectAndAnalyze(niche, limit),
    );
  }

  private async _collectAndAnalyze(niche: string, limit: number) {
    this.logger.log(`Auto-collecting and analyzing for niche: ${niche}`);

    const collectResult = await this.collector.collectAll(niche, limit);

    const analysisResults = [];
    const errors = [];
    for (const videoId of collectResult.videoIds) {
      try {
        const result = await this.analysis.processVideo(videoId);
        analysisResults.push(result);
      } catch (error: any) {
        errors.push(`${videoId}: ${error.message}`);
      }
    }

    return {
      collected: collectResult.videoIds.length,
      analyzed: analysisResults.length,
      errors,
      results: analysisResults,
    };
  }
}
