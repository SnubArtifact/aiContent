# Viral Intelligence Platform

Discover viral patterns in short-form videos and automatically generate high-performing AI-generated content.

## Quick Start

### Prerequisites
- Node.js 18+
- Docker & Docker Compose

### Development Setup

```bash
# Install dependencies
cd backend && npm install
cd ../frontend && npm install

# Start services
docker-compose up -d

# Setup database
cd backend
npx prisma migrate dev
npx prisma generate

# Configure environment
cp .env.example .env
cd ../frontend
cp .env.example .env.local

# Start servers
# Terminal 1
cd backend && npm run start:dev

# Terminal 2
cd frontend && npm run dev
```

Visit `http://localhost:3000` to see the app.

## Database Setup

**Using Google Sheets (Free):**
1. Create a Google Sheets spreadsheet
2. Create Google Cloud service account and JSON key
3. Share spreadsheet with service account email
4. Set `GOOGLE_SHEETS_ID` and `GOOGLE_SHEETS_CREDENTIALS_PATH` in `.env`

The SheetsService automatically creates required sheets on startup.

## Project Structure

- **backend/** - NestJS backend with 7 modular services
- **frontend/** - Next.js 14 dashboard and UI
- **docker-compose.yml** - Redis setup (for BullMQ job queue)

## Features (MVP)

1. ✅ Modular backend architecture
2. ✅ Database schema with Prisma ORM
3. ✅ Job queue infrastructure (BullMQ)
4. ✅ RESTful API endpoints
5. ✅ Next.js frontend foundation
6. 🔄 Video collection pipeline (Phase 1)
7. 🔄 Transcription & analysis (Phase 2)
8. 🔄 Pattern extraction (Phase 3)
9. 🔄 Script generation (Phase 6)
10. 🔄 AI video generation (Phase 8)

## Documentation

See [CLAUDE.md](./CLAUDE.md) for detailed architecture and setup instructions.

## Tech Stack (Free & Open)

### Backend
- NestJS + TypeScript
- **Google Sheets API** (Free database)
- Redis + BullMQ (Job queues)
- **Grok** (xAI - Free AI model)
- Vertex AI Text-to-Speech (Free tier)
- Veo (for video generation)

### Frontend
- Next.js 14 + React 18
- Tailwind CSS + shadcn/ui
- Zustand for state management

## Contributing

Follow NestJS/TypeScript best practices. Run tests before committing.
