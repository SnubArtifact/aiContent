import { Controller, Get, Post, Query } from '@nestjs/common';
import { PatternService } from './pattern.service';

@Controller('api/patterns')
export class PatternController {
  constructor(private patternService: PatternService) {}

  @Get('hooks/top')
  async getTopHooks(@Query('limit') limit: string = '10') {
    return this.patternService.getTopHooks(parseInt(limit));
  }

  @Get('by-category')
  async getPatternsByCategory(
    @Query('category') category: string,
    @Query('limit') limit: string = '10',
  ) {
    return this.patternService.getPatternsByCategory(category, parseInt(limit));
  }

  @Get('all')
  async getAllPatterns(@Query('limit') limit: string = '50') {
    return this.patternService.getAllPatterns(parseInt(limit));
  }

  @Get('trends')
  async getTrendingTopics(@Query('weeks') weeks: string = '1') {
    return this.patternService.getTrendingTopics(parseInt(weeks));
  }

  @Get('search')
  async searchPatterns(@Query('q') query: string) {
    return this.patternService.searchPatterns(query);
  }

  @Get('analytics')
  async getAnalytics() {
    return this.patternService.getPatternsAnalytics();
  }

  @Get('summary')
  async getTrendSummary(@Query('niche') niche?: string) {
    return this.patternService.generateTrendSummary(niche);
  }

  @Post('deduplicate')
  async deduplicatePatterns() {
    return this.patternService.deduplicatePatterns();
  }
}
