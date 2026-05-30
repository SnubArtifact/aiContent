import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { CollectorModule } from '@modules/collector/collector.module';
import { AnalysisModule } from '@modules/analysis/analysis.module';
import { PatternModule } from '@modules/pattern/pattern.module';
import { ScriptModule } from '@modules/script/script.module';
import { VideoModule } from '@modules/video/video.module';
import { RenderingModule } from '@modules/rendering/rendering.module';
import { AutomationService } from './automation.service';
import { AutomationController } from './automation.controller';

@Module({
  imports: [
    SheetsModule,
    AiModule,
    CollectorModule,
    AnalysisModule,
    PatternModule,
    ScriptModule,
    VideoModule,
    RenderingModule,
  ],
  controllers: [AutomationController],
  providers: [AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
