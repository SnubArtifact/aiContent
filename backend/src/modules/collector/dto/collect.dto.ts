export interface VideoMetadata {
  url: string;
  platform: 'INSTAGRAM' | 'YOUTUBE' | 'TIKTOK';
  creatorName: string;
  creatorHandle: string;
  caption: string;
  duration: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  uploadedAt: string;
  thumbnailUrl?: string;
  hashtags?: string[];
}

export interface CollectRequest {
  niche?: string;
  limit?: number;
  hashtags?: string[];
}
