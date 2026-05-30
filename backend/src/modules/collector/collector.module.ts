import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { CollectorService } from './collector.service';
import { CollectorController } from './collector.controller';
import { YouTubeCollector } from './youtube.collector';
import { InstagramCollector } from './instagram.collector';

@Module({
  imports: [SheetsModule],
  controllers: [CollectorController],
  providers: [CollectorService, YouTubeCollector, InstagramCollector],
  exports: [CollectorService],
})
export class CollectorModule {}
