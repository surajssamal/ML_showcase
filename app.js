const state = {
  projects: [],
  selectedCategory: "All",
  searchQuery: "",
  admin: null,
  staticMode: false,
  currentVideoUrl: "",
  activeVideoTab: "upload",
  pendingAdminAction: null,
  uploadingVideo: false,
};

const el = {
  searchInput: document.getElementById("searchInput"),
  adminControls: document.getElementById("adminControls"),
  defaultPasswordBanner: document.getElementById("defaultPasswordBanner"),
  bannerChangePassBtn: document.getElementById("bannerChangePassBtn"),
  categoryFilters: document.getElementById("categoryFilters"),
  projectCount: document.getElementById("projectCount"),
  projectGrid: document.getElementById("projectGrid"),
  emptyState: document.getElementById("emptyState"),
  emptyStateMessage: document.getElementById("emptyStateMessage"),
  emptyActionBtn: document.getElementById("emptyActionBtn"),
  detailModal: document.getElementById("detailModal"),
  detailModalTitle: document.getElementById("detailModalTitle"),
  detailModalBody: document.getElementById("detailModalBody"),
  loginModal: document.getElementById("loginModal"),
  loginForm: document.getElementById("loginForm"),
  loginUsername: document.getElementById("loginUsername"),
  loginPassword: document.getElementById("loginPassword"),
  loginError: document.getElementById("loginError"),
  passwordModal: document.getElementById("passwordModal"),
  passwordForm: document.getElementById("passwordForm"),
  currentPasswordInput: document.getElementById("currentPasswordInput"),
  newPasswordInput: document.getElementById("newPasswordInput"),
  confirmPasswordInput: document.getElementById("confirmPasswordInput"),
  passwordError: document.getElementById("passwordError"),
  projectModal: document.getElementById("projectModal"),
  projectModalTitle: document.getElementById("projectModalTitle"),
  projectForm: document.getElementById("projectForm"),
  projectIdInput: document.getElementById("projectIdInput"),
  videoTabUpload: document.getElementById("videoTabUpload"),
  videoTabLocal: document.getElementById("videoTabLocal"),
  videoTabUrl: document.getElementById("videoTabUrl"),
  dropZone: document.getElementById("dropZone"),
  videoFileInput: document.getElementById("videoFileInput"),
  uploadProgressWrap: document.getElementById("uploadProgressWrap"),
  uploadFileName: document.getElementById("uploadFileName"),
  uploadPercent: document.getElementById("uploadPercent"),
  uploadProgressBar: document.getElementById("uploadProgressBar"),
  localVideoSelect: document.getElementById("localVideoSelect"),
  refreshLocalVideosBtn: document.getElementById("refreshLocalVideosBtn"),
  videoUrlInput: document.getElementById("videoUrlInput"),
  modalVideoPreviewWrap: document.getElementById("modalVideoPreviewWrap"),
  modalVideoPreview: document.getElementById("modalVideoPreview"),
  attachedVideoLabel: document.getElementById("attachedVideoLabel"),
  clearVideoBtn: document.getElementById("clearVideoBtn"),
  hfUrlInput: document.getElementById("hfUrlInput"),
  hfTypeInput: document.getElementById("hfTypeInput"),
  titleInput: document.getElementById("titleInput"),
  categoryInput: document.getElementById("categoryInput"),
  taglineInput: document.getElementById("taglineInput"),
  descriptionInput: document.getElementById("descriptionInput"),
  architectureInput: document.getElementById("architectureInput"),
  frameworkInput: document.getElementById("frameworkInput"),
  licenseInput: document.getElementById("licenseInput"),
  metricsInput: document.getElementById("metricsInput"),
  statusInput: document.getElementById("statusInput"),
  tagsInput: document.getElementById("tagsInput"),
  highlightsInput: document.getElementById("highlightsInput"),
  projectFormError: document.getElementById("projectFormError"),
  saveProjectBtn: document.getElementById("saveProjectBtn"),
  toast: document.getElementById("toast"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHref(url, { allowRelative = false } = {}) {
  const raw = String(url || "").trim();
  if (!raw || raw.startsWith("//")) return "";
  if (allowRelative && raw.startsWith("/")) {
    return new URL("./" + raw.replace(/^\/+/, ""), document.baseURI).href;
  }
  try {
    const parsed = new URL(raw, document.baseURI);
    if (!allowRelative && !/^https?:/i.test(raw)) {
      return "";
    }
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function formatHfDisplayPath(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 2800);
}

function openModal(modalEl) {
  modalEl.classList.remove("hidden");
}

function closeModal(modalEl) {
  modalEl.querySelectorAll("video").forEach((v) => {
    if (!v.paused) v.pause();
  });
  modalEl.classList.add("hidden");
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const contentType = res.headers.get("content-type") || "";
  if (!res.ok) {
    const data = contentType.includes("application/json")
      ? await res.json().catch(() => ({}))
      : {};
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  if (!contentType.includes("application/json")) {
    throw new Error("Expected JSON response");
  }
  return res.json();
}

async function refreshAuth() {
  const data = await apiJson("./api/auth/me");
  state.admin = data.authenticated ? data.admin : null;
  renderAdminControls();
}

async function loadProjects() {
  if (state.staticMode) {
    const res = await fetch("./data/projects.json");
    if (!res.ok) throw new Error(`Failed to load projects.json (${res.status})`);
    const data = await res.json();
    state.projects = Array.isArray(data) ? data : Array.isArray(data.projects) ? data.projects : [];
    renderAll();
    return;
  }
  const data = await apiJson("./api/projects");
  state.projects = Array.isArray(data.projects) ? data.projects : [];
  renderAll();
}

async function loadInitialData() {
  try {
    const [authData, projectsData] = await Promise.all([
      apiJson("./api/auth/me"),
      apiJson("./api/projects"),
    ]);
    state.staticMode = false;
    state.admin = authData.authenticated ? authData.admin : null;
    state.projects = Array.isArray(projectsData.projects) ? projectsData.projects : [];
    renderAdminControls();
    renderAll();
  } catch (apiErr) {
    state.staticMode = true;
    state.admin = null;
    renderAdminControls();
    await loadProjects().catch(() => {
      throw apiErr;
    });
  }
}

function getFilteredProjects() {
  const query = state.searchQuery.trim().toLowerCase();
  return state.projects.filter((project) => {
    const category = project.info?.category || "Other";
    if (state.selectedCategory !== "All" && category !== state.selectedCategory) {
      return false;
    }
    if (!query) return true;
    const haystack = [
      project.title,
      project.tagline,
      project.description,
      project.huggingfaceUrl,
      category,
      project.info?.architecture,
      project.info?.framework,
      ...(project.tags || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

function renderAdminControls() {
  if (state.staticMode) {
    el.adminControls.innerHTML = "";
    el.defaultPasswordBanner.classList.add("hidden");
    return;
  }
  if (state.admin) {
    el.adminControls.innerHTML = `
      <span class="admin-badge" title="Authenticated Admin Session">● Admin: ${escapeHtml(state.admin.username)}</span>
      <button id="addProjectBtn" class="btn btn-primary" type="button">+ Upload / Add Project</button>
      <button id="changePasswordBtn" class="btn btn-secondary" type="button">Password</button>
      <button id="logoutBtn" class="btn btn-ghost" type="button">Logout</button>
    `;
    document.getElementById("addProjectBtn").addEventListener("click", () => openProjectModal());
    document.getElementById("changePasswordBtn").addEventListener("click", openPasswordModal);
    document.getElementById("logoutBtn").addEventListener("click", handleLogout);
    el.defaultPasswordBanner.classList.toggle("hidden", !state.admin.usingDefaultPassword);
  } else {
    el.adminControls.innerHTML = `
      <button id="openLoginBtn" class="btn btn-secondary" type="button">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        Admin Login (Upload)
      </button>
    `;
    document.getElementById("openLoginBtn").addEventListener("click", () => openLoginModal());
    el.defaultPasswordBanner.classList.add("hidden");
  }
}

function renderCategoryFilters(filteredCount) {
  const categories = ["All", ...new Set(state.projects.map((p) => p.info?.category || "Other"))];
  if (!categories.includes(state.selectedCategory)) {
    state.selectedCategory = "All";
  }

  el.categoryFilters.innerHTML = categories
    .map(
      (cat) => `
      <button
        type="button"
        class="pill-btn ${state.selectedCategory === cat ? "active" : ""}"
        data-category="${escapeHtml(cat)}"
      >
        ${escapeHtml(cat)}
      </button>`
    )
    .join("");

  el.categoryFilters.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedCategory = btn.dataset.category;
      renderAll();
    });
  });

  el.projectCount.textContent = `${filteredCount} project${filteredCount === 1 ? "" : "s"} shown`;
}

function renderVideoStageMarkup(project, isSpotlight = false) {
  const safeVideo = sanitizeHref(project.videoUrl, { allowRelative: true });
  if (!safeVideo) {
    if (state.staticMode) {
      return `
      <div class="video-stage">
        <div class="video-placeholder">
          <div class="video-placeholder-icon">🎞️</div>
          <div class="video-placeholder-title">No video attached</div>
          <div class="video-placeholder-sub">No demo video is configured for this project yet.</div>
        </div>
      </div>
    `;
    }
    const actionButton = state.admin
      ? `<button class="btn btn-sm btn-primary" type="button" data-action="edit" data-id="${escapeHtml(project.id)}">Upload / Attach Video</button>`
      : `<button class="btn btn-sm btn-secondary" type="button" data-action="login-for-edit" data-id="${escapeHtml(project.id)}">Admin Login to Upload Video</button>`;
    return `
      <div class="video-stage">
        <div class="video-placeholder">
          <div class="video-placeholder-icon">🎞️</div>
          <div class="video-placeholder-title">No video uploaded yet</div>
          <div class="video-placeholder-sub">
            Sign in as Admin to upload a video file, or drop a video into <code>assets/videos/</code> and attach it.
          </div>
          ${actionButton}
        </div>
      </div>
    `;
  }

  return `
    <div class="video-stage" data-video-container="${escapeHtml(project.id)}">
      <video
        controls
        playsinline
        preload="metadata"
        src="${escapeHtml(safeVideo)}"
        data-project-video="${escapeHtml(project.id)}"
        ${isSpotlight ? 'id="spotlightVideo"' : ""}
      ></video>
    </div>
  `;
}

function renderHuggingFaceBar(project, compact = false) {
  const safeHf = sanitizeHref(project.huggingfaceUrl, { allowRelative: false });
  const hfType = project.huggingfaceType || "Space";
  const hasHf = Boolean(safeHf);

  if (compact) {
    return `
      <div class="card-under-video">
        ${
          hasHf
            ? `<a class="btn btn-sm btn-hf" href="${escapeHtml(safeHf)}" target="_blank" rel="noopener noreferrer">
                 🤗 Hugging Face (${escapeHtml(hfType)}) ↗
               </a>`
            : `<span class="btn btn-sm btn-hf disabled">🤗 No HF Link</span>`
        }
        <button class="btn btn-sm btn-secondary" type="button" data-action="details" data-id="${escapeHtml(project.id)}">
          Info
        </button>
      </div>
    `;
  }

  return `
    <div class="under-video-bar">
      <div class="hf-bar-left">
        <span class="hf-type-badge">🤗 Hugging Face · ${escapeHtml(hfType)}</span>
        <span class="hf-path-text" title="${escapeHtml(safeHf || "No Hugging Face URL configured")}">
          ${escapeHtml(hasHf ? formatHfDisplayPath(safeHf) : "No Hugging Face URL provided yet")}
        </span>
      </div>
      <div class="hf-bar-actions">
        ${
          hasHf
            ? `<button class="btn btn-sm btn-secondary" type="button" data-action="copy-hf" data-url="${escapeHtml(safeHf)}">
                 Copy Link
               </button>
               <a class="btn btn-sm btn-hf" href="${escapeHtml(safeHf)}" target="_blank" rel="noopener noreferrer">
                 🤗 Open on Hugging Face ↗
               </a>`
            : `<span class="btn btn-sm btn-hf disabled">No Hugging Face Link</span>`
        }
      </div>
    </div>
  `;
}

function openDetailModal(projectId) {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return;

  const info = project.info || {};
  const specs = [
    ["Category", info.category || "—"],
    ["Architecture / Model", info.architecture || "—"],
    ["Framework", info.framework || "—"],
    ["License", info.license || "—"],
    ["Metrics", info.metrics || "—"],
    ["Status", info.status || "—"],
    ["Updated", info.updated || "—"],
  ];

  const highlightsHtml =
    Array.isArray(project.highlights) && project.highlights.length
      ? `
      <div class="highlights-box">
        <h4>Key Highlights</h4>
        <ul>
          ${project.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </div>
    `
      : "";

  const tagsHtml =
    Array.isArray(project.tags) && project.tags.length
      ? `
      <div class="tags-list">
        ${project.tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join("")}
      </div>
    `
      : "";

  const adminButtons = state.admin
    ? `
      <div class="card-admin-footer">
        <button class="btn btn-xs btn-secondary" type="button" data-action="edit-from-detail" data-id="${escapeHtml(project.id)}">Edit / Upload Video</button>
        <button class="btn btn-xs btn-danger-outline" type="button" data-action="delete-from-detail" data-id="${escapeHtml(project.id)}">Delete</button>
      </div>
    `
    : "";

  el.detailModalTitle.textContent = project.title;
  el.detailModalBody.innerHTML = `
    <div class="detail-layout">
      <div class="detail-video-col">
        ${renderVideoStageMarkup(project, true)}
        ${renderHuggingFaceBar(project, false)}
        ${project.tagline ? `<p class="detail-tagline">${escapeHtml(project.tagline)}</p>` : ""}
        <div class="description-block">${escapeHtml(project.description)}</div>
        ${highlightsHtml}
      </div>

      <aside class="info-panel" aria-label="Project information">
        <h3>Project Information</h3>
        <dl class="spec-list">
          ${specs
            .map(
              ([label, val]) => `
            <div class="spec-row">
              <dt>${escapeHtml(label)}</dt>
              <dd>${escapeHtml(val)}</dd>
            </div>
          `
            )
            .join("")}
        </dl>
        ${tagsHtml}
        ${adminButtons}
      </aside>
    </div>
  `;

  wireDynamicEvents(el.detailModalBody);
  openModal(el.detailModal);
}

function renderGallery(filteredProjects) {
  if (!filteredProjects.length) {
    el.projectGrid.innerHTML = "";
    el.emptyState.classList.remove("hidden");
    if (state.projects.length > 0) {
      el.emptyStateMessage.textContent = "No projects match your search or category filter.";
      el.emptyActionBtn.textContent = "Reset Filters";
      el.emptyActionBtn.classList.remove("hidden");
    } else if (state.staticMode) {
      el.emptyStateMessage.textContent = "No showcase projects published yet.";
      el.emptyActionBtn.classList.add("hidden");
    } else if (state.admin) {
      el.emptyStateMessage.textContent = "You are logged in as Admin. Upload your first project video now.";
      el.emptyActionBtn.textContent = "+ Upload / Add Project";
      el.emptyActionBtn.classList.remove("hidden");
    } else {
      el.emptyStateMessage.textContent = "Sign in as Admin to upload your first project video and Hugging Face link.";
      el.emptyActionBtn.textContent = "Admin Login to Upload";
      el.emptyActionBtn.classList.remove("hidden");
    }
    return;
  }

  el.emptyState.classList.add("hidden");

  el.projectGrid.innerHTML = filteredProjects
    .map((project) => {
      const info = project.info || {};
      const compactSpecs = [
        info.architecture ? ["Model", info.architecture] : null,
        info.framework ? ["Stack", info.framework] : null,
        info.metrics ? ["Metrics", info.metrics] : null,
        info.license ? ["License", info.license] : null,
      ].filter(Boolean);

      const tagsHtml =
        Array.isArray(project.tags) && project.tags.length
          ? `<div class="tags-list">${project.tags
              .slice(0, 4)
              .map((t) => `<span class="tag">#${escapeHtml(t)}</span>`)
              .join("")}</div>`
          : "";

      return `
        <article class="project-card" data-card-id="${escapeHtml(project.id)}">
          ${renderVideoStageMarkup(project, false)}
          ${renderHuggingFaceBar(project, true)}

          <div class="card-meta-row">
            <span class="card-category">${escapeHtml(info.category || "Other")}</span>
            <span class="status-badge">${escapeHtml(info.status || "Live")}</span>
          </div>

          <h3 class="card-title" data-action="details" data-id="${escapeHtml(project.id)}">${escapeHtml(project.title)}</h3>
          <p class="card-description">${escapeHtml(project.tagline || project.description)}</p>

          ${
            compactSpecs.length
              ? `<div class="card-specs-compact">
                   ${compactSpecs
                     .map(
                       ([k, v]) =>
                         `<div class="card-spec-line"><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></div>`
                     )
                     .join("")}
                 </div>`
              : ""
          }

          ${tagsHtml}

          ${
            state.admin
              ? `<div class="card-admin-footer">
                   <button class="btn btn-xs btn-secondary" type="button" data-action="edit" data-id="${escapeHtml(project.id)}">Edit / Video</button>
                   <button class="btn btn-xs btn-danger-outline" type="button" data-action="delete" data-id="${escapeHtml(project.id)}">Delete</button>
                 </div>`
              : ""
          }
        </article>
      `;
    })
    .join("");
}

function wireDynamicEvents(root = document) {
  root.querySelectorAll("video[data-project-video]").forEach((video) => {
    video.addEventListener("play", () => {
      document.querySelectorAll("video[data-project-video]").forEach((other) => {
        if (other !== video && !other.paused) {
          other.pause();
        }
      });
    });

    video.addEventListener("error", () => {
      const container = video.closest(".video-stage");
      if (!container) return;
      const src = video.getAttribute("src") || "";
      container.innerHTML = `
        <div class="video-placeholder">
          <div class="video-placeholder-icon">⚠️</div>
          <div class="video-placeholder-title">Video file could not be loaded</div>
          <div class="video-placeholder-sub">Source: <code>${escapeHtml(src)}</code></div>
        </div>
      `;
    });
  });

  root.querySelectorAll("[data-action='details']").forEach((btn) => {
    btn.addEventListener("click", () => openDetailModal(btn.dataset.id));
  });

  root.querySelectorAll("[data-action='copy-hf']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.url);
        showToast("Hugging Face link copied to clipboard.");
      } catch {
        showToast("Could not copy link.");
      }
    });
  });

  root.querySelectorAll("[data-action='edit']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const project = state.projects.find((p) => p.id === btn.dataset.id);
      if (project) openProjectModal(project);
    });
  });

  root.querySelectorAll("[data-action='edit-from-detail']").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(el.detailModal);
      const project = state.projects.find((p) => p.id === btn.dataset.id);
      if (project) openProjectModal(project);
    });
  });

  root.querySelectorAll("[data-action='login-for-edit']").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(el.detailModal);
      const project = state.projects.find((p) => p.id === btn.dataset.id);
      state.pendingAdminAction = project ? () => openProjectModal(project) : null;
      openLoginModal();
    });
  });

  root.querySelectorAll("[data-action='delete']").forEach((btn) => {
    btn.addEventListener("click", () => handleDeleteProject(btn.dataset.id));
  });

  root.querySelectorAll("[data-action='delete-from-detail']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await handleDeleteProject(btn.dataset.id);
      closeModal(el.detailModal);
    });
  });
}

function renderAll() {
  const filtered = getFilteredProjects();
  renderCategoryFilters(filtered.length);
  renderGallery(filtered);
  wireDynamicEvents(el.projectGrid);
}

/* Auth Flows */
function openLoginModal() {
  el.loginError.classList.add("hidden");
  el.loginForm.reset();
  openModal(el.loginModal);
  setTimeout(() => el.loginUsername.focus(), 50);
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  el.loginError.classList.add("hidden");
  try {
    const data = await apiJson("./api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: el.loginUsername.value,
        password: el.loginPassword.value,
      }),
    });
    state.admin = data.admin;
    renderAdminControls();
    renderAll();
    closeModal(el.loginModal);
    showToast(`Signed in as Admin (${state.admin.username})`);

    if (typeof state.pendingAdminAction === "function") {
      const action = state.pendingAdminAction;
      state.pendingAdminAction = null;
      action();
    }
  } catch (err) {
    el.loginError.textContent = err.message;
    el.loginError.classList.remove("hidden");
  }
}

async function handleLogout() {
  await apiJson("./api/auth/logout", { method: "POST" });
  state.admin = null;
  renderAdminControls();
  renderAll();
  showToast("Signed out of Admin session.");
}

function openPasswordModal() {
  el.passwordError.classList.add("hidden");
  el.passwordForm.reset();
  openModal(el.passwordModal);
}

async function handlePasswordSubmit(e) {
  e.preventDefault();
  el.passwordError.classList.add("hidden");
  if (el.newPasswordInput.value !== el.confirmPasswordInput.value) {
    el.passwordError.textContent = "New password and confirmation do not match.";
    el.passwordError.classList.remove("hidden");
    return;
  }
  try {
    await apiJson("./api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        currentPassword: el.currentPasswordInput.value,
        newPassword: el.newPasswordInput.value,
      }),
    });
    if (state.admin) state.admin.usingDefaultPassword = false;
    renderAdminControls();
    closeModal(el.passwordModal);
    showToast("Admin password updated.");
  } catch (err) {
    el.passwordError.textContent = err.message;
    el.passwordError.classList.remove("hidden");
  }
}

/* Project & Video Modal */
function switchVideoTab(tabName) {
  state.activeVideoTab = tabName;
  document.querySelectorAll(".source-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.videoTab === tabName);
  });
  el.videoTabUpload.classList.toggle("hidden", tabName !== "upload");
  el.videoTabLocal.classList.toggle("hidden", tabName !== "local");
  el.videoTabUrl.classList.toggle("hidden", tabName !== "url");
}

function setAttachedVideo(url) {
  state.currentVideoUrl = url ? String(url).trim() : "";
  const safe = sanitizeHref(state.currentVideoUrl, { allowRelative: true });
  if (safe) {
    el.attachedVideoLabel.textContent = state.currentVideoUrl;
    el.modalVideoPreview.src = safe;
    el.modalVideoPreviewWrap.classList.remove("hidden");
  } else {
    el.attachedVideoLabel.textContent = "";
    el.modalVideoPreview.removeAttribute("src");
    el.modalVideoPreview.load();
    el.modalVideoPreviewWrap.classList.add("hidden");
  }
}

async function refreshLocalVideos() {
  if (!state.admin) return;
  try {
    const data = await apiJson("./api/local-videos");
    const videos = data.videos || [];
    el.localVideoSelect.innerHTML =
      `<option value="">-- Select a video from assets/videos or uploads (${videos.length} found) --</option>` +
      videos
        .map(
          (v) =>
            `<option value="${escapeHtml(v.url)}">[${escapeHtml(v.source)}] ${escapeHtml(v.name)} (${escapeHtml(
              formatBytes(v.sizeBytes)
            )})</option>`
        )
        .join("");
    if (state.currentVideoUrl) {
      el.localVideoSelect.value = state.currentVideoUrl;
    }
  } catch (err) {
    showToast(err.message);
  }
}

function openProjectModal(project = null) {
  if (!state.admin) {
    state.pendingAdminAction = () => openProjectModal(project);
    openLoginModal();
    return;
  }

  el.projectFormError.classList.add("hidden");
  el.uploadProgressWrap.classList.add("hidden");
  el.projectForm.reset();

  if (project) {
    el.projectModalTitle.textContent = `Edit Project — ${project.title}`;
    el.projectIdInput.value = project.id;
    el.titleInput.value = project.title || "";
    el.taglineInput.value = project.tagline || "";
    el.descriptionInput.value = project.description || "";
    el.hfUrlInput.value = project.huggingfaceUrl || "";
    el.hfTypeInput.value = project.huggingfaceType || "Space";
    el.categoryInput.value = project.info?.category || "";
    el.architectureInput.value = project.info?.architecture || "";
    el.frameworkInput.value = project.info?.framework || "";
    el.licenseInput.value = project.info?.license || "";
    el.metricsInput.value = project.info?.metrics || "";
    el.statusInput.value = project.info?.status || "Live";
    el.tagsInput.value = (project.tags || []).join(", ");
    el.highlightsInput.value = (project.highlights || []).join("\n");
    el.videoUrlInput.value = project.videoUrl || "";
    setAttachedVideo(project.videoUrl || "");
  } else {
    el.projectModalTitle.textContent = "Add Project & Upload Video";
    el.projectIdInput.value = "";
    el.statusInput.value = "Live";
    el.hfTypeInput.value = "Space";
    setAttachedVideo("");
  }

  switchVideoTab("upload");
  refreshLocalVideos();
  openModal(el.projectModal);
}

function uploadVideoFile(file) {
  if (!file) return;
  if (!state.admin) {
    openLoginModal();
    return;
  }

  el.projectFormError.classList.add("hidden");
  el.uploadProgressWrap.classList.remove("hidden");
  el.uploadFileName.textContent = file.name;
  el.uploadPercent.textContent = "0%";
  el.uploadProgressBar.style.width = "0%";
  state.uploadingVideo = true;
  el.saveProjectBtn.disabled = true;

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "./api/videos");
  xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));

  xhr.upload.addEventListener("progress", (evt) => {
    if (evt.lengthComputable) {
      const pct = Math.round((evt.loaded / evt.total) * 100);
      el.uploadPercent.textContent = `${pct}%`;
      el.uploadProgressBar.style.width = `${pct}%`;
    }
  });

  xhr.addEventListener("load", () => {
    state.uploadingVideo = false;
    el.saveProjectBtn.disabled = false;
    let payload = {};
    try {
      payload = JSON.parse(xhr.responseText || "{}");
    } catch {
      payload = {};
    }

    if (xhr.status >= 200 && xhr.status < 300 && payload.videoUrl) {
      el.uploadPercent.textContent = "100% · Uploaded";
      el.videoUrlInput.value = payload.videoUrl;
      setAttachedVideo(payload.videoUrl);
      refreshLocalVideos();
      showToast(`Video uploaded: ${payload.fileName}`);
    } else {
      el.projectFormError.textContent = payload.error || `Upload failed (${xhr.status})`;
      el.projectFormError.classList.remove("hidden");
      if (xhr.status === 401) {
        state.admin = null;
        renderAdminControls();
      }
    }
  });

  xhr.addEventListener("error", () => {
    state.uploadingVideo = false;
    el.saveProjectBtn.disabled = false;
    el.projectFormError.textContent = "Network error while uploading video.";
    el.projectFormError.classList.remove("hidden");
  });

  xhr.send(file);
}

async function handleProjectSubmit(e) {
  e.preventDefault();
  if (state.uploadingVideo) return;
  el.projectFormError.classList.add("hidden");

  const projectId = el.projectIdInput.value.trim();
  const payload = {
    title: el.titleInput.value.trim(),
    tagline: el.taglineInput.value.trim(),
    description: el.descriptionInput.value.trim(),
    videoUrl: state.currentVideoUrl,
    huggingfaceUrl: el.hfUrlInput.value.trim(),
    huggingfaceType: el.hfTypeInput.value,
    info: {
      category: el.categoryInput.value.trim() || "Other",
      architecture: el.architectureInput.value.trim(),
      framework: el.frameworkInput.value.trim(),
      license: el.licenseInput.value.trim(),
      metrics: el.metricsInput.value.trim(),
      status: el.statusInput.value,
      updated: new Date().toISOString().slice(0, 10),
    },
    tags: el.tagsInput.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    highlights: el.highlightsInput.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
  };

  try {
    let result;
    if (projectId) {
      result = await apiJson(`./api/projects/${encodeURIComponent(projectId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast("Project updated.");
    } else {
      result = await apiJson("./api/projects", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast("Project added to showcase.");
    }
    closeModal(el.projectModal);
    await loadProjects();
  } catch (err) {
    el.projectFormError.textContent = err.message;
    el.projectFormError.classList.remove("hidden");
    if (err.status === 401) {
      await refreshAuth();
    }
  }
}

async function handleDeleteProject(projectId) {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return;
  if (!window.confirm(`Delete "${project.title}" from the showcase?`)) return;

  try {
    await apiJson(`./api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
    showToast("Project deleted.");
    await loadProjects();
  } catch (err) {
    showToast(err.message);
    if (err.status === 401) {
      await refreshAuth();
    }
  }
}

/* Global Event Wiring */
function init() {
  el.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderAll();
  });

  el.bannerChangePassBtn.addEventListener("click", openPasswordModal);

  el.emptyActionBtn.addEventListener("click", () => {
    if (state.projects.length > 0) {
      state.selectedCategory = "All";
      state.searchQuery = "";
      el.searchInput.value = "";
      renderAll();
    } else if (state.admin) {
      openProjectModal();
    } else {
      state.pendingAdminAction = () => openProjectModal();
      openLoginModal();
    }
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(closeModal);
    }
  });

  el.loginForm.addEventListener("submit", handleLoginSubmit);
  el.passwordForm.addEventListener("submit", handlePasswordSubmit);
  el.projectForm.addEventListener("submit", handleProjectSubmit);

  document.querySelectorAll(".source-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchVideoTab(btn.dataset.videoTab));
  });

  el.videoFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) uploadVideoFile(file);
    e.target.value = "";
  });

  el.dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.dropZone.classList.add("dragover");
  });

  el.dropZone.addEventListener("dragleave", () => {
    el.dropZone.classList.remove("dragover");
  });

  el.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    el.dropZone.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) uploadVideoFile(file);
  });

  el.refreshLocalVideosBtn.addEventListener("click", refreshLocalVideos);
  el.localVideoSelect.addEventListener("change", (e) => {
    if (e.target.value) {
      el.videoUrlInput.value = e.target.value;
      setAttachedVideo(e.target.value);
    }
  });

  el.videoUrlInput.addEventListener("input", (e) => {
    setAttachedVideo(e.target.value);
  });

  el.clearVideoBtn.addEventListener("click", () => {
    el.videoUrlInput.value = "";
    el.localVideoSelect.value = "";
    setAttachedVideo("");
  });

  loadInitialData().catch((err) => {
    console.error(err);
    showToast("Failed to load showcase data.");
  });
}

init();
