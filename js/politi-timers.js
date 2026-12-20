// js/politi-timers.js — Fuldskærms 2400 m Heat-Tidtagning (offline- & reload-sikker), Lynhurtigt 8-talsløb Stopur (pointerdown) & Øvelsesguide
import {
  POLITI_EXERCISES,
  getEffectivePolitiConfig,
  gradeAgility,
  gradeRun2400,
  formatGrade,
  gradeCssClass,
  formatSecondsToMmSs,
  normalizeSex
} from "./politi-grading.js?v=21";

const HEAT_STORAGE_KEY = "politi_test_lab_active_heat_v1";
const AGILITY_SW_KEY = "politi_test_lab_active_agility_sw_v1";

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function extractYouTubeEmbedUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  let id = "";
  const m1 = s.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/);
  if (m1) id = m1[1];
  else if (/^[a-zA-Z0-9_-]{11}$/.test(s)) id = s;
  return id ? `https://www.youtube.com/embed/${id}?rel=0` : "";
}

export function renderExerciseGuideHtml(exId, sex = "Mand", labSettings = null) {
  const ex = POLITI_EXERCISES.find((e) => e.id === exId) || POLITI_EXERCISES[0];
  const cfg = getEffectivePolitiConfig(labSettings);
  const s = normalizeSex(sex);

  const desc = ex.id === "pullups"
    ? (s === "Kvinde" ? ex.descriptionKvinde : ex.descriptionMand)
    : ex.description;

  const ytKey = ex.id === "pullups" ? (s === "Kvinde" ? "pullups_k" : "pullups_m") : ex.id;
  const rawYt = cfg.youtubeUrls?.[ytKey] || "";
  const embedUrl = extractYouTubeEmbedUrl(rawYt);

  let tableHtml = "";
  if (ex.id === "agility") {
    const m = cfg.agility.Mand, k = cfg.agility.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Mænd (sek.)</th><th>♀ Kvinder (sek.)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2, 0].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≤ ${Number(m[g]).toFixed(1).replace(".", ",")} s</td><td class="mono">≤ ${Number(k[g]).toFixed(1).replace(".", ",")} s</td></tr>`).join("")}
          <tr><td><strong>-3</strong></td><td class="mono">&gt; ${Number(m[0]).toFixed(1).replace(".", ",")} s / DQ</td><td class="mono">&gt; ${Number(k[0]).toFixed(1).replace(".", ",")} s / DQ</td></tr>
        </tbody>
      </table>
    `;
  } else if (ex.id === "longjump") {
    const m = cfg.longjump.Mand, k = cfg.longjump.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Mænd (cm, 5 cm nedr.)</th><th>♀ Kvinder (cm, 5 cm nedr.)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2, 0].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≥ ${m[g]} cm</td><td class="mono">≥ ${k[g]} cm</td></tr>`).join("")}
          <tr><td><strong>-3</strong></td><td class="mono">&lt; ${m[0]} cm / DQ</td><td class="mono">&lt; ${k[0]} cm / DQ</td></tr>
        </tbody>
      </table>
    `;
  } else if (ex.id === "pullups") {
    const m = cfg.pullups.Mand, k = cfg.pullups.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Pullups (reps)</th><th>♀ Bodyrows (reps)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2, 0].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≥ ${m[g]} stk.</td><td class="mono">≥ ${k[g]} stk.</td></tr>`).join("")}
          <tr><td><strong>-3</strong></td><td class="mono">&lt; ${m[0]} stk. / DQ</td><td class="mono">&lt; ${k[0]} stk. / DQ</td></tr>
        </tbody>
      </table>
    `;
  } else if (ex.id === "bench") {
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ 8–9 reps / 10–12 reps</th><th>♀ 8–9 reps / 10–12 reps</th></tr></thead>
        <tbody>
          <tr><td><strong>12</strong></td><td class="mono">– / 90 kg</td><td class="mono">– / 50 kg</td></tr>
          <tr><td><strong>10</strong></td><td class="mono">90 kg / 80 kg</td><td class="mono">50 kg / 45 kg</td></tr>
          <tr><td><strong>7</strong></td><td class="mono">80 kg / 70 kg</td><td class="mono">45 kg / 40 kg</td></tr>
          <tr><td><strong>4</strong></td><td class="mono">70 kg / 60 kg</td><td class="mono">40 kg / 35 kg</td></tr>
          <tr><td><strong>02</strong></td><td class="mono">60 kg / 50 kg</td><td class="mono">35 kg / 30 kg</td></tr>
          <tr><td><strong>00</strong></td><td class="mono">50 kg / –</td><td class="mono">30 kg / –</td></tr>
          <tr><td><strong>-3</strong></td><td class="mono">&lt; 8 reps el. &lt; 50 kg / DQ</td><td class="mono">&lt; 8 reps el. &lt; 30 kg / DQ</td></tr>
        </tbody>
      </table>
    `;
  } else if (ex.id === "run2400") {
    const m = cfg.run2400.Mand, k = cfg.run2400.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Mænd (min:sek)</th><th>♀ Kvinder (min:sek)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2, 0].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≤ ${formatSecondsToMmSs(m[g])}</td><td class="mono">≤ ${formatSecondsToMmSs(k[g])}</td></tr>`).join("")}
          <tr><td><strong>-3</strong></td><td class="mono">&gt; ${formatSecondsToMmSs(m[0])} / DQ</td><td class="mono">&gt; ${formatSecondsToMmSs(k[0])} / DQ</td></tr>
        </tbody>
      </table>
    `;
  }

  return `
    <div class="politi-guide-drawer mb-12">
      <div class="grid-2col" style="align-items:start;">
        <div>
          <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:#0f2b5c;margin-bottom:4px;">📋 Officiel instruktion &amp; krav</div>
          <p style="font-size:12.8px;line-height:1.48;margin-bottom:10px;">${esc(desc)}</p>
          ${tableHtml}
        </div>
        <div>
          <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:#0f2b5c;margin-bottom:6px;">🎬 Instruktionsvideo (YouTube)</div>
          ${embedUrl ? `
            <div class="politi-yt-wrap">
              <iframe src="${esc(embedUrl)}" title="${esc(ex.name)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
            </div>
            <div class="mt-4"><a href="${esc(rawYt)}" target="_blank" rel="noopener" class="help-text">Åbn på YouTube ↗</a></div>
          ` : `
            <div style="padding:16px;border:1.5px dashed #cbd5e1;border-radius:10px;background:#ffffff;text-align:center;">
              <div class="help-text">Intet YouTube-link indsat for <strong>${esc(ex.shortName)}</strong> endnu.</div>
              <div class="help-text mt-4" style="font-size:11px;">Indsæt linket under <strong>⚙️ Indstillinger → 📋 Kravtabeller &amp; Video</strong>, så vises videoen direkte her på både PC og iPad.</div>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

// ==================== 1. LYNHURTIGT 8-TALSLØB STOPUR (ZERO-LAG POINTERDOWN + RELOAD-SIKKER) ====================
export function openAgilityStopwatchModal({ athleteName, sex = "Mand", labSettings = null, existingTrials = ["", ""], onSaveTrial, onMarkDq = null }) {
  const cfg = getEffectivePolitiConfig(labSettings);
  let running = false;
  let startedAtEpoch = 0;
  let accumulatedMs = 0;
  let rafId = null;

  // Gendan evt. afbrudt stopur for samme deltager (hvis skærmen reloadede midt i forsøget)
  try {
    const saved = JSON.parse(localStorage.getItem(AGILITY_SW_KEY) || "null");
    if (saved && saved.athleteName === athleteName && (Date.now() - (saved.savedAt || 0) < 30 * 60 * 1000)) {
      running = Boolean(saved.running);
      startedAtEpoch = Number(saved.startedAtEpoch) || 0;
      accumulatedMs = Number(saved.accumulatedMs) || 0;
    }
  } catch {}

  const persistSw = () => {
    try {
      if (!running && accumulatedMs === 0) localStorage.removeItem(AGILITY_SW_KEY);
      else localStorage.setItem(AGILITY_SW_KEY, JSON.stringify({ athleteName, running, startedAtEpoch, accumulatedMs, savedAt: Date.now() }));
    } catch {}
  };

  const getElapsedMs = () => running ? (accumulatedMs + (Date.now() - startedAtEpoch)) : accumulatedMs;

  let backdrop = document.getElementById("politiAgilitySwBackdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "politiAgilitySwBackdrop";
    backdrop.className = "modal-backdrop ipad-allowed-modal no-print";
    document.body.appendChild(backdrop);
  }
  backdrop.classList.remove("hidden");

  const close = () => {
    if (rafId) cancelAnimationFrame(rafId);
    backdrop.classList.add("hidden");
  };

  const renderDigits = () => {
    const sec = Math.max(0, getElapsedMs() / 1000);
    const dEl = backdrop.querySelector("#agSwDigits");
    const gEl = backdrop.querySelector("#agSwLiveGrade");
    if (dEl) dEl.textContent = sec.toFixed(2).replace(".", ",") + " s";
    if (gEl) {
      if (sec < 1) {
        gEl.className = "politi-grade-badge politi-grade-hero g-none";
        gEl.textContent = "Klar";
      } else {
        const res = gradeAgility([sec], sex, cfg);
        gEl.className = `politi-grade-badge politi-grade-hero ${gradeCssClass(res.grade)}`;
        gEl.textContent = `Karakter: ${formatGrade(res.grade)}`;
      }
    }
  };

  const tick = () => {
    if (!running) return;
    renderDigits();
    rafId = requestAnimationFrame(tick);
  };

  const nextEmptyIdx = existingTrials[0] === "" || existingTrials[0] === undefined ? 0 : 1;

  backdrop.innerHTML = `
    <div class="modal-card" style="max-width:470px;">
      <div class="modal-header" style="background:#0b1c36;color:#ffffff;">
        <div>
          <h2 style="margin:0;font-size:16.5px;color:#ffffff;">⏱️ 8-talsløb Stopur</h2>
          <div style="font-size:12px;color:#cbd5e1;">${esc(athleteName)} (${normalizeSex(sex)})</div>
        </div>
        <button type="button" id="agSwCloseBtn" class="btn btn-ghost btn-sm" style="color:#ffffff;">✕</button>
      </div>
      <div class="modal-body" style="text-align:center;">
        <div class="politi-sw-display">
          <div id="agSwDigits" class="politi-sw-digits">0,00 s</div>
          <div class="mt-10"><span id="agSwLiveGrade" class="politi-grade-badge politi-grade-hero g-none">Klar</span></div>
        </div>

        <!-- Bred Start/Stop knap + lille firkantet ↺ Nulstil knap til højre (zero-lag pointerdown!) -->
        <div class="politi-sw-ctrl-row mt-12 mb-12">
          <button type="button" id="agSwToggleBtn" class="btn btn-primary politi-sw-start-btn">▶ START</button>
          <button type="button" id="agSwResetBtn" class="btn btn-secondary politi-sw-reset-sq" title="Nulstil stopur" aria-label="Nulstil stopur">↺</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;" class="mb-10">
          <button type="button" id="agSwSave0" class="btn ${nextEmptyIdx === 0 ? "btn-primary" : "btn-secondary"} btn-sm" style="height:42px;">
            💾 Gem i Forsøg #1 ${existingTrials[0] ? `(${existingTrials[0]}s)` : ""}
          </button>
          <button type="button" id="agSwSave1" class="btn ${nextEmptyIdx === 1 ? "btn-primary" : "btn-secondary"} btn-sm" style="height:42px;">
            💾 Gem i Forsøg #2 ${existingTrials[1] ? `(${existingTrials[1]}s)` : ""}
          </button>
        </div>

        <div style="display:flex;gap:8px;">
          <button type="button" id="agSwFoulBtn" class="btn btn-secondary btn-xs" style="flex:1;">⚠️ Kegleberøring (nulstil ur)</button>
          ${onMarkDq ? `<button type="button" id="agSwMarkDqBtn" class="btn btn-danger btn-xs" style="flex:1;">🚫 Markér som DQ (-3)</button>` : ""}
        </div>
      </div>
    </div>
  `;

  const togBtn = backdrop.querySelector("#agSwToggleBtn");
  const updateTogBtn = () => {
    togBtn.textContent = running ? "⏹ STOP" : (accumulatedMs > 0 ? "▶ FORTSÆT" : "▶ START");
    togBtn.style.background = running ? "#dc2626" : "#16a34a";
  };

  // Brug pointerdown for 0 ms forsinkelse på smartphone & iPad (ingen 300ms click-release delay!)
  const handleStartStop = (e) => {
    e.preventDefault();
    if (running) {
      accumulatedMs += Date.now() - startedAtEpoch;
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      renderDigits();
    } else {
      startedAtEpoch = Date.now();
      running = true;
      rafId = requestAnimationFrame(tick);
    }
    persistSw();
    updateTogBtn();
  };
  togBtn.addEventListener("pointerdown", handleStartStop, { passive: false });

  const doReset = () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    accumulatedMs = 0;
    startedAtEpoch = 0;
    persistSw();
    renderDigits();
    updateTogBtn();
  };
  backdrop.querySelector("#agSwResetBtn").onclick = doReset;
  backdrop.querySelector("#agSwFoulBtn").onclick = doReset;
  const dqSwBtn = backdrop.querySelector("#agSwMarkDqBtn");
  if (dqSwBtn && onMarkDq) {
    dqSwBtn.onclick = () => {
      if (!confirm(`Markér ${athleteName} som Diskvalificeret (DQ = -3) i 8-talsløb?`)) return;
      try { localStorage.removeItem(AGILITY_SW_KEY); } catch {}
      onMarkDq();
      close();
    };
  }

  const commitIdx = (idx) => {
    if (running) {
      accumulatedMs += Date.now() - startedAtEpoch;
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
    }
    const sec = +(accumulatedMs / 1000).toFixed(2);
    if (sec <= 0) return alert("Start og stop uret først.");
    const prevTrial = existingTrials?.[idx];
    if (prevTrial !== "" && prevTrial !== null && prevTrial !== undefined) {
      if (!confirm(`Der står allerede ${prevTrial} sek. i Forsøg #${idx + 1} for ${athleteName}.\n\nVil du overskrive med ${sec.toFixed(2).replace(".", ",")} sek.?`)) {
        return;
      }
    }
    try { localStorage.removeItem(AGILITY_SW_KEY); } catch {}
    if (onSaveTrial) onSaveTrial(idx, sec);
    close();
  };

  backdrop.querySelector("#agSwSave0").onclick = () => commitIdx(0);
  backdrop.querySelector("#agSwSave1").onclick = () => commitIdx(1);
  backdrop.querySelector("#agSwCloseBtn").onclick = close;

  updateTogBtn();
  renderDigits();
  if (running) rafId = requestAnimationFrame(tick);
}

// ==================== 2. FULDSKÆRMS 2400 M HEAT-TIDTAGNING (OFFLINE- & RELOAD-SIKKER) ====================
export function openRun2400HeatModal({ roster = [], labSettings = null, onCommitResults }) {
  const cfg = getEffectivePolitiConfig(labSettings);
  let trackLenM = 400;
  let running = false;
  let startedAtEpoch = 0;
  let accumulatedMs = 0;
  let timerInt = null;

  const selectedIds = new Set(roster.map((r) => r.id));
  const runnerState = new Map();
  for (const r of roster) {
    runnerState.set(r.id, { laps: 0, lapTimes: [], finishedSec: null });
  }

  // Gendan aktivt heat fra localStorage hvis browseren gik offline, sov eller reloadede!
  try {
    const saved = JSON.parse(localStorage.getItem(HEAT_STORAGE_KEY) || "null");
    if (saved && (Date.now() - (saved.savedAt || 0) < 4 * 60 * 60 * 1000)) {
      const rosterIds = new Set(roster.map((r) => r.id));
      const overlap = (saved.selectedIds || []).some((id) => rosterIds.has(id));
      if (overlap) {
        if (saved.trackLenM > 0) trackLenM = Number(saved.trackLenM);
        running = Boolean(saved.running);
        startedAtEpoch = Number(saved.startedAtEpoch) || 0;
        accumulatedMs = Number(saved.accumulatedMs) || 0;
        if (Array.isArray(saved.selectedIds) && saved.selectedIds.length) {
          selectedIds.clear();
          saved.selectedIds.forEach((id) => { if (rosterIds.has(id)) selectedIds.add(id); });
        }
        if (saved.runnerState && typeof saved.runnerState === "object") {
          for (const [id, st] of Object.entries(saved.runnerState)) {
            if (runnerState.has(id)) runnerState.set(id, st);
          }
        }
      }
    }
  } catch {}

  const getElapsedSec = () => {
    const ms = running ? (accumulatedMs + (Date.now() - startedAtEpoch)) : accumulatedMs;
    return Math.max(0, ms / 1000);
  };

  const persistHeat = () => {
    try {
      const obj = {
        savedAt: Date.now(),
        trackLenM,
        running,
        startedAtEpoch,
        accumulatedMs,
        selectedIds: Array.from(selectedIds),
        runnerState: Object.fromEntries(runnerState.entries())
      };
      localStorage.setItem(HEAT_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  };

  const clearPersistedHeat = () => {
    try { localStorage.removeItem(HEAT_STORAGE_KEY); } catch {}
  };

  let backdrop = document.getElementById("politiHeat2400Backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "politiHeat2400Backdrop";
    backdrop.className = "politi-heat-fullscreen ipad-allowed-modal no-print";
    document.body.appendChild(backdrop);
  }
  backdrop.className = "politi-heat-fullscreen ipad-allowed-modal no-print";
  backdrop.classList.remove("hidden");

  const close = () => {
    if (timerInt) clearInterval(timerInt);
    backdrop.classList.add("hidden");
  };

  const updateClockDom = () => {
    const el = backdrop.querySelector("#heatClockDigits");
    if (el) el.textContent = formatSecondsToMmSs(Math.floor(getElapsedSec()));
  };

  const ensureInterval = () => {
    if (timerInt) clearInterval(timerInt);
    if (running) {
      timerInt = setInterval(updateClockDom, 200);
    }
  };

  const renderModal = () => {
    const curSec = getElapsedSec();
    const isStarted = running || curSec > 0;
    const totalLaps = Math.max(1, +(2400 / Math.max(50, trackLenM)).toFixed(2));
    const totalLapsCeil = Math.ceil(2400 / Math.max(50, trackLenM));
    const activeRunners = roster.filter((r) => selectedIds.has(r.id));
    const finishedCount = activeRunners.filter((r) => runnerState.get(r.id)?.finishedSec !== null).length;

    backdrop.innerHTML = `
      <div class="politi-heat-fs-shell">
        <div class="politi-heat-fs-head">
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            <div>
              <div style="font-size:11px;font-weight:800;color:#93c5fd;text-transform:uppercase;letter-spacing:0.04em;">🏃 2400 METER HEAT-TIDTAGNING · GEMMES LØBENDE OFFLINE</div>
              <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;">
                <span id="heatClockDigits" class="mono" style="font-size:44px;font-weight:900;color:#fde047;line-height:1.05;">${formatSecondsToMmSs(Math.floor(curSec))}</span>
                <span style="font-size:13px;color:#cbd5e1;font-weight:700;">${activeRunners.length} løbere · ${finishedCount} i mål · Omgang: ${trackLenM} m (${totalLaps} omg.)</span>
              </div>
            </div>
          </div>

          <div class="btn-group" style="gap:8px;flex-wrap:wrap;">
            <div style="display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,0.1);padding:4px 8px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);">
              <button type="button" id="heat400Btn" class="btn btn-xs ${trackLenM === 400 ? "btn-primary" : "btn-secondary"}" style="${trackLenM === 400 ? "background:#eab308;color:#0b1c36;font-weight:900;" : ""}">400 m</button>
              <input id="heatTrackLenInp" type="number" min="50" max="2400" step="10" class="compact-input mono" style="width:72px;height:28px;text-align:center;" value="${trackLenM}" title="Angiv egen omgangslængde i meter" />
              <span style="font-size:11.5px;color:#e2e8f0;font-weight:700;">m / omg.</span>
            </div>

            <button type="button" id="heatStartStopBtn" class="btn btn-primary" style="min-width:150px;height:46px;font-size:16px;font-weight:900;touch-action:manipulation;background:${running ? "#dc2626" : "#16a34a"};">
              ${running ? "⏸ PAUSE" : (curSec > 0 ? "▶ FORTSÆT" : "▶ START HEAT")}
            </button>
            <button type="button" id="heatResetBtn" class="btn btn-secondary" style="width:46px;height:46px;font-size:18px;font-weight:900;padding:0;" title="Nulstil heat">↺</button>
            <button type="button" id="heatCloseBtn" class="btn btn-ghost btn-sm" style="color:#ffffff;border-color:rgba(255,255,255,0.3);">✕ Luk</button>
          </div>
        </div>

        <div class="politi-heat-fs-body">
          ${!isStarted ? `
            <div class="mb-12" style="background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:10px 14px;">
              <div style="font-size:12px;font-weight:800;color:#0f2b5c;margin-bottom:6px;">Vælg løbere i dette heat (${activeRunners.length} valgt):</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${roster.map((r) => `
                  <label class="checkbox-inline" style="padding:4px 10px;border-radius:999px;border:1px solid ${selectedIds.has(r.id) ? "#0f2b5c" : "#cbd5e1"};background:${selectedIds.has(r.id) ? "#e3ecf9" : "#f8fafc"};font-weight:700;color:#0b1c36;">
                    <input type="checkbox" class="heat-pick-chk" value="${esc(r.id)}" ${selectedIds.has(r.id) ? "checked" : ""} />
                    <span>${esc(r.name)} (${r.sex === "Kvinde" ? "K" : "M"})</span>
                  </label>
                `).join("")}
              </div>
            </div>
          ` : ""}

          <div class="politi-heat-fs-grid">
            ${activeRunners.map((r) => {
              const st = runnerState.get(r.id);
              const isDone = st.finishedSec !== null;
              const ev = isDone ? gradeRun2400(st.finishedSec, r.sex, cfg) : null;
              const distRunM = st.laps * trackLenM;
              const estTotalSec = (!isDone && distRunM > 0 && st.lapTimes.length)
                ? Math.round((st.lapTimes[st.lapTimes.length - 1] / distRunM) * 2400)
                : null;
              return `
                <div class="politi-runner-card ${isDone ? "is-finished" : ""}">
                  <div class="flex-between mb-6">
                    <strong style="font-size:14.5px;">${esc(r.name)} <span class="help-text">(${r.sex === "Kvinde" ? "K" : "M"})</span></strong>
                    ${isDone
                      ? `<span class="politi-grade-badge politi-grade-hero ${gradeCssClass(ev.grade)}" style="font-size:14px;padding:3px 10px;">${ev.formatted} · ${formatGrade(ev.grade)}</span>`
                      : `<span class="badge badge-neutral mono" style="font-size:12px;">Omg. ${st.laps}/${totalLapsCeil} (${distRunM} m)</span>`
                    }
                  </div>
                  ${estTotalSec ? `<div class="help-text mb-6" style="font-size:11.5px;">Est. sluttid: <strong class="mono">${formatSecondsToMmSs(estTotalSec)}</strong></div>` : ""}
                  <div class="btn-group" style="width:100%;">
                    ${!isDone ? `
                      <button type="button" class="btn btn-secondary heat-lap-btn" data-rid="${esc(r.id)}" style="flex:1;height:42px;font-weight:800;touch-action:manipulation;" ${!isStarted ? "disabled" : ""}>+ Omgang</button>
                      <button type="button" class="btn btn-primary heat-fin-btn" data-rid="${esc(r.id)}" style="flex:1;height:42px;font-weight:900;background:#16a34a;touch-action:manipulation;" ${!isStarted ? "disabled" : ""}>🏁 I MÅL</button>
                    ` : `
                      <button type="button" class="btn btn-ghost btn-xs heat-undo-btn" data-rid="${esc(r.id)}">↩ Fortryd mål</button>
                    `}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="politi-heat-fs-footer">
          <span class="help-text">💾 Alle omgange og sluttider gemmes lokalt ved hvert tryk — intet går tabt ved offline eller reload.</span>
          <div class="btn-group">
            <button type="button" id="heatCancelBtn" class="btn btn-ghost btn-sm">Luk (bevar aktivt heat)</button>
            <button type="button" id="heatSaveAllBtn" class="btn btn-primary" ${finishedCount === 0 ? "disabled" : ""}>
              ✓ Gem ${finishedCount} sluttid${finishedCount === 1 ? "" : "er"} i testrunden
            </button>
          </div>
        </div>
      </div>
    `;

    backdrop.querySelector("#heatCloseBtn").onclick = close;
    backdrop.querySelector("#heatCancelBtn").onclick = close;

    backdrop.querySelector("#heat400Btn").onclick = () => { trackLenM = 400; persistHeat(); renderModal(); };
    backdrop.querySelector("#heatTrackLenInp").onchange = (e) => {
      const v = Math.max(50, Math.min(2400, Math.round(Number(e.target.value) || 400)));
      trackLenM = v;
      persistHeat();
      renderModal();
    };

    backdrop.querySelectorAll(".heat-pick-chk").forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) selectedIds.add(chk.value);
        else selectedIds.delete(chk.value);
        persistHeat();
        renderModal();
      };
    });

    const startStopEl = backdrop.querySelector("#heatStartStopBtn");
    startStopEl.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (running) {
        accumulatedMs += Date.now() - startedAtEpoch;
        running = false;
      } else {
        startedAtEpoch = Date.now();
        running = true;
      }
      persistHeat();
      ensureInterval();
      renderModal();
    }, { passive: false });

    backdrop.querySelector("#heatResetBtn").onclick = () => {
      if (getElapsedSec() > 0 && !confirm("Nulstil heat-uret og alle registrerede omgange?")) return;
      running = false;
      if (timerInt) clearInterval(timerInt);
      accumulatedMs = 0;
      startedAtEpoch = 0;
      for (const st of runnerState.values()) { st.laps = 0; st.lapTimes = []; st.finishedSec = null; }
      clearPersistedHeat();
      renderModal();
    };

    backdrop.querySelectorAll(".heat-lap-btn").forEach((b) => {
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (b.disabled) return;
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        const nowSec = Math.max(1, Math.round(getElapsedSec()));
        st.laps++;
        st.lapTimes.push(nowSec);
        if (st.laps * trackLenM >= 2400) st.finishedSec = nowSec;
        persistHeat();
        renderModal();
      }, { passive: false });
    });

    backdrop.querySelectorAll(".heat-fin-btn").forEach((b) => {
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (b.disabled) return;
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        st.finishedSec = Math.max(1, Math.round(getElapsedSec()));
        persistHeat();
        renderModal();
      }, { passive: false });
    });

    backdrop.querySelectorAll(".heat-undo-btn").forEach((b) => {
      b.onclick = () => {
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        st.finishedSec = null;
        persistHeat();
        renderModal();
      };
    });

    backdrop.querySelector("#heatSaveAllBtn").onclick = () => {
      const results = [];
      const overwrites = [];
      for (const r of activeRunners) {
        const st = runnerState.get(r.id);
        if (st?.finishedSec !== null) {
          results.push({ id: r.id, sec: st.finishedSec, str: formatSecondsToMmSs(st.finishedSec) });
          if (r.existingSec) overwrites.push(`${r.name} (har ${formatSecondsToMmSs(r.existingSec)} → ny ${formatSecondsToMmSs(st.finishedSec)})`);
        }
      }
      if (overwrites.length) {
        if (!confirm(`Følgende løbere har allerede en registreret 2400 m tid:\n• ${overwrites.join("\n• ")}\n\nVil du overskrive de eksisterende tider?`)) {
          return;
        }
      }
      if (results.length && onCommitResults) onCommitResults(results);
      running = false;
      clearPersistedHeat();
      close();
    };
  };

  ensureInterval();
  renderModal();
}
