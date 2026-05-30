import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { SheetsService } from '@/common/sheets/sheets.service';
import { YouTubeCollector } from './youtube.collector';
import { InstagramCollector } from './instagram.collector';
import { VideoMetadata } from './dto/collect.dto';

@Injectable()
export class CollectorService {
  private readonly logger = new Logger(CollectorService.name);

  constructor(
    private sheets: SheetsService,
    private youtube: YouTubeCollector,
    private instagram: InstagramCollector,
  ) {}

  async collectFromInstagram(niche: string = 'fitness', limit: number = 10) {
    this.logger.log(`Starting Instagram collection for niche: ${niche}`);
    const videos = await this.instagram.searchTrendingReels(niche, limit);
    return await this.saveVideos(videos);
  }

  async collectFromYouTube(niche: string = 'fitness', limit: number = 10) {
    this.logger.log(`Starting YouTube collection for niche: ${niche}`);
    const videos = await this.youtube.searchTrendingShorts(niche, limit);
    return await this.saveVideos(videos);
  }

  async collectAll(niche: string = 'fitness', limit: number = 10) {
    this.logger.log(`Collecting from all platforms for niche: ${niche}`);

    // Each platform runs independently — one failing (e.g. missing API key)
    // must not block the others.
    const results = await Promise.allSettled([
      this.youtube.searchTrendingShorts(niche, limit),
      this.instagram.searchTrendingReels(niche, limit),
    ]);

    const allVideos: VideoMetadata[] = [];
    const errors: string[] = [];
    const platforms = ['YouTube', 'Instagram'];

    results.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        allVideos.push(...result.value);
      } else {
        const msg = `${platforms[i]}: ${result.reason?.message || result.reason}`;
        this.logger.warn(`Skipped ${msg}`);
        errors.push(msg);
      }
    });

    const saveResult = await this.saveVideos(allVideos);
    return { ...saveResult, errors };
  }

  private async saveVideos(videos: VideoMetadata[]) {
    const saved: string[] = [];
    const now = new Date().toISOString();

    // Dedupe against already-collected URLs. Without this, the "trending
    // shorts for fitness" query returned the same 5-20 videos each cycle and
    // we appended them every time — `Videos` snowballed into hundreds of
    // duplicate rows, and each duplicate then got re-analyzed (3 Gemini
    // calls each), wasting most of the free-tier quota on noise.
    let existingUrls = new Set<string>();
    try {
      const existing = await this.sheets.getSheetData('Videos');
      existingUrls = new Set(
        existing.map((v: any) => v.url).filter(Boolean),
      );
    } catch (e: any) {
      // If the read failed (quota / network), proceed without dedupe. We'd
      // rather risk a duplicate row than lose a collection cycle.
      this.logger.warn(
        `Could not load existing URLs for dedupe: ${e.message}`,
      );
    }

    let skipped = 0;
    for (const video of videos) {
      if (video.url && existingUrls.has(video.url)) {
        skipped++;
        continue;
      }
      const id = uuidv4();
      try {
        await this.sheets.appendRows('Videos', [[
          id,
          video.url,
          video.platform,
          video.creatorName,
          video.creatorHandle,
          video.caption,
          video.duration,
          video.viewCount,
          video.likeCount,
          video.commentCount,
          video.shareCount,
          video.uploadedAt,
          '', // downloadedAt
          '', // storagePath
          video.thumbnailUrl || '',
          'COLLECTED',
          now,
          now,
        ]]);
        saved.push(id);
        existingUrls.add(video.url); // guard against dupes within this batch too
      } catch (error) {
        this.logger.error(`Failed to save video: ${error}`);
      }
    }

    this.logger.log(
      `Saved ${saved.length} new videos to Google Sheets (skipped ${skipped} duplicates)`,
    );
    return {
      message: `Collected ${saved.length} videos (${skipped} duplicates skipped)`,
      videoIds: saved,
      total: videos.length,
      skipped,
    };
  }

  async listVideos(platform?: string, limit: number = 50) {
    const videos = await this.sheets.getSheetData('Videos');
    let filtered = videos;
    if (platform) {
      filtered = videos.filter((v: any) => v.platform === platform);
    }
    return filtered.slice(0, limit);
  }

  async getCollectionStats() {
    const videos = await this.sheets.getSheetData('Videos');
    const stats: Record<string, Record<string, number>> = {};

    videos.forEach((video: any) => {
      const platform = video.platform || 'unknown';
      const status = video.status || 'unknown';

      if (!stats[platform]) stats[platform] = {};
      stats[platform][status] = (stats[platform][status] || 0) + 1;
    });

    return {
      total: videos.length,
      byPlatform: stats,
    };
  }
}
