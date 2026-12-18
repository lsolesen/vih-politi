// js/ipad-helper.js — Politi Test Lab Multi-Station iPad QR (politi_live_captures)
import { generateQrSvg } from "./qr-svg.js?v=15";
import { getFirestoreForLiveCapture } from "./cloud-sync.js?v=15";
import {
  POLITI_EXERCISES,
  DEFAULT_POLITI_CONFIG,
  evaluatePolitiSession,
  formatGrade,
  gradeCssClass,
  parseMmSsToSeconds,
  formatSecondsToMmSs,
  floorTo5Cm,
  normalizeSex
} from "./politi-grading.js?v=15";
import { createNewTestSession, recomputeTestSessionMetrics } from "./storage.js?v=15";
import { renderExerciseGuideHtml, openAgilityStopwatchModal, openRun2400HeatModal } from "./politi-timers.js?v=15";

export const LIVE_COLLECTION = "politi_live_captures";
const IPAD_BACKUPS_KEY = "politi_test_lab_ipad_local_backups_v1";
const HOST_SESSIONS_KEY = "politi_test_lab_host_live_sessions_v1";
const PUBLIC_BASE_URL_KEY = "politi_test_lab_ipad_public_base_url";
const TTL_MS = 4 * 60 * 60 * 1000;

const hostListeners = new Map();

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function parseIpadHash(hashStr = window.location.hash) {
  const h = String(hashStr || "").replace(/^#/, "");
  if (!h.includes("ipad=")) return null;
  const sp = new URLSearchParams(h);
  const sessionId = sp.get("ipad");
  const projectId = sp.get("p") || "";
  const apiKey = sp.get("k") || "";
  if (!sessionId) return null;
  return { sessionId, projectId, apiKey };
}

export function isIpadHelperMode() {
  return Boolean(parseIpadHash());
}

export function buildFirestoreSecurityRulesSnippet(hostAuthExpr = "true") {
  return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /politi_lab_workspaces/{wsId}/{document=**} {
      allow read, write: if ${hostAuthExpr};
    }
    match /${LIVE_COLLECTION}/{sessionId} {
      allow read, write: if true;
    }
  }
}`;
}

function loadHostSessions() {
  try { return JSON.parse(localStorage.getItem(HOST_SESSIONS_KEY) || "{}"); } catch { return {}; }
}
function saveHostSessions(map) {
  try { localStorage.setItem(HOST_SESSIONS_KEY, JSON.stringify(map)); } catch {}
}

export async function cleanupExpiredLiveCaptures() {
  const map = loadHostSessions();
  const now = Date.now();
  let changed = false;
  for (const [sid, info] of Object.entries(map)) {
    if (!info?.expiresAt || info.expiresAt < now) {
      delete map[sid];
      changed = true;
      try {
        const { sdk, db } = await getFirestoreForLiveCapture();
        if (sdk && db) await sdk.deleteDoc(sdk.doc(db, LIVE_COLLECTION, sid));
      } catch {}
    }
  }
  if (changed) saveHostSessions(map);
}

export async function openHostIpadQrModal({
  mode = "round",
  state,
  team = null,
  roundName = "Test #1",
  roundDate = "",
  initialStationId = "warmup",
  athlete = null,
  test = null,
  onRemoteDataApplied
}) {
  let modal = document.getElementById("hostIpadQrModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "hostIpadQrModal";
    modal.className = "modal-backdrop no-print";
    document.body.appendChild(modal);
  }
  modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(11,28,54,0.62);display:flex;align-items:center;justify-content:center;padding:16px;";
  modal.classList.remove("hidden");

  const closeQrModal = () => {
    modal.classList.add("hidden");
    modal.style.display = "none";
  };
  modal.onclick = (e) => { if (e.target === modal) closeQrModal(); };

  const showModalErr = (title, msg, extraHtml = "") => {
    modal.innerHTML = `
      <div class="modal-card" style="max-width:540px;width:100%;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.3);">
        <div class="modal-header" style="padding:12px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
          <h2 style="margin:0;font-size:16px;color:#991b1b;">${esc(title)}</h2>
          <button type="button" id="closeHostQrModalBtn" class="btn btn-ghost btn-sm">✕</button>
        </div>
        <div class="modal-body" style="padding:16px;">
          <div class="lac-baseline-notice warn mb-10">${esc(msg)}</div>
          ${extraHtml}
          <div class="flex-end mt-12"><button type="button" id="doneHostQrErrBtn" class="btn btn-secondary btn-sm">Luk</button></div>
        </div>
      </div>
    `;
    modal.querySelector("#closeHostQrModalBtn").onclick = closeQrModal;
    modal.querySelector("#doneHostQrErrBtn").onclick = closeQrModal;
  };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    showModalErr("📴 Offline", "Du er offline lige nu. Live Gulv-iPad via QR kræver internetforbindelse — alle lokale indtastninger på PC'en virker 100 % offline.");
    return;
  }

  modal.innerHTML = `
    <div class="modal-card" style="max-width:480px;width:100%;background:#fff;border-radius:12px;overflow:hidden;">
      <div class="modal-header" style="padding:12px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
        <h2 style="margin:0;font-size:16px;">📱 Politi iPad-stationer (QR)</h2>
        <button type="button" id="closeHostQrModalBtn" class="btn btn-ghost btn-sm">✕</button>
      </div>
      <div class="modal-body" style="text-align:center;padding:24px;">
        <div style="font-size:14px;font-weight:700;color:#0f2b5c;">⏳ Forbinder til Firebase Cloud...</div>
      </div>
    </div>
  `;
  modal.querySelector("#closeHostQrModalBtn").onclick = closeQrModal;

  let fbRes;
  try {
    fbRes = await getFirestoreForLiveCapture();
  } catch (err) {
    showModalErr("⚠️ Forbindelsesfejl", `Kunne ikke hente Firebase-forbindelse: ${err?.message || err}`);
    return;
  }
  const { sdk, db, config, errorMessage } = fbRes || {};
  if (!sdk || !db || !config?.apiKey || !config?.projectId) {
    showModalErr("☁️ Cloud-synkronisering ikke aktiv", errorMessage || "Slå først Firebase Cloud-synkronisering til under ⚙️ Indstillinger → ☁️ Cloud-synkronisering, så PC og iPad kan synkronisere live.");
    return;
  }

  const keyTag = mode === "athlete" ? `ath_${athlete?.id}_${test?.id}` : `round_${team?.id || "all"}_${roundName}`;
  const hostMap = loadHostSessions();
  let sessionId = Object.keys(hostMap).find((k) => hostMap[k]?.keyTag === keyTag && hostMap[k]?.expiresAt > Date.now());
  if (!sessionId) sessionId = `plive_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const expiresAt = Date.now() + TTL_MS;
  hostMap[sessionId] = { keyTag, mode, expiresAt };
  saveHostSessions(hostMap);

  const members = mode === "athlete" && athlete
    ? [athlete]
    : (state.athletes || []).filter((a) => {
        if (a.profile?.archived) return false;
        if (!state.labSettings?.showExamples && a.profile?.category === "Eksempel") return false;
        if (!team?.tag) return true;
        return (a.profile?.tags || []).some((t) => t.toLowerCase() === team.tag.toLowerCase());
      });

  const athleteOrder = [];
  const athletesMap = {};
  for (const a of members) {
    const matchT = mode === "athlete" && test
      ? test
      : (a.tests || []).find((t) => (t.roundLabel || t.name || "").trim().toLowerCase() === String(roundName || "").trim().toLowerCase());
    athleteOrder.push(a.id);
    athletesMap[a.id] = {
      athleteId: a.id,
      testId: matchT?.id || "",
      name: a.profile?.name || "Deltager",
      sex: normalizeSex(a.profile?.sex),
      politi: JSON.parse(JSON.stringify(matchT?.politi || {
        warmupStatus: "",
        agilityTrials: ["", ""],
        longjumpTrials: ["", "", ""],
        pullupsReps: "",
        benchAttempts: [{ kg: "", reps: "" }, { kg: "", reps: "" }],
        run2400Str: "",
        run2400Sec: null
      }))
    };
  }

  const docPayload = {
    sessionId,
    mode,
    status: "active",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    expiresAt,
    updatedBy: "host",
    title: mode === "athlete" ? `${athlete?.profile?.name} — ${test?.name}` : `${team?.name || "Hold"} — ${roundName}`,
    roundName: roundName || test?.roundLabel || test?.name || "Politiprøve",
    roundDate: roundDate || test?.date || new Date().toISOString().slice(0, 10),
    initialStationId: initialStationId || "warmup",
    politiConfig: state.labSettings?.politiConfig || DEFAULT_POLITI_CONFIG,
    athleteOrder,
    athletesMap
  };


  modal.innerHTML = `
    <div class="modal-card" style="max-width:520px;">
      <div class="modal-header">
        <h2 style="margin:0;font-size:16px;">📱 Politi iPad-stationer (QR)</h2>
        <button type="button" id="closeHostQrModalBtn" class="btn btn-ghost btn-sm">✕</button>
      </div>
      <div class="modal-body" style="text-align:center;padding:24px;">
        <div style="font-size:14px;font-weight:700;color:#0f2b5c;">⏳ Opretter live iPad-session i Firestore...</div>
        <div class="help-text mt-4">Forbinder til <code>${LIVE_COLLECTION}</code></div>
      </div>
    </div>
  `;
  modal.querySelector("#closeHostQrModalBtn").onclick = () => closeQrModal();

  const docRef = sdk.doc(db, LIVE_COLLECTION, sessionId);
  try {
    await Promise.race([
      sdk.setDoc(docRef, JSON.parse(JSON.stringify(docPayload)), { merge: true }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("Firestore svarede ikke inden for 6 sekunder (tjek netværk eller Firestore-regler).")), 6000))
    ]);
  } catch (err) {
    const msg = String(err?.message || err || "");
    const isPerm = String(err?.code || "").includes("permission") || msg.toLowerCase().includes("permission");
    const rulesSnippet = buildFirestoreSecurityRulesSnippet("true");
    modal.innerHTML = `
      <div class="modal-card" style="max-width:560px;">
        <div class="modal-header">
          <h2 style="margin:0;font-size:16px;color:#991b1b;">⚠️ Kunne ikke åbne iPad QR-session</h2>
          <button type="button" id="closeHostQrModalBtn" class="btn btn-ghost btn-sm">✕</button>
        </div>
        <div class="modal-body">
          <div class="lac-baseline-notice warn mb-10">
            <strong>Fejl fra Firestore:</strong> ${esc(msg)}
          </div>
          ${isPerm ? `
            <p class="help-text mb-8">
              Din Firebase-database blokerer skrivning til den nye kollektion <code>${LIVE_COLLECTION}</code>.
              Indsæt disse regler i <strong>Firebase Console → Firestore Database → Rules</strong> og klik <em>Publish</em>:
            </p>
            <pre class="mono-textarea mb-10" style="font-size:11px;background:#f8fafc;padding:9px;border:1px solid #cbd5e1;border-radius:7px;overflow:auto;">${esc(rulesSnippet)}</pre>
            <div class="flex-between">
              <button type="button" id="copyPolitiRulesBtn" class="btn btn-primary btn-sm">📋 Kopiér Firestore-regler</button>
              <button type="button" id="doneHostQrErrBtn" class="btn btn-secondary btn-sm">Luk</button>
            </div>
          ` : `
            <div class="flex-end"><button type="button" id="doneHostQrErrBtn" class="btn btn-secondary btn-sm">Luk</button></div>
          `}
        </div>
      </div>
    `;
    modal.querySelector("#closeHostQrModalBtn").onclick = () => closeQrModal();
    modal.querySelector("#doneHostQrErrBtn").onclick = () => closeQrModal();
    const cpBtn = modal.querySelector("#copyPolitiRulesBtn");
    if (cpBtn) {
      cpBtn.onclick = async () => {
        try { await navigator.clipboard.writeText(rulesSnippet); cpBtn.textContent = "✓ Regler kopieret!"; } catch {}
      };
    }
    return;
  }

  if (hostListeners.has(sessionId)) {
    try { hostListeners.get(sessionId)(); } catch {}
  }
  const unsub = sdk.onSnapshot(docRef, (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();
    if (!data || data.updatedBy !== "ipad") return;
    const changedAthletes = [];
    for (const row of Object.values(data.athletesMap || {})) {
      const ath = (state.athletes || []).find((a) => a.id === row.athleteId);
      if (!ath) continue;
      let targetTest = row.testId
        ? (ath.tests || []).find((t) => t.id === row.testId)
        : (ath.tests || []).find((t) => (t.roundLabel || t.name || "").trim().toLowerCase() === String(roundName || "").trim().toLowerCase());
      if (!targetTest) {
        targetTest = createNewTestSession(ath, state.labSettings, {
          name: roundName || "Politiprøve",
          roundLabel: roundName || "",
          date: roundDate || new Date().toISOString().slice(0, 10)
        });
        ath.tests.push(targetTest);
      }
      if (row.politi && JSON.stringify(targetTest.politi) !== JSON.stringify(row.politi)) {
        targetTest.politi = JSON.parse(JSON.stringify(row.politi));
        targetTest.updatedAt = Date.now();
        recomputeTestSessionMetrics(targetTest, ath.profile.sex, state.labSettings);
        ath.updatedAt = Date.now();
        changedAthletes.push(ath);
      }
    }
    if (changedAthletes.length && typeof onRemoteDataApplied === "function") {
      onRemoteDataApplied(changedAthletes);
    }
    const badgeEl = document.getElementById("ipadModalLiveStatusBadge");
    if (badgeEl) {
      badgeEl.className = "badge badge-success";
      badgeEl.textContent = data.status === "locked" ? "🔒 Afsluttet & låst fra iPad" : "🟢 iPad forbundet — synkroniserer live";
    }
  });
  hostListeners.set(sessionId, unsub);

  const savedBase = localStorage.getItem(PUBLIC_BASE_URL_KEY) || "";
  const defaultBase = window.location.origin + window.location.pathname;
  const baseUrl = savedBase || defaultBase;
  const buildUrl = (b) => `${b.replace(/#.*$/, "")}#ipad=${encodeURIComponent(sessionId)}&p=${encodeURIComponent(config.projectId)}&k=${encodeURIComponent(config.apiKey)}`;



  const renderModalContent = (curBase) => {
    const fullUrl = buildUrl(curBase);
    const qrSvg = generateQrSvg(fullUrl, { pixelSize: 236 });
    modal.innerHTML = `
      <div class="modal-card" style="max-width:540px;">
        <div class="modal-header">
          <div>
            <h2 style="margin:0;font-size:16.5px;">📱 Politi iPad-stationer (QR)</h2>
            <div class="help-text">${esc(docPayload.title)} (${athleteOrder.length} deltagere · alle 6 delprøver)</div>
          </div>
          <button type="button" id="closeHostQrModalBtn" class="btn btn-ghost btn-sm">✕</button>
        </div>
        <div class="modal-body">
          <div class="flex-between mb-10">
            <span id="ipadModalLiveStatusBadge" class="badge badge-warning">⏳ Venter på scanning fra iPad...</span>
            <span class="help-text">Udløber om 4 timer</span>
          </div>
          <div style="text-align:center;padding:8px 0;">${qrSvg}</div>
          <div class="form-field mt-8">
            <label style="font-size:11.5px;">URL til appen (ret hvis localhost)</label>
            <div style="display:flex;gap:6px;">
              <input id="ipadPublicBaseInput" type="text" class="text-input" value="${esc(curBase)}" />
              <button type="button" id="updateQrBaseBtn" class="btn btn-secondary btn-sm">Opdatér QR</button>
            </div>
          </div>
          <div class="flex-between mt-12">
            <button type="button" id="copyIpadLinkBtn" class="btn btn-secondary btn-sm">📋 Kopiér iPad-link</button>
            <a href="${esc(fullUrl)}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Åbn i ny fane (test) ↗</a>
          </div>
          <div class="ipad-qr-footer-bar mt-16">
            <button type="button" id="killIpadSessionBtn" class="ipad-wipe-trigger-link">🧨 Luk &amp; fjernslet iPad-session</button>
            <button type="button" id="doneHostQrModalBtn" class="btn btn-primary btn-sm">Færdig (lytter live)</button>
          </div>
        </div>
      </div>
    `;
    modal.querySelector("#closeHostQrModalBtn").onclick = () => closeQrModal();
    modal.querySelector("#doneHostQrModalBtn").onclick = () => closeQrModal();
    modal.querySelector("#updateQrBaseBtn").onclick = () => {
      const nextB = modal.querySelector("#ipadPublicBaseInput").value.trim() || defaultBase;
      localStorage.setItem(PUBLIC_BASE_URL_KEY, nextB);
      renderModalContent(nextB);
    };
    modal.querySelector("#copyIpadLinkBtn").onclick = async () => {
      try { await navigator.clipboard.writeText(fullUrl); modal.querySelector("#copyIpadLinkBtn").textContent = "✓ Kopieret!"; } catch {}
    };
    modal.querySelector("#killIpadSessionBtn").onclick = async () => {
      if (!confirm("Luk og slet denne live iPad-session?")) return;
      try { await sdk.deleteDoc(docRef); } catch {}
      if (hostListeners.has(sessionId)) { try { hostListeners.get(sessionId)(); } catch {} hostListeners.delete(sessionId); }
      closeQrModal();
    };
  };
  renderModalContent(baseUrl);
}

// ==================== iPAD CLIENT HALL MODE (ALLE 6 POLITI-STATIONER) ====================
export async function initIpadHelperMode() {
  const params = parseIpadHash();
  if (!params) return false;

  const shell = document.createElement("div");
  shell.className = "ipad-helper-shell";
  shell.innerHTML = `<div class="ipad-container" id="ipadRootBox"><div class="card"><div class="card-body">Forbinder til Politi Test Lab...</div></div></div>`;
  document.body.appendChild(shell);
  const root = shell.querySelector("#ipadRootBox");

  const { sdk, db, errorMessage } = await getFirestoreForLiveCapture({
    apiKey: params.apiKey,
    projectId: params.projectId
  });
  if (!sdk || !db) {
    root.innerHTML = `<div class="card"><div class="card-body"><h2>⚠️ Kunne ikke forbinde</h2><p class="help-text">${esc(errorMessage || "Tjek internetforbindelsen og scan QR-koden igen.")}</p></div></div>`;
    return true;
  }

  const docRef = sdk.doc(db, LIVE_COLLECTION, params.sessionId);
  let sessionDoc = null;
  let localStationId = "warmup";
  let showGuideDrawer = false;
  let selectedAthId = null;
  let pendingPatch = {};
  let pushTimer = null;
  let syncState = "online"; // 'online' | 'syncing' | 'offline'
  let hasSentHello = false;
  let closedLocally = false;
  let unsubIpadSnap = null;
  const undoStack = []; // [{ label, restore: () => void }]

  const pushUndo = (label, restoreFn) => {
    undoStack.push({ label, restore: restoreFn });
    if (undoStack.length > 25) undoStack.shift();
  };

  const confirmOverwrite = (prevVal, nextVal, fieldLabel) => {
    const hasPrev = prevVal !== "" && prevVal !== null && prevVal !== undefined;
    if (!hasPrev || String(prevVal) === String(nextVal)) return true;
    const nextTxt = (nextVal === "" || nextVal === null || nextVal === undefined) ? "(tom)" : String(nextVal);
    return confirm(`Der står allerede "${prevVal}" i ${fieldLabel}.\n\nVil du overskrive med "${nextTxt}"?`);
  };

  const updateSyncBadge = () => {
    const b = root.querySelector("#ipadLiveSyncPill");
    if (!b) return;
    b.className = `ipad-sync-icon-badge ${syncState === "online" ? "st-online" : syncState === "syncing" ? "st-syncing" : "st-offline"}`;
    b.innerHTML = `<span class="sync-dot"></span><span>${syncState === "online" ? "Synkroniseret" : syncState === "syncing" ? "Sender..." : "Offline (gemt lokalt)"}</span>`;
  };

  const flushPendingNow = async () => {
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    if (!Object.keys(pendingPatch).length) return true;
    const toSend = { ...pendingPatch };
    pendingPatch = {};
    syncState = "syncing";
    updateSyncBadge();
    try {
      await sdk.updateDoc(docRef, JSON.parse(JSON.stringify(toSend)));
      syncState = "online";
      updateSyncBadge();
      return true;
    } catch {
      pendingPatch = { ...toSend, ...pendingPatch };
      syncState = "offline";
      updateSyncBadge();
      return false;
    }
  };

  const queuePatch = (dotPath, val) => {
    if (!sessionDoc || sessionDoc.status === "locked" || closedLocally) return;
    pendingPatch[dotPath] = val;
    pendingPatch.updatedAt = Date.now();
    pendingPatch.updatedBy = "ipad";
    syncState = "syncing";
    updateSyncBadge();
    try {
      const all = JSON.parse(localStorage.getItem(IPAD_BACKUPS_KEY) || "{}");
      all[params.sessionId] = { savedAt: Date.now(), data: sessionDoc };
      localStorage.setItem(IPAD_BACKUPS_KEY, JSON.stringify(all));
    } catch {}
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { void flushPendingNow(); }, 180);
  };

  const renderIpadUi = () => {
    if (closedLocally || !sessionDoc || sessionDoc.status === "locked") {
      root.innerHTML = `
        <div class="card" style="max-width:520px;margin:32px auto;text-align:center;">
          <div class="card-body" style="padding:28px 22px;">
            <div style="font-size:40px;margin-bottom:8px;">✅</div>
            <h2 style="margin:0 0 8px;color:#0b1c36;">iPad-session afsluttet &amp; synkroniseret</h2>
            <p class="help-text" style="font-size:13.5px;margin-bottom:16px;">
              Alle indtastede resultater er gemt på hovedcomputeren. Du kan nu trygt lukke denne fane eller lægge iPad'en fra dig.
            </p>
            <button type="button" id="ipadTryCloseTabBtn" class="btn btn-primary btn-sm">Luk fane</button>
          </div>
        </div>
      `;
      const cBtn = root.querySelector("#ipadTryCloseTabBtn");
      if (cBtn) {
        cBtn.onclick = () => {
          window.close();
          cBtn.textContent = "Du kan nu lukke fanen øverst i browseren";
          cBtn.disabled = true;
        };
      }
      return;
    }
    const order = sessionDoc.athleteOrder || Object.keys(sessionDoc.athletesMap || {});
    const roster = order.map((id) => sessionDoc.athletesMap?.[id]).filter(Boolean);
    if (!selectedAthId || !roster.some((r) => r.athleteId === selectedAthId)) selectedAthId = roster[0]?.athleteId || null;
    const curIdx = Math.max(0, roster.findIndex((r) => r.athleteId === selectedAthId));
    const curAth = roster[curIdx] || null;
    const curEx = POLITI_EXERCISES.find((e) => e.id === localStationId) || POLITI_EXERCISES[0];
    const evalRes = curAth ? evaluatePolitiSession({ politi: curAth.politi }, curAth.sex, { politiConfig: sessionDoc.politiConfig }) : null;
    const benchSpec = (sessionDoc.politiConfig?.bench || DEFAULT_POLITI_CONFIG.bench)[normalizeSex(curAth?.sex)];

    const descText = curEx.id === "pullups"
      ? (curAth?.sex === "Kvinde" ? curEx.descriptionKvinde : curEx.descriptionMand)
      : curEx.description;

    root.innerHTML = `
      <div class="ipad-unified-bar mb-10" style="background:#0b1c36;">
        <div class="ipad-unified-left">
          <span id="ipadLiveSyncPill" class="ipad-sync-icon-badge ${syncState === "online" ? "st-online" : syncState === "syncing" ? "st-syncing" : "st-offline"}"><span class="sync-dot"></span><span>${syncState === "online" ? "Synkroniseret" : syncState === "syncing" ? "Sender..." : "Offline (gemt lokalt)"}</span></span>
          <strong style="font-size:15px;">🛡️ ${esc(sessionDoc.title || "Politiprøve")}</strong>
          <span class="ipad-date-badge">📅 ${esc(sessionDoc.roundDate)}</span>
        </div>
        <div class="ipad-unified-right">
          ${undoStack.length ? `
            <button type="button" id="ipadUndoBtn" class="btn btn-secondary btn-sm" style="font-weight:800;background:#fef08a;color:#0b1c36;border-color:#eab308;" title="Fortryd: ${esc(undoStack[undoStack.length - 1].label)}">
              ↩ Fortryd (${undoStack.length})
            </button>
          ` : ""}
          <button type="button" id="ipadFinishCloseBtn" class="btn btn-danger btn-sm" style="font-weight:800;">🔒 Afslut &amp; Luk iPad</button>
        </div>
      </div>

      <div class="ipad-station-tabs-bar">
        ${POLITI_EXERCISES.map((ex) => `
          <button type="button" class="ipad-station-tab ${ex.id === curEx.id ? "active" : ""}" data-stpick="${ex.id}">
            <span class="ist-num">${ex.num}</span>
            <span class="ist-name">${esc(ex.shortName)}</span>
          </button>
        `).join("")}
      </div>

      <div class="ipad-roster-grid">
        <div class="ipad-athlete-list">
          <div class="ipad-ath-list-head"><span>Deltagere (${roster.length})</span><span>Status</span></div>
          <div class="ipad-ath-list-scroll">
            ${roster.map((r) => {
              const ev = evaluatePolitiSession({ politi: r.politi }, r.sex, { politiConfig: sessionDoc.politiConfig });
              let valTxt = "–";
              if (curEx.id === "warmup") valTxt = r.politi?.warmupStatus === "passed" ? "🟢 Bestået" : r.politi?.warmupStatus === "failed" ? "🔴 Dumpet" : "–";
              else if (curEx.id === "agility") valTxt = ev.agility.grade !== null ? `${ev.agility.bestSec}s (${formatGrade(ev.agility.grade)})` : "–";
              else if (curEx.id === "longjump") valTxt = ev.longjump.grade !== null ? `${ev.longjump.bestRawCm}cm (${formatGrade(ev.longjump.grade)})` : "–";
              else if (curEx.id === "pullups") valTxt = ev.pullups.grade !== null ? `${ev.pullups.reps} (${formatGrade(ev.pullups.grade)})` : "–";
              else if (curEx.id === "bench") valTxt = ev.bench.grade !== null ? `${ev.bench.bestAttempt.kg}×${ev.bench.bestAttempt.reps} (${formatGrade(ev.bench.grade)})` : "–";
              else if (curEx.id === "run2400") valTxt = ev.run2400.grade !== null ? `${ev.run2400.formatted} (${formatGrade(ev.run2400.grade)})` : "–";
              return `
                <button type="button" class="ipad-ath-btn ${r.athleteId === selectedAthId ? "active" : ""}" data-athpick="${esc(r.athleteId)}">
                  <span class="ipad-ath-name">${esc(r.name)} (${r.sex === "Kvinde" ? "K" : "M"})</span>
                  <span class="mono ipad-ath-val">${esc(valTxt)}</span>
                </button>
              `;
            }).join("")}
          </div>
        </div>

        ${curAth ? `
          <div class="ipad-main-pane">
            <div class="card ipad-main-card">
              <div class="card-header">
                <div>
                  <h2 style="font-size:19px;">${esc(curAth.name)} <span class="help-text">(${esc(curAth.sex)})</span></h2>
                  <div class="help-text">${curEx.num}. ${esc(curEx.name)} · ${esc(curEx.trialsHint)}</div>
                </div>
                <div class="btn-group">
                  <button type="button" id="ipPrevBtn" class="btn btn-secondary btn-sm" ${curIdx === 0 ? "disabled" : ""}>← Forrige</button>
                  <button type="button" id="ipNextBtn" class="btn btn-primary btn-sm" ${curIdx >= roster.length - 1 ? "disabled" : ""}>Næste →</button>
                </div>
              </div>
              <div class="ipad-test-guide-strip" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div style="display:flex;gap:6px;align-items:flex-start;flex:1;min-width:200px;"><span class="itg-ico">ℹ️</span><span>${esc(descText)}</span></div>
                <div class="btn-group">
                  ${curEx.id === "agility" ? `<button type="button" id="ipOpenAgSwBtn" class="btn btn-primary btn-xs" style="background:#0f2b5c;">⏱️ Åbn Stopur</button>` : ""}
                  ${curEx.id === "run2400" ? `<button type="button" id="ipOpenHeatBtn" class="btn btn-primary btn-xs" style="background:#16a34a;">🏃 Heat-Stopur (${roster.length})</button>` : ""}
                  <button type="button" id="ipToggleGuideBtn" class="btn ${showGuideDrawer ? "btn-primary" : "btn-secondary"} btn-xs">🎬 ${showGuideDrawer ? "Skjul guide & video" : "Guide, Tabel & Video"}</button>
                </div>
              </div>
              ${showGuideDrawer ? `<div style="padding:10px 14px 0;">${renderExerciseGuideHtml(curEx.id, curAth.sex, { politiConfig: sessionDoc.politiConfig })}</div>` : ""}
              <div class="card-body">
                ${curEx.id === "warmup" ? `
                  <div class="politi-warmup-toggle-group">
                    <button type="button" class="politi-warmup-btn is-pass ${curAth.politi?.warmupStatus === "passed" ? "active" : ""}" data-wset="passed">🟢 Bestået</button>
                    <button type="button" class="politi-warmup-btn is-fail ${curAth.politi?.warmupStatus === "failed" ? "active" : ""}" data-wset="failed">🔴 Ikke bestået</button>
                    <button type="button" class="politi-warmup-btn is-pending ${!curAth.politi?.warmupStatus ? "active" : ""}" data-wset="">⏳ Afventer</button>
                  </div>
                ` : curEx.id === "agility" ? `
                  <div class="politi-attempt-row mb-12">
                    ${[0, 1].map((i) => `
                      <div class="form-field">
                        <label>Forsøg #${i + 1} (sek.)</label>
                        <input type="number" step="0.01" inputmode="decimal" class="ipad-input ip-ag-inp" data-idx="${i}" value="${esc(curAth.politi?.agilityTrials?.[i] ?? "")}" placeholder="f.eks. 16.45" />
                      </div>
                    `).join("")}
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge politi-grade-hero ${gradeCssClass(evalRes.agility.grade)}">Karakter: ${formatGrade(evalRes.agility.grade)}</span>
                    ${evalRes.agility.nextHint ? `<span class="politi-next-hint">${esc(evalRes.agility.nextHint)}</span>` : ""}
                  </div>
                ` : curEx.id === "longjump" ? `
                  <div class="politi-attempt-row mb-12">
                    ${[0, 1, 2].map((i) => `
                      <div class="form-field">
                        <label>Forsøg #${i + 1} (rå cm)</label>
                        <input type="number" step="1" inputmode="numeric" class="ipad-input ip-lj-inp" data-idx="${i}" value="${esc(curAth.politi?.longjumpTrials?.[i] ?? "")}" placeholder="cm" />
                      </div>
                    `).join("")}
                  </div>
                  <div class="help-text mb-8">Rå længde: <strong class="mono">${evalRes.longjump.bestRawCm ?? "–"} cm</strong> → Vurderes som (5 cm nedr.): <strong class="mono">${evalRes.longjump.roundedCm ?? "–"} cm</strong></div>
                  <div class="flex-between">
                    <span class="politi-grade-badge politi-grade-hero ${gradeCssClass(evalRes.longjump.grade)}">Karakter: ${formatGrade(evalRes.longjump.grade)}</span>
                    ${evalRes.longjump.nextHint ? `<span class="politi-next-hint ${evalRes.longjump.isMax ? "is-max" : evalRes.longjump.passed === false ? "is-need-pass" : ""}">${esc(evalRes.longjump.nextHint)}</span>` : ""}
                  </div>
                ` : curEx.id === "pullups" ? `
                  <div class="form-field mb-12">
                    <label>Godkendte gentagelser (${curAth.sex === "Kvinde" ? "Bodyrows" : "Pullups"})</label>
                    <input type="number" step="1" min="0" inputmode="numeric" id="ipPullInp" class="ipad-input" value="${esc(curAth.politi?.pullupsReps ?? "")}" placeholder="antal" />
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge politi-grade-hero ${gradeCssClass(evalRes.pullups.grade)}">Karakter: ${formatGrade(evalRes.pullups.grade)}</span>
                    ${evalRes.pullups.nextHint ? `<span class="politi-next-hint">${esc(evalRes.pullups.nextHint)}</span>` : ""}
                  </div>
                ` : curEx.id === "bench" ? `
                  <div style="display:flex;flex-direction:column;gap:8px;" class="mb-12">
                    ${[0, 1].map((i) => {
                      const att = curAth.politi?.benchAttempts?.[i] || { kg: "", reps: "" };
                      return `
                        <div class="politi-bench-attempt ${evalRes.bench.bestIdx === i ? "is-best-att" : ""}">
                          <strong>Forsøg #${i + 1}</strong>
                          <select class="ipad-input ip-bk-sel" data-idx="${i}">
                            <option value="">Vægt (kg)</option>
                            ${(benchSpec?.weights || []).map((w) => `<option value="${w}" ${Number(att.kg) === w ? "selected" : ""}>${w} kg</option>`).join("")}
                          </select>
                          <input type="number" step="1" min="0" max="12" inputmode="numeric" class="ipad-input ip-br-inp" data-idx="${i}" value="${esc(att.reps ?? "")}" placeholder="Reps (0–12)" />
                        </div>
                      `;
                    }).join("")}
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge politi-grade-hero ${gradeCssClass(evalRes.bench.grade)}">Bedste karakter: ${formatGrade(evalRes.bench.grade)}</span>
                    ${evalRes.bench.nextHint ? `<span class="politi-next-hint">${esc(evalRes.bench.nextHint)}</span>` : ""}
                  </div>
                ` : `
                  <div class="form-field mb-12">
                    <label>2400 m sluttid (mm:ss)</label>
                    <input type="text" id="ipRunInp" class="ipad-input" value="${esc(curAth.politi?.run2400Str ?? "")}" placeholder="f.eks. 10:45" />
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge politi-grade-hero ${gradeCssClass(evalRes.run2400.grade)}">Karakter: ${formatGrade(evalRes.run2400.grade)}</span>
                    ${evalRes.run2400.nextHint ? `<span class="politi-next-hint">${esc(evalRes.run2400.nextHint)}</span>` : ""}
                  </div>
                `}
              </div>
            </div>
          </div>
        ` : ""}
      </div>
    `;

    root.querySelectorAll("[data-stpick]").forEach((b) => { b.onclick = () => { localStationId = b.dataset.stpick; renderIpadUi(); }; });
    const finBtn = root.querySelector("#ipadFinishCloseBtn");
    if (finBtn) {
      finBtn.onclick = async () => {
        finBtn.disabled = true;
        finBtn.textContent = "⏳ Synkroniserer...";
        const flushed = await flushPendingNow();
        if (!flushed) {
          finBtn.disabled = false;
          finBtn.textContent = "🔒 Afslut & Luk iPad";
          alert("⚠️ Der er stadig ikke-synkroniserede ændringer (iPad'en er offline). Vent til status viser 'Synkroniseret', før du lukker.");
          return;
        }
        if (!confirm("Alle data er synkroniseret til hovedcomputeren.\n\nVil du afslutte og lukke denne iPad-session nu?")) {
          finBtn.disabled = false;
          finBtn.textContent = "🔒 Afslut & Luk iPad";
          return;
        }
        try {
          await sdk.updateDoc(docRef, { status: "locked", updatedBy: "ipad", updatedAt: Date.now() });
        } catch {}
        closedLocally = true;
        if (unsubIpadSnap) { try { unsubIpadSnap(); } catch {} }
        renderIpadUi();
      };
    }
    root.querySelectorAll("[data-athpick]").forEach((b) => { b.onclick = () => { selectedAthId = b.dataset.athpick; renderIpadUi(); }; });
    const togGuideBtn = root.querySelector("#ipToggleGuideBtn");
    if (togGuideBtn) togGuideBtn.onclick = () => { showGuideDrawer = !showGuideDrawer; renderIpadUi(); };
    const undoBtn = root.querySelector("#ipadUndoBtn");
    if (undoBtn) {
      undoBtn.onclick = () => {
        const last = undoStack.pop();
        if (last && typeof last.restore === "function") {
          last.restore();
          renderIpadUi();
        }
      };
    }
    const agSwBtn = root.querySelector("#ipOpenAgSwBtn");
    if (agSwBtn && curAth) {
      agSwBtn.onclick = () => openAgilityStopwatchModal({
        athleteName: curAth.name,
        sex: curAth.sex,
        labSettings: { politiConfig: sessionDoc.politiConfig },
        existingTrials: curAth.politi?.agilityTrials || ["", ""],
        onSaveTrial: (idx, sec) => {
          curAth.politi.agilityTrials = curAth.politi.agilityTrials || ["", ""];
          const prevArr = [...curAth.politi.agilityTrials];
          const targetAth = curAth;
          pushUndo(`8-talsløb #${idx + 1} (${targetAth.name})`, () => {
            targetAth.politi.agilityTrials = [...prevArr];
            queuePatch(`athletesMap.${targetAth.athleteId}.politi.agilityTrials`, targetAth.politi.agilityTrials);
          });
          curAth.politi.agilityTrials[idx] = sec;
          queuePatch(`athletesMap.${curAth.athleteId}.politi.agilityTrials`, curAth.politi.agilityTrials);
          renderIpadUi();
        }
      });
    }
    const heatBtn = root.querySelector("#ipOpenHeatBtn");
    if (heatBtn) {
      heatBtn.onclick = () => openRun2400HeatModal({
        roster: roster.map((r) => ({ id: r.athleteId, name: r.name, sex: r.sex, existingSec: r.politi?.run2400Sec })),
        labSettings: { politiConfig: sessionDoc.politiConfig },
        onCommitResults: (results) => {
          const prevSnap = results.map((res) => {
            const t = sessionDoc.athletesMap?.[res.id];
            return { id: res.id, prevSec: t?.politi?.run2400Sec ?? null, prevStr: t?.politi?.run2400Str ?? "" };
          });
          pushUndo(`2400 m Heat (${results.length} løbere)`, () => {
            for (const p of prevSnap) {
              const t = sessionDoc.athletesMap?.[p.id];
              if (!t) continue;
              t.politi.run2400Sec = p.prevSec;
              t.politi.run2400Str = p.prevStr;
              queuePatch(`athletesMap.${p.id}.politi.run2400Sec`, p.prevSec);
              queuePatch(`athletesMap.${p.id}.politi.run2400Str`, p.prevStr);
            }
          });
          for (const res of results) {
            const target = sessionDoc.athletesMap?.[res.id];
            if (!target) continue;
            target.politi = target.politi || {};
            target.politi.run2400Sec = res.sec;
            target.politi.run2400Str = res.str;
            queuePatch(`athletesMap.${res.id}.politi.run2400Sec`, res.sec);
            queuePatch(`athletesMap.${res.id}.politi.run2400Str`, res.str);
          }
          renderIpadUi();
        }
      });
    }
    const pb = root.querySelector("#ipPrevBtn"); if (pb) pb.onclick = () => { selectedAthId = roster[Math.max(0, curIdx - 1)]?.athleteId; renderIpadUi(); };
    const nb = root.querySelector("#ipNextBtn"); if (nb) nb.onclick = () => { selectedAthId = roster[Math.min(roster.length - 1, curIdx + 1)]?.athleteId; renderIpadUi(); };

    const aid = curAth?.athleteId;
    root.querySelectorAll("[data-wset]").forEach((b) => {
      b.onclick = () => {
        const prev = curAth.politi.warmupStatus || "";
        if (prev === b.dataset.wset) return;
        const tAth = curAth;
        pushUndo(`Opvarmning (${tAth.name})`, () => {
          tAth.politi.warmupStatus = prev;
          queuePatch(`athletesMap.${tAth.athleteId}.politi.warmupStatus`, prev);
        });
        curAth.politi.warmupStatus = b.dataset.wset;
        queuePatch(`athletesMap.${aid}.politi.warmupStatus`, curAth.politi.warmupStatus);
        renderIpadUi();
      };
    });
    root.querySelectorAll(".ip-ag-inp").forEach((inp) => {
      inp.onchange = () => {
        const i = Number(inp.dataset.idx);
        curAth.politi.agilityTrials = curAth.politi.agilityTrials || ["", ""];
        const prevVal = curAth.politi.agilityTrials[i];
        const nextVal = inp.value === "" ? "" : Number(inp.value.replace(",", "."));
        if (!confirmOverwrite(prevVal, nextVal, `8-talsløb Forsøg #${i + 1} (${curAth.name})`)) { renderIpadUi(); return; }
        const prevArr = [...curAth.politi.agilityTrials];
        const tAth = curAth;
        pushUndo(`8-talsløb #${i + 1} (${tAth.name})`, () => {
          tAth.politi.agilityTrials = [...prevArr];
          queuePatch(`athletesMap.${tAth.athleteId}.politi.agilityTrials`, tAth.politi.agilityTrials);
        });
        curAth.politi.agilityTrials[i] = nextVal;
        queuePatch(`athletesMap.${aid}.politi.agilityTrials`, curAth.politi.agilityTrials);
        renderIpadUi();
      };
    });
    root.querySelectorAll(".ip-lj-inp").forEach((inp) => {
      inp.onchange = () => {
        const i = Number(inp.dataset.idx);
        curAth.politi.longjumpTrials = curAth.politi.longjumpTrials || ["", "", ""];
        const prevVal = curAth.politi.longjumpTrials[i];
        const nextVal = inp.value === "" ? "" : Math.round(Number(inp.value.replace(",", ".")));
        if (!confirmOverwrite(prevVal, nextVal, `Længdespring Forsøg #${i + 1} (${curAth.name})`)) { renderIpadUi(); return; }
        const prevArr = [...curAth.politi.longjumpTrials];
        const tAth = curAth;
        pushUndo(`Længdespring #${i + 1} (${tAth.name})`, () => {
          tAth.politi.longjumpTrials = [...prevArr];
          queuePatch(`athletesMap.${tAth.athleteId}.politi.longjumpTrials`, tAth.politi.longjumpTrials);
        });
        curAth.politi.longjumpTrials[i] = nextVal;
        queuePatch(`athletesMap.${aid}.politi.longjumpTrials`, curAth.politi.longjumpTrials);
        renderIpadUi();
      };
    });
    const pullInp = root.querySelector("#ipPullInp");
    if (pullInp) {
      pullInp.onchange = () => {
        const prevVal = curAth.politi.pullupsReps;
        const nextVal = pullInp.value === "" ? "" : Math.max(0, Math.round(Number(pullInp.value)));
        if (!confirmOverwrite(prevVal, nextVal, `Kropshævninger (${curAth.name})`)) { renderIpadUi(); return; }
        const tAth = curAth;
        pushUndo(`Kropshævninger (${tAth.name})`, () => {
          tAth.politi.pullupsReps = prevVal;
          queuePatch(`athletesMap.${tAth.athleteId}.politi.pullupsReps`, prevVal);
        });
        curAth.politi.pullupsReps = nextVal;
        queuePatch(`athletesMap.${aid}.politi.pullupsReps`, curAth.politi.pullupsReps);
        renderIpadUi();
      };
    }
    root.querySelectorAll(".ip-bk-sel, .ip-br-inp").forEach((el) => {
      el.onchange = () => {
        const i = Number(el.dataset.idx);
        curAth.politi.benchAttempts = curAth.politi.benchAttempts || [{ kg: "", reps: "" }, { kg: "", reps: "" }];
        const isKg = el.classList.contains("ip-bk-sel");
        const prevVal = isKg ? curAth.politi.benchAttempts[i].kg : curAth.politi.benchAttempts[i].reps;
        const nextVal = el.value === "" ? "" : (isKg ? Number(el.value) : Math.min(12, Math.max(0, Math.round(Number(el.value)))));
        if (!confirmOverwrite(prevVal, nextVal, `Bænkpres Forsøg #${i + 1} ${isKg ? "(kg)" : "(reps)"} (${curAth.name})`)) { renderIpadUi(); return; }
        const prevSnap = JSON.parse(JSON.stringify(curAth.politi.benchAttempts));
        const tAth = curAth;
        pushUndo(`Bænkpres #${i + 1} (${tAth.name})`, () => {
          tAth.politi.benchAttempts = JSON.parse(JSON.stringify(prevSnap));
          queuePatch(`athletesMap.${tAth.athleteId}.politi.benchAttempts`, tAth.politi.benchAttempts);
        });
        if (isKg) curAth.politi.benchAttempts[i].kg = nextVal;
        else curAth.politi.benchAttempts[i].reps = nextVal;
        queuePatch(`athletesMap.${aid}.politi.benchAttempts`, curAth.politi.benchAttempts);
        renderIpadUi();
      };
    });
    const runInp = root.querySelector("#ipRunInp");
    if (runInp) {
      runInp.onchange = () => {
        const prevSec = curAth.politi.run2400Sec ?? null;
        const prevStr = curAth.politi.run2400Str ?? "";
        const sec = parseMmSsToSeconds(runInp.value);
        const nextStr = sec !== null ? formatSecondsToMmSs(sec) : runInp.value.trim();
        if (!confirmOverwrite(prevStr, nextStr, `2400 m løb (${curAth.name})`)) { renderIpadUi(); return; }
        const tAth = curAth;
        pushUndo(`2400 m løb (${tAth.name})`, () => {
          tAth.politi.run2400Sec = prevSec;
          tAth.politi.run2400Str = prevStr;
          queuePatch(`athletesMap.${tAth.athleteId}.politi.run2400Sec`, prevSec);
          queuePatch(`athletesMap.${tAth.athleteId}.politi.run2400Str`, prevStr);
        });
        curAth.politi.run2400Sec = sec;
        curAth.politi.run2400Str = nextStr;
        queuePatch(`athletesMap.${aid}.politi.run2400Sec`, curAth.politi.run2400Sec);
        queuePatch(`athletesMap.${aid}.politi.run2400Str`, curAth.politi.run2400Str);
        renderIpadUi();
      };
    }
  };

  window.addEventListener("online", () => { void flushPendingNow(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushPendingNow();
  });
  window.addEventListener("pagehide", () => { void flushPendingNow(); });

  unsubIpadSnap = sdk.onSnapshot(docRef, (snap) => {
    sessionDoc = snap.exists() ? snap.data() : null;
    if (sessionDoc && sessionDoc.status !== "locked" && !hasSentHello) {
      hasSentHello = true;
      sdk.updateDoc(docRef, { ipadConnectedAt: Date.now(), updatedBy: "ipad" }).catch(() => {});
    }
    if (sessionDoc?.initialStationId && !localStationId) localStationId = sessionDoc.initialStationId;
    if (!document.activeElement || document.activeElement.tagName !== "INPUT") renderIpadUi();
  });

  return true;
}
