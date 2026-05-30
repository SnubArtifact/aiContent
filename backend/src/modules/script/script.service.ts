import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { SheetsService } from '@/common/sheets/sheets.service';
import { GeminiService } from '@/common/ai/gemini.service';

interface GenerateScriptRequest {
  niche: string;
  topic: string;
  targetAudience: string;
  videoLength: number;
  goal?: string;
}

@Injectable()
export class ScriptService {
  private readonly logger = new Logger(ScriptService.name);

  constructor(
    private sheets: SheetsService,
    private gemini: GeminiService,
  ) {}

  async generateScript(request: GenerateScriptRequest) {
    this.logger.log(
      `Generating script: ${request.niche} / ${request.topic} (${request.videoLength}s)`,
    );

    // Get viral patterns for this niche
    const patterns = await this.sheets.findMany(
      'Patterns',
      (p: any) =>
        p.category === request.niche || p.category === 'story-structure',
    );

    this.logger.log(`Found ${patterns.length} patterns for context`);

    // Generate script with Grok
    let scriptData: any;
    try {
      scriptData = await this.gemini.generateScript(
        request.niche,
        request.topic,
        request.targetAudience,
        request.videoLength,
        patterns,
      );
    } catch (error: any) {
      this.logger.error(`Grok script generation failed: ${error.message}`);
      throw new Error(`Script generation failed: ${error.message}`);
    }

    // Validate script has required fields
    if (!scriptData.hook || !scriptData.scenes) {
      this.logger.error(
        `Invalid script structure: ${JSON.stringify(scriptData).substring(0, 300)}`,
      );
      throw new Error('Generated script missing required fields (hook, scenes)');
    }

    if (!Array.isArray(scriptData.scenes) || scriptData.scenes.length === 0) {
      throw new Error('Generated script has no scenes');
    }

    // Save to Sheets
    const scriptId = uuidv4();
    const now = new Date().toISOString();

    await this.sheets.appendRows('GeneratedScripts', [
      [
        scriptId,
        request.niche,
        request.topic,
        request.targetAudience,
        request.videoLength,
        request.goal || '',
        scriptData.hook,
        scriptData.script || scriptData.scenes.map((s: any) => s.voiceover).join(' '),
        JSON.stringify(scriptData.scenes),
        scriptData.cta || '',
        now,
        now,
      ],
    ]);

    this.logger.log(`✅ Script ${scriptId} saved (${scriptData.scenes.length} scenes)`);

    return {
      scriptId,
      ...scriptData,
      message: 'Script generated successfully',
    };
  }

  async getScript(scriptId: string) {
    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    return scripts.find((s: any) => s.id === scriptId) || null;
  }

  async listScripts(niche?: string) {
    const scripts = await this.sheets.getSheetData('GeneratedScripts');
    return niche
      ? scripts.filter((s: any) => s.niche === niche)
      : scripts;
  }

  async generateVeoPrompts(scriptId: string) {
    const script = await this.getScript(scriptId);
    if (!script) throw new Error(`Script ${scriptId} not found`);

    let scenes;
    try {
      scenes = JSON.parse(script.sceneBreakdown || '[]');
    } catch {
      throw new Error('Could not parse scenes from script');
    }

    if (scenes.length === 0) {
      throw new Error('No scenes in script');
    }

    const veoPrompts = await this.gemini.generateVeoPrompts(scenes);
    return {
      scriptId,
      veoPrompts,
      scenes,
    };
  }
}
