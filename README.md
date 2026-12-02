# AI Project Showcase

A zero-dependency web application for hosting project demo videos, displaying structured project information and descriptions, linking directly to each project's Hugging Face page underneath its video, and gating video uploads & project management behind Admin authentication.

## Features

- **Project Video Hosting**: Plays uploaded or locally placed `.mp4`, `.webm`, `.mov`, `.m4v`, and `.ogg` videos with HTTP Range (`206 Partial Content`) streaming support for smooth scrubbing.
- **Hugging Face Link Under Every Video**: Both the Spotlight view and every project card feature an **Open on Hugging Face** action directly beneath the video player (with `Space` / `Model` / `Dataset` badge and quick copy).
- **Project Info & Descriptions**: Displays multi-paragraph descriptions, key highlights, category/status badges, architecture/model, framework, license, metrics, and searchable tags.
- **Admin-Authenticated Video Uploads**:
  - Sign in as Admin (`POST /api/auth/login` with salted `scrypt` password hashing and `HttpOnly` HMAC-signed session cookies).
  - Upload video files directly from the browser (`uploads/videos/`) with real-time upload progress.
  - Or drop video files into `assets/videos/` manually and select them from the **Pick Local File** tab in the Admin modal, or paste an external video URL.

## GitHub Pages Deployment

The frontend entry point (`index.html`, `styles.css`, `app.js`), `data/projects.json`, and media assets (`uploads/videos/`, `assets/videos/`, `wallpaper.jpg`) live at the repository root with relative paths, so the repository can be deployed directly to **GitHub Pages**:

1. Push the repository to GitHub.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose `main` and `/ (root)`, and save.
4. On GitHub Pages (static mode), `app.js` automatically falls back to reading `./data/projects.json` and hides server-only Admin upload controls. To publish new videos/projects, manage them locally with `npm start` and commit & push `data/projects.json` and the video files.

## Quick Start (Local Admin & Upload Mode)

Requires Node.js 18+ (no `npm install` needed):

```bash
npm start
```

Then open: `http://localhost:80` (or set `PORT=3000 npm start` for `http://localhost:3000`).

### Optional Environment Variables

- `PORT` — Server port (default: `80`)
- `HOST` — Bind host (default: `0.0.0.0`)
- `MAX_VIDEO_MB` — Maximum uploaded video size in MB (default: `500`)
- `SESSION_SECRET` — Secret used to sign session cookies (auto-generated on first run if unset)

## Directory Structure

- `index.html`, `styles.css`, `app.js` — Static frontend at root (works directly on GitHub Pages and with `server.js`)
- `.nojekyll` — Disables Jekyll processing on GitHub Pages
- `data/projects.json` — Stored project entries and metadata
- `assets/videos/` — Optional folder where you can drop your own video files manually
- `uploads/videos/` — Destination for videos uploaded via the local Admin UI
- `wallpaper.jpg` — Background wallpaper image
- `server.js` — Optional zero-dependency Node.js server for local Admin auth, video uploads, and HTTP Range streaming
