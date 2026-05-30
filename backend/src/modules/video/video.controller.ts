import { Controller, Post, Get, Param, Query, Patch, Body } from '@nestjs/common';
import { VideoService } from './video.service';

@Controller('api/videos')
export class VideoController {
  constructor(private videoService: VideoService) {}

  @Post('generate')
  async generateVideo(@Body() request: { scriptId: string }) {
    return this.videoService.generateFromScript(request.scriptId);
  }

  @Get(':videoId')
  async getVideo(@Param('videoId') videoId: string) {
    return this.videoService.getVideo(videoId);
  }

  @Get()
  async listVideos(@Query('niche') niche?: string) {
    return this.videoService.listVideos(niche);
  }

  @Patch(':videoId/status')
  async updateStatus(
    @Param('videoId') videoId: string,
    @Body() body: { status: string },
  ) {
    return this.videoService.updateVideoStatus(videoId, body.status);
  }
}
