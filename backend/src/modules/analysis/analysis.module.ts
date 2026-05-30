import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { AnalysisService } from './analysis.service';
import { AnalysisController } from './analysis.controller';

@Module({
  imports: [SheetsModule, AiModule],
  controllers: [AnalysisController],
  providers: [AnalysisService],
  exports: [AnalysisService],
})
export class AnalysisModule {}
