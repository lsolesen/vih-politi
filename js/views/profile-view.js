// js/views/profile-view.js — Udvikling, SVG- progressionskurve & Træningsmål på tværs af politiprøver
import {
  evaluatePolitiSession,
  formatGrade,
  gradeCssClass,
  normalizeSex,
  renderGradeWithRawHtml,
  formatCompactExerciseRaw
} from "../politi-grading.js?v=21";
import { renderPolitiSumProgressionSvg } from "../charts-svg.js?v=21";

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
  const evalEntries = validTests.map((t) => ({ t, ev: evaluatePolitiSession(t, sex, state.labSettings) }));

  const rows = [
    { label: "8-talsløb", res: ev.agility, valTxt: ev.agility.isDq ? "DQ" : (ev.agility.bestSec !== null ? `${ev.agility.bestSec.toFixed(2).replace(".", ",")} s` : "–") },
    { label: "Længdespring", res: ev.longjump, valTxt: ev.longjump.isDq ? "DQ" : (ev.longjump.roundedCm !== null ? `${ev.longjump.roundedCm} cm (rå ${ev.longjump.bestRawCm} cm)` : "–") },
    { label: sex === "Kvinde" ? "Bodyrows" : "Pullups", res: ev.pullups, valTxt: ev.pullups.isDq ? "DQ" : (ev.pullups.reps !== null ? `${ev.pullups.reps} reps` : "–") },
    { label: "Bænkpres", res: ev.bench, valTxt: ev.bench.isDq ? "DQ" : (ev.bench.bestAttempt ? `${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps}` : "–") },
    { label: "2400 m løb", res: ev.run2400, valTxt: ev.run2400.isDq ? "DQ" : ev.run2400.formatted }
  ];

  const chartSvg = renderPolitiSumProgressionSvg(evalEntries, { minPassingSum: ev.minPassingSum });
  const sumsWithVal = evalEntries.filter((x) => x.ev.gradeSum !== null);
  const totalDelta = sumsWithVal.length >= 2
    ? sumsWithVal[sumsWithVal.length - 1].ev.gradeSum - sumsWithVal[0].ev.gradeSum
    : null;

  container.innerHTML = `
    ${chartSvg ? `
      <div class="card mb-12">
        <div class="card-header">
          <div>
            <h2>📈 Udvikling i samlet karaktersum (${sumsWithVal.length} prøver)</h2>
            <p class="card-sub">Grøn stiplet linje viser beståelseskravet på ${ev.minPassingSum} point (kræver også bestået opvarmning og min. 02 i alle 5 øvelser).</p>
          </div>
          ${totalDelta !== null ? `
            <span class="badge ${totalDelta > 0 ? "badge-success" : totalDelta < 0 ? "badge-error" : "badge-neutral"} mono" style="font-size:13px;padding:4px 11px;">
              Samlet udvikling: ${totalDelta > 0 ? "+" : ""}${totalDelta} point
            </span>
          ` : ""}
        </div>
        <div class="card-body" style="padding:12px 16px;">
          ${chartSvg}
        </div>
      </div>
    ` : ""}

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
      <div class="card-header"><h2>📋 Prøvehistorik (${validTests.length} testrunder)</h2></div>
      <div class="card-body table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Prøve / Dato</th>
              <th>Opv.</th>
              <th>8-talsløb</th>
              <th>Længde</th>
              <th>Kropsh.</th>
              <th>Bænkpres</th>
              <th>2400 m</th>
              <th>Sum / Snit</th>
              <th>Samlet</th>
            </tr>
          </thead>
          <tbody>
            ${evalEntries.map(({ t, ev: e }) => {
              const agR = formatCompactExerciseRaw(e, "agility");
              const ljR = formatCompactExerciseRaw(e, "longjump");
              const puR = formatCompactExerciseRaw(e, "pullups");
              const bnR = formatCompactExerciseRaw(e, "bench");
              const rnR = formatCompactExerciseRaw(e, "run2400");
              return `
                <tr class="${e.overallPassed ? "is-completed-row" : ""}">
                  <td><strong>${esc(t.roundLabel || t.name)}</strong> <span class="help-text">(${esc(t.date || "–")})</span></td>
                  <td>${e.warmupStatus === "passed" ? "🟢" : e.warmupStatus === "failed" ? "🔴" : "–"}</td>
                  <td>${renderGradeWithRawHtml(e.agility.grade, agR.raw, agR.tip)}</td>
                  <td>${renderGradeWithRawHtml(e.longjump.grade, ljR.raw, ljR.tip)}</td>
                  <td>${renderGradeWithRawHtml(e.pullups.grade, puR.raw, puR.tip)}</td>
                  <td>${renderGradeWithRawHtml(e.bench.grade, bnR.raw, bnR.tip)}</td>
                  <td>${renderGradeWithRawHtml(e.run2400.grade, rnR.raw, rnR.tip)}</td>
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
