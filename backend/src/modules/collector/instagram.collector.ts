import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { VideoMetadata } from './dto/collect.dto';

@Injectable()
export class InstagramCollector {
  private readonly logger = new Logger(InstagramCollector.name);
  private readonly accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  private readonly baseUrl = 'https://graph.instagram.com/v18.0';

  async searchTrendingReels(
    niche: string = 'fitness',
    limit: number = 20,
  ): Promise<VideoMetadata[]> {
    if (
      !this.accessToken ||
      this.accessToken === '...' ||
      this.accessToken.length < 10
    ) {
      throw new Error(
        'INSTAGRAM_ACCESS_TOKEN not configured. Get one at: https://developers.facebook.com/docs/instagram-api',
      );
    }

    this.logger.log(`Searching Instagram Reels: ${niche} (limit=${limit})`);

    try {
      const hashtagId = await this.getHashtagId(niche);
      if (!hashtagId) {
        throw new Error(`No hashtag found for niche: ${niche}`);
      }

      const response = await axios.get(
        `${this.baseUrl}/${hashtagId}/recent_media`,
        {
          params: {
            fields:
              'id,caption,media_type,media_url,permalink,like_count,comments_count,timestamp',
            access_token: this.accessToken,
            limit,
          },
          timeout: 30000,
        },
      );

      const videos = response.data.data
        .filter((item: any) => item.media_type === 'VIDEO')
        .map((item: any) => this.mapInstagramVideo(item));

      this.logger.log(`✅ Found ${videos.length} Instagram videos`);
      return videos;
    } catch (error: any) {
      const apiError = error.response?.data?.error;
      if (apiError) {
        this.logger.error(`Instagram API error: ${JSON.stringify(apiError)}`);
        throw new Error(`Instagram API: ${apiError.message}`);
      }
      throw error;
    }
  }

  private async getHashtagId(hashtag: string): Promise<string | null> {
    const response = await axios.get(`${this.baseUrl}/ig_hashtag_search`, {
      params: {
        user_id: process.env.INSTAGRAM_USER_ID,
        q: hashtag,
        access_token: this.accessToken,
      },
    });
    return response.data.data[0]?.id || null;
  }

  private mapInstagramVideo(item: any): VideoMetadata {
    return {
      url: item.permalink,
      platform: 'INSTAGRAM',
      creatorName: 'Unknown',
      creatorHandle: '',
      caption: item.caption || '',
      duration: 30,
      viewCount: 0,
      likeCount: item.like_count || 0,
      commentCount: item.comments_count || 0,
      shareCount: 0,
      uploadedAt: item.timestamp,
      hashtags: this.extractHashtags(item.caption || ''),
    };
  }

  private extractHashtags(text: string): string[] {
    const matches = text.match(/#\w+/g);
    return matches || [];
  }
}
