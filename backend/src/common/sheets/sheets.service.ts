import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { google } from 'googleapis';
import { SHEETS_CONFIG } from './sheets.config';

// Distinguish "sheet read failed because of quota / network" from
// "sheet returned no rows". Without this, every quota cascade looked
// downstream like "Video not found", masking the real cause.
export class SheetsReadError extends Error {
  constructor(public sheetName: string, public cause: any, public quota = false) {
    super(`Sheets read failed (${sheetName}): ${cause?.message || cause}`);
    this.name = quota ? 'SheetsQuotaError' : 'SheetsReadError';
  }
}

interface CacheEntry {
  data: Record<string, any>[];
  ts: number;
}

@Injectable()
export class SheetsService implements OnModuleInit {
  private readonly logger = new Logger(SheetsService.name);
  private sheets: any;
  private spreadsheetId: string = '';
  private initialized = false;

  // In-memory read cache. Read-heavy pipeline phases (analyze, script gen)
  // were hammering Sheets and tripping the per-user-per-minute read quota,
  // which then surfaced as "Video not found". 5 min TTL is fine because we
  // invalidate on every write below.
  private readonly cacheTtlMs = 5 * 60 * 1000;
  private cache = new Map<string, CacheEntry>();

  private invalidate(sheetName: string) {
    this.cache.delete(sheetName);
  }

  async onModuleInit() {
    await this.initializeSheets();
  }

  private async initializeSheets() {
    try {
      const credentialsPath = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH;
      this.spreadsheetId = process.env.GOOGLE_SHEETS_ID || '';

      if (!this.spreadsheetId) {
        this.logger.error('GOOGLE_SHEETS_ID is not set in .env');
        return;
      }

      if (!credentialsPath) {
        this.logger.error('GOOGLE_SHEETS_CREDENTIALS_PATH is not set in .env');
        return;
      }

      this.logger.log(`Connecting to Google Sheets: ${this.spreadsheetId}`);
      this.logger.log(`Using credentials: ${credentialsPath}`);

      const auth = new google.auth.GoogleAuth({
        keyFile: credentialsPath,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });

      this.sheets = google.sheets({ version: 'v4', auth });

      // Test connection
      const meta = await this.sheets.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
      });
      this.logger.log(`✅ Connected to: "${meta.data.properties.title}"`);
      this.logger.log(`Found ${meta.data.sheets.length} existing sheets`);

      // Initialize sheets if needed
      await this.ensureSheets();
      this.initialized = true;
      this.logger.log('✅ Google Sheets initialization complete');
    } catch (error: any) {
      this.logger.error(`❌ Failed to initialize Google Sheets: ${error.message}`);
      if (error.message?.includes('does not have permission')) {
        this.logger.error(
          'SHARE YOUR SHEET WITH THE SERVICE ACCOUNT EMAIL!',
        );
      }
      this.logger.error(error);
    }
  }

  private async ensureSheets() {
    // Get existing sheets first
    const meta = await this.sheets.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
    });
    const existingSheetNames = meta.data.sheets.map(
      (s: any) => s.properties.title,
    );

    for (const [key, config] of Object.entries(SHEETS_CONFIG)) {
      if (existingSheetNames.includes(config.name)) {
        this.logger.log(`Sheet "${config.name}" already exists`);

        // Verify headers exist
        try {
          const rows = await this.sheets.spreadsheets.values.get({
            spreadsheetId: this.spreadsheetId,
            range: `${config.name}!A1:Z1`,
          });
          if (!rows.data.values || rows.data.values.length === 0) {
            // Add headers if missing
            await this.sheets.spreadsheets.values.update({
              spreadsheetId: this.spreadsheetId,
              range: `${config.name}!A1`,
              valueInputOption: 'RAW',
              resource: { values: [config.headers] },
            });
            this.logger.log(`Added headers to "${config.name}"`);
          }
        } catch (e) {
          this.logger.warn(`Could not verify headers for ${config.name}`);
        }
      } else {
        await this.createSheet(config.name, config.headers);
      }
    }
  }

  async createSheet(title: string, headers: string[]) {
    try {
      const request = {
        spreadsheetId: this.spreadsheetId,
        resource: {
          requests: [
            {
              addSheet: {
                properties: {
                  title,
                  gridProperties: {
                    rowCount: 1000,
                    columnCount: headers.length,
                  },
                },
              },
            },
          ],
        },
      };

      const response = await this.sheets.spreadsheets.batchUpdate(request);
      const sheetId = response.data.replies[0].addSheet.properties.sheetId;

      // Add headers
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${title}!A1`,
        valueInputOption: 'RAW',
        resource: { values: [headers] },
      });

      this.logger.log(`✅ Created sheet: ${title}`);
      return sheetId;
    } catch (error: any) {
      this.logger.error(`Failed to create sheet ${title}: ${error.message}`);
      throw error;
    }
  }

  async appendRows(sheetName: string, rows: any[][]): Promise<void> {
    if (!this.initialized) {
      this.logger.warn(`Sheets not initialized - cannot append to ${sheetName}`);
      return;
    }

    try {
      const request = {
        spreadsheetId: this.spreadsheetId,
        range: `${sheetName}!A:A`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        resource: {
          values: rows,
        },
      };

      const result = await this.sheets.spreadsheets.values.append(request);
      this.invalidate(sheetName);
      this.logger.log(
        `✅ Appended ${rows.length} row(s) to ${sheetName} (range: ${result.data.updates?.updatedRange})`,
      );
    } catch (error: any) {
      this.logger.error(
        `❌ Failed to append to ${sheetName}: ${error.message}`,
      );
      this.logger.error(error);
      throw error;
    }
  }

  async getSheetData(sheetName: string, limit?: number) {
    if (!this.initialized) {
      this.logger.warn(`Sheets not initialized - returning empty data`);
      return [];
    }

    const cached = this.cache.get(sheetName);
    if (cached && Date.now() - cached.ts < this.cacheTtlMs) {
      return limit ? cached.data.slice(0, limit) : cached.data;
    }

    try {
      const response = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: sheetName,
      });
      const rows: any[][] = response.data.values || [];
      const headers: string[] = rows[0] || [];
      const dataRows: any[][] = rows.slice(1);
      const objs = dataRows.map((row: any[]) => this.rowToObject(headers, row));

      this.cache.set(sheetName, { data: objs, ts: Date.now() });
      return limit ? objs.slice(0, limit) : objs;
    } catch (error: any) {
      // Surface quota / network failures as typed errors instead of returning
      // []. Returning [] caused callers to report "<id> not found" for what
      // was really a Sheets API quota exhaustion.
      const status = error?.code || error?.response?.status;
      const msg = error?.message || '';
      const quota =
        status === 429 ||
        /quota/i.test(msg) ||
        /rate/i.test(msg) ||
        /RESOURCE_EXHAUSTED/i.test(msg);
      this.logger.error(`Failed to get data from ${sheetName}: ${msg}`);

      // Serve stale cache if we have it — better than a hard failure.
      if (cached) {
        this.logger.warn(`Serving stale cache for ${sheetName} after read failure`);
        return limit ? cached.data.slice(0, limit) : cached.data;
      }
      throw new SheetsReadError(sheetName, error, quota);
    }
  }

  async updateRow(
    sheetName: string,
    rowIndex: number,
    data: Record<string, any>,
  ) {
    // Look up headers by the sheet's display name (sheets are keyed by
    // camelCase in SHEETS_CONFIG, so a simple lowercase lookup misses
    // 'ViralAnalysis', 'GeneratedScripts', 'GeneratedVideos', 'JobQueue'
    // and was writing empty rows — corrupting data on every status update).
    const cfg = Object.values(SHEETS_CONFIG).find((c) => c.name === sheetName);
    if (!cfg) {
      throw new Error(`updateRow: unknown sheet "${sheetName}"`);
    }

    const values = cfg.headers.map((h: string) => data[h] ?? '');

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${sheetName}!A${rowIndex + 1}`,
      valueInputOption: 'USER_ENTERED',
      resource: { values: [values] },
    });
    this.invalidate(sheetName);
    this.logger.log(`Updated row ${rowIndex + 1} in ${sheetName}`);
  }

  async findById(
    sheetName: string,
    id: string,
  ): Promise<Record<string, any> | null> {
    const rows = await this.getSheetData(sheetName);
    return rows.find((row: any) => row.id === id) || null;
  }

  async findMany(
    sheetName: string,
    filter?: (row: Record<string, any>) => boolean,
  ) {
    const rows = await this.getSheetData(sheetName);
    return filter ? rows.filter(filter) : rows;
  }

  async deleteRow(sheetName: string, id: string): Promise<void> {
    const rows = await this.getSheetData(sheetName);
    const rowIndex = rows.findIndex((row: any) => row.id === id);

    if (rowIndex === -1) return;

    const request = {
      spreadsheetId: this.spreadsheetId,
      resource: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: await this.getSheetId(sheetName),
                dimension: 'ROWS',
                startIndex: rowIndex + 1,
                endIndex: rowIndex + 2,
              },
            },
          },
        ],
      },
    };

    await this.sheets.spreadsheets.batchUpdate(request);
    this.invalidate(sheetName);
  }

  private async getSheetId(sheetName: string): Promise<number> {
    const response = await this.sheets.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
    });

    const sheet = response.data.sheets.find(
      (s: any) => s.properties.title === sheetName,
    );
    return sheet?.properties.sheetId || 0;
  }

  /** Clear all data rows from a sheet, preserving the header row. */
  async clearSheet(sheetName: string): Promise<void> {
    await this.sheets.spreadsheets.values.clear({
      spreadsheetId: this.spreadsheetId,
      range: `${sheetName}!A2:Z100000`,
    });
    this.invalidate(sheetName);
    this.logger.log(`Cleared data rows from ${sheetName}`);
  }

  /** Clear all data from every configured sheet (keeps headers). */
  async clearAllData(): Promise<{ cleared: string[] }> {
    const cleared: string[] = [];
    for (const config of Object.values(SHEETS_CONFIG)) {
      try {
        await this.clearSheet(config.name);
        cleared.push(config.name);
      } catch (error: any) {
        this.logger.error(`Failed to clear ${config.name}: ${error.message}`);
      }
    }
    return { cleared };
  }

  private rowToObject(headers: string[], row: any[]): Record<string, any> {
    const obj: Record<string, any> = {};
    headers.forEach((header, index) => {
      obj[header] = row[index] || '';
    });
    return obj;
  }

  // Health check method
  isInitialized(): boolean {
    return this.initialized;
  }

  getSpreadsheetUrl(): string {
    return `https://docs.google.com/spreadsheets/d/${this.spreadsheetId}/edit`;
  }
}
