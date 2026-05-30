import { Module } from '@nestjs/common';
import { GeminiService } from './gemini.service';
import { VertexService } from './vertex.service';
import { WhisperService } from './whisper.service';
import { VeoService } from './veo.service';

@Module({
  providers: [GeminiService, VertexService, WhisperService, VeoService],
  exports: [GeminiService, VertexService, WhisperService, VeoService],
})
export class AiModule {}
