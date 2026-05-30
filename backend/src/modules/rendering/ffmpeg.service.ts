import { Injectable, Logger } from '@nestjs/common';
import ffmpeg from 'fluent-ffmpeg';
import axios from 'axios';
import { GoogleAuth } from 'google-auth-library';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

interface SceneClip {
  videoUrl: string;
  duration: number;
  voiceover?: string;
}

@Injectable()
export class FFmpegService {
  private readonly logger = new Logger(FFmpegService.name);
  private readonly outputDir = path.join(process.cwd(), 'output');

  constructor() {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Phase 10: Combine clips into final 9:16 vertical video.
   *
   * Was previously a no-op that logged "would render" and returned a fake
   * path. Now actually:
   *   1. Downloads each Veo clip (http(s) or gs://) to a tmp dir.
   *   2. Normalizes each to 1080x1920 @ 30fps, libx264 / aac.
   *   3. Concats with the ffmpeg concat demuxer.
   *   4. Replaces audio with the narration MP3.
   *   5. Burns in captions via drawtext.
   */
  async renderFinalVideo(
    scenes: SceneClip[],
    audioFile?: string,
    captions?: Array<{ text: string; start: number; end: number }>,
    musicFile?: string,
  ): Promise<{ outputPath: string; duration: number }> {
    this.logger.log(`Rendering final video with ${scenes.length} scenes`);

    const outputFile = path.join(this.outputDir, `final-${Date.now()}.mp4`);
    const totalDuration = scenes.reduce(
      (sum: number, s: SceneClip) => sum + s.duration,
      0,
    );

    if (scenes.some((s) => s.videoUrl?.startsWith('mock://'))) {
      this.logger.warn('Mock scenes detected, creating placeholder');
      return this.createMockOutput(outputFile, scenes);
    }
    if (scenes.length === 0) throw new Error('No scenes to render');
    for (const s of scenes) {
      if (!s.videoUrl) throw new Error('Scene missing videoUrl');
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
    try {
      // 1. Download each Veo clip locally.
      const localClips: string[] = [];
      for (let i = 0; i < scenes.length; i++) {
        const dest = path.join(workDir, `clip-${i}.mp4`);
        await this.fetchClip(scenes[i].videoUrl, dest);
        localClips.push(dest);
      }

      // 2. Normalize each clip so concat is safe.
      const normalized: string[] = [];
      for (let i = 0; i < localClips.length; i++) {
        const out = path.join(workDir, `norm-${i}.mp4`);
        await this.normalizeClip(localClips[i], out);
        normalized.push(out);
      }

      // 3. Concat.
      const listPath = path.join(workDir, 'concat.txt');
      fs.writeFileSync(
        listPath,
        normalized.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      );
      const concatted = path.join(workDir, 'concat.mp4');
      await this.concatClips(listPath, concatted);

      // 4. Replace audio with narration if provided.
      let videoWithAudio = concatted;
      if (audioFile && fs.existsSync(audioFile)) {
        videoWithAudio = path.join(workDir, 'with-audio.mp4');
        await this.muxAudio(concatted, audioFile, videoWithAudio);
      } else if (audioFile) {
        this.logger.warn(`Narration missing at ${audioFile} — skipping mux`);
      }

      // 5. Burn captions.
      let finalSrc = videoWithAudio;
      if (captions && captions.length > 0) {
        const withCaps = path.join(workDir, 'with-captions.mp4');
        await this.burnCaptions(videoWithAudio, captions, withCaps);
        finalSrc = withCaps;
      }

      fs.copyFileSync(finalSrc, outputFile);
      this.logger.log(`✅ Final video: ${outputFile} (${totalDuration}s)`);
      return { outputPath: outputFile, duration: totalDuration };
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {}
    }
  }

  /** Download a clip from http(s):// or gs:// into dest. */
  private async fetchClip(url: string, dest: string): Promise<void> {
    if (url.startsWith('gs://')) {
      // Lazy-require to avoid adding @google-cloud/storage to the boot path
      // for callers that don't render anything.
      const { Storage } = await import('@google-cloud/storage');
      const storage = new Storage({
        keyFilename: process.env.GOOGLE_CLOUD_CREDENTIALS_PATH,
      });
      const m = url.match(/^gs:\/\/([^/]+)\/(.+)$/);
      if (!m) throw new Error(`Bad gs:// URI: ${url}`);
      await storage.bucket(m[1]).file(m[2]).download({ destination: dest });
      return;
    }
    if (url.startsWith('http')) {
      const headers: Record<string, string> = {};
      if (url.includes('aiplatform.googleapis.com')) {
        const auth = new GoogleAuth({
          keyFile: process.env.GOOGLE_CLOUD_CREDENTIALS_PATH,
          scopes: ['https://www.googleapis.com/auth/cloud-platform'],
        });
        const tok = await (await auth.getClient()).getAccessToken();
        if (tok.token) headers.Authorization = `Bearer ${tok.token}`;
      }
      const resp = await axios.get(url, {
        responseType: 'stream',
        headers,
        timeout: 120_000,
      });
      await new Promise<void>((resolve, reject) => {
        const w = fs.createWriteStream(dest);
        resp.data.pipe(w);
        w.on('finish', () => resolve());
        w.on('error', reject);
      });
      return;
    }
    throw new Error(`Unsupported clip URL scheme: ${url}`);
  }

  private normalizeClip(input: string, output: string): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(input)
        .videoFilters(
          'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30',
        )
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-pix_fmt yuv420p', '-preset veryfast', '-movflags +faststart'])
        .output(output)
        .on('end', () => resolve())
        .on('error', (e: any) => reject(new Error(`normalize: ${e.message}`)))
        .run();
    });
  }

  private concatClips(listPath: string, output: string): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(listPath)
        .inputOptions(['-f concat', '-safe 0'])
        .outputOptions(['-c copy', '-movflags +faststart'])
        .output(output)
        .on('end', () => resolve())
        .on('error', (e: any) => reject(new Error(`concat: ${e.message}`)))
        .run();
    });
  }

  private muxAudio(
    video: string,
    audio: string,
    output: string,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(video)
        .input(audio)
        .outputOptions([
          '-map 0:v:0',
          '-map 1:a:0',
          '-c:v copy',
          '-c:a aac',
          '-shortest',
        ])
        .output(output)
        .on('end', () => resolve())
        .on('error', (e: any) => reject(new Error(`mux: ${e.message}`)))
        .run();
    });
  }

  private burnCaptions(
    video: string,
    captions: Array<{ text: string; start: number; end: number }>,
    output: string,
  ): Promise<void> {
    const filters = captions.map((cap) => {
      const safe = (cap.text || '')
        .replace(/['"\\:]/g, '')
        .replace(/\n/g, ' ')
        .slice(0, 120);
      return `drawtext=text='${safe}':fontsize=52:fontcolor=white:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h-260:enable='between(t,${cap.start},${cap.end})'`;
    });
    return new Promise((resolve, reject) => {
      ffmpeg(video)
        .videoFilters(filters.join(','))
        .videoCodec('libx264')
        .audioCodec('copy')
        .outputOptions(['-preset veryfast', '-movflags +faststart'])
        .output(output)
        .on('end', () => resolve())
        .on('error', (e: any) => reject(new Error(`captions: ${e.message}`)))
        .run();
    });
  }

  async addCaptions(
    inputVideo: string,
    captions: Array<{ text: string; start: number; end: number }>,
  ): Promise<string> {
    const outputFile = inputVideo.replace('.mp4', '-captioned.mp4');

    return new Promise((resolve, reject) => {
      const command = ffmpeg(inputVideo);

      // Build drawtext filters for captions
      const filters = captions.map(
        (cap) =>
          `drawtext=text='${cap.text.replace(/'/g, "")}':fontsize=48:fontcolor=white:borderw=3:bordercolor=black:x=(w-text_w)/2:y=h-200:enable='between(t,${cap.start},${cap.end})'`,
      );

      command
        .videoFilters(filters)
        .output(outputFile)
        .on('end', () => {
          this.logger.log('Captions added');
          resolve(outputFile);
        })
        .on('error', (err) => {
          this.logger.error(`Caption error: ${err.message}`);
          reject(err);
        })
        .run();
    });
  }

  async combineVideoAndAudio(
    videoFile: string,
    audioFile: string,
  ): Promise<string> {
    const outputFile = videoFile.replace('.mp4', '-with-audio.mp4');

    return new Promise((resolve, reject) => {
      ffmpeg(videoFile)
        .input(audioFile)
        .audioCodec('aac')
        .videoCodec('copy')
        .output(outputFile)
        .on('end', () => {
          this.logger.log('Audio combined');
          resolve(outputFile);
        })
        .on('error', (err: any) => reject(err))
        .run();
    });
  }

  async convertToVertical(inputVideo: string): Promise<string> {
    const outputFile = inputVideo.replace('.mp4', '-vertical.mp4');

    return new Promise((resolve, reject) => {
      ffmpeg(inputVideo)
        .videoFilters('scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920')
        .output(outputFile)
        .on('end', () => resolve(outputFile))
        .on('error', (err: any) => reject(err))
        .run();
    });
  }

  private createMockOutput(outputFile: string, scenes: SceneClip[]): any {
    const duration = scenes.reduce(
      (sum: number, s: SceneClip) => sum + s.duration,
      0,
    );

    // Create a placeholder file
    try {
      fs.writeFileSync(
        outputFile + '.json',
        JSON.stringify(
          {
            mock: true,
            scenes,
            duration,
            createdAt: new Date().toISOString(),
            message: 'Mock output - actual video would be rendered with real clips',
          },
          null,
          2,
        ),
      );
    } catch (e) {
      this.logger.warn('Could not write mock file');
    }

    return {
      outputPath: outputFile,
      duration,
    };
  }
}
