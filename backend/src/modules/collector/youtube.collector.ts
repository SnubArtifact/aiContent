import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { VideoMetadata } from './dto/collect.dto';

@Injectable()
export class YouTubeCollector {
  private readonly logger = new Logger(YouTubeCollector.name);
  private readonly apiKey = process.env.YOUTUBE_API_KEY;
  private readonly baseUrl = 'https://www.googleapis.com/youtube/v3';

  async searchTrendingShorts(
    niche: string = 'fitness',
    limit: number = 20,
  ): Promise<VideoMetadata[]> {
    if (!this.apiKey || this.apiKey === '...' || this.apiKey.length < 10) {
      throw new Error(
        'YOUTUBE_API_KEY not configured. Get one at: https://console.cloud.google.com/apis/credentials',
      );
    }

    this.logger.log(`Searching YouTube Shorts: ${niche} (limit=${limit})`);

    try {
      const searchResponse = await axios.get(`${this.baseUrl}/search`, {
        params: {
          part: 'snippet',
          q: `${niche} shorts`,
          type: 'video',
          videoDuration: 'short',
          order: 'viewCount',
          maxResults: limit,
          key: this.apiKey,
        },
        timeout: 30000,
      });

      const videoIds = searchResponse.data.items
        .map((item: any) => item.id.videoId)
        .filter(Boolean);

      if (videoIds.length === 0) {
        this.logger.warn('No YouTube videos found');
        return [];
      }

      const statsResponse = await axios.get(`${this.baseUrl}/videos`, {
        params: {
          part: 'snippet,statistics,contentDetails',
          id: videoIds.join(','),
          key: this.apiKey,
        },
        timeout: 30000,
      });

      const videos = statsResponse.data.items.map((item: any) =>
        this.mapYouTubeVideo(item),
      );
      this.logger.log(`✅ Found ${videos.length} YouTube videos`);
      return videos;
    } catch (error: any) {
      const apiError = error.response?.data?.error;
      if (apiError) {
        this.logger.error(`YouTube API error: ${JSON.stringify(apiError)}`);
        throw new Error(`YouTube API: ${apiError.message}`);
      }
      throw error;
    }
  }

  private mapYouTubeVideo(item: any): VideoMetadata {
    return {
      url: `https://youtube.com/shorts/${item.id}`,
      platform: 'YOUTUBE',
      creatorName: item.snippet.channelTitle,
      creatorHandle: item.snippet.channelId,
      caption: item.snippet.title + '\n' + (item.snippet.description || ''),
      duration: this.parseDuration(item.contentDetails.duration),
      viewCount: parseInt(item.statistics.viewCount || 0),
      likeCount: parseInt(item.statistics.likeCount || 0),
      commentCount: parseInt(item.statistics.commentCount || 0),
      shareCount: 0,
      uploadedAt: item.snippet.publishedAt,
      thumbnailUrl: item.snippet.thumbnails?.high?.url,
      hashtags: this.extractHashtags(item.snippet.description || ''),
    };
  }

  private parseDuration(duration: string): number {
    const match = duration.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
    if (!match) return 0;
    const hours = parseInt(match[1]?.replace('H', '') || '0');
    const minutes = parseInt(match[2]?.replace('M', '') || '0');
    const seconds = parseInt(match[3]?.replace('S', '') || '0');
    return hours * 3600 + minutes * 60 + seconds;
  }

  private extractHashtags(text: string): string[] {
    const matches = text.match(/#\w+/g);
    return matches || [];
  }
}
