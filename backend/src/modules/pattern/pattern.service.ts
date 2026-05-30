import { Injectable, Logger } from '@nestjs/common';
import { SheetsService } from '@/common/sheets/sheets.service';

@Injectable()
export class PatternService {
  private readonly logger = new Logger(PatternService.name);

  constructor(private sheets: SheetsService) {}

  async getTopHooks(limit: number = 10) {
    const hooks = await this.sheets.getSheetData('Hooks');
    return hooks
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageViralityScore) -
          parseFloat(a.averageViralityScore),
      )
      .slice(0, limit);
  }

  async getPatternsByCategory(category: string, limit: number = 10) {
    const patterns = await this.sheets.getSheetData('Patterns');
    return patterns
      .filter((p: any) => p.category === category)
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageViralityScore) -
          parseFloat(a.averageViralityScore),
      )
      .slice(0, limit);
  }

  async getAllPatterns(limit: number = 50) {
    const patterns = await this.sheets.getSheetData('Patterns');
    return patterns
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageViralityScore) -
          parseFloat(a.averageViralityScore),
      )
      .slice(0, limit);
  }

  async getTrendingTopics(weeks: number = 1) {
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weeks * 7);

    const trends = await this.sheets.getSheetData('Trends');
    return trends
      .filter((t: any) => new Date(t.weekStarting) >= weekStart)
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageEngagement) - parseFloat(a.averageEngagement),
      );
  }

  // Phase 4: Semantic search using keyword matching
  async searchPatterns(query: string) {
    const patterns = await this.sheets.getSheetData('Patterns');
    const lowerQuery = query.toLowerCase();
    const queryWords = lowerQuery.split(/\s+/).filter((w) => w.length > 2);

    return patterns
      .map((p: any) => ({
        ...p,
        score: this.calculateRelevance(p, queryWords),
      }))
      .filter((p: any) => p.score > 0)
      .sort((a: any, b: any) => b.score - a.score);
  }

  private calculateRelevance(pattern: any, queryWords: string[]): number {
    const text =
      `${pattern.name} ${pattern.description} ${pattern.implementation}`.toLowerCase();
    let score = 0;

    for (const word of queryWords) {
      if (text.includes(word)) {
        score += 1;
      }
    }

    // Boost by virality score
    score += parseFloat(pattern.averageViralityScore || 0) / 100;
    return score;
  }

  // Phase 4: Aggregate viral patterns by category
  async getPatternsAnalytics() {
    const patterns = await this.sheets.getSheetData('Patterns');
    const analytics: Record<string, any> = {};

    patterns.forEach((p: any) => {
      const category = p.category || 'unknown';
      if (!analytics[category]) {
        analytics[category] = {
          count: 0,
          avgScore: 0,
          topPatterns: [],
        };
      }
      analytics[category].count++;
      analytics[category].avgScore += parseFloat(p.averageViralityScore || 0);
    });

    Object.keys(analytics).forEach((cat) => {
      analytics[cat].avgScore /= analytics[cat].count;
    });

    return analytics;
  }

  // Phase 4: Deduplicate patterns by name+category
  async deduplicatePatterns() {
    const patterns = await this.sheets.getSheetData('Patterns');
    const seen = new Set<string>();
    const unique: any[] = [];

    for (const p of patterns) {
      const key = `${p.category}-${p.name}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(p);
      }
    }

    return {
      total: patterns.length,
      unique: unique.length,
      duplicates: patterns.length - unique.length,
    };
  }

  // Phase 5: Generate AI summary of trends
  async generateTrendSummary(niche?: string) {
    const patterns = await this.sheets.getSheetData('Patterns');
    const hooks = await this.sheets.getSheetData('Hooks');
    const analyses = await this.sheets.getSheetData('ViralAnalysis');

    let relevantAnalyses = analyses;
    if (niche) {
      // Filter by niche heuristically (target audience)
      relevantAnalyses = analyses.filter((a: any) =>
        a.targetAudience?.toLowerCase().includes(niche.toLowerCase()),
      );
    }

    const topHooks = hooks
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageViralityScore) -
          parseFloat(a.averageViralityScore),
      )
      .slice(0, 5);

    const topPatterns = patterns
      .sort(
        (a: any, b: any) =>
          parseFloat(b.averageViralityScore) -
          parseFloat(a.averageViralityScore),
      )
      .slice(0, 10);

    // Calculate statistics
    const totalAnalyzed = relevantAnalyses.length;
    const avgScore =
      relevantAnalyses.reduce(
        (sum: number, a: any) => sum + parseFloat(a.viralityScore || 0),
        0,
      ) / Math.max(1, totalAnalyzed);

    // Get most common emotion triggers
    const emotionCounts: Record<string, number> = {};
    relevantAnalyses.forEach((a: any) => {
      try {
        const emotions = JSON.parse(a.emotionTriggers || '[]');
        emotions.forEach((e: string) => {
          emotionCounts[e] = (emotionCounts[e] || 0) + 1;
        });
      } catch {}
    });

    const topEmotions = Object.entries(emotionCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      niche: niche || 'all',
      totalAnalyzed,
      averageViralityScore: avgScore.toFixed(1),
      topHooks: topHooks.map((h: any) => ({
        type: h.type,
        score: h.averageViralityScore,
      })),
      topPatterns: topPatterns.map((p: any) => ({
        name: p.name,
        category: p.category,
        score: p.averageViralityScore,
      })),
      topEmotions: topEmotions.map(([emotion, count]) => ({ emotion, count })),
      summary: this.generateTextSummary({
        totalAnalyzed,
        avgScore,
        topHooks,
        topEmotions,
        niche,
      }),
    };
  }

  private generateTextSummary(data: any): string {
    const { totalAnalyzed, avgScore, topHooks, topEmotions, niche } = data;
    const nicheText = niche ? `${niche} ` : '';
    const topHook = topHooks[0]?.type || 'curiosity-gap';
    const topEmotion = topEmotions[0]?.[0] || 'surprise';

    return (
      `Analyzed ${totalAnalyzed} ${nicheText}videos. ` +
      `Average virality score: ${avgScore.toFixed(1)}/100. ` +
      `Most successful hook type: "${topHook}". ` +
      `Most common emotional trigger: ${topEmotion}.`
    );
  }
}
