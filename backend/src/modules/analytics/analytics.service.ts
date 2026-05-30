import { Injectable, Logger } from '@nestjs/common';
import { SheetsService } from '@/common/sheets/sheets.service';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private sheets: SheetsService) {}

  async getVideoPerformance(videoId: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) return null;

    return {
      id: video.id,
      views: parseInt(video.views || 0),
      likes: parseInt(video.likes || 0),
      comments: parseInt(video.comments || 0),
      shares: parseInt(video.shares || 0),
      watchTime: parseInt(video.watchTime || 0),
      publishedAt: video.publishedAt,
      engagementRate: this.calculateEngagement(video),
    };
  }

  async compareVideos(videoId1: string, videoId2: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const video1 = videos.find((v: any) => v.id === videoId1);
    const video2 = videos.find((v: any) => v.id === videoId2);

    if (!video1 || !video2) return null;

    const v1 = {
      views: parseInt(video1.views || 0),
      engagement: parseInt(video1.likes || 0) + parseInt(video1.comments || 0) + parseInt(video1.shares || 0),
    };
    const v2 = {
      views: parseInt(video2.views || 0),
      engagement: parseInt(video2.likes || 0) + parseInt(video2.comments || 0) + parseInt(video2.shares || 0),
    };

    return {
      video1,
      video2,
      comparison: {
        viewsDifference: v1.views - v2.views,
        engagementDifference: v1.engagement - v2.engagement,
        winner: v1.engagement > v2.engagement ? videoId1 : videoId2,
        insight: this.generateComparisonInsight(video1, video2, v1, v2),
      },
    };
  }

  async getDashboardStats() {
    const [
      videos,
      analyses,
      patterns,
      scripts,
      generatedVideos,
      hooks,
    ] = await Promise.all([
      this.sheets.getSheetData('Videos'),
      this.sheets.getSheetData('ViralAnalysis'),
      this.sheets.getSheetData('Patterns'),
      this.sheets.getSheetData('GeneratedScripts'),
      this.sheets.getSheetData('GeneratedVideos'),
      this.sheets.getSheetData('Hooks'),
    ]);

    const totalViews = generatedVideos.reduce(
      (sum: number, v: any) => sum + parseInt(v.views || 0),
      0,
    );
    const totalLikes = generatedVideos.reduce(
      (sum: number, v: any) => sum + parseInt(v.likes || 0),
      0,
    );

    return {
      videosCollected: videos.length,
      videosAnalyzed: analyses.length,
      patternsDiscovered: patterns.length,
      hooksDiscovered: hooks.length,
      scriptsGenerated: scripts.length,
      videosGenerated: generatedVideos.length,
      totalViews,
      totalLikes,
    };
  }

  // Phase 11: Top performing patterns based on actual video performance
  async getLearningInsights() {
    const generatedVideos = await this.sheets.getSheetData('GeneratedVideos');
    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    const analyses = await this.sheets.getSheetData('ViralAnalysis');

    // Sort by performance
    const topPerformers = generatedVideos
      .sort(
        (a: any, b: any) => parseInt(b.views || 0) - parseInt(a.views || 0),
      )
      .slice(0, 10);

    // Find patterns common to top performers
    const insights = [];
    for (const video of topPerformers) {
      const script = scripts.find((s: any) => s.id === video.scriptId);
      if (script) {
        insights.push({
          videoId: video.id,
          niche: video.niche,
          views: parseInt(video.views || 0),
          hook: script.hook,
          engagementRate: this.calculateEngagement(video),
        });
      }
    }

    return {
      topPerformers: insights,
      totalAnalyzed: generatedVideos.length,
      averageViews:
        generatedVideos.reduce(
          (sum: number, v: any) => sum + parseInt(v.views || 0),
          0,
        ) / Math.max(1, generatedVideos.length),
    };
  }

  // Phase 11: Update pattern scores based on actual performance
  async feedbackLoop(videoId: string) {
    this.logger.log(`Running feedback loop for video ${videoId}`);

    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const video = videos.find((v: any) => v.id === videoId);
    if (!video) return null;

    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    const script = scripts.find((s: any) => s.id === video.scriptId);
    if (!script) return null;

    const performance = parseInt(video.views || 0);
    const engagementScore = this.calculateEngagement(video);

    // Find related patterns from the niche
    const patterns = await this.sheets.getSheetData('Patterns');
    const relevantPatterns = patterns.filter(
      (p: any) => p.category === script.niche || p.category === 'story-structure',
    );

    // Update pattern scores
    const updates = [];
    for (let i = 0; i < relevantPatterns.length; i++) {
      const pattern = relevantPatterns[i];
      const currentScore = parseFloat(pattern.averageViralityScore || 50);
      const newScore = (currentScore + engagementScore) / 2;

      const rowIndex = patterns.findIndex((p: any) => p.id === pattern.id);
      if (rowIndex !== -1) {
        const p = patterns[rowIndex];
        p.averageViralityScore = newScore;
        p.usageCount = parseInt(p.usageCount || 0) + 1;
        p.updatedAt = new Date().toISOString();

        try {
          await this.sheets.updateRow('Patterns', rowIndex + 1, p);
          updates.push({ patternId: p.id, newScore });
        } catch (e) {
          // Continue
        }
      }
    }

    return {
      videoId,
      performance,
      engagementScore,
      patternsUpdated: updates.length,
      updates,
    };
  }

  // Simulate performance update from social media APIs
  async simulatePerformance(videoId: string) {
    const videos = await this.sheets.getSheetData('GeneratedVideos');
    const rowIndex = videos.findIndex((v: any) => v.id === videoId);
    if (rowIndex === -1) return null;

    const video = videos[rowIndex];

    // Generate realistic mock metrics
    const baseViews = Math.floor(Math.random() * 100000) + 10000;
    const engagementRate = 0.05 + Math.random() * 0.15;

    video.views = baseViews;
    video.likes = Math.floor(baseViews * engagementRate);
    video.comments = Math.floor(baseViews * engagementRate * 0.1);
    video.shares = Math.floor(baseViews * engagementRate * 0.05);
    video.watchTime = Math.floor(baseViews * parseFloat(video.duration || 30) * 0.6);
    video.publishedAt = video.publishedAt || new Date().toISOString();
    video.updatedAt = new Date().toISOString();
    video.status = 'PUBLISHED';

    await this.sheets.updateRow('GeneratedVideos', rowIndex + 1, video);

    // Trigger feedback loop
    await this.feedbackLoop(videoId);

    return {
      videoId,
      metrics: {
        views: video.views,
        likes: video.likes,
        comments: video.comments,
        shares: video.shares,
        watchTime: video.watchTime,
      },
    };
  }

  private calculateEngagement(video: any): number {
    const views = parseInt(video.views || 0);
    if (views === 0) return 0;

    const totalEngagement =
      parseInt(video.likes || 0) +
      parseInt(video.comments || 0) +
      parseInt(video.shares || 0);

    return (totalEngagement / views) * 100;
  }

  private generateComparisonInsight(
    v1: any,
    v2: any,
    s1: any,
    s2: any,
  ): string {
    if (s1.engagement > s2.engagement) {
      return `${v1.title} outperformed by ${(s1.engagement - s2.engagement).toLocaleString()} engagements. ${v1.niche} appears more viral in this comparison.`;
    }
    return `${v2.title} outperformed by ${(s2.engagement - s1.engagement).toLocaleString()} engagements.`;
  }
}
