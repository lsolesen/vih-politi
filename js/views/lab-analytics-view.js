// js/views/lab-analytics-view.js — Politi Holdoverblik, Delprøve-statistik & Udvikling (Test #1 → Generalprøve)
import { evaluatePolitiSession, formatGrade, gradeCssClass } from "../politi-grading.js?v=3";
import { parseAthleteTags, tagMatchesFilterOrScope } from "../storage.js?v=3";
import { renderTagPickerHtml, wireTagPicker } from "../tag-picker.js?v=3";

let filterTag = "";
let filterSex = "";
let selectedRoundKey = "__latest__";
let compareMode = false;
let cmpRoundA = "";
let cmpRoundB = "";

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderLabAnalyticsView({ container, state, onSelectAthleteTest, onClosePage }) {
  if (!container) return;

  const allTags = Array.from(new Set([
    ...(state.labSettings?.teams || []).map((t) => t.tag),
    ...(state.labSettings?.knownGroups || [])
  ])).filter(Boolean);

  const athletes = (state.athletes || []).filter((a) => {
    if (a.profile?.archived) return false;
    if (state.labSettings?.showExamples === false && a.profile?.category === "Eksempel") return false;
    if (filterTag && !parseAthleteTags(a.profile).some((t) => tagMatchesFilterOrScope(t, filterTag))) return false;
    if (filterSex && a.profile?.sex !== filterSex) return false;
    return true;
  });

  const roundLabels = new Map();
  for (const a of athletes) {
    for (const t of a.tests || []) {
      if (t.invalidTest) continue;
      const lbl = (t.roundLabel || t.name || "Test #1").trim();
      if (!roundLabels.has(lbl.toLowerCase())) roundLabels.set(lbl.toLowerCase(), { key: lbl.toLowerCase(), label: lbl, date: t.date || "" });
    }
  }
  const rounds = Array.from(roundLabels.values()).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  if (!cmpRoundA && rounds.length) cmpRoundA = rounds[0].key;
  if (!cmpRoundB && rounds.length >= 2) cmpRoundB = rounds[rounds.length - 1].key;

  const getRoundEval = (ath, rKey) => {
    const valid = (ath.tests || []).filter((t) => !t.invalidTest).sort((x, y) => (x.date || "").localeCompare(y.date || ""));
    const t = rKey === "__latest__"
      ? valid[valid.length - 1]
      : valid.find((x) => (x.roundLabel || x.name || "").trim().toLowerCase() === rKey);
    return t ? { test: t, ev: evaluatePolitiSession(t, ath.profile.sex, state.labSettings) } : null;
  };

  const rows = athletes.map((a) => {
    const res = getRoundEval(a, selectedRoundKey);
    return res ? { ath: a, ...res } : null;
  }).filter(Boolean);

  const passedCnt = rows.filter((r) => r.ev.overallPassed).length;
  const passPct = rows.length ? Math.round((passedCnt / rows.length) * 100) : 0;
  const sums = rows.map((r) => r.ev.gradeSum).filter((v) => typeof v === "number");
  const avgSum = sums.length ? (sums.reduce((a, b) => a + b, 0) / sums.length).toFixed(1).replace(".", ",") : "–";

  // Per-exercise pass rates
  const exStats = [
    { id: "warmup", name: "1. Opvarmning", pass: rows.filter((r) => r.ev.warmupStatus === "passed").length, tot: rows.filter((r) => r.ev.warmupStatus).length },
    { id: "agility", name: "2. 8-talsløb", pass: rows.filter((r) => r.ev.agility.passed === true).length, tot: rows.filter((r) => r.ev.agility.grade !== null).length },
    { id: "longjump", name: "3. Længdespring", pass: rows.filter((r) => r.ev.longjump.passed === true).length, tot: rows.filter((r) => r.ev.longjump.grade !== null).length },
    { id: "pullups", name: "4. Kropshævninger", pass: rows.filter((r) => r.ev.pullups.passed === true).length, tot: rows.filter((r) => r.ev.pullups.grade !== null).length },
    { id: "bench", name: "5. Bænkpres", pass: rows.filter((r) => r.ev.bench.passed === true).length, tot: rows.filter((r) => r.ev.bench.grade !== null).length },
    { id: "run2400", name: "6. 2400 m løb", pass: rows.filter((r) => r.ev.run2400.passed === true).length, tot: rows.filter((r) => r.ev.run2400.grade !== null).length }
  ];

  // Compare Round A -> Round B
  const cmpRows = (compareMode && cmpRoundA && cmpRoundB && cmpRoundA !== cmpRoundB)
    ? athletes.map((a) => {
        const aRes = getRoundEval(a, cmpRoundA);
        const bRes = getRoundEval(a, cmpRoundB);
        if (!aRes && !bRes) return null;
        const dSum = (aRes?.ev.gradeSum !== null && aRes?.ev.gradeSum !== undefined && bRes?.ev.gradeSum !== null && bRes?.ev.gradeSum !== undefined)
          ? bRes.ev.gradeSum - aRes.ev.gradeSum
          : null;
        return { ath: a, aRes, bRes, dSum };
      }).filter(Boolean)
    : [];

  const rerenderSelf = () => renderLabAnalyticsView({ container, state, onSelectAthleteTest, onClosePage });

  container.innerHTML = `
    <div class="sticky-hub-deck">
      <div class="hub-filter-bar-card">
        <div class="hub-filter-row">
          <span class="hub-page-badge">📊 Holdoverblik</span>
          ${renderTagPickerHtml({ id: "laTagSel", value: filterTag, allLabel: "🏟️ Alle hold" })}
          <div class="file-mode-switch">
            <button type="button" class="file-mode-btn ${!compareMode ? "active" : ""}" id="laModeSingleBtn">Status</button>
            <button type="button" class="file-mode-btn ${compareMode ? "active" : ""}" id="laModeCmpBtn" ${rounds.length < 2 ? "disabled" : ""}>📈 Sammenlign runder</button>
          </div>
          ${!compareMode ? `
            <select id="laRoundSel" class="select-input hub-sel-sm" style="min-width:175px;font-weight:700;">
              <option value="__latest__" ${selectedRoundKey === "__latest__" ? "selected" : ""}>📅 Seneste prøve pr. deltager</option>
              ${rounds.map((r) => `<option value="${esc(r.key)}" ${selectedRoundKey === r.key ? "selected" : ""}>${esc(r.label)}</option>`).join("")}
            </select>
          ` : `
            <select id="laCmpASel" class="select-input hub-sel-sm">
              ${rounds.map((r) => `<option value="${esc(r.key)}" ${cmpRoundA === r.key ? "selected" : ""}>Fra: ${esc(r.label)}</option>`).join("")}
            </select>
            <span>→</span>
            <select id="laCmpBSel" class="select-input hub-sel-sm">
              ${rounds.map((r) => `<option value="${esc(r.key)}" ${cmpRoundB === r.key ? "selected" : ""}>Til: ${esc(r.label)}</option>`).join("")}
            </select>
          `}
          <select id="laSexSel" class="select-input hub-sel-xs">
            <option value="">Alle køn</option>
            <option value="Mand" ${filterSex === "Mand" ? "selected" : ""}>♂ Mand</option>
            <option value="Kvinde" ${filterSex === "Kvinde" ? "selected" : ""}>♀ Kvinde</option>
          </select>
          <div class="hub-filter-right">
            <button type="button" id="laCloseBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
          </div>
        </div>
      </div>
    </div>

    ${!compareMode ? `
      <div class="ana-kpi-grid mt-8 mb-12">
        <div class="ana-kpi-tile is-pos">
          <span class="ana-kpi-lbl">Beståelsesprocent</span>
          <span class="ana-kpi-val">${passPct} %</span>
          <span class="ana-kpi-sub">${passedCnt} af ${rows.length} bestod samlet</span>
        </div>
        <div class="ana-kpi-tile is-info">
          <span class="ana-kpi-lbl">Gns. Karaktersum</span>
          <span class="ana-kpi-val">${avgSum}</span>
          <span class="ana-kpi-sub">Krav: min. ${state.labSettings?.politiConfig?.minPassingSum ?? 18}</span>
        </div>
        <div class="ana-kpi-tile is-gold">
          <span class="ana-kpi-lbl">Testede deltagere</span>
          <span class="ana-kpi-val">${rows.length}</span>
          <span class="ana-kpi-sub">${rounds.length} testrunde${rounds.length === 1 ? "" : "r"}</span>
        </div>
      </div>

      <!-- Beståelsesprocent pr. delprøve -->
      <div class="card mb-12">
        <div class="card-header"><h2>🎯 Beståelsesprocent pr. delprøve (hvor skal holdet sætte ind?)</h2></div>
        <div class="card-body">
          <div class="grid-3col" style="gap:10px;">
            ${exStats.map((s) => {
              const pct = s.tot ? Math.round((s.pass / s.tot) * 100) : 0;
              const col = pct >= 80 ? "#16a34a" : pct >= 55 ? "#d97706" : "#dc2626";
              return `
                <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:8px 11px;">
                  <div class="flex-between mb-4">
                    <strong style="font-size:12.5px;">${esc(s.name)}</strong>
                    <span class="mono" style="font-weight:900;color:${col};">${s.tot ? `${pct}%` : "–"} (${s.pass}/${s.tot})</span>
                  </div>
                  <div class="util-gauge-track"><div class="util-gauge-fill" style="width:${pct}%;background:${col};"></div></div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2>📋 Samlet Karakteroversigt (${rows.length} deltagere)</h2></div>
        <div class="card-body table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Deltager</th><th>Hold</th><th>Prøve</th><th>Opv.</th><th>8-tal</th><th>Længde</th><th>Kropsh.</th><th>Bænkpres</th><th>2400m</th><th>Sum</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(({ ath, test, ev }) => `
                <tr>
                  <td><button type="button" class="user-name-link" data-jump-a="${esc(ath.id)}" data-jump-t="${esc(test.id)}">${esc(ath.profile.name)}</button> <span class="help-text">(${ath.profile.sex === "Kvinde" ? "K" : "M"})</span></td>
                  <td>${esc(ath.profile.groupTag || "–")}</td>
                  <td class="help-text">${esc(test.roundLabel || test.name)}</td>
                  <td>${ev.warmupStatus === "passed" ? "🟢" : ev.warmupStatus === "failed" ? "🔴" : "–"}</td>
                  <td><span class="politi-grade-badge ${gradeCssClass(ev.agility.grade)}">${formatGrade(ev.agility.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(ev.longjump.grade)}">${formatGrade(ev.longjump.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(ev.pullups.grade)}">${formatGrade(ev.pullups.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(ev.bench.grade)}">${formatGrade(ev.bench.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(ev.run2400.grade)}">${formatGrade(ev.run2400.grade)}</span></td>
                  <td class="mono"><strong>${ev.gradeSum ?? "–"}</strong></td>
                  <td><strong>${ev.overallStatus === "passed" ? "🟢 BESTÅET" : ev.overallStatus === "failed" ? "🔴 IKKE BESTÅET" : "⏳"}</strong></td>
                </tr>
              `).join("") || `<tr><td colspan="11" class="help-text">Ingen gennemførte prøver matcher filteret.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    ` : `
      <!-- COMPARE ROUND A -> ROUND B -->
      <div class="card mt-8">
        <div class="card-header"><h2>📈 Udvikling mellem testrunder (${cmpRows.length} deltagere)</h2></div>
        <div class="card-body table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Deltager</th>
                <th>Første runde (Sum &amp; Status)</th>
                <th>Nyeste runde (Sum &amp; Status)</th>
                <th>Udvikling i karaktersum</th>
              </tr>
            </thead>
            <tbody>
              ${cmpRows.map(({ ath, aRes, bRes, dSum }) => `
                <tr>
                  <td><button type="button" class="user-name-link" data-jump-a="${esc(ath.id)}" data-jump-t="${esc(bRes?.test?.id || aRes?.test?.id || "")}">${esc(ath.profile.name)}</button></td>
                  <td>${aRes ? `<strong class="mono">${aRes.ev.gradeSum ?? "–"}</strong> · ${aRes.ev.overallPassed ? "🟢 Bestået" : "🔴 Ikke bestået"}` : "–"}</td>
                  <td>${bRes ? `<strong class="mono">${bRes.ev.gradeSum ?? "–"}</strong> · ${bRes.ev.overallPassed ? "🟢 Bestået" : "🔴 Ikke bestået"}` : "–"}</td>
                  <td class="mono" style="font-weight:900;color:${dSum > 0 ? "#15803d" : dSum < 0 ? "#b91c1c" : "#475569"};">${dSum !== null ? `${dSum > 0 ? "+" : ""}${dSum} point` : "–"}</td>
                </tr>
              `).join("") || `<tr><td colspan="4" class="help-text">Vælg to forskellige testrunder ovenfor.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `}
  `;

  wireTagPicker({ container, id: "laTagSel", tags: allTags, value: filterTag, allLabel: "🏟️ Alle hold", onChange: (v) => { filterTag = v; rerenderSelf(); } });
  container.querySelector("#laModeSingleBtn").onclick = () => { compareMode = false; rerenderSelf(); };
  container.querySelector("#laModeCmpBtn").onclick = () => { compareMode = true; rerenderSelf(); };
  const rSel = container.querySelector("#laRoundSel"); if (rSel) rSel.onchange = (e) => { selectedRoundKey = e.target.value; rerenderSelf(); };
  const aSel = container.querySelector("#laCmpASel"); if (aSel) aSel.onchange = (e) => { cmpRoundA = e.target.value; rerenderSelf(); };
  const bSel = container.querySelector("#laCmpBSel"); if (bSel) bSel.onchange = (e) => { cmpRoundB = e.target.value; rerenderSelf(); };
  container.querySelector("#laSexSel").onchange = (e) => { filterSex = e.target.value; rerenderSelf(); };
  container.querySelector("#laCloseBtn").onclick = () => onClosePage && onClosePage();
  container.querySelectorAll("[data-jump-a]").forEach((b) => {
    b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.jumpA, b.dataset.jumpT);
  });
}
