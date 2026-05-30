import { Controller, Post, Get, Query } from '@nestjs/common';
import { CollectorService } from './collector.service';

@Controller('api/collector')
export class CollectorController {
  constructor(private collectorService: CollectorService) {}

  @Post('instagram/collect')
  async collectInstagram(
    @Query('niche') niche: string = 'fitness',
    @Query('limit') limit: string = '10',
  ) {
    return this.collectorService.collectFromInstagram(niche, parseInt(limit));
  }

  @Post('youtube/collect')
  async collectYouTube(
    @Query('niche') niche: string = 'fitness',
    @Query('limit') limit: string = '10',
  ) {
    return this.collectorService.collectFromYouTube(niche, parseInt(limit));
  }

  @Post('collect-all')
  async collectAll(
    @Query('niche') niche: string = 'fitness',
    @Query('limit') limit: string = '10',
  ) {
    return this.collectorService.collectAll(niche, parseInt(limit));
  }

  @Get('videos')
  async listVideos(
    @Query('platform') platform?: string,
    @Query('limit') limit: string = '50',
  ) {
    return this.collectorService.listVideos(platform, parseInt(limit));
  }

  @Get('stats')
  async getStats() {
    return this.collectorService.getCollectionStats();
  }
}
