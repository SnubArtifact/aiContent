import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { VideoService } from './video.service';
import { VideoController } from './video.controller';
import { RenderingModule } from '@/modules/rendering/rendering.module';

@Module({
  // RenderingModule gives us FFmpegService for the background render chain
  // that generateFromScript now kicks off after Veo finishes.
  imports: [SheetsModule, AiModule, RenderingModule],
  controllers: [VideoController],
  providers: [VideoService],
  exports: [VideoService],
})
export class VideoModule {}
