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

## Quick Start

Requires Node.js 18+ (no `npm install` needed):

```bash
npm start
```

Then open: `http://localhost:3000`

### Default Admin Credentials

On first run, `data/admin.json` is initialized with:
- **Username**: `admin` (override with `ADMIN_USERNAME`)
- **Password**: `admin123` (override with `ADMIN_PASSWORD`)

You can change the password immediately after logging in using the **Password** button in the top bar, or start with custom credentials:

```bash
ADMIN_USERNAME=myadmin ADMIN_PASSWORD=strongpassword npm start
```

### Optional Environment Variables

- `PORT` — Server port (default: `3000`)
- `HOST` — Bind host (default: `0.0.0.0`)
- `MAX_VIDEO_MB` — Maximum uploaded video size in MB (default: `500`)
- `SESSION_SECRET` — Secret used to sign session cookies (auto-generated on first run if unset)

## Directory Structure

- `server.js` — Zero-dependency HTTP server, Admin auth, video upload streaming, and Range video delivery
- `public/` — Frontend (`index.html`, `styles.css`, `app.js`)
- `data/projects.json` — Stored project entries and metadata
- `assets/videos/` — Optional folder where you can drop your own video files manually
- `uploads/videos/` — Destination for videos uploaded via the Admin UI
