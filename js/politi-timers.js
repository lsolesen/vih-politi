// js/politi-timers.js — Integreret Stopur til 8-talsløb, Multi-løber Heat-stopur til 2400 m & Øvelsesguide m. YouTube-video
import {
  POLITI_EXERCISES,
  getEffectivePolitiConfig,
  gradeAgility,
  gradeRun2400,
  formatGrade,
  gradeCssClass,
  formatSecondsToMmSs,
  normalizeSex
} from "./politi-grading.js?v=3";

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
          ${[12, 10, 7, 4, 2].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≤ ${Number(m[g]).toFixed(1).replace(".", ",")} s</td><td class="mono">≤ ${Number(k[g]).toFixed(1).replace(".", ",")} s</td></tr>`).join("")}
        </tbody>
      </table>
    `;
  } else if (ex.id === "longjump") {
    const m = cfg.longjump.Mand, k = cfg.longjump.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Mænd (cm, 5 cm nedr.)</th><th>♀ Kvinder (cm, 5 cm nedr.)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≥ ${m[g]} cm</td><td class="mono">≥ ${k[g]} cm</td></tr>`).join("")}
        </tbody>
      </table>
    `;
  } else if (ex.id === "pullups") {
    const m = cfg.pullups.Mand, k = cfg.pullups.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Pullups (reps)</th><th>♀ Bodyrows (reps)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≥ ${m[g]} stk.</td><td class="mono">≥ ${k[g]} stk.</td></tr>`).join("")}
        </tbody>
      </table>
    `;
  } else if (ex.id === "bench") {
    const bm = cfg.bench.Mand, bk = cfg.bench.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ 8–9 reps / 10–12 reps</th><th>♀ 8–9 reps / 10–12 reps</th></tr></thead>
        <tbody>
          <tr><td><strong>12</strong></td><td class="mono">– / 90 kg</td><td class="mono">– / 50 kg</td></tr>
          <tr><td><strong>10</strong></td><td class="mono">90 kg / 80 kg</td><td class="mono">50 kg / 45 kg</td></tr>
          <tr><td><strong>7</strong></td><td class="mono">80 kg / 70 kg</td><td class="mono">45 kg / 40 kg</td></tr>
          <tr><td><strong>4</strong></td><td class="mono">70 kg / 60 kg</td><td class="mono">40 kg / 35 kg</td></tr>
          <tr><td><strong>02</strong></td><td class="mono">60 kg / 50 kg</td><td class="mono">35 kg / 30 kg</td></tr>
        </tbody>
      </table>
    `;
  } else if (ex.id === "run2400") {
    const m = cfg.run2400.Mand, k = cfg.run2400.Kvinde;
    tableHtml = `
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Karakter</th><th>♂ Mænd (min:sek)</th><th>♀ Kvinder (min:sek)</th></tr></thead>
        <tbody>
          ${[12, 10, 7, 4, 2].map((g) => `<tr><td><strong>${formatGrade(g)}</strong></td><td class="mono">≤ ${formatSecondsToMmSs(m[g])}</td><td class="mono">≤ ${formatSecondsToMmSs(k[g])}</td></tr>`).join("")}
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

// ==================== 1. INTEGRERET 8-TALSLØB STOPUR (MODAL PR. DELTAGER) ====================
export function openAgilityStopwatchModal({ athleteName, sex = "Mand", labSettings = null, existingTrials = ["", ""], onSaveTrial }) {
  const cfg = getEffectivePolitiConfig(labSettings);
  let running = false;
  let startPerf = 0;
  let elapsedMs = 0;
  let rafId = null;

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
    const sec = elapsedMs / 1000;
    const dEl = backdrop.querySelector("#agSwDigits");
    const gEl = backdrop.querySelector("#agSwLiveGrade");
    if (dEl) dEl.textContent = sec.toFixed(2).replace(".", ",") + " s";
    if (gEl) {
      if (sec < 1) {
        gEl.className = "politi-grade-badge g-none";
        gEl.textContent = "Klar";
      } else {
        const res = gradeAgility([sec], sex, cfg);
        gEl.className = `politi-grade-badge ${gradeCssClass(res.grade)}`;
        gEl.textContent = `Karakter: ${formatGrade(res.grade)}`;
      }
    }
  };

  const tick = () => {
    if (!running) return;
    elapsedMs = performance.now() - startPerf;
    renderDigits();
    rafId = requestAnimationFrame(tick);
  };

  const nextEmptyIdx = existingTrials[0] === "" || existingTrials[0] === undefined ? 0 : 1;

  backdrop.innerHTML = `
    <div class="modal-card" style="max-width:460px;">
      <div class="modal-header" style="background:#0b1c36;color:#ffffff;">
        <div>
          <h2 style="margin:0;font-size:16px;color:#ffffff;">⏱️ 8-talsløb Stopur</h2>
          <div style="font-size:12px;color:#cbd5e1;">${esc(athleteName)} (${normalizeSex(sex)})</div>
        </div>
        <button type="button" id="agSwCloseBtn" class="btn btn-ghost btn-sm" style="color:#ffffff;">✕</button>
      </div>
      <div class="modal-body" style="text-align:center;">
        <div class="politi-sw-display">
          <div id="agSwDigits" class="politi-sw-digits">0,00 s</div>
          <div class="mt-8"><span id="agSwLiveGrade" class="politi-grade-badge g-none">Klar</span></div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;" class="mt-12 mb-12">
          <button type="button" id="agSwToggleBtn" class="btn btn-primary" style="height:54px;font-size:17px;font-weight:900;background:#16a34a;">▶ START</button>
          <button type="button" id="agSwResetBtn" class="btn btn-secondary" style="height:54px;font-size:15px;font-weight:800;">↺ Nulstil</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;" class="mb-10">
          <button type="button" id="agSwSave0" class="btn ${nextEmptyIdx === 0 ? "btn-primary" : "btn-secondary"} btn-sm" style="height:40px;">
            💾 Gem i Forsøg #1 ${existingTrials[0] ? `(${existingTrials[0]}s)` : ""}
          </button>
          <button type="button" id="agSwSave1" class="btn ${nextEmptyIdx === 1 ? "btn-primary" : "btn-secondary"} btn-sm" style="height:40px;">
            💾 Gem i Forsøg #2 ${existingTrials[1] ? `(${existingTrials[1]}s)` : ""}
          </button>
        </div>

        <button type="button" id="agSwFoulBtn" class="btn btn-danger btn-xs" style="width:100%;">⚠️ Kegleberøring / Ugyldigt forsøg (nulstil uden at gemme)</button>
      </div>
    </div>
  `;

  const togBtn = backdrop.querySelector("#agSwToggleBtn");
  const updateTogBtn = () => {
    togBtn.textContent = running ? "⏹ STOP" : (elapsedMs > 0 ? "▶ FORTSÆT" : "▶ START");
    togBtn.style.background = running ? "#dc2626" : "#16a34a";
  };

  togBtn.onclick = () => {
    if (running) {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      elapsedMs = performance.now() - startPerf;
      renderDigits();
    } else {
      running = true;
      startPerf = performance.now() - elapsedMs;
      rafId = requestAnimationFrame(tick);
    }
    updateTogBtn();
  };

  backdrop.querySelector("#agSwResetBtn").onclick = () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    elapsedMs = 0;
    renderDigits();
    updateTogBtn();
  };

  backdrop.querySelector("#agSwFoulBtn").onclick = () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    elapsedMs = 0;
    renderDigits();
    updateTogBtn();
  };

  const commitIdx = (idx) => {
    if (running) {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      elapsedMs = performance.now() - startPerf;
    }
    const sec = +(elapsedMs / 1000).toFixed(2);
    if (sec <= 0) return alert("Start og stop uret først.");
    if (onSaveTrial) onSaveTrial(idx, sec);
    close();
  };

  backdrop.querySelector("#agSwSave0").onclick = () => commitIdx(0);
  backdrop.querySelector("#agSwSave1").onclick = () => commitIdx(1);
  backdrop.querySelector("#agSwCloseBtn").onclick = close;
}

// ==================== 2. MULTI-LØBER HEAT-STOPUR TIL 2400 METER ====================
export function openRun2400HeatModal({ roster = [], labSettings = null, onCommitResults }) {
  // roster: [{ id, name, sex, existingSec }]
  const cfg = getEffectivePolitiConfig(labSettings);
  let trackLenM = 400; // 400m (6 omgange) | 200m (12 omgange)
  let running = false;
  let startPerf = 0;
  let elapsedSec = 0;
  let timerInt = null;

  const selectedIds = new Set(roster.map((r) => r.id));
  const runnerState = new Map();
  for (const r of roster) {
    runnerState.set(r.id, { laps: 0, lapTimes: [], finishedSec: null });
  }

  let backdrop = document.getElementById("politiHeat2400Backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "politiHeat2400Backdrop";
    backdrop.className = "modal-backdrop ipad-allowed-modal no-print";
    document.body.appendChild(backdrop);
  }
  backdrop.classList.remove("hidden");

  const close = () => {
    if (timerInt) clearInterval(timerInt);
    backdrop.classList.add("hidden");
  };

  const updateClockDom = () => {
    const el = backdrop.querySelector("#heatClockDigits");
    if (el) el.textContent = formatSecondsToMmSs(Math.floor(elapsedSec));
  };

  const renderModal = () => {
    const totalLaps = Math.round(2400 / trackLenM);
    const activeRunners = roster.filter((r) => selectedIds.has(r.id));
    const finishedCount = activeRunners.filter((r) => runnerState.get(r.id)?.finishedSec !== null).length;

    backdrop.innerHTML = `
      <div class="modal-card modal-lg" style="max-width:860px;">
        <div class="modal-header" style="background:#0b1c36;color:#ffffff;">
          <div>
            <h2 style="margin:0;font-size:17px;color:#ffffff;">🏃 2400 m Heat-Tidtagning</h2>
            <div style="font-size:12px;color:#cbd5e1;">${activeRunners.length} løbere i heatet · ${finishedCount} i mål</div>
          </div>
          <button type="button" id="heatCloseBtn" class="btn btn-ghost btn-sm" style="color:#ffffff;">✕</button>
        </div>

        <div class="modal-body">
          <!-- Top Clock & Track Length Bar -->
          <div class="politi-heat-topbar mb-12">
            <div>
              <div style="font-size:11px;font-weight:800;color:#93c5fd;text-transform:uppercase;">FÆLLES HEAT-UR</div>
              <div id="heatClockDigits" class="mono" style="font-size:38px;font-weight:900;color:#ffffff;line-height:1.1;">${formatSecondsToMmSs(Math.floor(elapsedSec))}</div>
            </div>

            <div class="btn-group">
              <div class="file-mode-switch">
                <button type="button" class="file-mode-btn ${trackLenM === 400 ? "active" : ""}" data-track="400">400 m bane (6 omg.)</button>
                <button type="button" class="file-mode-btn ${trackLenM === 200 ? "active" : ""}" data-track="200">200 m hal (12 omg.)</button>
              </div>
              <button type="button" id="heatStartStopBtn" class="btn btn-primary" style="min-width:130px;height:44px;font-size:15px;font-weight:900;background:${running ? "#dc2626" : "#16a34a"};">
                ${running ? "⏸ PAUSE" : (elapsedSec > 0 ? "▶ FORTSÆT" : "▶ START HEAT")}
              </button>
              <button type="button" id="heatResetBtn" class="btn btn-secondary btn-sm">↺ Nulstil</button>
            </div>
          </div>

          <!-- Runner Selection (before start) -->
          ${!running && elapsedSec === 0 ? `
            <div class="mb-10" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:8px 11px;">
              <div style="font-size:11.5px;font-weight:800;color:#475569;margin-bottom:6px;">Vælg løbere i dette heat:</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${roster.map((r) => `
                  <label class="checkbox-inline" style="padding:3px 9px;border-radius:999px;border:1px solid ${selectedIds.has(r.id) ? "#0f2b5c" : "#cbd5e1"};background:${selectedIds.has(r.id) ? "#e3ecf9" : "#fff"};font-weight:700;color:#0b1c36;">
                    <input type="checkbox" class="heat-pick-chk" value="${esc(r.id)}" ${selectedIds.has(r.id) ? "checked" : ""} />
                    <span>${esc(r.name)} (${r.sex === "Kvinde" ? "K" : "M"})</span>
                  </label>
                `).join("")}
              </div>
            </div>
          ` : ""}

          <!-- Runner Cards Grid -->
          <div class="politi-heat-grid mb-12">
            ${activeRunners.map((r) => {
              const st = runnerState.get(r.id);
              const isDone = st.finishedSec !== null;
              const ev = isDone ? gradeRun2400(st.finishedSec, r.sex, cfg) : null;
              const estTotalSec = (!isDone && st.laps > 0 && st.lapTimes.length)
                ? Math.round((st.lapTimes[st.lapTimes.length - 1] / st.laps) * totalLaps)
                : null;
              return `
                <div class="politi-runner-card ${isDone ? "is-finished" : ""}">
                  <div class="flex-between mb-6">
                    <strong>${esc(r.name)} <span class="help-text">(${r.sex === "Kvinde" ? "K" : "M"})</span></strong>
                    ${isDone
                      ? `<span class="politi-grade-badge ${gradeCssClass(ev.grade)}">${ev.formatted} (${formatGrade(ev.grade)})</span>`
                      : `<span class="badge badge-neutral mono">Omg. ${st.laps}/${totalLaps}</span>`
                    }
                  </div>
                  ${estTotalSec ? `<div class="help-text mb-6" style="font-size:11px;">Estimeret sluttid: <strong class="mono">${formatSecondsToMmSs(estTotalSec)}</strong></div>` : ""}
                  <div class="btn-group" style="width:100%;">
                    ${!isDone ? `
                      <button type="button" class="btn btn-secondary btn-sm heat-lap-btn" data-rid="${esc(r.id)}" style="flex:1;" ${elapsedSec <= 0 ? "disabled" : ""}>+ Omgang</button>
                      <button type="button" class="btn btn-primary btn-sm heat-fin-btn" data-rid="${esc(r.id)}" style="flex:1;background:#16a34a;" ${elapsedSec <= 0 ? "disabled" : ""}>🏁 I MÅL</button>
                    ` : `
                      <button type="button" class="btn btn-ghost btn-xs heat-undo-btn" data-rid="${esc(r.id)}">↩ Fortryd mål</button>
                    `}
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="flex-between" style="border-top:1px solid #e2e8f0;padding-top:10px;">
            <span class="help-text">Alle løbere markeret <strong>🏁 I MÅL</strong> gemmes direkte i testrunden.</span>
            <div class="btn-group">
              <button type="button" id="heatCancelBtn" class="btn btn-ghost btn-sm">Annuller</button>
              <button type="button" id="heatSaveAllBtn" class="btn btn-primary" ${finishedCount === 0 ? "disabled" : ""}>
                ✓ Gem ${finishedCount} sluttid${finishedCount === 1 ? "" : "er"} i testrunden
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    backdrop.querySelector("#heatCloseBtn").onclick = close;
    backdrop.querySelector("#heatCancelBtn").onclick = close;

    backdrop.querySelectorAll("[data-track]").forEach((b) => {
      b.onclick = () => { trackLenM = Number(b.dataset.track); renderModal(); };
    });
    backdrop.querySelectorAll(".heat-pick-chk").forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) selectedIds.add(chk.value);
        else selectedIds.delete(chk.value);
        renderModal();
      };
    });

    backdrop.querySelector("#heatStartStopBtn").onclick = () => {
      if (running) {
        running = false;
        if (timerInt) clearInterval(timerInt);
        elapsedSec = (performance.now() - startPerf) / 1000;
      } else {
        running = true;
        startPerf = performance.now() - elapsedSec * 1000;
        timerInt = setInterval(() => {
          elapsedSec = (performance.now() - startPerf) / 1000;
          updateClockDom();
        }, 200);
      }
      renderModal();
    };

    backdrop.querySelector("#heatResetBtn").onclick = () => {
      if (elapsedSec > 0 && !confirm("Nulstil heat-uret og alle registrerede omgange?")) return;
      running = false;
      if (timerInt) clearInterval(timerInt);
      elapsedSec = 0;
      for (const st of runnerState.values()) { st.laps = 0; st.lapTimes = []; st.finishedSec = null; }
      renderModal();
    };

    backdrop.querySelectorAll(".heat-lap-btn").forEach((b) => {
      b.onclick = () => {
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        st.laps++;
        st.lapTimes.push(Math.round(elapsedSec));
        if (st.laps >= totalLaps) st.finishedSec = Math.round(elapsedSec);
        renderModal();
      };
    });
    backdrop.querySelectorAll(".heat-fin-btn").forEach((b) => {
      b.onclick = () => {
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        st.finishedSec = Math.max(1, Math.round(elapsedSec));
        renderModal();
      };
    });
    backdrop.querySelectorAll(".heat-undo-btn").forEach((b) => {
      b.onclick = () => {
        const st = runnerState.get(b.dataset.rid);
        if (!st) return;
        st.finishedSec = null;
        renderModal();
      };
    });

    backdrop.querySelector("#heatSaveAllBtn").onclick = () => {
      const results = [];
      for (const r of activeRunners) {
        const st = runnerState.get(r.id);
        if (st?.finishedSec !== null) {
          results.push({ id: r.id, sec: st.finishedSec, str: formatSecondsToMmSs(st.finishedSec) });
        }
      }
      if (results.length && onCommitResults) onCommitResults(results);
      close();
    };
  };

  renderModal();
}
