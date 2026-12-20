// js/views/tests-hub-view.js — Hold-testrunder & Station-indtastning til Politi Test Lab (inkl. iPad QR)
import {
  POLITI_EXERCISES,
  getEffectivePolitiConfig,
  getSelectableBenchWeights,
  evaluatePolitiSession,
  formatGrade,
  gradeCssClass,
  parseMmSsToSeconds,
  formatSecondsToMmSs,
  normalizeSex,
  renderGradeWithRawHtml,
  formatCompactExerciseRaw
} from "../politi-grading.js?v=21";
import {
  createNewTestSession,
  recomputeTestSessionMetrics,
  upsertPlannedRoundOnTeam,
  removePlannedRoundFromTeam,
  normalizeNestedTagPath,
  stampPolitiField,
  uid
} from "../storage.js?v=21";
import { pushLocalExerciseToLiveSessions } from "../ipad-helper.js?v=21";
import { captureCurrentFocusBeforeRender, restorePendingFocus } from "../focus-guard.js?v=21";
import { openBatchFeedbackModal } from "./overview-report-view.js?v=21";
import { renderExerciseGuideHtml, openAgilityStopwatchModal, openRun2400HeatModal } from "../politi-timers.js?v=21";

let selectedTeamId = "";
let selectedRoundKey = "";
let activeStationId = "all"; // 'all' | 'warmup' | 'agility' | 'longjump' | 'pullups' | 'bench' | 'run2400'
let showNewRoundForm = false;
let showStationGuide = false;

export function setTestsHubActiveTeam(teamId) {
  selectedTeamId = teamId || "";
  selectedRoundKey = "";
  showNewRoundForm = false;
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderTestsHubView({
  container,
  state,
  onSelectAthleteTest,
  onOpenRoundIpadQr,
  onMutate,
  onClosePage
}) {
  if (!container) return;
  captureCurrentFocusBeforeRender(container);

  const teams = state.labSettings?.teams || [];
  if (!selectedTeamId || !teams.some((t) => t.id === selectedTeamId)) {
    selectedTeamId = teams[0]?.id || "";
  }
  const activeTeam = teams.find((t) => t.id === selectedTeamId) || null;
  const teamTagLow = normalizeNestedTagPath(activeTeam?.tag || activeTeam?.name || "").toLowerCase();

  const teamMembers = (state.athletes || [])
    .filter((a) => !a.profile?.archived && (state.labSettings?.showExamples !== false || a.profile?.category !== "Eksempel"))
    .filter((a) => !teamTagLow || (a.profile?.tags || []).some((t) => normalizeNestedTagPath(t).toLowerCase() === teamTagLow))
    .sort((a, b) => (a.profile?.name || "").localeCompare(b.profile?.name || "", "da"));

  // Collect all rounds on team (planned + existing)
  const rMap = new Map();
  for (const pr of activeTeam?.plannedRounds || []) {
    const lbl = String(pr.roundLabel || pr.name || "Test #1").trim();
    rMap.set(lbl.toLowerCase(), { key: lbl.toLowerCase(), roundLabel: lbl, date: pr.date || "", tester: pr.tester || "" });
  }
  for (const a of teamMembers) {
    for (const t of a.tests || []) {
      const lbl = String(t.roundLabel || t.name || "Test #1").trim();
      const k = lbl.toLowerCase();
      if (!rMap.has(k)) rMap.set(k, { key: k, roundLabel: lbl, date: t.date || "", tester: t.equipment?.tester || "" });
    }
  }
  const rounds = Array.from(rMap.values()).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  if (!selectedRoundKey || !rounds.some((r) => r.key === selectedRoundKey)) {
    selectedRoundKey = rounds[rounds.length - 1]?.key || "";
  }
  const activeRound = rounds.find((r) => r.key === selectedRoundKey) || null;
  const cfg = getEffectivePolitiConfig(state.labSettings);

  const rerenderSelf = () => renderTestsHubView({ container, state, onSelectAthleteTest, onOpenRoundIpadQr, onMutate, onClosePage });

  const ensureRoundOnAth = (ath) => {
    let t = (ath.tests || []).find((x) => (x.roundLabel || x.name || "").trim().toLowerCase() === activeRound.key);
    if (!t) {
      t = createNewTestSession(ath, state.labSettings, {
        name: activeRound.roundLabel,
        roundLabel: activeRound.roundLabel,
        date: activeRound.date || new Date().toISOString().slice(0, 10),
        tester: activeRound.tester || ""
      });
      ath.tests = ath.tests || [];
      ath.tests.push(t);
    }
    return t;
  };

  container.innerHTML = `
    <div class="sticky-hub-deck">
      <div class="hub-filter-bar-card">
        <div class="hub-filter-row">
          <span class="hub-page-badge">📋 Testrunder</span>
          <select id="thTeamSel" class="select-input hub-sel-sm" style="min-width:190px;font-weight:800;">
            ${teams.map((t) => `<option value="${esc(t.id)}" ${t.id === selectedTeamId ? "selected" : ""}>🏟️ ${esc(t.name)}</option>`).join("")}
          </select>
          <select id="thRoundSel" class="select-input hub-sel-sm" style="min-width:190px;font-weight:800;">
            ${rounds.length ? rounds.map((r) => `<option value="${esc(r.key)}" ${r.key === selectedRoundKey ? "selected" : ""}>📅 ${esc(r.roundLabel)} (${esc(r.date || "–")})</option>`).join("") : `<option value="">Ingen testrunder endnu</option>`}
          </select>
          <div class="hub-filter-right">
            <button type="button" id="thOpenNewRoundBtn" class="btn btn-secondary btn-sm">+ Ny runde</button>
            ${activeRound ? `<button type="button" id="thIpadQrBtn" class="btn btn-primary btn-sm">📱 Åbn på iPad (QR)</button>` : ""}
            ${activeTeam ? `<button type="button" id="thPrintAllBtn" class="btn btn-secondary btn-sm">🖨️ A4 Prøvebeviser</button>` : ""}
            <button type="button" id="thCloseBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
          </div>
        </div>
      </div>
    </div>

    ${showNewRoundForm ? `
      <div class="inline-edit-drawer mt-8 mb-12">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
          <div class="form-field" style="flex:1.2 1 180px;">
            <label>Navn på testrunde</label>
            <input id="nrLblInp" type="text" class="text-input" value="Test #${rounds.length + 1}" placeholder="f.eks. Generalprøve — Maj '26" />
          </div>
          <div class="form-field" style="flex:0.8 1 140px;">
            <label>Dato</label>
            <input id="nrDateInp" type="date" min="1990-01-01" max="2099-12-31" class="text-input" value="${new Date().toISOString().slice(0, 10)}" />
          </div>
          <div class="btn-group">
            <button type="button" id="nrCancelBtn" class="btn btn-ghost btn-sm">Annuller</button>
            <button type="button" id="nrSaveBtn" class="btn btn-primary btn-sm">✓ Opret runde på ${teamMembers.length} deltagere</button>
          </div>
        </div>
      </div>
    ` : ""}

    ${activeRound ? `
      <div class="card mt-8">
        <div class="card-header">
          <div>
            <h2>🛡️ ${esc(activeTeam?.name || "")} — ${esc(activeRound.roundLabel)} (${esc(activeRound.date || "–")})</h2>
            <p class="card-sub">Vælg en enkelt station til hurtig indtastning eller se hele holdets karakteroverblik.</p>
          </div>
          <button type="button" id="thDelRoundBtn" class="btn btn-ghost btn-xs" style="color:#b91c1c;">🗑 Slet runde</button>
        </div>
        <div class="card-body">
          <div class="station-tabs-strip">
            <div class="station-tab-chip ${activeStationId === "all" ? "is-active" : ""}">
              <button type="button" class="station-tab-main" data-st="all">📊 Samlet overblik</button>
            </div>
            ${POLITI_EXERCISES.map((ex) => `
              <div class="station-tab-chip ${activeStationId === ex.id ? "is-active" : ""}">
                <button type="button" class="station-tab-main" data-st="${ex.id}">${ex.num}. ${esc(ex.shortName)}</button>
              </div>
            `).join("")}
          </div>

          ${activeStationId !== "all" ? `
            <div class="flex-between mb-10" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:7px 12px;">
              <strong style="font-size:12.5px;color:#0f2b5c;">Station: ${esc(POLITI_EXERCISES.find((e) => e.id === activeStationId)?.name || "")}</strong>
              <div class="btn-group">
                ${activeStationId === "run2400" ? `<button type="button" id="thOpenHeat2400Btn" class="btn btn-primary btn-xs" style="background:#16a34a;">🏃 Start 2400 m Heat-Stopur (${teamMembers.length} løbere)</button>` : ""}
                <button type="button" id="thToggleStationGuideBtn" class="btn ${showStationGuide ? "btn-primary" : "btn-secondary"} btn-xs">🎬 ${showStationGuide ? "Skjul guide & video" : "Øvelsesguide, Tabel & Video"}</button>
              </div>
            </div>
            ${showStationGuide ? renderExerciseGuideHtml(activeStationId, "Mand", state.labSettings) : ""}
          ` : ""}
          <div class="table-responsive">
            <table class="data-table floor-roster-table">
              <thead>
                <tr>
                  <th>Deltager (${teamMembers.length})</th>
                  ${activeStationId === "all" ? `
                    <th>Opv.</th>
                    <th>8-tal</th>
                    <th>Længde</th>
                    <th>Kropsh.</th>
                    <th>Bænkpres</th>
                    <th>2400m</th>
                    <th>Sum</th>
                    <th>Status</th>
                  ` : activeStationId === "warmup" ? `
                    <th>Opvarmning / Koordinationstest</th>
                  ` : activeStationId === "agility" ? `
                    <th>Stopur</th><th>Forsøg #1 (s)</th><th>Forsøg #2 (s)</th><th>Bedst</th><th>Karakter</th>
                  ` : activeStationId === "longjump" ? `
                    <th>#1 (cm)</th><th>#2 (cm)</th><th>#3 (cm)</th><th>Tællende</th><th>Karakter</th>
                  ` : activeStationId === "pullups" ? `
                    <th>Øvelse</th><th>Godkendte reps</th><th>Karakter</th>
                  ` : activeStationId === "bench" ? `
                    <th>Forsøg #1 (kg × reps)</th><th>Forsøg #2 (kg × reps)</th><th>Karakter</th>
                  ` : `
                    <th>2400 m tid (mm:ss)</th><th>Karakter</th><th>Næste mål</th>
                  `}
                  <th>Åbn</th>
                </tr>
              </thead>
              <tbody>
                ${teamMembers.map((ath) => {
                  const sex = normalizeSex(ath.profile.sex);
                  const t = (ath.tests || []).find((x) => (x.roundLabel || x.name || "").trim().toLowerCase() === activeRound.key);
                  const ev = evaluatePolitiSession(t || { politi: {} }, sex, state.labSettings);
                  const p = t?.politi || {};
                  const bSpec = cfg.bench[sex];

                  let stationCellsHtml = "";
                  if (activeStationId === "all") {
                    const agR = formatCompactExerciseRaw(ev, "agility");
                    const ljR = formatCompactExerciseRaw(ev, "longjump");
                    const puR = formatCompactExerciseRaw(ev, "pullups");
                    const bnR = formatCompactExerciseRaw(ev, "bench");
                    const rnR = formatCompactExerciseRaw(ev, "run2400");
                    stationCellsHtml = `
                      <td>${ev.warmupStatus === "passed" ? "🟢" : ev.warmupStatus === "failed" ? "🔴" : "–"}</td>
                      <td>${renderGradeWithRawHtml(ev.agility.grade, agR.raw, agR.tip)}</td>
                      <td>${renderGradeWithRawHtml(ev.longjump.grade, ljR.raw, ljR.tip)}</td>
                      <td>${renderGradeWithRawHtml(ev.pullups.grade, puR.raw, puR.tip)}</td>
                      <td>${renderGradeWithRawHtml(ev.bench.grade, bnR.raw, bnR.tip)}</td>
                      <td>${renderGradeWithRawHtml(ev.run2400.grade, rnR.raw, rnR.tip)}</td>
                      <td class="mono"><strong>${ev.gradeSum ?? "–"}</strong></td>
                      <td><strong>${ev.overallStatus === "passed" ? "🟢 BESTÅET" : ev.overallStatus === "failed" ? "🔴 IKKE BESTÅET" : "⏳"}</strong></td>
                    `;
                  } else if (activeStationId === "warmup") {
                    stationCellsHtml = `
                      <td>
                        <div class="btn-group">
                          <button type="button" class="btn btn-xs ${p.warmupStatus === "passed" ? "btn-primary" : "btn-secondary"} fl-w-btn" data-aid="${esc(ath.id)}" data-val="passed">🟢 Bestået</button>
                          <button type="button" class="btn btn-xs ${p.warmupStatus === "failed" ? "btn-danger" : "btn-secondary"} fl-w-btn" data-aid="${esc(ath.id)}" data-val="failed">🔴 Ikke bestået</button>
                        </div>
                      </td>
                    `;
                  } else if (activeStationId === "agility") {
                    stationCellsHtml = `
                      <td><button type="button" class="btn btn-primary btn-xs fl-ag-sw-btn" data-aid="${esc(ath.id)}" style="background:#0f2b5c;">⏱️ Tag tid</button></td>
                      <td><input type="number" step="0.01" class="floor-num-inp fl-ag-inp" data-aid="${esc(ath.id)}" data-idx="0" value="${esc(p.agilityTrials?.[0] ?? "")}" placeholder="sek" /></td>
                      <td><input type="number" step="0.01" class="floor-num-inp fl-ag-inp" data-aid="${esc(ath.id)}" data-idx="1" value="${esc(p.agilityTrials?.[1] ?? "")}" placeholder="sek" /></td>
                      <td class="mono">${ev.agility.isDq ? `<strong style="color:#b91c1c;">DQ</strong>` : (ev.agility.bestSec !== null ? `${ev.agility.bestSec.toFixed(2).replace(".", ",")} s` : "–")}</td>
                      <td><div style="display:flex;align-items:center;gap:5px;"><span class="politi-grade-badge ${gradeCssClass(ev.agility.grade)}">${formatGrade(ev.agility.grade)}</span><button type="button" class="politi-dq-pill ${p.dq?.agility ? "is-active" : ""} fl-dq-btn" data-aid="${esc(ath.id)}" data-ex="agility">DQ</button></div></td>
                    `;
                  } else if (activeStationId === "longjump") {
                    const ljInputs = [0, 1, 2].map((i) => `<td><input type="number" step="1" class="floor-num-inp fl-lj-inp" data-aid="${esc(ath.id)}" data-idx="${i}" value="${esc(p.longjumpTrials?.[i] ?? "")}" placeholder="cm" /></td>`).join("");
                    stationCellsHtml = `
                      ${ljInputs}
                      <td class="mono">${ev.longjump.isDq ? `<strong style="color:#b91c1c;">DQ</strong>` : (ev.longjump.roundedCm !== null ? `<strong>${ev.longjump.roundedCm} cm</strong>` : "–")}</td>
                      <td><div style="display:flex;align-items:center;gap:5px;"><span class="politi-grade-badge ${gradeCssClass(ev.longjump.grade)}">${formatGrade(ev.longjump.grade)}</span><button type="button" class="politi-dq-pill ${p.dq?.longjump ? "is-active" : ""} fl-dq-btn" data-aid="${esc(ath.id)}" data-ex="longjump">DQ</button></div></td>
                    `;
                  } else if (activeStationId === "pullups") {
                    stationCellsHtml = `
                      <td class="help-text">${sex === "Kvinde" ? "Bodyrows" : "Pullups"}</td>
                      <td><input type="number" step="1" min="0" class="floor-num-inp fl-pull-inp" data-aid="${esc(ath.id)}" value="${esc(p.pullupsReps ?? "")}" placeholder="reps" /></td>
                      <td><div style="display:flex;align-items:center;gap:5px;"><span class="politi-grade-badge ${gradeCssClass(ev.pullups.grade)}">${formatGrade(ev.pullups.grade)}</span><button type="button" class="politi-dq-pill ${p.dq?.pullups ? "is-active" : ""} fl-dq-btn" data-aid="${esc(ath.id)}" data-ex="pullups">DQ</button></div></td>
                    `;
                  } else if (activeStationId === "bench") {
                    const bInputs = [0, 1].map((i) => {
                      const att = p.benchAttempts?.[i] || { kg: "", reps: "" };
                      const weightOpts = getSelectableBenchWeights(bSpec, [att.kg]);
                      const opts = weightOpts.map((wo) => `<option value="${wo.kg}" ${Number(att.kg) === wo.kg ? "selected" : ""}>${wo.kg}${wo.isTraining ? "*" : ""}</option>`).join("");
                      return `
                        <td>
                          <div style="display:flex;gap:4px;">
                            <select class="compact-input fl-bk-sel" style="width:76px;" data-aid="${esc(ath.id)}" data-idx="${i}">
                              <option value="">kg</option>
                              ${opts}
                            </select>
                            <input type="number" step="1" min="0" max="12" class="floor-num-inp fl-br-inp" style="width:62px;" data-aid="${esc(ath.id)}" data-idx="${i}" value="${esc(att.reps ?? "")}" placeholder="reps" />
                          </div>
                        </td>
                      `;
                    }).join("");
                    stationCellsHtml = `
                      ${bInputs}
                      <td><div style="display:flex;align-items:center;gap:5px;"><span class="politi-grade-badge ${gradeCssClass(ev.bench.grade)}">${formatGrade(ev.bench.grade)}</span><button type="button" class="politi-dq-pill ${p.dq?.bench ? "is-active" : ""} fl-dq-btn" data-aid="${esc(ath.id)}" data-ex="bench">DQ</button></div></td>
                    `;
                  } else {
                    stationCellsHtml = `
                      <td><input type="text" class="floor-num-inp fl-run-inp" style="width:100px;" data-aid="${esc(ath.id)}" value="${esc(p.run2400Str ?? "")}" placeholder="10:45" /></td>
                      <td><div style="display:flex;align-items:center;gap:5px;"><span class="politi-grade-badge ${gradeCssClass(ev.run2400.grade)}">${formatGrade(ev.run2400.grade)}</span><button type="button" class="politi-dq-pill ${p.dq?.run2400 ? "is-active" : ""} fl-dq-btn" data-aid="${esc(ath.id)}" data-ex="run2400">DQ</button></div></td>
                      <td class="help-text">${esc(ev.run2400.nextHint || "–")}</td>
                    `;
                  }

                  return `
                    <tr class="${ev.overallPassed ? "is-completed-row" : ""}">
                      <td>
                        <button type="button" class="user-name-link jump-ath-btn" data-aid="${esc(ath.id)}" data-tid="${esc(t?.id || "")}">${esc(ath.profile.name)}</button>
                        <span class="help-text">(${sex === "Kvinde" ? "K" : "M"})</span>
                      </td>
                      ${stationCellsHtml}
                      <td>
                        <div class="btn-group">
                          <button type="button" class="btn btn-secondary btn-xs jump-ath-btn" data-aid="${esc(ath.id)}" data-tid="${esc(t?.id || "")}">🛡️ Prøve</button>
                          <button type="button" class="btn btn-ghost btn-xs jump-ark-btn" data-aid="${esc(ath.id)}" data-tid="${esc(t?.id || "")}">📄 A4</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("") || `<tr><td colspan="10" class="help-text">Ingen deltagere på dette hold endnu.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    ` : `<div class="card mt-8"><div class="card-body"><p class="help-text">Ingen testrunder på holdet endnu — klik på <strong>+ Ny runde</strong> øverst.</p></div></div>`}
  `;

  container.querySelector("#thCloseBtn").onclick = () => onClosePage && onClosePage();
  container.querySelector("#thTeamSel").onchange = (e) => { selectedTeamId = e.target.value; selectedRoundKey = ""; rerenderSelf(); };
  container.querySelector("#thRoundSel").onchange = (e) => { selectedRoundKey = e.target.value; rerenderSelf(); };
  container.querySelector("#thOpenNewRoundBtn").onclick = () => { showNewRoundForm = !showNewRoundForm; rerenderSelf(); };
  const prtBtn = container.querySelector("#thPrintAllBtn");
  if (prtBtn && activeTeam) prtBtn.onclick = () => openBatchFeedbackModal({ state, team: activeTeam });

  const nrCan = container.querySelector("#nrCancelBtn"); if (nrCan) nrCan.onclick = () => { showNewRoundForm = false; rerenderSelf(); };
  const nrSav = container.querySelector("#nrSaveBtn");
  if (nrSav && activeTeam) {
    nrSav.onclick = () => {
      const lbl = (container.querySelector("#nrLblInp")?.value || "").trim() || `Test #${rounds.length + 1}`;
      const dt = container.querySelector("#nrDateInp")?.value || new Date().toISOString().slice(0, 10);
      upsertPlannedRoundOnTeam(activeTeam, { roundLabel: lbl, name: lbl, date: dt });
      const touched = [];
      for (const a of teamMembers) {
        if (!(a.tests || []).some((t) => (t.roundLabel || t.name || "").trim().toLowerCase() === lbl.toLowerCase())) {
          a.tests.push(createNewTestSession(a, state.labSettings, { name: lbl, roundLabel: lbl, date: dt }));
          a.updatedAt = Date.now();
          touched.push(a);
        }
      }
      selectedRoundKey = lbl.toLowerCase();
      showNewRoundForm = false;
      onMutate({ athletes: touched, syncMeta: true, rerender: true });
    };
  }

  const qrBtn = container.querySelector("#thIpadQrBtn");
  if (qrBtn && activeRound) {
    qrBtn.onclick = () => onOpenRoundIpadQr && onOpenRoundIpadQr({
      team: activeTeam,
      roundName: activeRound.roundLabel,
      roundDate: activeRound.date,
      initialStationId: activeStationId === "all" ? "warmup" : activeStationId
    });
  }

  const delRBtn = container.querySelector("#thDelRoundBtn");
  if (delRBtn && activeRound && activeTeam) {
    delRBtn.onclick = () => {
      if (!confirm(`Flyt testrunden "${activeRound.roundLabel}" og dens prøver til papirkurven? (Kan gendannes under ⚙️ Indstillinger → 🗑️ Papirkurv)`)) return;
      const removedPr = removePlannedRoundFromTeam(activeTeam, activeRound.key);
      state.deletedIds = state.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] };
      if (removedPr?.id && !state.deletedIds.plannedRounds.includes(removedPr.id)) {
        state.deletedIds.plannedRounds.push(removedPr.id);
      }
      state.trash = state.trash || { athletes: [], tests: [], rounds: [] };
      const touched = [];
      for (const a of teamMembers) {
        const toRemove = (a.tests || []).filter((t) => (t.roundLabel || t.name || "").trim().toLowerCase() === activeRound.key);
        if (toRemove.length) {
          for (const remT of toRemove) {
            state.trash.tests.unshift({
              trashId: uid("tr_rtst"),
              deletedAt: Date.now(),
              athleteId: a.id,
              athleteName: a.profile?.name || "Deltager",
              test: remT
            });
            if (remT.id && !state.deletedIds.tests.includes(remT.id)) {
              state.deletedIds.tests.push(remT.id);
            }
          }
          a.tests = (a.tests || []).filter((t) => (t.roundLabel || t.name || "").trim().toLowerCase() !== activeRound.key);
          a.updatedAt = Date.now();
          touched.push(a);
        }
      }
      selectedRoundKey = "";
      onMutate({ athletes: touched, syncMeta: true, rerender: true });
    };
  }

  container.querySelectorAll("[data-st]").forEach((b) => { b.onclick = () => { activeStationId = b.dataset.st; rerenderSelf(); }; });
  container.querySelectorAll(".jump-ath-btn").forEach((b) => { b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.aid, b.dataset.tid || null, "data"); });
  container.querySelectorAll(".jump-ark-btn").forEach((b) => { b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.aid, b.dataset.tid || null, "overview"); });

  const mutateAth = (ath, t, exKey = "") => {
    const now = Date.now();
    if (exKey) {
      stampPolitiField(t, exKey, now);
      pushLocalExerciseToLiveSessions({
        athleteId: ath.id,
        testId: t.id,
        roundLabel: t.roundLabel || t.name,
        exKey,
        politi: t.politi,
        ts: now
      });
    }
    t.updatedAt = now;
    ath.updatedAt = now;
    recomputeTestSessionMetrics(t, ath.profile.sex, state.labSettings);
    onMutate({ athlete: ath, rerender: true });
  };

  const stGuideBtn = container.querySelector("#thToggleStationGuideBtn");
  if (stGuideBtn) stGuideBtn.onclick = () => { showStationGuide = !showStationGuide; rerenderSelf(); };

  const heat2400Btn = container.querySelector("#thOpenHeat2400Btn");
  if (heat2400Btn) {
    heat2400Btn.onclick = () => openRun2400HeatModal({
      roster: teamMembers.map((a) => ({ id: a.id, name: a.profile.name, sex: a.profile.sex })),
      labSettings: state.labSettings,
      onCommitResults: (results) => {
        const touched = [];
        for (const res of results) {
          const ath = teamMembers.find((a) => a.id === res.id);
          if (!ath) continue;
          const t = ensureRoundOnAth(ath);
          t.politi.run2400Sec = res.sec;
          t.politi.run2400Str = res.str;
          t.updatedAt = Date.now();
          ath.updatedAt = Date.now();
          recomputeTestSessionMetrics(t, ath.profile.sex, state.labSettings);
          touched.push(ath);
        }
        if (touched.length) onMutate({ athletes: touched, rerender: true });
      }
    });
  }

  container.querySelectorAll(".fl-ag-sw-btn").forEach((b) => {
    b.onclick = () => {
      const ath = teamMembers.find((a) => a.id === b.dataset.aid);
      if (!ath) return;
      const t = ensureRoundOnAth(ath);
      openAgilityStopwatchModal({
        athleteName: ath.profile.name,
        sex: ath.profile.sex,
        labSettings: state.labSettings,
        existingTrials: t.politi.agilityTrials || ["", ""],
        onSaveTrial: (idx, sec) => {
          t.politi.agilityTrials[idx] = sec;
          mutateAth(ath, t);
        }
      });
    };
  });

  container.querySelectorAll(".fl-w-btn").forEach((b) => {
    b.onclick = () => {
      const ath = teamMembers.find((a) => a.id === b.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      t.politi.warmupStatus = b.dataset.val;
      mutateAth(ath, t, "warmup");
    };
  });
  container.querySelectorAll(".fl-ag-inp").forEach((inp) => {
    inp.onchange = () => {
      const ath = teamMembers.find((a) => a.id === inp.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      t.politi.agilityTrials[Number(inp.dataset.idx)] = inp.value === "" ? "" : Number(inp.value.replace(",", "."));
      mutateAth(ath, t, "agility");
    };
  });
  container.querySelectorAll(".fl-lj-inp").forEach((inp) => {
    inp.onchange = () => {
      const ath = teamMembers.find((a) => a.id === inp.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      t.politi.longjumpTrials[Number(inp.dataset.idx)] = inp.value === "" ? "" : Math.round(Number(inp.value.replace(",", ".")));
      mutateAth(ath, t, "longjump");
    };
  });
  container.querySelectorAll(".fl-pull-inp").forEach((inp) => {
    inp.onchange = () => {
      const ath = teamMembers.find((a) => a.id === inp.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      t.politi.pullupsReps = inp.value === "" ? "" : Math.max(0, Math.round(Number(inp.value)));
      mutateAth(ath, t, "pullups");
    };
  });
  container.querySelectorAll(".fl-bk-sel, .fl-br-inp").forEach((el) => {
    el.onchange = () => {
      const ath = teamMembers.find((a) => a.id === el.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      const i = Number(el.dataset.idx);
      if (el.classList.contains("fl-bk-sel")) t.politi.benchAttempts[i].kg = el.value === "" ? "" : Number(el.value);
      else t.politi.benchAttempts[i].reps = el.value === "" ? "" : Math.min(12, Math.max(0, Math.round(Number(el.value))));
      mutateAth(ath, t, "bench");
    };
  });
  container.querySelectorAll(".fl-run-inp").forEach((inp) => {
    inp.onchange = () => {
      const ath = teamMembers.find((a) => a.id === inp.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      const sec = parseMmSsToSeconds(inp.value);
      t.politi.run2400Sec = sec;
      t.politi.run2400Str = sec !== null ? formatSecondsToMmSs(sec) : inp.value.trim();
      mutateAth(ath, t, "run2400");
    };
  });

  container.querySelectorAll(".fl-dq-btn").forEach((btn) => {
    btn.onclick = () => {
      const ath = teamMembers.find((a) => a.id === btn.dataset.aid); if (!ath) return;
      const t = ensureRoundOnAth(ath);
      const exKey = btn.dataset.ex;
      t.politi.dq = t.politi.dq || {};
      t.politi.dq[exKey] = !t.politi.dq[exKey];
      mutateAth(ath, t, exKey);
    };
  });

  restorePendingFocus(container);
}
