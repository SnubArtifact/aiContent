import { Controller, Get, Post, Param, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';

@Controller('api/analytics')
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  @Get('dashboard')
  async getDashboardStats() {
    return this.analyticsService.getDashboardStats();
  }

  @Get('video/:videoId/performance')
  async getVideoPerformance(@Param('videoId') videoId: string) {
    return this.analyticsService.getVideoPerformance(videoId);
  }

  @Get('compare')
  async compareVideos(
    @Query('videoId1') videoId1: string,
    @Query('videoId2') videoId2: string,
  ) {
    return this.analyticsService.compareVideos(videoId1, videoId2);
  }

  @Get('learning-insights')
  async getLearningInsights() {
    return this.analyticsService.getLearningInsights();
  }

  @Post('video/:videoId/feedback')
  async runFeedbackLoop(@Param('videoId') videoId: string) {
    return this.analyticsService.feedbackLoop(videoId);
  }

  @Post('video/:videoId/simulate')
  async simulatePerformance(@Param('videoId') videoId: string) {
    return this.analyticsService.simulatePerformance(videoId);
  }
}
