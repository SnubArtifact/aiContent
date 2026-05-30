import { Injectable, Logger } from '@nestjs/common';
import { TextToSpeechClient } from '@google-cloud/text-to-speech';
import { protos } from '@google-cloud/text-to-speech';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class VertexService {
  private readonly logger = new Logger(VertexService.name);
  private client: TextToSpeechClient;

  constructor() {
    this.client = new TextToSpeechClient({
      keyFilename: process.env.GOOGLE_CLOUD_CREDENTIALS_PATH,
    });
  }

  async generateNarration(
    text: string,
    outputPath: string,
    language: string = 'en-US',
  ): Promise<string> {
    try {
      const request: protos.google.cloud.texttospeech.v1.ISynthesizeSpeechRequest = {
        input: { text },
        voice: {
          languageCode: language,
          name: `${language}-Neural2-A`,
        },
        audioConfig: {
          audioEncoding: protos.google.cloud.texttospeech.v1.AudioEncoding.MP3,
        },
      };

      const [response] = await this.client.synthesizeSpeech(request);

      // Previously this method synthesized audio and then threw the buffer
      // away — the path was reported back but no file ever appeared on disk,
      // so the rendering step's audio mux always failed.
      const audioContent = response.audioContent;
      if (!audioContent) {
        throw new Error('TTS returned no audioContent');
      }

      const dir = path.dirname(outputPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const buffer = Buffer.isBuffer(audioContent)
        ? audioContent
        : Buffer.from(audioContent as Uint8Array);
      fs.writeFileSync(outputPath, buffer);

      this.logger.log(
        `✅ Narration saved (${buffer.length} bytes) → ${outputPath}`,
      );
      return outputPath;
    } catch (error: any) {
      this.logger.error(`Failed to generate narration: ${error.message}`);
      throw error;
    }
  }

  async generateMultipleVoices(
    segments: Array<{ text: string; speaker?: string }>,
    outputPath: string,
  ): Promise<string> {
    const audioSegments = [];

    for (const segment of segments) {
      const audio = await this.generateNarration(segment.text, outputPath);
      audioSegments.push(audio);
    }

    // Combine audio segments
    // TODO: Implement audio concatenation with FFmpeg
    return outputPath;
  }

  async getAvailableVoices(language: string = 'en'): Promise<any[]> {
    try {
      const [result] = await this.client.listVoices({
        languageCode: language,
      });

      return result.voices || [];
    } catch (error) {
      this.logger.error('Failed to list voices', error);
      return [];
    }
  }
}
