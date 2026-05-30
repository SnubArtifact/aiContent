import { Injectable, Logger } from '@nestjs/common';
import { YoutubeTranscript } from 'youtube-transcript';
import { GeminiService } from './gemini.service';

@Injectable()
export class WhisperService {
  private readonly logger = new Logger(WhisperService.name);

  constructor(private gemini: GeminiService) {}

  /**
   * Transcribe video. Strategy in order of fidelity:
   *   1. For YouTube URLs, fetch the real auto-caption track via
   *      youtube-transcript (no API key, no LLM cost).
   *   2. Fallback: paraphrase the platform caption via Gemini.
   *
   * (Previously this was always (2), which produced fictional "transcripts"
   * that didn't match what was actually said in the video.)
   */
  async transcribe(
    videoUrl: string,
    caption?: string,
  ): Promise<{
    fullText: string;
    timestampedText: Array<{ timestamp: number; text: string }>;
    confidence: number;
    source: 'youtube-captions' | 'caption-paraphrase';
  }> {
    this.logger.log(`Transcribing: ${videoUrl}`);

    // Try YouTube's real caption track first.
    const youtubeId = this.extractYouTubeId(videoUrl);
    if (youtubeId) {
      try {
        const segments = await YoutubeTranscript.fetchTranscript(youtubeId);
        if (segments && segments.length > 0) {
          const timestampedText = segments.map((s: any) => ({
            timestamp: Math.round((s.offset || 0) / 1000),
            text: this.decode(s.text || ''),
          }));
          const fullText = timestampedText.map((s) => s.text).join(' ');
          this.logger.log(
            `✅ YouTube transcript fetched (${segments.length} segments, ${fullText.length} chars)`,
          );
          return {
            fullText,
            timestampedText,
            confidence: 0.95,
            source: 'youtube-captions',
          };
        }
      } catch (error: any) {
        // Most common cause: video has captions disabled or the track is
        // private. Log and fall through to caption-paraphrase.
        this.logger.warn(
          `youtube-transcript failed for ${youtubeId}: ${error.message} — falling back to caption paraphrase`,
        );
      }
    }

    // Fallback: caption-based paraphrase via Gemini.
    if (!caption || caption.trim().length === 0) {
      throw new Error(
        'No transcript available and no caption to paraphrase from.',
      );
    }

    const prompt = `Convert this video caption into a realistic timestamped transcript.

Caption: ${caption}

Return ONLY valid JSON (no markdown):
{
  "fullText": "Complete transcript text",
  "timestampedText": [
    { "timestamp": 0, "text": "First spoken segment" },
    { "timestamp": 3, "text": "Second segment" }
  ],
  "confidence": 0.6
}`;

    const result = await this.gemini.callJson<{
      fullText: string;
      timestampedText: Array<{ timestamp: number; text: string }>;
      confidence: number;
    }>(prompt);
    return { ...result, source: 'caption-paraphrase' };
  }

  /** Pull the video id from a YouTube URL of any common form. */
  private extractYouTubeId(url: string): string | null {
    if (!url) return null;
    // /shorts/<id>, /watch?v=<id>, youtu.be/<id>, /embed/<id>
    const patterns = [
      /youtube\.com\/shorts\/([A-Za-z0-9_-]{6,})/,
      /youtube\.com\/watch\?[^ ]*v=([A-Za-z0-9_-]{6,})/,
      /youtu\.be\/([A-Za-z0-9_-]{6,})/,
      /youtube\.com\/embed\/([A-Za-z0-9_-]{6,})/,
    ];
    for (const re of patterns) {
      const m = url.match(re);
      if (m) return m[1];
    }
    return null;
  }

  /** YouTube transcript text comes HTML-escaped; un-escape the common ones. */
  private decode(text: string): string {
    return text
      .replace(/&amp;#39;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .trim();
  }
}
