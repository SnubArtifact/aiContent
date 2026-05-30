import { Controller, Post, Get, Param } from '@nestjs/common';
import { AnalysisService } from './analysis.service';

@Controller('api/analysis')
export class AnalysisController {
  constructor(private analysisService: AnalysisService) {}

  @Post(':videoId/transcribe')
  async transcribe(@Param('videoId') videoId: string) {
    return this.analysisService.transcribeVideo(videoId);
  }

  @Post(':videoId/analyze-frames')
  async analyzeFrames(@Param('videoId') videoId: string) {
    return this.analysisService.analyzeFrames(videoId);
  }

  @Post(':videoId/analyze-virality')
  async analyzeVirality(@Param('videoId') videoId: string) {
    return this.analysisService.analyzeVirality(videoId);
  }

  @Post(':videoId/process')
  async processVideo(@Param('videoId') videoId: string) {
    return this.analysisService.processVideo(videoId);
  }

  @Get(':videoId/status')
  async getStatus(@Param('videoId') videoId: string) {
    return this.analysisService.getAnalysisStatus(videoId);
  }
}
