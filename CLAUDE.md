# Viral Intelligence Platform

**Status:** Pipeline wired end-to-end. Collection → analysis → pattern learning → script generation runs reliably on Gemini free tier. Video generation (Veo + TTS + FFmpeg) is wired but **untested live** — first real run will also be the first integration test.

**Repo:** https://github.com/SnubArtifact/aiContent

## ⚡ Quick start

```bash
# Terminal 1 — backend (port 3001)
cd backend
npm install
npm run start:dev

# Terminal 2 — frontend (port 3002)
cd frontend
npm install
npm run dev
```

Open **http://localhost:3002** (the Control Center is the home page).

## 🔑 One-time setup

### 1. Gemini API key (free tier)
- Get one at https://aistudio.google.com/apikey
- Put it in `backend/.env`:
  ```
  GEMINI_API_KEY=AIza...
  GEMINI_MODEL=gemini-2.5-flash
  ```
- Free tier: **15 RPM / 250 RPD**. `GeminiService` self-throttles (≥4.2 s spacing, 15-calls-per-60s ceiling, exponential backoff on 429).

### 2. Google Sheets (acts as the database)
- Service account JSON at `backend/google-credentials.json` (gitignored).
- Share the sheet with the service account email before first run.
- Set `GOOGLE_SHEETS_ID` in `.env`.
- On startup the backend creates any missing tabs from `sheets.config.ts`.

### 3. Video collection
- `YOUTUBE_API_KEY` — required for YouTube collection. Free tier is 10k units/day; each `search` costs 100 units.
- `INSTAGRAM_ACCESS_TOKEN` — optional; without it, Instagram is skipped (YouTube still runs).

### 4. Veo + TTS (paid, only for video generation)
- Requires **billing enabled** on `GOOGLE_CLOUD_PROJECT_ID`.
- Enable Vertex AI API: https://console.cloud.google.com/apis/library/aiplatform.googleapis.com
- `VEO_MODEL=veo-3.0-generate-001` (default). Fall back to `veo-2.0-generate-001` if your project isn't allowlisted for Veo 3.
- ~$0.50–$0.75 per second of generated video — a 30s clip costs ~$15–$22.

## 📊 What it does

1. Collects viral short-form videos from YouTube (Instagram if token configured).
2. Pulls real transcripts via YouTube auto-captions; falls back to caption paraphrase via Gemini when no caption track exists.
3. Analyzes *why* a video went viral with Gemini → hooks, emotional triggers, story structures, retention strategies, CTAs.
4. Maintains a deduped pattern database with rolling avg virality scores per hook + pattern.
5. Generates new scripts seeded by the top-scoring discovered patterns ("learning loop closes").
6. Converts scripts → Veo prompts → Veo clips → narration MP3 → 9:16 MP4 via FFmpeg.

## 🤖 Automation

Control Center home page (`/`):
- **Enable auto mode** — runs the schedules below unattended.
- **Run full pipeline** — one-click collect → analyze → script (video generation is intentionally manual, see "Limits" below).
- **Analyze all** — process every video stuck at `COLLECTED`.
- **Clear data** — wipe all sheet rows (headers preserved).

### Cron schedule when auto mode is on
- 📥 **every 30 min** — collect 5 videos × 3 niches (fitness / business / lifestyle). Dedupes by URL — re-collected URLs are skipped.
- 🔬 **every 2 min** — analyze every video stuck at `COLLECTED`. Idempotent — re-running is safe.
- 📝 **every hour** — generate 3 new scripts, with topics derived from the top-scoring hooks + patterns. Falls back to hardcoded seeds only when no patterns exist yet.

A **global pipeline lock** prevents two cron handlers (or a cron + manual button) from running simultaneously. The lock applies to cron entries via `tryWithLock` (skip if busy) and to manual API endpoints via `withLock` (throw if busy).

## ✅ Phases implemented

| Phase | What | State | Where |
|---|---|---|---|
| 1 | YouTube + Instagram collection, URL dedupe | works | `modules/collector/` |
| 2 | Real YouTube transcripts + AI scene breakdown | works | `modules/analysis/`, `common/ai/whisper.service.ts` |
| 3 | Virality analysis → `Hooks`, `Patterns`, `ViralAnalysis` (with dedupe + rolling avg) | works | `analysis.service.ts` |
| 4 | Pattern database, search, analytics | works | `modules/pattern/` |
| 5 | Trend summaries (per-niche) | works | `pattern.service.generateTrendSummary` |
| 6 | Structured script generation seeded by top patterns | works | `modules/script/script.service.ts` |
| 7 | Scene → Veo-prompt director | works | `script.service.generateVeoPrompts` |
| 8 | Veo clip generation + LRO polling | wired, untested live | `common/ai/veo.service.ts` |
| 9 | Vertex TTS narration — actually writes the file now | wired, untested live | `common/ai/vertex.service.ts` |
| 10 | FFmpeg rendering pipeline (download → normalize → concat → mux → captions) | wired, untested live | `modules/rendering/ffmpeg.service.ts` |
| 11 | Performance tracking (manual endpoint, not real attribution) | stub | `modules/analytics/analytics.service.ts` |

## 🎬 Video generation state machine

`POST /api/videos/generate` is **async** — it creates the `GeneratedVideos` row, starts a background pipeline, and returns immediately. Poll `GET /api/videos/:id` for status:

```
QUEUED → VEO_RUNNING → RENDERING → COMPLETED
                                 ↘ FAILED  (with error in `description`)
```

The output MP4 lands at `backend/output/final-<timestamp>.mp4`.

## 🏗️ Project structure

```
viralContent/
├── backend/                               # NestJS (port 3001)
│   ├── src/
│   │   ├── app.module.ts · main.ts · health.controller.ts
│   │   ├── common/
│   │   │   ├── sheets/
│   │   │   │   ├── sheets.service.ts      # CRUD + 5-min TTL cache + typed errors
│   │   │   │   └── sheets.config.ts       # 10 sheet definitions
│   │   │   └── ai/
│   │   │       ├── gemini.service.ts      # Rate-limited (15rpm) + 429 backoff
│   │   │       ├── whisper.service.ts     # NOTE: misnomer — uses youtube-transcript
│   │   │       ├── vertex.service.ts      # Text-to-Speech, writes MP3
│   │   │       └── veo.service.ts         # Veo + LRO polling
│   │   └── modules/
│   │       ├── collector/                 # Phase 1 (URL dedupe)
│   │       ├── analysis/                  # Phase 2-3 (idempotent, Hook/Pattern dedupe)
│   │       ├── pattern/                   # Phase 4-5
│   │       ├── script/                    # Phase 6-7
│   │       ├── video/                     # Phase 8 + state machine
│   │       ├── rendering/                 # Phase 9-10 (FFmpeg)
│   │       ├── analytics/                 # Phase 11 (stub)
│   │       └── automation/                # Cron + global lock + clear-data
│   ├── Dockerfile + .dockerignore         # Multi-stage build with FFmpeg
│   ├── .env (gitignored) + .env.example
│   ├── google-credentials.json (gitignored)
│   └── package.json
│
├── frontend/                              # Next.js 14 (port 3002)
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx                   # Control Center (home)
│   │   │   ├── collect/page.tsx
│   │   │   ├── scripts/page.tsx
│   │   │   ├── layout.tsx
│   │   │   └── globals.css                # Editorial design system
│   │   ├── components/Nav.tsx
│   │   └── lib/api.ts
│   ├── Dockerfile (standalone Next output)
│   └── package.json
│
├── render.yaml                            # Render Blueprint (backend + frontend)
├── DEPLOY.md                              # Step-by-step Render deployment
├── .gitignore                             # Covers .env, credentials, output/, etc.
└── CLAUDE.md                              # This file
```

## 🗂️ Google Sheets tabs

| Sheet | Purpose |
|---|---|
| `Videos` | Collected videos with metadata + status (`COLLECTED` / `ANALYZED` / `FAILED`) |
| `Transcripts` | Real YouTube captions or Gemini paraphrase |
| `Frames` | Scene descriptions from Gemini |
| `ViralAnalysis` | Per-video virality analysis (hook type, emotion, structure, score) |
| `Hooks` | Deduped by `type`, rolling avg virality score, usage count |
| `Patterns` | Deduped by `(name, category)`, rolling avg score |
| `Trends` | Weekly trending topics |
| `GeneratedScripts` | AI-generated scripts with scenes |
| `GeneratedVideos` | Pipeline state machine (QUEUED → … → COMPLETED/FAILED) |
| `JobQueue` | Reserved; not actively used |

## 🔌 API surface

### Automation
- `GET  /api/automation/status`
- `POST /api/automation/enable` · `/disable`
- `POST /api/automation/run-pipeline?niche=&limit=`
- `POST /api/automation/collect-and-analyze`
- `POST /api/automation/analyze-all`
- `POST /api/automation/clear-data` — wipe rows from every sheet (headers kept)

### Collector
- `POST /api/collector/{youtube,instagram}/collect`
- `POST /api/collector/collect-all`
- `GET  /api/collector/videos` · `/stats`

### Analysis
- `POST /api/analysis/:id/{transcribe,analyze-frames,analyze-virality,process}`
- `GET  /api/analysis/:id/status`

### Patterns
- `GET  /api/patterns/hooks/top` · `/all` · `/by-category` · `/trends`
- `GET  /api/patterns/search?q=` · `/analytics` · `/summary?niche=`
- `POST /api/patterns/deduplicate`

### Scripts · Videos · Rendering
- `POST /api/scripts/generate` · `GET /api/scripts(/:id)`
- `POST /api/scripts/:id/veo-prompts`
- `POST /api/videos/generate` — async, starts the state machine
- `GET  /api/videos(/:id)` · `PATCH /api/videos/:id/status`
- `POST /api/rendering/narration` · `POST /api/rendering/:id/render` ⚠️ **dead code** — superseded by the in-`VideoService` pipeline; uses mock URLs and won't produce real output.

### Analytics
- `GET  /api/analytics/dashboard` · `/learning-insights`
- `GET  /api/analytics/video/:id/performance` · `/compare`
- `POST /api/analytics/video/:id/{feedback,simulate}`

## 🛠️ Tech stack

### Backend
- **NestJS** + TypeScript (strict)
- **@nestjs/schedule** — cron jobs
- **googleapis** — Google Sheets API as the database
- **@google-cloud/vertexai** — Gemini via Vertex AI (alternate provider path)
- **@google-cloud/text-to-speech** — narration MP3
- **@google-cloud/storage** — download Veo clips from `gs://` URIs
- **fluent-ffmpeg** — rendering
- **youtube-transcript** — real YouTube auto-captions
- **axios** — HTTP

### Frontend
- **Next.js 14** + React 18 + TypeScript
- **Tailwind** for utilities + CSS variables for the design system
- Editorial-utilitarian aesthetic (paper bg, ink text, single signal accent)

### Infrastructure
- Local dev: no Docker required.
- Production: Dockerfiles for both services, `render.yaml` Blueprint, secret-file mount for service account JSON. See [DEPLOY.md](DEPLOY.md).
- `/api/health` reports Sheets connection + spreadsheet URL.

## 📝 Environment variables

See `backend/.env.example` for the canonical list. Highlights:

```bash
# Server
NODE_ENV=development
PORT=3001
CORS_ORIGIN=                              # comma-sep list, prod frontend URL

# Sheets DB
GOOGLE_SHEETS_ID=
GOOGLE_SHEETS_CREDENTIALS_PATH=./google-credentials.json

# GCP (for TTS + Veo)
GOOGLE_CLOUD_PROJECT_ID=
GOOGLE_CLOUD_CREDENTIALS_PATH=./google-credentials.json

# Gemini (free)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash             # thinking model; service sets thinkingBudget:0

# Veo (paid; needs billing on GCP project)
VEO_MODEL=veo-3.0-generate-001
VEO_LOCATION=us-central1
VEO_ALLOW_MOCK=false                      # true = return placeholders on Veo failure

# Collectors
YOUTUBE_API_KEY=
INSTAGRAM_ACCESS_TOKEN=
```

## 🐛 Bugs fixed across sessions

Earlier sessions:
- **`gemini-2.5-flash` returning truncated JSON** — set `thinkingConfig: { thinkingBudget: 0 }`, robust JSON extraction.
- **Status updates blanking rows** — `SheetsService.updateRow` keyed off the lowercase sheet name; camelCase config keys missed. Now keyed off `cfg.name`.
- **Instagram outage took down YouTube** — `collectAll` switched from `Promise.all` to `Promise.allSettled`.

This session (commit `a4707f4`):
- **Quota cascade reported as "Video not found"** — `getSheetData` returned `[]` on failure, masking the cause. Now throws typed `SheetsReadError` / `SheetsQuotaError`. Serves stale cache on read failure when available.
- **Re-collected same videos every cycle** — collector now pre-loads existing URLs and dedupes.
- **`processVideo` non-idempotent** — each phase short-circuits when output already exists.
- **Hooks never updated their counts** — explicit `TODO` no-op. Now updates rolling avg + count.
- **Patterns appended duplicates** — `upsertPattern` matches on `(name, category)`.
- **Videos marked FAILED on quota errors** — classifies transient (429 / quota / network) vs permanent.
- **Gemini rate limiter tightened** — 15 rpm cap, 4.2 s spacing, queue-wide pause on 429, exponential backoff (30/60/120 s).
- **Global pipeline lock** — `withLock` / `tryWithLock` on every automation entry point.
- **Whisper "transcript" was Gemini paraphrasing the caption** — now pulls real YouTube auto-captions via `youtube-transcript`, falls back to paraphrase only when no caption track exists.
- **Auto script topics were hardcoded** — `deriveTopicsForNiches` now seeds topics from top-scoring discovered hooks + patterns.
- **Vertex TTS threw away the audio buffer** — now writes it to disk.
- **Veo never polled its long-running operation** — `pollOperation` corrected to use `:fetchPredictOperation`, `awaitOperation` blocks until done.
- **FFmpeg rendering was a `TODO` no-op** — now downloads clips (http(s) + `gs://`), normalizes, concats, muxes narration, burns captions.
- **`generateFromScript` left status='RENDERING' forever** — now drives a real state machine in a background promise.

## ⚠️ Honest limitations (tell collaborators)

1. **Veo costs are real and large** — that's why auto mode does NOT generate videos by default. Manual button only.
2. **Daily quota walls** — Gemini free tier is 250 RPD; YouTube Data API is 10k units/day. Auto mode at every-30-min collection uses ~14,400/day and will silently stop mid-day.
3. **Generated MP4s live on local disk** (`backend/output/`). On a container restart, they vanish. Persistence needs a GCS upload step (framework is there, not wired).
4. **TTS voice is generic `en-US-Neural2-A`** — robotic, no emotional matching.
5. **Captions are flat white-on-black drawtext** — no kinetic typography, no animation.
6. **No background music**, despite the `backgroundMusicPath` column in the schema.
7. **6 Veo clips per video don't visually carry over** — independent scene generations, so characters / lighting / props don't persist across clips. This is a Veo limitation, not a code bug.
8. **`WhisperService` is misnamed** — uses `youtube-transcript`, not OpenAI Whisper. Worth renaming.
9. **Performance tracking is a manual `POST` endpoint** — no real attribution from YouTube/Instagram performance APIs.
10. **Sheets as DB** — concurrent writes can race; reads have per-minute quotas; latency is 200–500 ms.
11. **Single-tenant** — no auth, no per-user rate limiting. Anyone with the URL burns your quota.
12. **`rendering.service.renderVideo` is dead code** — superseded by the `VideoService` background pipeline. The `POST /api/rendering/:id/render` endpoint still works but uses mock URLs.

## 💡 Notes for future sessions

- **Gemini is the only LLM provider**. `GrokService` was deleted in an earlier session.
- **Sheets reads go through a 5-min in-memory TTL cache** keyed on sheet name; writes invalidate the cache entry. If you see stale data, check that the writer is calling `appendRows` / `updateRow` / `deleteRow` / `clearSheet` (each invalidates) rather than mutating directly.
- **Control Center is the home page (`/`)** — no separate `/automation` or `/dashboard` routes.
- **Frontend design system** in `globals.css` — use `.card`, `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-accent`, `.field`, `.label`, `.eyebrow`, `.dot`, `.rise`, `.tnum`.
- **Builds are clean**: `cd backend && npm run build` and `cd frontend && npm run build`.
- **Video generation has never been verified live** — first real `POST /api/videos/generate` against billing-enabled GCP is also the first integration test. Likely failure modes: Veo model not allowlisted (switch to `veo-2.0-generate-001`), Veo response shape differs from what the polling code expects, FFmpeg drawtext escaping breaks on certain captions.

## 📜 Git history

Repo was re-initialized to drop a service account JSON that had been committed in an earlier commit. Single clean commit on `main`:

- `a4707f4` Initial commit: Viral Intelligence Platform
