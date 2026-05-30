import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { VertexAI } from '@google-cloud/vertexai';

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private vertexAi: VertexAI | null = null;
  private vertexModel: any = null;
  private readonly modelName = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
  private readonly aiStudioKey = process.env.GEMINI_API_KEY;
  private mode: 'aistudio' | 'vertex' | null = null;

  constructor() {
    if (this.aiStudioKey && !this.aiStudioKey.startsWith('...')) {
      this.mode = 'aistudio';
      this.logger.log(`Gemini mode: Google AI Studio (${this.modelName})`);
    } else if (process.env.GOOGLE_CLOUD_PROJECT_ID) {
      this.mode = 'vertex';
      this.logger.log(`Gemini mode: Vertex AI (${this.modelName})`);
    } else {
      this.logger.warn('Neither GEMINI_API_KEY nor GOOGLE_CLOUD_PROJECT_ID set');
    }
  }

  private getVertexModel() {
    if (this.vertexModel) return this.vertexModel;

    const projectId = process.env.GOOGLE_CLOUD_PROJECT_ID;
    if (!projectId) {
      throw new Error('GOOGLE_CLOUD_PROJECT_ID not set');
    }

    this.vertexAi = new VertexAI({
      project: projectId,
      location: 'us-central1',
      googleAuthOptions: {
        keyFile: process.env.GOOGLE_CLOUD_CREDENTIALS_PATH,
      },
    });

    this.vertexModel = this.vertexAi.getGenerativeModel({
      model: this.modelName,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
    });

    return this.vertexModel;
  }

  async generateScript(
    niche: string,
    topic: string,
    targetAudience: string,
    videoLength: number,
    viralPatterns: any[],
  ): Promise<any> {
    const patternsText = viralPatterns
      .slice(0, 10)
      .map((p) => `- ${p.name}: ${p.description}`)
      .join('\n');

    const prompt = `You are a viral video script writer. Create a compelling script for a ${videoLength}-second short-form video.

Niche: ${niche}
Topic: ${topic}
Target Audience: ${targetAudience}

Top viral patterns to use:
${patternsText || '- Strong opening hook\n- Emotional storytelling\n- Clear CTA'}

Return ONLY valid JSON:
{
  "hook": "Opening hook line",
  "script": "Full script combined",
  "scenes": [
    {
      "sceneNumber": 1,
      "duration": 3,
      "visualDescription": "What's shown",
      "voiceover": "What's said",
      "cameraStyle": "close-up",
      "mood": "energetic"
    }
  ],
  "cta": "Call to action",
  "hashtags": ["#tag1", "#tag2"]
}`;

    return this.callJson(prompt);
  }

  async analyzeVideoVirality(
    caption: string,
    transcript: string,
    frameDescriptions: string[],
  ): Promise<any> {
    const prompt = `Analyze why this short-form video went viral.

Caption: ${caption}
Transcript: ${transcript}
Visual scenes: ${frameDescriptions.slice(0, 5).join('; ')}

Return ONLY valid JSON:
{
  "hookType": "curiosity-gap",
  "emotionTriggers": ["surprise"],
  "storyStructure": "problem-solution",
  "curiosityGap": "tease",
  "retentionStrategy": ["pattern interrupt"],
  "editingStyle": "fast-paced",
  "ctaType": "follow",
  "targetAudience": "Description",
  "viralityScore": 75,
  "viralityExplanation": "Why",
  "keyInsights": ["insight 1"]
}`;

    return this.callJson(prompt);
  }

  async generateVeoPrompts(sceneDescriptions: any[]) {
    const scenesText = sceneDescriptions
      .map(
        (s: any) =>
          `Scene ${s.sceneNumber}: ${s.visualDescription} (${s.cameraStyle}, ${s.mood}, ${s.duration}s)`,
      )
      .join('\n');

    const prompt = `Convert these scene descriptions into detailed Google Veo prompts.

Scenes:
${scenesText}

Return ONLY a valid JSON array:
[{"scene": 1, "veoPrompt": "Detailed prompt", "duration": 3}]`;

    return this.callJson(prompt);
  }

  async extractKeyPoints(text: string): Promise<string[]> {
    const prompt = `Extract 5 key points. Return JSON array of strings.\n\nText: ${text}`;
    return this.callJson(prompt);
  }

  async callJson<T = any>(prompt: string): Promise<T> {
    const response = await this.callGemini(prompt);
    const cleaned = this.cleanJsonResponse(response);
    try {
      return JSON.parse(cleaned);
    } catch (e: any) {
      this.logger.error(`Invalid JSON: ${cleaned.substring(0, 300)}`);
      throw new Error(`Gemini returned invalid JSON: ${e.message}`);
    }
  }

  private async callGemini(prompt: string): Promise<string> {
    if (this.mode === 'aistudio') {
      return this.callAiStudio(prompt);
    } else if (this.mode === 'vertex') {
      return this.callVertex(prompt);
    }
    throw new Error(
      'No AI provider configured. Set GEMINI_API_KEY (free at https://aistudio.google.com/apikey) or enable Vertex AI API at https://console.cloud.google.com/apis/library/aiplatform.googleapis.com',
    );
  }

  // Serializing queue + rate limiter so we never blow the free-tier 20 req/min
  // ceiling on gemini-2.5-flash. All Gemini traffic funnels through here.
  private chain: Promise<any> = Promise.resolve();
  private callTimestamps: number[] = [];
  // 15 rpm leaves headroom under the 20-rpm free-tier cap. The previous 18 cap
  // sat right at the edge — any clock skew, retry, or other client on the same
  // key would tip us into 429 cascade.
  private readonly maxPerMinute = 15;
  private readonly minIntervalMs = 4200; // ~14.3 rpm
  // When a 429 fires, pause the entire queue until this timestamp.
  private quotaResetAt = 0;

  private async throttle() {
    // Honor a quota-reset pause set by a previous 429.
    const now0 = Date.now();
    if (this.quotaResetAt > now0) {
      const wait = this.quotaResetAt - now0;
      this.logger.warn(`Quota pause: waiting ${wait}ms (set by prior 429)`);
      await new Promise((r) => setTimeout(r, wait));
    }

    const now = Date.now();
    this.callTimestamps = this.callTimestamps.filter((t) => now - t < 60_000);
    if (this.callTimestamps.length >= this.maxPerMinute) {
      const wait = 60_000 - (now - this.callTimestamps[0]) + 200;
      this.logger.warn(`Rate limit guard: waiting ${wait}ms before next call`);
      await new Promise((r) => setTimeout(r, wait));
    }
    const last = this.callTimestamps[this.callTimestamps.length - 1];
    if (last) {
      const gap = Date.now() - last;
      if (gap < this.minIntervalMs) {
        await new Promise((r) => setTimeout(r, this.minIntervalMs - gap));
      }
    }
    this.callTimestamps.push(Date.now());
  }

  private async callAiStudio(prompt: string): Promise<string> {
    // chain serializes concurrent callers; throttle paces them
    const run = this.chain.then(async () => {
      await this.throttle();
      return this.callAiStudioRaw(prompt);
    });
    // keep chain alive even if this call fails
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async callAiStudioRaw(prompt: string, attempt = 1): Promise<string> {
    this.logger.log(`Calling Gemini AI Studio (${this.modelName})... [try ${attempt}]`);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.modelName}:generateContent?key=${this.aiStudioKey}`;
      const response = await axios.post(
        url,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            // High budget so JSON is never truncated. 2.5 models are "thinking"
            // models whose reasoning tokens otherwise eat into this budget.
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            // Disable thinking so the full budget goes to the JSON answer
            // (ignored by non-2.5 models).
            thinkingConfig: { thinkingBudget: 0 },
          },
        },
        { timeout: 90000 },
      );

      const content = response.data.candidates[0].content.parts[0].text;
      this.logger.log(`✅ Gemini AI Studio responded (${content.length} chars)`);
      return content;
    } catch (error: any) {
      const apiError = error.response?.data?.error;
      const status = error.response?.status;
      const msg = apiError?.message || error.message;

      // 429: extract retryDelay if Google provided one, otherwise exponential
      // backoff. Pause the whole queue until the wait elapses so concurrent
      // callers don't pile on more 429s.
      if (status === 429 && attempt < 4) {
        const retryDelay =
          apiError?.details?.find((d: any) => d['@type']?.includes('RetryInfo'))
            ?.retryDelay || '';
        const fromGoogle = parseFloat(retryDelay.replace(/s$/, ''));
        // Exponential backoff: 30s, 60s, 120s (capped). Use Google's hint when
        // it's larger.
        const backoffSec = Math.min(30 * Math.pow(2, attempt - 1), 120);
        const seconds = Math.max(
          isFinite(fromGoogle) ? fromGoogle : 0,
          backoffSec,
        );
        const waitMs = Math.ceil(seconds * 1000) + 500;
        this.quotaResetAt = Date.now() + waitMs;
        this.logger.warn(
          `429 from Gemini (try ${attempt}), pausing queue ${waitMs}ms then retrying`,
        );
        await new Promise((r) => setTimeout(r, waitMs));
        return this.callAiStudioRaw(prompt, attempt + 1);
      }

      this.logger.error(`AI Studio error: ${msg}`);
      throw new Error(`Gemini AI Studio: ${msg}`);
    }
  }

  private async callVertex(prompt: string): Promise<string> {
    this.logger.log(`Calling Gemini Vertex AI (${this.modelName})...`);
    try {
      const model = this.getVertexModel();
      const result = await model.generateContent(prompt);
      const content = result.response.candidates[0].content.parts[0].text;
      this.logger.log(`✅ Gemini Vertex responded (${content.length} chars)`);
      return content;
    } catch (error: any) {
      const msg = error.message;
      if (msg.includes('has not been used') || msg.includes('SERVICE_DISABLED')) {
        throw new Error(
          'Vertex AI API not enabled. Either: (1) Enable at https://console.cloud.google.com/apis/library/aiplatform.googleapis.com OR (2) Get a free Gemini API key at https://aistudio.google.com/apikey and set GEMINI_API_KEY in .env',
        );
      }
      this.logger.error(`Vertex error: ${msg}`);
      throw new Error(`Gemini Vertex: ${msg}`);
    }
  }

  private cleanJsonResponse(text: string): string {
    let cleaned = text.trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, '');
    cleaned = cleaned.replace(/\n?```\s*$/, '');
    const jsonMatch = cleaned.match(/[\[\{][\s\S]*[\]\}]/);
    if (jsonMatch) cleaned = jsonMatch[0];
    return cleaned.trim();
  }
}
