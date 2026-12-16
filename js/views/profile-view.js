// js/views/profile-view.js — Udvikling & Træningsmål på tværs af politiprøver
import { evaluatePolitiSession, formatGrade, gradeCssClass, normalizeSex } from "../politi-grading.js?v=12";

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderProfileView({ container, state, athlete, test }) {
  if (!container) return;
  if (!athlete || !test) {
    container.innerHTML = `<div class="card"><div class="card-body"><p class="help-text">Ingen prøver registreret endnu.</p></div></div>`;
    return;
  }

  const sex = normalizeSex(athlete.profile.sex);
  const ev = evaluatePolitiSession(test, sex, state.labSettings);
  const validTests = (athlete.tests || []).filter((t) => !t.invalidTest).sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  const rows = [
    { label: "8-talsløb", res: ev.agility, valTxt: ev.agility.bestSec !== null ? `${ev.agility.bestSec.toFixed(2).replace(".", ",")} s` : "–" },
    { label: "Længdespring", res: ev.longjump, valTxt: ev.longjump.bestRawCm !== null ? `${ev.longjump.bestRawCm} cm (${ev.longjump.roundedCm} cm)` : "–" },
    { label: sex === "Kvinde" ? "Bodyrows" : "Pullups", res: ev.pullups, valTxt: ev.pullups.reps !== null ? `${ev.pullups.reps} reps` : "–" },
    { label: "Bænkpres", res: ev.bench, valTxt: ev.bench.bestAttempt ? `${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps}` : "–" },
    { label: "2400 m løb", res: ev.run2400, valTxt: ev.run2400.formatted }
  ];

  container.innerHTML = `
    <div class="card mb-12">
      <div class="card-header">
        <div>
          <h2>🎯 "Hvad mangler jeg til næste karakter?" — ${esc(test.name)}</h2>
          <p class="card-sub">Konkret træningsplan pr. delprøve for ${esc(athlete.profile.name)} (${sex}).</p>
        </div>
        <span class="politi-verdict-pill ${ev.overallStatus === "passed" ? "is-pass" : ev.overallStatus === "failed" ? "is-fail" : "is-incomplete"}">
          ${ev.overallStatus === "passed" ? "🟢 BESTÅET" : ev.overallStatus === "failed" ? "🔴 IKKE BESTÅET" : "⏳ IGANGVÆRENDE"}
        </span>
      </div>
      <div class="card-body table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Delprøve</th>
              <th>Aktuelt resultat</th>
              <th>Karakter</th>
              <th>Træningsmål til næste karakter</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `
              <tr>
                <td><strong>${esc(r.label)}</strong></td>
                <td class="mono">${esc(r.valTxt)}</td>
                <td><span class="politi-grade-badge ${gradeCssClass(r.res.grade)}">${formatGrade(r.res.grade)}</span></td>
                <td>${r.res.grade !== null ? `<span class="politi-next-hint ${r.res.isMax ? "is-max" : r.res.passed === false ? "is-need-pass" : ""}">${esc(r.res.nextHint)}</span>` : "–"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>📈 Prøvehistorik (${validTests.length} testrunder)</h2></div>
      <div class="card-body table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Prøve / Dato</th>
              <th>Opvarmning</th>
              <th>8-talsløb</th>
              <th>Længdespring</th>
              <th>Kropshævn.</th>
              <th>Bænkpres</th>
              <th>2400 m</th>
              <th>Sum / Snit</th>
              <th>Samlet</th>
            </tr>
          </thead>
          <tbody>
            ${validTests.map((t) => {
              const e = evaluatePolitiSession(t, sex, state.labSettings);
              return `
                <tr>
                  <td><strong>${esc(t.roundLabel || t.name)}</strong> <span class="help-text">(${esc(t.date)})</span></td>
                  <td>${e.warmupStatus === "passed" ? "🟢" : e.warmupStatus === "failed" ? "🔴" : "–"}</td>
                  <td><span class="politi-grade-badge ${gradeCssClass(e.agility.grade)}">${formatGrade(e.agility.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(e.longjump.grade)}">${formatGrade(e.longjump.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(e.pullups.grade)}">${formatGrade(e.pullups.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(e.bench.grade)}">${formatGrade(e.bench.grade)}</span></td>
                  <td><span class="politi-grade-badge ${gradeCssClass(e.run2400.grade)}">${formatGrade(e.run2400.grade)}</span></td>
                  <td class="mono"><strong>${e.gradeSum ?? "–"}</strong> (${e.gradeAvg !== null ? e.gradeAvg.toFixed(1).replace(".", ",") : "–"})</td>
                  <td><strong>${e.overallStatus === "passed" ? "🟢 BESTÅET" : e.overallStatus === "failed" ? "🔴 IKKE BESTÅET" : "⏳"}</strong></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
