import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { RenderingService } from './rendering.service';
import { RenderingController } from './rendering.controller';
import { FFmpegService } from './ffmpeg.service';

@Module({
  imports: [SheetsModule, AiModule],
  controllers: [RenderingController],
  providers: [RenderingService, FFmpegService],
  exports: [RenderingService, FFmpegService],
})
export class RenderingModule {}
