import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { HealthController } from './health.controller';
import { CollectorModule } from '@modules/collector/collector.module';
import { AnalysisModule } from '@modules/analysis/analysis.module';
import { PatternModule } from '@modules/pattern/pattern.module';
import { ScriptModule } from '@modules/script/script.module';
import { VideoModule } from '@modules/video/video.module';
import { RenderingModule } from '@modules/rendering/rendering.module';
import { AnalyticsModule } from '@modules/analytics/analytics.module';
import { AutomationModule } from '@modules/automation/automation.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ScheduleModule.forRoot(),
    SheetsModule,
    AiModule,
    CollectorModule,
    AnalysisModule,
    PatternModule,
    ScriptModule,
    VideoModule,
    RenderingModule,
    AnalyticsModule,
    AutomationModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
