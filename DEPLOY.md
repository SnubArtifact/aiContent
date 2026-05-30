# Deploying to Render

Step-by-step. Each step takes ~2 minutes; total ~20 minutes the first time.

---

## 0. Prerequisites (do these first)

### Rotate your Google service account key — critical
Your old key was committed to local git history. Treat it as compromised:

1. Go to https://console.cloud.google.com/iam-admin/serviceaccounts
2. Click `tanmay@aicontent-497820.iam.gserviceaccount.com`
3. **Keys** tab → delete the existing key.
4. **Add Key → Create new key → JSON** → save it locally (you'll paste it into Render in step 4).

### Enable Veo (since you said you're adding billing)
1. https://console.cloud.google.com/billing — make sure project `aicontent-497820` has a billing account attached.
2. https://console.cloud.google.com/apis/library/aiplatform.googleapis.com — enable Vertex AI API.
3. Veo 3 is enabled by default for billing-enabled projects in `us-central1`. No allowlist request needed.

---

## 1. Push to GitHub

```bash
# Make sure secrets aren't staged (they shouldn't be — we just untracked them)
git status

# If you see google-credentials.json staged for deletion, that's correct — commit it
git add .gitignore .dockerignore backend/Dockerfile backend/.dockerignore \
        frontend/Dockerfile frontend/.dockerignore frontend/next.config.js \
        render.yaml DEPLOY.md
git add backend/src
git commit -m "Add Docker + Render deployment configs"

# Create an empty repo at https://github.com/new (private if you want)
git remote add origin https://github.com/<you>/<repo>.git
git branch -M main
git push -u origin main
```

> ⚠️ Your local `.git` history still contains the OLD service account key (in
> commit `5bc31cb`). Since you rotated the key in step 0, that old key is now
> useless — but it'll still be visible in your repo's history. If you'd
> rather have a clean history with no trace of it, ask Claude to nuke `.git`
> and re-init with a single clean commit before pushing.

---

## 2. Create the Render Blueprint

1. Go to https://dashboard.render.com/blueprints → **New Blueprint Instance**.
2. Connect your GitHub account, pick the repo you just pushed.
3. Render reads `render.yaml` and shows two services: `viral-backend` + `viral-frontend`.
4. Click **Apply**. Both services start building (the backend takes ~5 min the first time because of FFmpeg).

---

## 3. Paste the secrets

Once Render finishes the first deploy, both services will be **failing health checks** — that's expected, the env vars aren't set yet.

In the Render dashboard, open `viral-backend` → **Environment** → set:

| Key | Value |
|---|---|
| `GEMINI_API_KEY` | from https://aistudio.google.com/apikey |
| `GOOGLE_SHEETS_ID` | from your spreadsheet URL — the long string between `/d/` and `/edit` |
| `GOOGLE_CLOUD_PROJECT_ID` | `aicontent-497820` |
| `YOUTUBE_API_KEY` | (optional, for real collection) |
| `INSTAGRAM_ACCESS_TOKEN` | (optional, leave blank) |
| `CORS_ORIGIN` | _leave blank for now — we'll fill it in step 5_ |

---

## 4. Upload the service account key as a Secret File

Still on `viral-backend` → **Environment** → scroll to **Secret Files** → **Add Secret File**:

- **Filename:** `google-credentials.json`
- **Contents:** paste the entire JSON from the key you generated in step 0.

Render mounts it at `/etc/secrets/google-credentials.json` — which is exactly where the Dockerfile points `GOOGLE_SHEETS_CREDENTIALS_PATH` and `GOOGLE_CLOUD_CREDENTIALS_PATH`.

Hit **Save** — backend redeploys. Watch the logs; you should see:

```
✅ Connected to: "<your sheet name>"
✅ Google Sheets initialization complete
🚀 Backend listening on 0.0.0.0:3001
```

If you don't, the most likely cause is the service account email isn't shared on the spreadsheet — go re-share it.

---

## 5. Wire the frontend to the backend

The backend now has a public URL like `https://viral-backend-abcd.onrender.com`. Copy it.

1. Open `viral-frontend` → **Environment** → **Build & Deploy** → find `NEXT_PUBLIC_API_URL`.
2. Set it to: `https://viral-backend-abcd.onrender.com/api` (note the `/api` suffix).
3. Hit **Manual Deploy → Clear build cache & deploy** (the URL is baked into the JS bundle at build time, so a rebuild is required).

While it rebuilds, go back to `viral-backend` → **Environment** → set:

| Key | Value |
|---|---|
| `CORS_ORIGIN` | `https://viral-frontend-abcd.onrender.com` |

(That's the frontend's public URL — copy it from the frontend service page.)

Save → backend redeploys.

---

## 6. Open the app

Visit your `viral-frontend-*.onrender.com` URL. The Control Center should load.

If you see `Failed to fetch` in the browser console:
- `CORS_ORIGIN` doesn't match the actual frontend origin exactly (check for trailing slash, http vs https).
- `NEXT_PUBLIC_API_URL` wasn't rebuilt — clear build cache and redeploy frontend.

---

## Free tier caveats

- Render's `starter` plan spins down services after 15 min of no traffic. First request after idle takes ~30 s to wake up. That's fine for a private demo.
- If you want it always-on, bump both services to `standard` ($7/mo each).
- Generated videos written to the local filesystem won't persist across restarts. If you need persistent rendered output, add a Render Disk to the backend (~$1/mo for 1 GB) or upload to Google Cloud Storage from the rendering service.

---

## Costs to expect

- **Render:** $0/mo on the starter plan (with cold starts).
- **Gemini:** $0 if you stay under free tier (15 rpm, 250 rpd for `gemini-2.5-flash`). The rate limiter in `GeminiService` keeps you under this.
- **Veo 3:** ~$0.50–$0.75 per second of generated video. A 30s video at 6 clips ≈ $15–$22. **This is the big cost — don't enable auto mode in production unless you mean it.**
- **Vertex TTS:** essentially free at this volume.
- **Google Sheets:** free.
