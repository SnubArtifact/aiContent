# Viral Intelligence Platform

**Status:** ✅ All 11 phases implemented · pipeline verified end-to-end · runs free on Google Gemini.

## ⚡ Quick start

```bash
# Terminal 1 — backend (port 3001)
cd backend
npm run start:dev

# Terminal 2 — frontend (port 3002)
cd frontend
npm run dev
```

Open **http://localhost:3002** (the Control Center is the home page).

## 🔑 One-time setup

### 1. Gemini API key (free)
- Get one at https://aistudio.google.com/apikey
- Put it in `backend/.env`:
  ```
  GEMINI_API_KEY=AIza...
  GEMINI_MODEL=gemini-2.5-flash
  ```
- Free tier ceiling is ~20 req/min. The backend self-throttles to stay under it (see `GeminiService`).

### 2. Google Sheets (already wired)
- Service account: `tanmay@aicontent-497820.iam.gserviceaccount.com`
- `GOOGLE_SHEETS_ID` is in `.env`
- The Sheet has already been shared with the service account
- On startup the backend creates any missing tabs from `sheets.config.ts`

### 3. Optional — real video collection
- `YOUTUBE_API_KEY` — already set in `.env`
- `INSTAGRAM_ACCESS_TOKEN` — optional; without it, Instagram is skipped gracefully (YouTube still runs)

## 📊 What it does

1. Discovers viral short-form video from Instagram + YouTube
2. Analyzes *why* it went viral with Gemini
3. Extracts hooks, emotional triggers, story structures, retention patterns, CTAs
4. Auto-generates new scripts grounded in those learned patterns
5. Converts scripts to Veo prompts, produces clips, generates narration, renders 9:16 video
6. Tracks performance and feeds it back into the pattern scores

## 🤖 Automation

Everything lives on the Control Center home page (`/`):

- **Enable auto mode** — schedules below run unattended
- **Run full pipeline** — one-click collect → analyze → script → video
- **Analyze all** — process every video stuck at `COLLECTED`
- **Clear data** — wipe all rows from every sheet (headers preserved)

### Cron schedule (when auto mode is on)
- 📥 **every 30 min** — collect 5 videos × 3 niches (fitness / business / lifestyle)
- 🔬 **every 2 min** — analyze every video stuck at `COLLECTED`
- 📝 **every hour** — generate 3 new scripts (one per niche)

## ✅ Phases implemented

| Phase | What | Where |
|---|---|---|
| 1 | YouTube + Instagram collection | `modules/collector/` (`YouTubeCollector`, `InstagramCollector`) |
| 2 | Transcript + scene breakdown (Gemini) | `modules/analysis/` + `common/ai/whisper.service.ts` |
| 3 | Virality analysis → `Hooks`, `Patterns`, `ViralAnalysis` | `analysis.service.ts` |
| 4 | Pattern database, semantic search, dedupe, analytics | `modules/pattern/` |
| 5 | Trend summaries (AI-powered, per-niche) | `pattern.service.generateTrendSummary` |
| 6 | Structured script generation | `modules/script/script.service.ts` |
| 7 | Scene → Veo-prompt director | `script.service.generateVeoPrompts` |
| 8 | Veo clip generation (Vertex AI) | `common/ai/veo.service.ts` |
| 9 | Vertex AI Text-to-Speech narration | `common/ai/vertex.service.ts` |
| 10 | FFmpeg rendering pipeline (9:16) | `modules/rendering/ffmpeg.service.ts` |
| 11 | Performance tracking + learning loop | `modules/analytics/analytics.service.ts` |

## 🏗️ Project structure

```
viralContent/
├── backend/                              # NestJS (port 3001)
│   ├── src/
│   │   ├── app.module.ts
│   │   ├── main.ts
│   │   ├── health.controller.ts
│   │   ├── common/
│   │   │   ├── sheets/
│   │   │   │   ├── sheets.service.ts    # Google Sheets CRUD
│   │   │   │   └── sheets.config.ts     # 10 sheet definitions
│   │   │   └── ai/
│   │   │       ├── gemini.service.ts    # All LLM calls — rate-limited
│   │   │       ├── whisper.service.ts   # Caption → transcript via Gemini
│   │   │       ├── vertex.service.ts    # Text-to-Speech
│   │   │       └── veo.service.ts       # Veo video generation
│   │   └── modules/
│   │       ├── collector/                # Phase 1
│   │       ├── analysis/                 # Phase 2 + 3
│   │       ├── pattern/                  # Phase 4 + 5
│   │       ├── script/                   # Phase 6 + 7
│   │       ├── video/                    # Phase 8
│   │       ├── rendering/                # Phase 9 + 10
│   │       ├── analytics/                # Phase 11
│   │       └── automation/               # Orchestration + cron + clear-data
│   ├── google-credentials.json
│   ├── .env
│   └── package.json
│
├── frontend/                             # Next.js 14 (port 3002)
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx                  # Control Center (home)
│   │   │   ├── collect/page.tsx
│   │   │   ├── scripts/page.tsx
│   │   │   ├── videos/page.tsx
│   │   │   ├── layout.tsx
│   │   │   └── globals.css               # Design system
│   │   ├── components/Nav.tsx
│   │   └── lib/api.ts
│   └── package.json
│
└── CLAUDE.md
```

The duplicate `/automation` and `/dashboard` pages were folded into the home Control Center.

## 🗂️ Google Sheets tabs

| Sheet | Purpose |
|---|---|
| `Videos` | Collected videos with metadata + status |
| `Transcripts` | Audio transcripts with timestamps |
| `Frames` | Scene descriptions + visual analysis |
| `ViralAnalysis` | Virality patterns + scores |
| `Hooks` | Hook types discovered from analysis |
| `Patterns` | Retention / story patterns by category |
| `Trends` | Weekly trending topics |
| `GeneratedScripts` | AI-generated scripts with scenes |
| `GeneratedVideos` | Generated videos + performance |
| `JobQueue` | Background job tracking |

## 🔌 API surface (60+)

### Automation
- `GET  /api/automation/status`
- `POST /api/automation/enable` · `/disable`
- `POST /api/automation/run-pipeline?niche=&limit=`
- `POST /api/automation/collect-and-analyze`
- `POST /api/automation/analyze-all`
- `POST /api/automation/clear-data` — wipe all sheet rows (headers kept)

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
- `POST /api/videos/generate` · `GET /api/videos(/:id)` · `PATCH /api/videos/:id/status`
- `POST /api/rendering/narration` · `POST /api/rendering/:id/render`

### Analytics & learning loop
- `GET  /api/analytics/dashboard` · `/learning-insights`
- `GET  /api/analytics/video/:id/performance` · `/compare`
- `POST /api/analytics/video/:id/{feedback,simulate}`

## 🛠️ Tech stack

### Backend
- **NestJS** + TypeScript (strict)
- **@nestjs/schedule** — cron jobs
- **googleapis** — Google Sheets API as the database
- **@google-cloud/vertexai** — Gemini via Vertex AI (alternate path)
- **@google-cloud/text-to-speech** — narration
- **fluent-ffmpeg** — rendering
- **axios** — HTTP

### Frontend
- **Next.js 14** + React 18 + TypeScript
- **Tailwind** for utility classes; **CSS variables** for the design system
- **Fraunces** (display serif) + **Hanken Grotesk** (body) + **JetBrains Mono** (metrics)
- Minimal editorial-utilitarian aesthetic — paper bg, ink text, single signal accent

### Infrastructure
- No Docker required for dev
- Auto-initializes the 10 sheet tabs on startup
- `/api/health` reports Sheets connection + spreadsheet URL

## 📝 Environment variables

```bash
# AI (free)
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-2.5-flash             # 2.5 is a thinking model — service sets thinkingBudget:0

# Alternate AI path
GOOGLE_CLOUD_PROJECT_ID=aicontent-497820
GOOGLE_CLOUD_CREDENTIALS_PATH=./google-credentials.json

# Database (Google Sheets)
GOOGLE_SHEETS_ID=...
GOOGLE_SHEETS_CREDENTIALS_PATH=./google-credentials.json

# Optional collectors
YOUTUBE_API_KEY=AIza...
INSTAGRAM_ACCESS_TOKEN=

# Server
PORT=3001
NODE_ENV=development
```

## 🐛 Common issues & how they were fixed

### `gemini-2.5-flash` returning truncated JSON
**Cause:** 2.5 is a *thinking* model — reasoning tokens consumed the `maxOutputTokens` budget before the JSON was complete.
**Fix:** `GeminiService` sets `thinkingConfig: { thinkingBudget: 0 }` and raises the budget to 8192. Robust JSON extraction strips any leading prose/markdown.

### `429 Quota exceeded` cascade → "<id> not found"
**Cause:** Free tier is ~20 req/min for `gemini-2.5-flash`. A 3-video pipeline run fires ~11 calls, so back-to-back runs blew the quota and the resulting errors surfaced upstream as "Video/Script not found".
**Fix:** All Gemini traffic funnels through a serializing chain with per-call throttle (≥3.2s spacing, hard 18-calls-per-60s ceiling) and a one-shot 429 retry honoring Google's `retryDelay`.

### Status updates silently blanking rows
**Cause:** `SheetsService.updateRow` looked up headers via `SHEETS_CONFIG[sheetName.toLowerCase()]`, but the config keys are camelCase (`viralAnalysis`, `generatedScripts`, `generatedVideos`, `jobQueue`). Misses returned `[]` headers → an empty values array → row was wiped.
**Fix:** Look up by the sheet's `.name` field; throw on unknown sheet.

### Instagram missing token took down YouTube too
**Cause:** `collectAll` used `Promise.all`, so one rejected platform discarded the other's results.
**Fix:** `Promise.allSettled` — platforms succeed/fail independently.

### "Failed to fetch" on frontend
Backend isn't running or crashed. Check the backend terminal; restart it.

## 📜 Git history (recent)

1. Initial NestJS + Next.js scaffold
2. Free-services refactor (PostgreSQL → Sheets, OpenAI → Grok)
3. TypeScript fixes
4. Frontend UI + API integration
5. All phases 4–11 + automation
6. Switched from Grok to Gemini (Grok required paid credits)
7. Fixed pipeline: `Promise.allSettled`, Gemini 2.5 thinking budget, clear-data endpoint
8. Removed dead code: `GrokService` wrapper, unused GCS/vision/class-validator deps, docker-compose
9. **Frontend redesign** — minimal Control Center, shared `Nav`, deleted `/automation` + `/dashboard` routes
10. **Sheet data wipe + Gemini rate limiting** — camelCase `updateRow` bug; serializing throttle + 429 retry

## 💡 Notes for future sessions

- **Gemini is the only AI provider** now — `GrokService` was deleted; everything calls `GeminiService` directly.
- **Sheet writes are serialized** for `GeminiService`, not for Sheets. If you ever see "not found" again, the first place to look is whether something is reading mid-mutation, or whether `updateRow` is being asked to update a sheet that doesn't exist in `SHEETS_CONFIG`.
- The **Control Center is the home page** (`/`) — no separate `/automation` or `/dashboard` routes.
- The frontend uses an **editorial-utilitarian** design system in `globals.css`. Use `.card`, `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-accent`, `.field`, `.label`, `.eyebrow`, `.dot`, `.rise`, `.tnum`.
- Auto-analyze runs every 2 min when auto mode is on; manual pipeline shares the same `analysis.processVideo` codepath.
- **Failed videos** are marked `status=FAILED` so the cron doesn't retry them forever.
- Builds are clean: `cd backend && npm run build` and `cd frontend && npm run build`.

## 🚀 Ready to use

With `GEMINI_API_KEY` set, the entire 11-phase pipeline works:
**Collect → Transcribe → Analyze → Extract patterns → Generate scripts → Create videos → Render → Track performance → Learn.**

The Control Center has everything: enable auto mode, run the pipeline, analyze leftovers, wipe data, view the console, watch for errors. All data lives in Google Sheets in real time.
