import { Controller, Post, Get, Query } from '@nestjs/common';
import { AutomationService } from './automation.service';
import { SheetsService } from '@/common/sheets/sheets.service';

@Controller('api/automation')
export class AutomationController {
  constructor(
    private automation: AutomationService,
    private sheets: SheetsService,
  ) {}

  @Post('clear-data')
  async clearData() {
    return this.sheets.clearAllData();
  }

  @Get('status')
  getStatus() {
    return this.automation.getStatus();
  }

  @Post('enable')
  enable() {
    return this.automation.enableAutomation();
  }

  @Post('disable')
  disable() {
    return this.automation.disableAutomation();
  }

  @Post('run-pipeline')
  async runPipeline(
    @Query('niche') niche: string = 'fitness',
    @Query('limit') limit: string = '5',
  ) {
    return this.automation.runFullPipeline(niche, parseInt(limit));
  }

  @Post('collect-and-analyze')
  async collectAndAnalyze(
    @Query('niche') niche: string = 'fitness',
    @Query('limit') limit: string = '5',
  ) {
    return this.automation.collectAndAnalyze(niche, parseInt(limit));
  }

  @Post('analyze-all')
  async analyzeAll() {
    return this.automation.analyzeAll();
  }
}
