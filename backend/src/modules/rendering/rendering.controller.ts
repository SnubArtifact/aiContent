import { Controller, Post, Get, Param, Body } from '@nestjs/common';
import { RenderingService } from './rendering.service';

@Controller('api/rendering')
export class RenderingController {
  constructor(private renderingService: RenderingService) {}

  @Post('narration')
  async generateNarration(
    @Body() request: { videoId: string; script: string },
  ) {
    return this.renderingService.generateNarration(request.videoId, request.script);
  }

  @Post(':videoId/render')
  async renderVideo(@Param('videoId') videoId: string) {
    return this.renderingService.renderVideo(videoId);
  }

  @Get(':videoId/status')
  async getStatus(@Param('videoId') videoId: string) {
    return this.renderingService.getRenderingStatus(videoId);
  }
}
