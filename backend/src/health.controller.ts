import { Controller, Get } from '@nestjs/common';
import { SheetsService } from '@/common/sheets/sheets.service';

@Controller('api/health')
export class HealthController {
  constructor(private sheets: SheetsService) {}

  @Get()
  health() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      sheets: {
        initialized: this.sheets.isInitialized(),
        spreadsheetUrl: this.sheets.getSpreadsheetUrl(),
      },
    };
  }
}
