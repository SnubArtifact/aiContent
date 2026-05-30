import { Module } from '@nestjs/common';
import { SheetsModule } from '@/common/sheets/sheets.module';
import { PatternService } from './pattern.service';
import { PatternController } from './pattern.controller';

@Module({
  imports: [SheetsModule],
  controllers: [PatternController],
  providers: [PatternService],
  exports: [PatternService],
})
export class PatternModule {}
