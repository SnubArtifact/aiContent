import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { GoogleAuth } from 'google-auth-library';

@Injectable()
export class VeoService {
  private readonly logger = new Logger(VeoService.name);
  private readonly projectId = process.env.GOOGLE_CLOUD_PROJECT_ID;
  private readonly location = process.env.VEO_LOCATION || 'us-central1';
  // Default to Veo 3 GA. Override via VEO_MODEL if a newer one ships or you
  // want the cheaper fast variant (e.g. veo-3.0-fast-generate-001).
  private readonly model = process.env.VEO_MODEL || 'veo-3.0-generate-001';
  // Silent mocks were hiding every real Veo failure (wrong model, no billing,
  // API disabled) and downstream rendering then choked on mock:// URLs. Mocks
  // are now opt-in via VEO_ALLOW_MOCK=true (useful for offline dev only).
  private readonly allowMock = process.env.VEO_ALLOW_MOCK === 'true';
  private auth: GoogleAuth;

  constructor() {
    this.auth = new GoogleAuth({
      keyFile: process.env.GOOGLE_CLOUD_CREDENTIALS_PATH,
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    });
    this.logger.log(
      `Veo configured: model=${this.model} location=${this.location} allowMock=${this.allowMock}`,
    );
  }

  // Phase 8: Generate video clip using Veo
  async generateVideoClip(
    prompt: string,
    duration: number = 5,
    aspectRatio: string = '9:16',
  ): Promise<{ videoUrl: string; operationId: string; status: string }> {
    this.logger.log(`Generating Veo clip: "${prompt.substring(0, 60)}..."`);

    if (!this.projectId) {
      throw new Error(
        'GOOGLE_CLOUD_PROJECT_ID not set — Veo requires a billing-enabled GCP project',
      );
    }

    try {
      const accessToken = await this.getAccessToken();
      const url = `https://${this.location}-aiplatform.googleapis.com/v1/projects/${this.projectId}/locations/${this.location}/publishers/google/models/${this.model}:predictLongRunning`;

      const response = await axios.post(
        url,
        {
          instances: [{ prompt }],
          parameters: {
            aspectRatio,
            sampleCount: 1,
            durationSeconds: duration,
            personGeneration: 'allow_adult',
          },
        },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          timeout: 60000,
        },
      );

      this.logger.log(`✅ Veo operation started: ${response.data.name}`);
      return {
        videoUrl: '',
        operationId: response.data.name,
        status: 'pending',
      };
    } catch (error: any) {
      const apiMsg = error.response?.data?.error?.message || error.message;
      const status = error.response?.status;
      this.logger.error(`Veo call failed (${status}): ${apiMsg}`);

      if (this.allowMock) {
        this.logger.warn(`VEO_ALLOW_MOCK=true — returning placeholder clip`);
        return this.getMockVideoClip(prompt, duration);
      }
      // Fail loudly so the pipeline doesn't silently produce mock://video.mp4
      // URLs that the rendering step then can't download.
      throw new Error(
        `Veo (${this.model}) failed: ${apiMsg}. ` +
          `Check that (1) billing is enabled on project ${this.projectId}, ` +
          `(2) Vertex AI API is on, (3) model "${this.model}" is allowlisted. ` +
          `Set VEO_ALLOW_MOCK=true to use placeholders for offline dev.`,
      );
    }
  }

  async pollOperation(operationId: string): Promise<{
    done: boolean;
    videoUrl: string;
    error?: string;
  }> {
    try {
      const accessToken = await this.getAccessToken();
      // Veo's predictLongRunning ops are polled via the model's
      // :fetchPredictOperation endpoint, not a bare GET on the operation
      // name. We post the operation name back to the model resource.
      const url = `https://${this.location}-aiplatform.googleapis.com/v1/projects/${this.projectId}/locations/${this.location}/publishers/google/models/${this.model}:fetchPredictOperation`;

      const response = await axios.post(
        url,
        { operationName: operationId },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        },
      );

      const data = response.data;
      if (data.error) {
        return {
          done: true,
          videoUrl: '',
          error: data.error.message || JSON.stringify(data.error),
        };
      }
      // Veo returns the video either as a GCS URI (when storageUri is set) or
      // as base64 bytes inline. We surface the URI when available.
      const sample =
        data.response?.videos?.[0] ||
        data.response?.generatedSamples?.[0]?.video ||
        {};
      const videoUrl = sample.gcsUri || sample.uri || '';
      return { done: !!data.done, videoUrl };
    } catch (error: any) {
      const msg = error.response?.data?.error?.message || error.message;
      this.logger.warn(`Failed to poll operation ${operationId}: ${msg}`);
      // Don't claim done — let the caller keep polling.
      return { done: false, videoUrl: '' };
    }
  }

  /**
   * Block (with timeout) until the Veo op finishes and return the real
   * video URL. Polls every 10s, gives up after maxWaitMs (default 6 min).
   */
  async awaitOperation(
    operationId: string,
    maxWaitMs = 360_000,
  ): Promise<{ videoUrl: string }> {
    const started = Date.now();
    while (Date.now() - started < maxWaitMs) {
      const result = await this.pollOperation(operationId);
      if (result.error) {
        throw new Error(`Veo operation failed: ${result.error}`);
      }
      if (result.done) {
        if (!result.videoUrl) {
          throw new Error('Veo finished but returned no video URL');
        }
        return { videoUrl: result.videoUrl };
      }
      await new Promise((r) => setTimeout(r, 10_000));
    }
    throw new Error(
      `Veo operation ${operationId} did not finish within ${maxWaitMs}ms`,
    );
  }

  async generateScenes(scenes: any[]): Promise<any[]> {
    // 1) Kick off all Veo operations in parallel — they're slow (minutes)
    //    and independent.
    const started = await Promise.all(
      scenes.map(async (scene) => {
        const result = await this.generateVideoClip(
          scene.veoPrompt,
          scene.duration,
        );
        return { ...scene, ...result };
      }),
    );

    // 2) Wait for all of them to finish. If allowMock is on and we got mock
    //    URLs, skip the wait.
    const finished = await Promise.all(
      started.map(async (scene) => {
        if (this.allowMock && scene.videoUrl?.startsWith('mock://')) {
          return { ...scene, status: 'completed' };
        }
        if (!scene.operationId) return scene;
        try {
          const { videoUrl } = await this.awaitOperation(scene.operationId);
          return { ...scene, videoUrl, status: 'completed' };
        } catch (e: any) {
          this.logger.error(`Scene ${scene.sceneNumber} failed: ${e.message}`);
          return { ...scene, status: 'failed', error: e.message };
        }
      }),
    );

    return finished;
  }

  private async getAccessToken(): Promise<string> {
    const client = await this.auth.getClient();
    const tokenResponse = await client.getAccessToken();
    return tokenResponse.token || '';
  }

  private getMockVideoClip(prompt: string, duration: number) {
    return {
      videoUrl: `mock://video-${Date.now()}.mp4`,
      operationId: `mock-op-${Date.now()}`,
      status: 'completed',
    };
  }
}
