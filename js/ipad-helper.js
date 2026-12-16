// js/ipad-helper.js — Politi Test Lab Multi-Station iPad QR (politi_live_captures)
import { generateQrSvg } from "./qr-svg.js?v=3";
import { getFirestoreForLiveCapture } from "./cloud-sync.js?v=3";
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
} from "./politi-grading.js?v=3";
import { createNewTestSession, recomputeTestSessionMetrics } from "./storage.js?v=3";
import { renderExerciseGuideHtml, openAgilityStopwatchModal, openRun2400HeatModal } from "./politi-timers.js?v=3";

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
    match /vo2_workspaces/{wsId}/{document=**} {
      allow read, write: if ${hostAuthExpr};
    }
    match /vo2_live_captures/{sessionId} {
      allow read, write: if true;
    }
    match /force_workspaces/{wsId}/{document=**} {
      allow read, write: if ${hostAuthExpr};
    }
    match /force_live_captures/{sessionId} {
      allow read, write: if true;
    }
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
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    alert("📴 Du er offline lige nu. Live Gulv-iPad via QR kræver internetforbindelse — alle lokale indtastninger på PC'en virker 100 % offline.");
    return;
  }
  const { sdk, db, config, errorMessage } = await getFirestoreForLiveCapture();
  if (!sdk || !db || !config?.apiKey || !config?.projectId) {
    alert(errorMessage || "Slå først Firebase Cloud-synkronisering til under ⚙️ Indstillinger → ☁️ Cloud-synkronisering, så PC og iPad kan synkronisere live.");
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

  const docRef = sdk.doc(db, LIVE_COLLECTION, sessionId);
  try {
    await sdk.setDoc(docRef, JSON.parse(JSON.stringify(docPayload)), { merge: true });
  } catch (err) {
    alert(`Kunne ikke oprette Live iPad-session:\n${err?.message || err}`);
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

  let modal = document.getElementById("hostIpadQrModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "hostIpadQrModal";
    modal.className = "modal-backdrop no-print";
    document.body.appendChild(modal);
  }
  modal.classList.remove("hidden");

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
    modal.querySelector("#closeHostQrModalBtn").onclick = () => modal.classList.add("hidden");
    modal.querySelector("#doneHostQrModalBtn").onclick = () => modal.classList.add("hidden");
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
      modal.classList.add("hidden");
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

  const queuePatch = (dotPath, val) => {
    if (!sessionDoc || sessionDoc.status === "locked") return;
    pendingPatch[dotPath] = val;
    pendingPatch.updatedAt = Date.now();
    pendingPatch.updatedBy = "ipad";
    try {
      const all = JSON.parse(localStorage.getItem(IPAD_BACKUPS_KEY) || "{}");
      all[params.sessionId] = { savedAt: Date.now(), data: sessionDoc };
      localStorage.setItem(IPAD_BACKUPS_KEY, JSON.stringify(all));
    } catch {}
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      const toSend = { ...pendingPatch };
      pendingPatch = {};
      try { await sdk.updateDoc(docRef, JSON.parse(JSON.stringify(toSend))); } catch {}
    }, 180);
  };

  const renderIpadUi = () => {
    if (!sessionDoc) {
      root.innerHTML = `<div class="card"><div class="card-body"><h2>🔒 Sessionen er lukket</h2></div></div>`;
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
          <span class="ipad-sync-icon-badge st-online"><span class="sync-dot"></span><span>Live</span></span>
          <strong style="font-size:15px;">🛡️ ${esc(sessionDoc.title || "Politiprøve")}</strong>
          <span class="ipad-date-badge">📅 ${esc(sessionDoc.roundDate)}</span>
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
                    <span class="politi-grade-badge ${gradeCssClass(evalRes.agility.grade)}">Karakter: ${formatGrade(evalRes.agility.grade)}</span>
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
                  <div class="flex-between">
                    <span>Rå: <strong>${evalRes.longjump.bestRawCm ?? "–"} cm</strong> → Vurderes som: <strong>${evalRes.longjump.roundedCm ?? "–"} cm</strong></span>
                    <span class="politi-grade-badge ${gradeCssClass(evalRes.longjump.grade)}">Karakter: ${formatGrade(evalRes.longjump.grade)}</span>
                  </div>
                ` : curEx.id === "pullups" ? `
                  <div class="form-field mb-12">
                    <label>Godkendte gentagelser (${curAth.sex === "Kvinde" ? "Bodyrows" : "Pullups"})</label>
                    <input type="number" step="1" min="0" inputmode="numeric" id="ipPullInp" class="ipad-input" value="${esc(curAth.politi?.pullupsReps ?? "")}" placeholder="antal" />
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge ${gradeCssClass(evalRes.pullups.grade)}">Karakter: ${formatGrade(evalRes.pullups.grade)}</span>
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
                    <span class="politi-grade-badge ${gradeCssClass(evalRes.bench.grade)}">Bedste karakter: ${formatGrade(evalRes.bench.grade)}</span>
                    ${evalRes.bench.nextHint ? `<span class="politi-next-hint">${esc(evalRes.bench.nextHint)}</span>` : ""}
                  </div>
                ` : `
                  <div class="form-field mb-12">
                    <label>2400 m sluttid (mm:ss)</label>
                    <input type="text" id="ipRunInp" class="ipad-input" value="${esc(curAth.politi?.run2400Str ?? "")}" placeholder="f.eks. 10:45" />
                  </div>
                  <div class="flex-between">
                    <span class="politi-grade-badge ${gradeCssClass(evalRes.run2400.grade)}">Karakter: ${formatGrade(evalRes.run2400.grade)}</span>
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
    root.querySelectorAll("[data-athpick]").forEach((b) => { b.onclick = () => { selectedAthId = b.dataset.athpick; renderIpadUi(); }; });
    const togGuideBtn = root.querySelector("#ipToggleGuideBtn");
    if (togGuideBtn) togGuideBtn.onclick = () => { showGuideDrawer = !showGuideDrawer; renderIpadUi(); };
    const agSwBtn = root.querySelector("#ipOpenAgSwBtn");
    if (agSwBtn && curAth) {
      agSwBtn.onclick = () => openAgilityStopwatchModal({
        athleteName: curAth.name,
        sex: curAth.sex,
        labSettings: { politiConfig: sessionDoc.politiConfig },
        existingTrials: curAth.politi?.agilityTrials || ["", ""],
        onSaveTrial: (idx, sec) => {
          curAth.politi.agilityTrials = curAth.politi.agilityTrials || ["", ""];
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
        curAth.politi.warmupStatus = b.dataset.wset;
        queuePatch(`athletesMap.${aid}.politi.warmupStatus`, curAth.politi.warmupStatus);
        renderIpadUi();
      };
    });
    root.querySelectorAll(".ip-ag-inp").forEach((inp) => {
      inp.onchange = () => {
        const i = Number(inp.dataset.idx);
        curAth.politi.agilityTrials = curAth.politi.agilityTrials || ["", ""];
        curAth.politi.agilityTrials[i] = inp.value === "" ? "" : Number(inp.value.replace(",", "."));
        queuePatch(`athletesMap.${aid}.politi.agilityTrials`, curAth.politi.agilityTrials);
        renderIpadUi();
      };
    });
    root.querySelectorAll(".ip-lj-inp").forEach((inp) => {
      inp.onchange = () => {
        const i = Number(inp.dataset.idx);
        curAth.politi.longjumpTrials = curAth.politi.longjumpTrials || ["", "", ""];
        curAth.politi.longjumpTrials[i] = inp.value === "" ? "" : Math.round(Number(inp.value.replace(",", ".")));
        queuePatch(`athletesMap.${aid}.politi.longjumpTrials`, curAth.politi.longjumpTrials);
        renderIpadUi();
      };
    });
    const pullInp = root.querySelector("#ipPullInp");
    if (pullInp) {
      pullInp.onchange = () => {
        curAth.politi.pullupsReps = pullInp.value === "" ? "" : Math.max(0, Math.round(Number(pullInp.value)));
        queuePatch(`athletesMap.${aid}.politi.pullupsReps`, curAth.politi.pullupsReps);
        renderIpadUi();
      };
    }
    root.querySelectorAll(".ip-bk-sel, .ip-br-inp").forEach((el) => {
      el.onchange = () => {
        const i = Number(el.dataset.idx);
        curAth.politi.benchAttempts = curAth.politi.benchAttempts || [{ kg: "", reps: "" }, { kg: "", reps: "" }];
        if (el.classList.contains("ip-bk-sel")) curAth.politi.benchAttempts[i].kg = el.value === "" ? "" : Number(el.value);
        else curAth.politi.benchAttempts[i].reps = el.value === "" ? "" : Math.min(12, Math.max(0, Math.round(Number(el.value))));
        queuePatch(`athletesMap.${aid}.politi.benchAttempts`, curAth.politi.benchAttempts);
        renderIpadUi();
      };
    });
    const runInp = root.querySelector("#ipRunInp");
    if (runInp) {
      runInp.onchange = () => {
        const sec = parseMmSsToSeconds(runInp.value);
        curAth.politi.run2400Sec = sec;
        curAth.politi.run2400Str = sec !== null ? formatSecondsToMmSs(sec) : runInp.value.trim();
        queuePatch(`athletesMap.${aid}.politi.run2400Sec`, curAth.politi.run2400Sec);
        queuePatch(`athletesMap.${aid}.politi.run2400Str`, curAth.politi.run2400Str);
        renderIpadUi();
      };
    }
  };

  sdk.onSnapshot(docRef, (snap) => {
    sessionDoc = snap.exists() ? snap.data() : null;
    if (sessionDoc?.initialStationId && !localStationId) localStationId = sessionDoc.initialStationId;
    if (!document.activeElement || document.activeElement.tagName !== "INPUT") renderIpadUi();
  });

  return true;
}
