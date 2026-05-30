import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { AiModule } from '@/common/ai/ai.module';
import { ScriptService } from './script.service';
import { ScriptController } from './script.controller';

@Module({
  imports: [SheetsModule, AiModule],
  controllers: [ScriptController],
  providers: [ScriptService],
  exports: [ScriptService],
})
export class ScriptModule {}
