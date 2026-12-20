// js/views/data-view.js — Politi Test Lab Indtastning, Live Karakterberegning & "Næste karakter"-guide
import {
  POLITI_EXERCISES,
  getEffectivePolitiConfig,
  getSelectableBenchWeights,
  evaluatePolitiSession,
  formatGrade,
  gradeCssClass,
  parseMmSsToSeconds,
  formatSecondsToMmSs,
  normalizeSex
} from "../politi-grading.js?v=21";
import { recomputeTestSessionMetrics, stampPolitiField } from "../storage.js?v=21";
import { openAgilityStopwatchModal } from "../politi-timers.js?v=21";
import { pushLocalExerciseToLiveSessions } from "../ipad-helper.js?v=21";
import { captureCurrentFocusBeforeRender, restorePendingFocus } from "../focus-guard.js?v=21";
import { renderTesterComboHtml, wireTesterCombo } from "../tester-combo.js?v=21";

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderNextHintHtml(res) {
  if (!res || res.grade === null) return `<span class="help-text">Afventer måling...</span>`;
  const cls = res.isMax ? "is-max" : (res.passed === false ? "is-need-pass" : "");
  const ico = res.isMax ? "🏆" : (res.passed === false ? "🎯" : "⬆️");
  return `<span class="politi-next-hint ${cls}">${ico} ${esc(res.nextHint)}</span>`;
}

export function renderDataView({
  container,
  state,
  athlete,
  test,
  onMutate,
  onOpenIpadQr
}) {
  if (!container) return;
  captureCurrentFocusBeforeRender(container);

  if (!athlete || !test) {
    container.innerHTML = `<div class="card"><div class="card-body"><p class="help-text">Vælg eller opret en deltager og en testrunde i topbaren.</p></div></div>`;
    return;
  }

  recomputeTestSessionMetrics(test, athlete.profile.sex, state.labSettings);
  const cfg = getEffectivePolitiConfig(state.labSettings);
  const sex = normalizeSex(athlete.profile.sex);
  const ev = evaluatePolitiSession(test, sex, state.labSettings);
  const p = test.politi;
  const benchSpec = cfg.bench[sex];

  const verdictText = ev.overallStatus === "passed"
    ? "🟢 BESTÅET"
    : ev.overallStatus === "failed"
    ? "🔴 IKKE BESTÅET"
    : "⏳ IGANGVÆRENDE PRØVE";
  const bannerCls = ev.overallStatus === "passed"
    ? "is-pass"
    : ev.overallStatus === "failed"
    ? "is-fail"
    : "is-incomplete";

  const statusDetail = ev.overallStatus === "passed"
    ? `Alle krav opfyldt: Alle 6/6 delprøver gennemført, min. 02 i alle 5 øvelser og samlet sum ${ev.gradeSum} (krav ≥ ${ev.minPassingSum}).`
    : [
        ev.failedParts.length ? `Mangler krav på: ${ev.failedParts.join(" · ")}` : "",
        ev.missingParts.length ? `Ikke fuldført (${ev.completedCount}/6 — mangler: ${ev.missingParts.join(", ")})` : ""
      ].filter(Boolean).join(" | ");

  const pullupsLabel = sex === "Kvinde"
    ? "Skråt liggende kropshævninger (Bodyrows — 90 cm bom / 40 cm plint)"
    : "Frithængende kropshævninger i bom (Pullups)";

  container.innerHTML = `
    ${test.invalidTest ? `
      <div class="invalid-test-banner mb-12">
        <div><strong>🚫 Markeret som ugyldig prøve:</strong> Ekskluderes fra A4 Prøvebevis og Holdoverblik.</div>
        <button type="button" id="unmarkInvalidBtn" class="btn btn-secondary btn-xs">Gendan prøve</button>
      </div>
    ` : ""}

    <!-- Compact Session Meta Strip -->
    <div class="single-line-session-bar mb-12">
      <div class="compact-field" style="flex:1.1 1 150px;">
        <label for="dtTestNameInp">PRØVE / TESTRUNDE</label>
        <input id="dtTestNameInp" type="text" class="compact-input" style="width:100%;" value="${esc(test.name)}" placeholder="Test #1" />
      </div>
      <div class="compact-field" style="flex:0.8 1 110px;">
        <label for="dtRoundLblInp">ARK-KOLONNE</label>
        <input id="dtRoundLblInp" type="text" class="compact-input" style="width:100%;" value="${esc(test.roundLabel || "")}" placeholder="Feb '26" />
      </div>
      <div class="compact-field" style="flex:0.9 1 138px;">
        <label for="dtDateInp">DATO</label>
        <input id="dtDateInp" type="date" min="1990-01-01" max="2099-12-31" class="compact-input" style="width:100%;" value="${esc(test.date || "")}" />
      </div>
      <div class="compact-field" style="flex:1.15 1 165px;">
        <label for="dtTesterInp">BEDØMMER / TESTLEDER</label>
        ${renderTesterComboHtml({
          inputId: "dtTesterInp",
          value: test.equipment?.tester || "",
          knownTesters: state.labSettings?.knownTesters || [],
          placeholder: "Tast bedømmer...",
          compact: true
        })}
      </div>
      <div class="sl-divider"></div>
      <div class="compact-field" style="width:98px;">
        <label for="dtSexSel">KØN (KRAVTABEL)</label>
        <select id="dtSexSel" class="compact-input" style="width:100%;padding:5px 4px;">
          <option value="Mand" ${sex === "Mand" ? "selected" : ""}>♂ Mand</option>
          <option value="Kvinde" ${sex === "Kvinde" ? "selected" : ""}>♀ Kvinde</option>
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-left:auto;align-self:center;padding-top:10px;">
        <button type="button" id="dtOpenIpadBtn" class="btn btn-secondary btn-xs ipad-host-qr-btn">📱 iPad QR</button>
        <label class="invalid-test-toggle-pill ${test.invalidTest ? "is-active" : ""}">
          <input type="checkbox" id="dtInvalidChk" ${test.invalidTest ? "checked" : ""} />
          <span>🚫 Ugyldig</span>
        </label>
      </div>
    </div>

    <!-- HERO PASS / FAIL & GRADE SUMMARY BANNER -->
    <div class="politi-hero-banner ${bannerCls} mb-12">
      <div style="display:flex;flex-direction:column;gap:5px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="politi-verdict-pill ${bannerCls}">${verdictText}</span>
          <strong style="font-size:15px;">${esc(athlete.profile.name)} (${sex})</strong>
          <span class="badge badge-neutral">${ev.completedCount} / 6 delprøver registreret</span>
        </div>
        <div style="font-size:12.5px;font-weight:700;color:#1e293b;">${esc(statusDetail)}</div>
      </div>

      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
        <div style="text-align:center;background:rgba(255,255,255,0.8);border:1px solid #cbd5e1;border-radius:10px;padding:6px 14px;">
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#64748b;">Karaktersum</div>
          <div class="mono" style="font-size:20px;font-weight:900;color:#0b1c36;line-height:1.15;">${ev.gradeSum !== null ? ev.gradeSum : "–"}</div>
          <div style="font-size:10.5px;font-weight:700;color:#64748b;">krav ≥ ${ev.minPassingSum} (maks. 60)</div>
        </div>
        <div style="text-align:center;background:rgba(255,255,255,0.8);border:1px solid #cbd5e1;border-radius:10px;padding:6px 14px;">
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#64748b;">Gennemsnit</div>
          <div class="mono" style="font-size:20px;font-weight:900;color:#0b1c36;">${ev.gradeAvg !== null ? ev.gradeAvg.toFixed(1).replace(".", ",") : "–"}</div>
        </div>
      </div>
    </div>

    <!-- 6 POLITI EXERCISE CARDS -->
    <div class="politi-tests-grid mb-12">

      <!-- 1. OPVARMNING / KOORDINATIONSTEST -->
      <div class="politi-ex-card ${p.warmupStatus === "passed" ? "is-pass-ex" : p.warmupStatus === "failed" ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">1. Opvarmning / Koordinationstest</strong>
            <div class="help-text" style="font-size:11.3px;">Ca. 15 min · Gatekeeper-øvelse (skal bestås)</div>
          </div>
          <span class="badge ${p.warmupStatus === "passed" ? "badge-success" : p.warmupStatus === "failed" ? "badge-error" : "badge-neutral"}">
            ${p.warmupStatus === "passed" ? "🟢 Bestået" : p.warmupStatus === "failed" ? "🔴 Ikke bestået" : "Afventer"}
          </span>
        </div>
        <div class="politi-ex-body">
          <div class="politi-warmup-toggle-group">
            <button type="button" class="politi-warmup-btn is-pass ${p.warmupStatus === "passed" ? "active" : ""}" data-wstatus="passed">🟢 Bestået</button>
            <button type="button" class="politi-warmup-btn is-fail ${p.warmupStatus === "failed" ? "active" : ""}" data-wstatus="failed">🔴 Ikke bestået</button>
            <button type="button" class="politi-warmup-btn is-pending ${!p.warmupStatus ? "active" : ""}" data-wstatus="">⏳ Afventer</button>
          </div>
          <div class="help-text">${esc(POLITI_EXERCISES[0].description)}</div>
        </div>
      </div>

      <!-- 2. HURTIGHEDSTEST (8-TALSLØB) -->
      <div class="politi-ex-card ${ev.agility.passed === true ? "is-pass-ex" : ev.agility.passed === false ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">2. Hurtighedstest (8-talsløb)</strong>
            <div class="help-text" style="font-size:11.3px;">Maks. 2 forsøg · laveste tid tæller (13,40 m mellem kegler)</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" id="dtOpenAgSwBtn" class="btn btn-primary btn-xs" style="background:#0f2b5c;">⏱️ Stopur</button>
            <button type="button" class="politi-dq-pill ${p.dq?.agility ? "is-active" : ""}" data-dqex="agility" title="Markér som Diskvalificeret (karakter -3)">🚫 DQ</button>
            <span class="politi-grade-badge ${gradeCssClass(ev.agility.grade)}">${formatGrade(ev.agility.grade)}</span>
          </div>
        </div>
        <div class="politi-ex-body">
          <div class="politi-attempt-row">
            ${[0, 1].map((i) => `
              <div class="form-field">
                <label>Forsøg #${i + 1} (sek.)</label>
                <input type="number" step="0.01" class="text-input mono dt-agility-inp" data-idx="${i}" value="${esc(p.agilityTrials?.[i] ?? "")}" placeholder="f.eks. 16.45" />
              </div>
            `).join("")}
          </div>
          <div class="flex-between">
            <span class="help-text">Bedste tid: <strong class="mono">${ev.agility.bestSec !== null ? `${ev.agility.bestSec.toFixed(2).replace(".", ",")} sek.` : "–"}</strong></span>
            ${renderNextHintHtml(ev.agility)}
          </div>
        </div>
      </div>

      <!-- 3. LÆNGDESPRING (STÅENDE) -->
      <div class="politi-ex-card ${ev.longjump.passed === true ? "is-pass-ex" : ev.longjump.passed === false ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">3. Længdespring (stående)</strong>
            <div class="help-text" style="font-size:11.3px;">2–3 forsøg · rundes automatisk NED til nærmeste 5 cm</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="politi-dq-pill ${p.dq?.longjump ? "is-active" : ""}" data-dqex="longjump" title="Markér som Diskvalificeret (karakter -3)">🚫 DQ</button>
            <span class="politi-grade-badge ${gradeCssClass(ev.longjump.grade)}">${formatGrade(ev.longjump.grade)}</span>
          </div>
        </div>
        <div class="politi-ex-body">
          <div class="politi-attempt-row">
            ${[0, 1, 2].map((i) => `
              <div class="form-field">
                <label>Forsøg #${i + 1} (rå cm)</label>
                <input type="number" step="1" class="text-input mono dt-lj-inp" data-idx="${i}" value="${esc(p.longjumpTrials?.[i] ?? "")}" placeholder="cm" />
              </div>
            `).join("")}
          </div>
          <div class="flex-between">
            <span class="help-text">
              Rå bedst: <strong class="mono">${ev.longjump.bestRawCm !== null ? `${ev.longjump.bestRawCm} cm` : "–"}</strong>
              ${ev.longjump.roundedCm !== null ? ` → <span class="badge badge-neutral mono">Vurderes som ${ev.longjump.roundedCm} cm</span>` : ""}
            </span>
            ${renderNextHintHtml(ev.longjump)}
          </div>
        </div>
      </div>

      <!-- 4. KROPSHÆVNINGER -->
      <div class="politi-ex-card ${ev.pullups.passed === true ? "is-pass-ex" : ev.pullups.passed === false ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">4. Kropshævninger (${sex === "Kvinde" ? "Bodyrows" : "Pullups"})</strong>
            <div class="help-text" style="font-size:11.3px;">${esc(pullupsLabel)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="politi-dq-pill ${p.dq?.pullups ? "is-active" : ""}" data-dqex="pullups" title="Markér som Diskvalificeret (karakter -3)">🚫 DQ</button>
            <span class="politi-grade-badge ${gradeCssClass(ev.pullups.grade)}">${formatGrade(ev.pullups.grade)}</span>
          </div>
        </div>
        <div class="politi-ex-body">
          <div class="form-field" style="max-width:220px;">
            <label>Antal godkendte gentagelser</label>
            <input type="number" step="1" min="0" id="dtPullupsInp" class="text-input mono" value="${esc(p.pullupsReps ?? "")}" placeholder="antal reps" />
          </div>
          <div class="flex-between">
            <span class="help-text">1 forsøg · ${sex === "Kvinde" ? "12 = 20+ reps · 02 = 5 reps" : "12 = 12+ reps · 02 = 4 reps"}</span>
            ${renderNextHintHtml(ev.pullups)}
          </div>
        </div>
      </div>

      <!-- 5. BÆNKPRES (2D-MATRIX: KG x REPS, OP TIL 2 FORSØG) -->
      <div class="politi-ex-card ${ev.bench.passed === true ? "is-pass-ex" : ev.bench.passed === false ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">5. Bænkpres (Vægt × Gentagelser)</strong>
            <div class="help-text" style="font-size:11.3px;">Op til 2 forsøg (frit vægtskift) · højeste karakter tæller (maks. 12 reps)</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="politi-dq-pill ${p.dq?.bench ? "is-active" : ""}" data-dqex="bench" title="Markér som Diskvalificeret (karakter -3)">🚫 DQ</button>
            <span class="politi-grade-badge ${gradeCssClass(ev.bench.grade)}">${formatGrade(ev.bench.grade)}</span>
          </div>
        </div>
        <div class="politi-ex-body">
          ${[0, 1].map((i) => {
            const att = p.benchAttempts?.[i] || { kg: "", reps: "" };
            const attEval = ev.bench.attemptsEvaluated.find((a) => a.idx === i);
            const isBest = ev.bench.bestIdx === i;
            const weightOpts = getSelectableBenchWeights(benchSpec, [att.kg]);
            return `
              <div class="politi-bench-attempt ${isBest ? "is-best-att" : ""}">
                <strong style="font-size:12.5px;">Forsøg #${i + 1}${isBest ? " ★" : ""}</strong>
                <select class="select-input dt-bench-kg" data-idx="${i}">
                  <option value="">Vælg kg...</option>
                  ${weightOpts.map((wo) => `<option value="${wo.kg}" ${Number(att.kg) === wo.kg ? "selected" : ""}>${esc(wo.label)}</option>`).join("")}
                </select>
                <input type="number" step="1" min="0" max="12" class="text-input mono dt-bench-reps" data-idx="${i}" value="${esc(att.reps ?? "")}" placeholder="Reps (0–12)" />
                <span class="politi-grade-badge ${gradeCssClass(attEval ? attEval.grade : null)}" style="min-width:34px;height:26px;font-size:12.5px;">
                  ${attEval ? formatGrade(attEval.grade) : "–"}
                </span>
              </div>
            `;
          }).join("")}
          <div class="flex-between">
            <span class="help-text">
              Gældende: <strong class="mono">${ev.bench.bestAttempt ? `${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps} reps` : "–"}</strong>
            </span>
            ${renderNextHintHtml(ev.bench)}
          </div>
        </div>
      </div>

      <!-- 6. 2400 METER LØB -->
      <div class="politi-ex-card ${ev.run2400.passed === true ? "is-pass-ex" : ev.run2400.passed === false ? "is-fail-ex" : ""}">
        <div class="politi-ex-head">
          <div>
            <strong style="font-size:14px;">6. 2400 meter løb</strong>
            <div class="help-text" style="font-size:11.3px;">Indtast tid som <code>mm:ss</code> (f.eks. <code>10:15</code> eller <code>1015</code>)</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="politi-dq-pill ${p.dq?.run2400 ? "is-active" : ""}" data-dqex="run2400" title="Markér som Udgået / Diskvalificeret (karakter -3)">🚫 DQ</button>
            <span class="politi-grade-badge ${gradeCssClass(ev.run2400.grade)}">${formatGrade(ev.run2400.grade)}</span>
          </div>
        </div>
        <div class="politi-ex-body">
          <div class="form-field" style="max-width:220px;">
            <label>Sluttid (min:sek)</label>
            <input type="text" id="dtRun2400Inp" class="text-input mono" value="${esc(p.run2400Str ?? "")}" placeholder="f.eks. 10:45" />
          </div>
          <div class="flex-between">
            <span class="help-text">Tid: <strong class="mono">${esc(ev.run2400.formatted)}</strong> · ${sex === "Kvinde" ? "02 ≤ 13:30 · 12 ≤ 10:30" : "02 ≤ 12:00 · 12 ≤ 9:00"}</span>
            ${renderNextHintHtml(ev.run2400)}
          </div>
        </div>
      </div>
    </div>

    <!-- Trainer Feedback Comment -->
    <div class="card">
      <div class="card-header"><h2>💬 Bedømmer-kommentar &amp; Træningsfokus (vises på A4 Prøvebevis)</h2></div>
      <div class="card-body">
        <textarea id="dtCommentArea" rows="2" class="text-input" placeholder="Skriv konkret træningsfeedback til deltageren...">${esc(test.comment || "")}</textarea>
      </div>
    </div>
  `;

  // ==================== EVENT HANDLERS ====================
  const commit = (rerender = true, exKey = "") => {
    const now = Date.now();
    if (exKey) {
      stampPolitiField(test, exKey, now);
      pushLocalExerciseToLiveSessions({
        athleteId: athlete.id,
        testId: test.id,
        roundLabel: test.roundLabel || test.name,
        exKey,
        politi: test.politi,
        ts: now
      });
    }
    test.updatedAt = now;
    athlete.updatedAt = now;
    recomputeTestSessionMetrics(test, athlete.profile.sex, state.labSettings);
    onMutate({ athlete, rerender });
  };

  // Opdatér test-fane-pillerne i toppen uden at genbygge hele formularen
  const syncActivePillTitle = () => {
    const pill = document.querySelector(`#testTabsList [data-tabtid="${CSS.escape(String(test.id))}"] .pill-select`);
    if (pill) pill.textContent = test.name || "Prøve";
  };

  const nameInp = container.querySelector("#dtTestNameInp");
  nameInp.oninput = (e) => {
    test.name = e.target.value.trim() || "Prøve";
    syncActivePillTitle();
    commit(false);
  };
  nameInp.onchange = (e) => {
    test.name = e.target.value.trim() || "Prøve";
    syncActivePillTitle();
    commit(false);
  };

  const rLblInp = container.querySelector("#dtRoundLblInp");
  rLblInp.oninput = (e) => { test.roundLabel = e.target.value.trim(); commit(false); };
  rLblInp.onchange = (e) => { test.roundLabel = e.target.value.trim(); commit(false); };

  // DATO-FIX: Browserens <input type="date"> fyrer 'change' på HVERT ciffer i årstallet (0002 -> 0020 -> 0202 -> 2025)!
  // Vi må ALDRIG re-rendere DOM'en mens brugeren taster i datofeltet, ellers smider browseren fokus og nulstiller årstallet!
  const dtInp = container.querySelector("#dtDateInp");
  const saveDateSilently = () => {
    const v = dtInp.value;
    if (!v) {
      if (test.date !== "") { test.date = ""; commit(false); }
      return;
    }
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return;
    const yr = Number(m[1]);
    // Gem først når årstallet er 4-cifret og realistisk (ikke mens man har tastet '0002' eller '0202')
    if (yr >= 1990 && yr <= 2100 && test.date !== v) {
      test.date = v;
      commit(false);
    }
  };
  dtInp.oninput = saveDateSilently;
  dtInp.onchange = saveDateSilently;
  dtInp.onblur = () => {
    const v = dtInp.value;
    if (!v) { test.date = ""; commit(false); return; }
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m && Number(m[1]) >= 1900) {
      test.date = v;
      commit(false);
    } else {
      // Gendan forrige gyldige dato hvis feltet forlades med et halvt årstal
      dtInp.value = test.date || "";
    }
  };
  wireTesterCombo({
    container,
    inputId: "dtTesterInp",
    state,
    onChange: (cleanVal) => { test.equipment = test.equipment || {}; test.equipment.tester = cleanVal; commit(true); },
    onListMutated: () => onMutate({ syncMeta: true, rerender: true })
  });
  container.querySelector("#dtSexSel").onchange = (e) => {
    athlete.profile.sex = e.target.value;
    for (const t of athlete.tests || []) recomputeTestSessionMetrics(t, athlete.profile.sex, state.labSettings);
    commit(true);
  };
  container.querySelector("#dtInvalidChk").onchange = (e) => { test.invalidTest = e.target.checked; commit(true); };
  const unm = container.querySelector("#unmarkInvalidBtn");
  if (unm) unm.onclick = () => { test.invalidTest = false; commit(true); };
  container.querySelector("#dtOpenIpadBtn").onclick = () => onOpenIpadQr && onOpenIpadQr(athlete, test);

  const agSwBtn = container.querySelector("#dtOpenAgSwBtn");
  if (agSwBtn) {
    agSwBtn.onclick = () => openAgilityStopwatchModal({
      athleteName: athlete.profile.name,
      sex,
      labSettings: state.labSettings,
      existingTrials: test.politi.agilityTrials || ["", ""],
      onSaveTrial: (idx, sec) => {
        test.politi.agilityTrials[idx] = sec;
        if (test.politi.dq?.agility) test.politi.dq.agility = false;
        commit(true, "agility");
      },
      onMarkDq: () => {
        test.politi.dq = test.politi.dq || {};
        test.politi.dq.agility = true;
        commit(true, "agility");
      }
    });
  }

  container.querySelectorAll("[data-dqex]").forEach((btn) => {
    btn.onclick = () => {
      const exKey = btn.dataset.dqex;
      test.politi.dq = test.politi.dq || {};
      test.politi.dq[exKey] = !test.politi.dq[exKey];
      commit(true, exKey);
    };
  });

  container.querySelectorAll("[data-wstatus]").forEach((btn) => {
    btn.onclick = () => {
      test.politi.warmupStatus = btn.dataset.wstatus;
      commit(true, "warmup");
    };
  });

  container.querySelectorAll(".dt-agility-inp").forEach((inp) => {
    inp.onchange = () => {
      const idx = Number(inp.dataset.idx);
      test.politi.agilityTrials[idx] = inp.value === "" ? "" : Number(String(inp.value).replace(",", "."));
      commit(true, "agility");
    };
  });

  container.querySelectorAll(".dt-lj-inp").forEach((inp) => {
    inp.onchange = () => {
      const idx = Number(inp.dataset.idx);
      test.politi.longjumpTrials[idx] = inp.value === "" ? "" : Math.round(Number(String(inp.value).replace(",", ".")));
      commit(true, "longjump");
    };
  });

  container.querySelector("#dtPullupsInp").onchange = (e) => {
    test.politi.pullupsReps = e.target.value === "" ? "" : Math.max(0, Math.round(Number(e.target.value)));
    commit(true, "pullups");
  };

  container.querySelectorAll(".dt-bench-kg").forEach((sel) => {
    sel.onchange = () => {
      const idx = Number(sel.dataset.idx);
      test.politi.benchAttempts[idx].kg = sel.value === "" ? "" : Number(sel.value);
      commit(true, "bench");
    };
  });
  container.querySelectorAll(".dt-bench-reps").forEach((inp) => {
    inp.onchange = () => {
      const idx = Number(inp.dataset.idx);
      test.politi.benchAttempts[idx].reps = inp.value === "" ? "" : Math.min(12, Math.max(0, Math.round(Number(inp.value))));
      commit(true, "bench");
    };
  });

  container.querySelector("#dtRun2400Inp").onchange = (e) => {
    const raw = e.target.value.trim();
    if (!raw) {
      test.politi.run2400Str = "";
      test.politi.run2400Sec = null;
    } else {
      const sec = parseMmSsToSeconds(raw);
      test.politi.run2400Sec = sec;
      test.politi.run2400Str = sec !== null ? formatSecondsToMmSs(sec) : raw;
    }
    commit(true, "run2400");
  };

  const cmtEl = container.querySelector("#dtCommentArea");
  cmtEl.oninput = (e) => { test.comment = e.target.value; commit(false); };
  cmtEl.onchange = (e) => { test.comment = e.target.value; commit(false); };

  restorePendingFocus(container);
}
