// js/views/overview-report-view.js — A4 Prøvebevis / Feedbackark (PDF & PNG) + Samlet Hold-eksport
import { STATIC_DEFAULT_LOGO_CANDIDATES } from "../storage.js?v=15";
import { evaluatePolitiSession, formatGrade, normalizeSex } from "../politi-grading.js?v=15";

let excludedTestIds = new Set();

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function gradePillCls(g) {
  if (g === null || g === undefined) return "";
  if (g >= 10) return "is-top";
  if (g >= 4) return "is-pass";
  if (g >= 2) return "is-warn";
  return "is-fail";
}

async function resolveLogoForReport(state) {
  if (state.labSettings?.branding?.showLogoOnReport === false) return "";
  const custom = state.labSettings?.branding?.customLogoDataUrl || "";
  if (custom) return custom;
  for (const cand of STATIC_DEFAULT_LOGO_CANDIDATES) {
    const ok = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(cand);
      img.onerror = () => resolve("");
      img.src = cand;
    });
    if (ok) return ok;
  }
  return "";
}

export function buildFeedbackSheetHtml({ state, athlete, testsToShow, logoSrc = "", rootId = "" }) {
  const sex = normalizeSex(athlete.profile?.sex);
  const orgName = state.labSettings?.branding?.orgName || "Politi Test Lab — Fysisk Optagelsesprøve";
  const showLogo = state.labSettings?.branding?.showLogoOnReport !== false;
  const latestTest = testsToShow[testsToShow.length - 1] || null;
  const latestEv = latestTest ? evaluatePolitiSession(latestTest, sex, state.labSettings) : null;
  const latestComment = [...testsToShow].reverse().find((t) => t.comment && t.comment.trim())?.comment || "";
  const evals = testsToShow.map((t) => ({ t, ev: evaluatePolitiSession(t, sex, state.labSettings) }));

  const exRows = [
    {
      name: "1. Opvarmning / Koordinationstest",
      renderCell: (ev) => ev.warmupStatus === "passed" ? "🟢 Bestået" : ev.warmupStatus === "failed" ? "🔴 Ikke bestået" : "–",
      nextHint: latestEv?.warmupStatus === "failed" ? "Skal bestås ved næste prøve" : (latestEv?.warmupStatus === "passed" ? "✓ Bestået" : "–")
    },
    {
      name: "2. Hurtighedstest (8-talsløb)",
      renderCell: (ev) => ev.agility.bestSec !== null
        ? `${ev.agility.bestSec.toFixed(2).replace(".", ",")} s <span class="fb-grade-pill ${gradePillCls(ev.agility.grade)}">${formatGrade(ev.agility.grade)}</span>`
        : "–",
      nextHint: latestEv?.agility?.nextHint || "–"
    },
    {
      name: "3. Længdespring (rå → 5 cm nedrundet)",
      renderCell: (ev) => ev.longjump.bestRawCm !== null
        ? `${ev.longjump.bestRawCm} cm (${ev.longjump.roundedCm}) <span class="fb-grade-pill ${gradePillCls(ev.longjump.grade)}">${formatGrade(ev.longjump.grade)}</span>`
        : "–",
      nextHint: latestEv?.longjump?.nextHint || "–"
    },
    {
      name: sex === "Kvinde" ? "4. Kropshævninger (Bodyrows)" : "4. Kropshævninger (Pullups)",
      renderCell: (ev) => ev.pullups.reps !== null
        ? `${ev.pullups.reps} reps <span class="fb-grade-pill ${gradePillCls(ev.pullups.grade)}">${formatGrade(ev.pullups.grade)}</span>`
        : "–",
      nextHint: latestEv?.pullups?.nextHint || "–"
    },
    {
      name: "5. Bænkpres (bedste af op til 2 forsøg)",
      renderCell: (ev) => ev.bench.bestAttempt
        ? `${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps} <span class="fb-grade-pill ${gradePillCls(ev.bench.grade)}">${formatGrade(ev.bench.grade)}</span>`
        : "–",
      nextHint: latestEv?.bench?.nextHint || "–"
    },
    {
      name: "6. 2400 meter løb",
      renderCell: (ev) => ev.run2400.seconds !== null
        ? `${ev.run2400.formatted} <span class="fb-grade-pill ${gradePillCls(ev.run2400.grade)}">${formatGrade(ev.run2400.grade)}</span>`
        : "–",
      nextHint: latestEv?.run2400?.nextHint || "–"
    }
  ];

  const stCls = latestEv?.overallStatus === "passed" ? "is-pass" : latestEv?.overallStatus === "failed" ? "is-fail" : "is-incomplete";

  return `
    <div class="report-sheet" ${rootId ? `id="${esc(rootId)}"` : ""}>
      <div class="fb-hero-header">
        <div>
          <div class="fb-kicker">${esc(orgName)} · PRØVEBEVIS &amp; TRÆNINGSFEEDBACK</div>
          <h1 class="fb-athlete-name">${esc(athlete.profile?.name || "Deltager")}</h1>
          <div class="fb-meta-pills">
            <span class="fb-meta-pill">${sex === "Kvinde" ? "♀ Kvinde" : "♂ Mand"}</span>
            ${athlete.profile?.groupTag ? `<span class="fb-meta-pill">🏟️ ${esc(athlete.profile.groupTag)}</span>` : ""}
            ${latestTest?.date ? `<span class="fb-meta-pill">📅 Seneste prøve: ${esc(latestTest.date)}</span>` : ""}
          </div>
        </div>
        ${showLogo ? `<div><img ${rootId ? `id="reportSheetLogoImg"` : ""} class="rep-brand-logo ${logoSrc ? "" : "hidden"}" src="${esc(logoSrc)}" alt="Logo" /></div>` : ""}
      </div>

      ${latestEv ? `
        <div class="fb-politi-status-box ${stCls}">
          <div>
            <strong style="font-size:15px;">
              ${latestEv.overallStatus === "passed" ? "🟢 SAMLET RESULTAT: BESTÅET" : latestEv.overallStatus === "failed" ? "🔴 SAMLET RESULTAT: IKKE BESTÅET" : "⏳ IGANGVÆRENDE PRØVE"}
            </strong>
            <div style="font-size:11.8px;margin-top:2px;color:#334155;">
              ${latestEv.overallStatus === "passed"
                ? `Alle 6/6 delprøver gennemført · min. 02 i alle 5 øvelser · sum ${latestEv.gradeSum} (krav ≥ ${latestEv.minPassingSum}).`
                : [
                    latestEv.failedParts.length ? `Mangler krav: ${esc(latestEv.failedParts.join(" · "))}` : "",
                    latestEv.missingParts.length ? `Ikke fuldført (${latestEv.completedCount}/6 — mangler: ${esc(latestEv.missingParts.join(", "))})` : ""
                  ].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div style="text-align:right;font-family:var(--font-mono);">
            <div style="font-size:16px;font-weight:900;">Sum: ${latestEv.gradeSum ?? "–"} <span style="font-size:11px;font-weight:600;color:#475569;">(krav ≥ ${latestEv.minPassingSum})</span></div>
            <div style="font-size:12px;color:#475569;">Snit: ${latestEv.gradeAvg !== null ? latestEv.gradeAvg.toFixed(1).replace(".", ",") : "–"}</div>
          </div>
        </div>
      ` : ""}

      <div class="fb-section-block">
        <div class="fb-sec-head sec-politi">
          <span>Politiets Fysiske Optagelsesprøve — Resultater, Karakterer &amp; Næste Mål</span>
          <span>Kravtabel: ${sex}</span>
        </div>
        <table class="fb-table">
          <thead>
            <tr>
              <th style="width:28%;">Delprøve</th>
              ${evals.map(({ t }, i) => `<th>${esc(t.roundLabel || t.name || `Test #${i + 1}`)}<br/><span style="font-weight:600;color:#64748b;text-transform:none;">${esc(t.date || "")}</span></th>`).join("")}
              <th style="text-align:left;width:28%;">🎯 Mangler til næste karakter</th>
            </tr>
          </thead>
          <tbody>
            ${exRows.map((row) => `
              <tr>
                <td>${esc(row.name)}</td>
                ${evals.map(({ ev }) => `<td>${row.renderCell(ev)}</td>`).join("")}
                <td style="text-align:left;font-family:var(--font-sans);font-size:11px;color:#1e3a8a;">${esc(row.nextHint)}</td>
              </tr>
            `).join("")}
            <tr style="background:#f1f5f9;font-weight:900;">
              <td>Samlet karaktersum (Gennemsnit)</td>
              ${evals.map(({ ev }) => `<td>${ev.gradeSum ?? "–"} (${ev.gradeAvg !== null ? ev.gradeAvg.toFixed(1).replace(".", ",") : "–"})</td>`).join("")}
              <td style="text-align:left;font-family:var(--font-sans);">${latestEv?.overallStatus === "passed" ? "🟢 Bestået samlet" : latestEv?.overallStatus === "failed" ? "🔴 Ikke bestået" : "⏳"}</td>
            </tr>
          </tbody>
        </table>
      </div>

      ${latestComment ? `
        <div class="fb-comment-card">
          <strong>💬 Bedømmer-kommentar &amp; Træningsfokus:</strong><br/>
          ${esc(latestComment)}
        </div>
      ` : ""}
    </div>
  `;
}

export function renderOverviewReportView({ container, state, athlete }) {
  if (!container || !athlete) return;
  const allValid = (athlete.tests || []).filter((t) => !t.invalidTest).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const included = allValid.filter((t) => !excludedTestIds.has(t.id));
  const testsToShow = included.length ? included : allValid;
  const customLogo = state.labSettings?.branding?.customLogoDataUrl || "";

  container.innerHTML = `
    <div class="report-toolbar no-print">
      <div class="cmp-pills-group">
        <strong style="font-size:12.5px;margin-right:4px;">Medtag prøver:</strong>
        ${allValid.map((t, i) => {
          const on = !excludedTestIds.has(t.id);
          return `<button type="button" class="filter-chip ${on ? "active" : ""}" data-togrep="${esc(t.id)}">${on ? "✓ " : ""}#${i + 1} ${esc(t.roundLabel || t.name)}</button>`;
        }).join("")}
      </div>
      <div class="btn-group">
        <button type="button" id="repPrintPdfBtn" class="btn btn-primary btn-sm">🖨️ Udskriv / Gem A4 PDF</button>
        <button type="button" id="repDownloadPngBtn" class="btn btn-secondary btn-sm">🖼️ Gem som PNG</button>
      </div>
    </div>

    ${buildFeedbackSheetHtml({ state, athlete, testsToShow, logoSrc: customLogo, rootId: "feedbackSheetExportRoot" })}
  `;

  const logoImg = container.querySelector("#reportSheetLogoImg");
  if (logoImg && !customLogo) {
    resolveLogoForReport(state).then((src) => {
      if (src && logoImg.isConnected) { logoImg.src = src; logoImg.classList.remove("hidden"); }
    });
  }

  container.querySelectorAll("[data-togrep]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.togrep;
      if (excludedTestIds.has(id)) excludedTestIds.delete(id);
      else if (allValid.length - excludedTestIds.size > 1) excludedTestIds.add(id);
      renderOverviewReportView({ container, state, athlete });
    };
  });

  container.querySelector("#repPrintPdfBtn").onclick = () => window.print();
  container.querySelector("#repDownloadPngBtn").onclick = async () => {
    const el = container.querySelector("#feedbackSheetExportRoot");
    if (!el || typeof window.html2canvas !== "function") return alert("Brug 'Udskriv / Gem A4 PDF' for offline eksport.");
    const canvas = await window.html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const a = document.createElement("a");
    a.download = `${(athlete.profile?.name || "provebevis").replace(/[^a-zA-Z0-9æøåÆØÅ_-]+/g, "_")}_politi_bevis.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  };
}

export async function openBatchFeedbackModal({ state, team }) {
  if (!state || !team) return;
  const members = (state.athletes || [])
    .filter((a) => !a.profile?.archived && (a.profile?.tags || []).some((t) => t.toLowerCase() === String(team.tag || team.name || "").toLowerCase()))
    .sort((a, b) => (a.profile?.name || "").localeCompare(b.profile?.name || "", "da"));
  const targets = members.map((ath) => ({
    ath,
    tests: (ath.tests || []).filter((t) => !t.invalidTest).sort((a, b) => (a.date || "").localeCompare(b.date || ""))
  })).filter((x) => x.tests.length > 0);
  if (!targets.length) return alert("Ingen deltagere på holdet har registrerede prøver endnu.");

  const logoSrc = await resolveLogoForReport(state);
  let mount = document.getElementById("batchPrintMount");
  if (!mount) { mount = document.createElement("div"); mount.id = "batchPrintMount"; document.body.appendChild(mount); }
  mount.innerHTML = targets.map(({ ath, tests }) => `
    <div class="batch-print-page">${buildFeedbackSheetHtml({ state, athlete: ath, testsToShow: tests, logoSrc })}</div>
  `).join("");
  document.body.classList.add("is-batch-printing");
  const cleanup = () => { document.body.classList.remove("is-batch-printing"); mount.innerHTML = ""; window.removeEventListener("afterprint", cleanup); };
  window.addEventListener("afterprint", cleanup);
  setTimeout(() => window.print(), 100);
}
