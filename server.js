const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 80;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_VIDEO_MB = Number(process.env.MAX_VIDEO_MB) || 500;
const MAX_VIDEO_BYTES = MAX_VIDEO_MB * 1024 * 1024;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const PROJECTS_FILE = path.join(DATA_DIR, "projects.json");
const ADMIN_FILE = path.join(DATA_DIR, "admin.json");
const ASSETS_VIDEOS_DIR = path.join(ROOT_DIR, "assets", "videos");
const UPLOADS_VIDEOS_DIR = path.join(ROOT_DIR, "uploads", "videos");
const STATIC_ROOT_FILES = new Set(["/index.html", "/styles.css", "/app.js", "/wallpaper.jpg"]);

const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v", ".ogg"]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogg": "video/ogg",
};

const loginAttempts = new Map();

function ensureDirectories() {
  for (const dir of [DATA_DIR, ASSETS_VIDEOS_DIR, UPLOADS_VIDEOS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(PROJECTS_FILE)) {
    fs.writeFileSync(PROJECTS_FILE, "[]\n", "utf8");
  }
}

function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHashHex) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expectedHashHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function ensureAdminConfig() {
  if (fs.existsSync(ADMIN_FILE)) {
    return JSON.parse(fs.readFileSync(ADMIN_FILE, "utf8"));
  }
  const username = (process.env.ADMIN_USERNAME || "admin").trim();
  const initialPassword = process.env.ADMIN_PASSWORD || "admin123";
  const { salt, hash } = hashPassword(initialPassword);
  const config = {
    username,
    salt,
    passwordHash: hash,
    sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    usingDefaultPassword: !process.env.ADMIN_PASSWORD,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(ADMIN_FILE, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
  return config;
}

function readAdminConfig() {
  return JSON.parse(fs.readFileSync(ADMIN_FILE, "utf8"));
}

function writeAdminConfig(config) {
  fs.writeFileSync(ADMIN_FILE, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
}

function signToken(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function getAuthenticatedAdmin(req) {
  const config = readAdminConfig();
  const cookies = parseCookies(req);
  const payload = verifyToken(cookies.showcase_session, config.sessionSecret);
  if (!payload || payload.username !== config.username) return null;
  return {
    username: config.username,
    usingDefaultPassword: Boolean(config.usingDefaultPassword),
  };
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function requireAdmin(req, res) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    sendJson(res, 401, { error: "Admin authentication required." });
    return null;
  }
  return admin;
}

function readJsonBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function readProjects() {
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeProjects(projects) {
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2) + "\n", "utf8");
}

function isSafeUrl(value, { allowEmpty = true, allowRelative = true } = {}) {
  if (!value) return allowEmpty;
  const trimmed = String(value).trim();
  if (!trimmed) return allowEmpty;
  if (trimmed.startsWith("//")) return false;
  if (allowRelative && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return !/(^|[\\/])\.\.([\\/]|$)/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function sanitizeProjectInput(body, existing = null) {
  const title = String(body.title || "").trim();
  const tagline = String(body.tagline || "").trim();
  const description = String(body.description || "").trim();
  const videoUrl = String(body.videoUrl || "").trim();
  const huggingfaceUrl = String(body.huggingfaceUrl || "").trim();
  const huggingfaceTypeRaw = String(body.huggingfaceType || "Space").trim();
  const huggingfaceType = ["Space", "Model", "Dataset"].includes(huggingfaceTypeRaw)
    ? huggingfaceTypeRaw
    : "Space";

  if (!title) throw new Error("Project title is required.");
  if (!description) throw new Error("Project description is required.");
  if (!isSafeUrl(videoUrl, { allowEmpty: true, allowRelative: true })) {
    throw new Error("Invalid video URL or path.");
  }
  if (!isSafeUrl(huggingfaceUrl, { allowEmpty: true, allowRelative: false })) {
    throw new Error("Hugging Face link must be a valid http(s) URL.");
  }

  const rawInfo = body.info && typeof body.info === "object" ? body.info : {};
  const info = {
    category: String(rawInfo.category || "Other").trim() || "Other",
    architecture: String(rawInfo.architecture || "").trim(),
    framework: String(rawInfo.framework || "").trim(),
    license: String(rawInfo.license || "").trim(),
    metrics: String(rawInfo.metrics || "").trim(),
    status: String(rawInfo.status || "Live").trim() || "Live",
    updated: String(rawInfo.updated || new Date().toISOString().slice(0, 10)).trim(),
  };

  const tags = Array.isArray(body.tags)
    ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
    : [];
  const highlights = Array.isArray(body.highlights)
    ? body.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 10)
    : [];

  return {
    id: existing ? existing.id : `${slugify(title)}-${crypto.randomBytes(3).toString("hex")}`,
    title,
    tagline,
    description,
    videoUrl,
    huggingfaceUrl,
    huggingfaceType,
    info,
    tags,
    highlights,
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function slugify(str) {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "project"
  );
}

function listVideoFiles(dir, urlPrefix) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => ALLOWED_VIDEO_EXTS.has(path.extname(name).toLowerCase()))
    .map((name) => {
      const stat = fs.statSync(path.join(dir, name));
      return {
        name,
        url: `${urlPrefix}/${encodeURIComponent(name)}`,
        sizeBytes: stat.size,
        source: urlPrefix.includes("uploads") ? "uploaded" : "assets",
        modifiedAt: stat.mtime.toISOString(),
      };
    });
}

function serveFileWithRange(req, res, filePath, isVideo = false) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const total = stat.size;
    const range = req.headers.range;

    if (isVideo && range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }

      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": contentType,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      "Content-Length": total,
      "Content-Type": contentType,
      ...(isVideo ? { "Accept-Ranges": "bytes" } : {}),
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function safeResolve(baseDir, requestSubpath) {
  const decoded = decodeURIComponent(requestSubpath);
  const resolved = path.resolve(baseDir, "." + (decoded.startsWith("/") ? decoded : "/" + decoded));
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function handleVideoUpload(req, res) {
  if (!requireAdmin(req, res)) return;

  const rawName = req.headers["x-file-name"];
  if (!rawName || typeof rawName !== "string") {
    sendJson(res, 400, { error: "Missing x-file-name header." });
    return;
  }

  let originalName;
  try {
    originalName = path.basename(decodeURIComponent(rawName));
  } catch {
    originalName = path.basename(rawName);
  }
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_VIDEO_EXTS.has(ext)) {
    sendJson(res, 400, {
      error: `Unsupported video format (${ext || "unknown"}). Allowed: ${Array.from(ALLOWED_VIDEO_EXTS).join(", ")}`,
    });
    return;
  }

  const contentLength = Number(req.headers["content-length"] || 0);
  if (contentLength > MAX_VIDEO_BYTES) {
    sendJson(res, 413, { error: `Video exceeds ${MAX_VIDEO_MB} MB upload limit.` });
    return;
  }

  const safeBase = slugify(path.basename(originalName, ext));
  const finalName = `${Date.now()}-${safeBase}${ext}`;
  const tempPath = path.join(UPLOADS_VIDEOS_DIR, `.tmp-${crypto.randomBytes(6).toString("hex")}${ext}`);
  const finalPath = path.join(UPLOADS_VIDEOS_DIR, finalName);

  const out = fs.createWriteStream(tempPath);
  let received = 0;
  let aborted = false;

  const cleanupTemp = () => {
    fs.unlink(tempPath, () => {});
  };

  req.on("data", (chunk) => {
    if (aborted) return;
    received += chunk.length;
    if (received > MAX_VIDEO_BYTES) {
      aborted = true;
      out.destroy();
      cleanupTemp();
      sendJson(res, 413, { error: `Video exceeds ${MAX_VIDEO_MB} MB upload limit.` });
      req.destroy();
    }
  });

  req.on("aborted", () => {
    aborted = true;
    out.destroy();
    cleanupTemp();
  });

  out.on("error", () => {
    if (aborted) return;
    aborted = true;
    cleanupTemp();
    sendJson(res, 500, { error: "Failed to save uploaded video." });
  });

  req.pipe(out);

  out.on("finish", () => {
    if (aborted) return;
    if (received === 0) {
      cleanupTemp();
      sendJson(res, 400, { error: "Uploaded file is empty." });
      return;
    }
    fs.rename(tempPath, finalPath, (err) => {
      if (err) {
        cleanupTemp();
        sendJson(res, 500, { error: "Failed to finalize video file." });
        return;
      }
      sendJson(res, 201, {
        fileName: finalName,
        videoUrl: `uploads/videos/${encodeURIComponent(finalName)}`,
        sizeBytes: received,
      });
    });
  });
}

function isLoginRateLimited(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return entry.count >= 8;
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/api/auth/me") {
    const admin = getAuthenticatedAdmin(req);
    sendJson(res, 200, { authenticated: Boolean(admin), admin });
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const ip = req.socket.remoteAddress || "unknown";
    if (isLoginRateLimited(ip)) {
      sendJson(res, 429, { error: "Too many failed login attempts. Try again in a few minutes." });
      return;
    }
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const config = readAdminConfig();

      const validUser = username === config.username;
      const validPass = verifyPassword(password, config.salt, config.passwordHash);
      if (!validUser || !validPass) {
        recordFailedLogin(ip);
        sendJson(res, 401, { error: "Invalid admin username or password." });
        return;
      }

      loginAttempts.delete(ip);
      const token = signToken(
        { username: config.username, exp: Date.now() + SESSION_TTL_MS },
        config.sessionSecret
      );
      sendJson(
        res,
        200,
        {
          authenticated: true,
          admin: {
            username: config.username,
            usingDefaultPassword: Boolean(config.usingDefaultPassword),
          },
        },
        {
          "Set-Cookie": `showcase_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(
            SESSION_TTL_MS / 1000
          )}`,
        }
      );
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    sendJson(
      res,
      200,
      { authenticated: false },
      { "Set-Cookie": "showcase_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0" }
    );
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/change-password") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      if (newPassword.length < 6) {
        sendJson(res, 400, { error: "New password must be at least 6 characters." });
        return;
      }
      const config = readAdminConfig();
      if (!verifyPassword(currentPassword, config.salt, config.passwordHash)) {
        sendJson(res, 401, { error: "Current password is incorrect." });
        return;
      }
      const { salt, hash } = hashPassword(newPassword);
      config.salt = salt;
      config.passwordHash = hash;
      config.usingDefaultPassword = false;
      config.updatedAt = new Date().toISOString();
      writeAdminConfig(config);
      sendJson(res, 200, { ok: true, usingDefaultPassword: false });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === "GET" && pathname === "/api/projects") {
    sendJson(res, 200, { projects: readProjects() });
    return;
  }

  if (req.method === "POST" && pathname === "/api/projects") {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await readJsonBody(req);
      const project = sanitizeProjectInput(body);
      const projects = readProjects();
      projects.unshift(project);
      writeProjects(projects);
      sendJson(res, 201, { project });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === "PUT" && pathname.startsWith("/api/projects/")) {
    if (!requireAdmin(req, res)) return;
    const id = decodeURIComponent(pathname.slice("/api/projects/".length));
    try {
      const body = await readJsonBody(req);
      const projects = readProjects();
      const idx = projects.findIndex((p) => p.id === id);
      if (idx === -1) {
        sendJson(res, 404, { error: "Project not found." });
        return;
      }
      const updated = sanitizeProjectInput(body, projects[idx]);
      projects[idx] = updated;
      writeProjects(projects);
      sendJson(res, 200, { project: updated });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/projects/")) {
    if (!requireAdmin(req, res)) return;
    const id = decodeURIComponent(pathname.slice("/api/projects/".length));
    const projects = readProjects();
    const target = projects.find((p) => p.id === id);
    if (!target) {
      sendJson(res, 404, { error: "Project not found." });
      return;
    }
    const remaining = projects.filter((p) => p.id !== id);
    writeProjects(remaining);

    // Clean up uploaded video file if no other project references it
    const normalizedVideo = String(target.videoUrl || "").replace(/^\/+/, "");
    if (normalizedVideo.startsWith("uploads/videos/")) {
      const stillReferenced = remaining.some(
        (p) => String(p.videoUrl || "").replace(/^\/+/, "") === normalizedVideo
      );
      if (!stillReferenced) {
        const rel = normalizedVideo.slice("uploads/videos/".length);
        const filePath = safeResolve(UPLOADS_VIDEOS_DIR, rel);
        if (filePath) fs.unlink(filePath, () => {});
      }
    }

    sendJson(res, 200, { deletedId: id });
    return;
  }

  if (req.method === "POST" && pathname === "/api/videos") {
    handleVideoUpload(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/local-videos") {
    if (!requireAdmin(req, res)) return;
    const assets = listVideoFiles(ASSETS_VIDEOS_DIR, "assets/videos");
    const uploads = listVideoFiles(UPLOADS_VIDEOS_DIR, "uploads/videos");
    sendJson(res, 200, { videos: [...uploads, ...assets] });
    return;
  }

  sendJson(res, 404, { error: "API route not found." });
}

ensureDirectories();
const initialAdmin = ensureAdminConfig();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname.startsWith("/api/")) {
    handleApi(req, res, pathname);
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  if (pathname.startsWith("/uploads/videos/")) {
    const filePath = safeResolve(UPLOADS_VIDEOS_DIR, pathname.slice("/uploads/videos/".length));
    if (!filePath) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    serveFileWithRange(req, res, filePath, true);
    return;
  }

  if (pathname.startsWith("/assets/videos/")) {
    const filePath = safeResolve(ASSETS_VIDEOS_DIR, pathname.slice("/assets/videos/".length));
    if (!filePath) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    serveFileWithRange(req, res, filePath, true);
    return;
  }

  if (pathname === "/data/projects.json") {
    serveFileWithRange(req, res, PROJECTS_FILE, false);
    return;
  }

  const staticSubpath = pathname === "/" ? "/index.html" : pathname;
  if (STATIC_ROOT_FILES.has(staticSubpath)) {
    const staticPath = safeResolve(ROOT_DIR, staticSubpath);
    if (!staticPath) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    serveFileWithRange(req, res, staticPath, false);
    return;
  }

  serveFileWithRange(req, res, path.join(ROOT_DIR, "index.html"), false);
});

server.listen(PORT, HOST, () => {
  console.log(`Project Showcase running at http://localhost:${PORT}`);
  if (initialAdmin.usingDefaultPassword) {
    console.log(
      `[Admin Auth] Initialized default admin user "${initialAdmin.username}" with default password "admin123". Please change it after logging in or set ADMIN_PASSWORD env var.`
    );
  }
});
