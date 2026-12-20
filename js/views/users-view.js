// js/views/users-view.js — Deltageroversigt med komplet visuelt overblik over ALLE deltagerens prøver (•••••• | ●)
import { parseAthleteTags, tagMatchesFilterOrScope } from "../storage.js?v=21";
import { evaluatePolitiSession, formatGrade } from "../politi-grading.js?v=21";
import { renderTagPickerHtml, wireTagPicker } from "../tag-picker.js?v=21";
import { captureCurrentFocusBeforeRender, restorePendingFocus } from "../focus-guard.js?v=21";

let showArchivedMode = false;
let userSearch = "";
let userGroupFilter = "";
let userSexFilter = "";
let userSortMode = "name_asc"; // "name_asc" | "name_desc" | "sum_desc" | "tests_desc" | "recent"

export function setUsersViewTeamFilter(teamTag) {
  showArchivedMode = false;
  userSearch = "";
  userGroupFilter = String(teamTag || "").trim();
}
export function clearUsersFromTeamsFlag() {}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function shortTestLabel(t, idx) {
  const raw = String(t.roundLabel || t.name || "").trim();
  if (!raw) return `#${idx + 1}`;
  // Forkort "Test #1 — Jan '25" til "#1 Jan '25" eller behold korte navne så 4 tests står knivskarpt på én linje
  const m = raw.match(/^Test\s*#?\s*(\d+)\s*[—–-]\s*(.+)$/i);
  if (m) return `#${m[1]} ${m[2].trim()}`;
  const m2 = raw.match(/^Test\s*#?\s*(\d+)$/i);
  if (m2) return `#${m2[1]}`;
  return raw.length > 16 ? raw.slice(0, 15) + "…" : raw;
}

function renderTestChipWithDotsHtml(ath, t, idx, state) {
  const ev = evaluatePolitiSession(t, ath.profile?.sex, state.labSettings);
  const lbl = shortTestLabel(t, idx);

  const dots = [
    {
      state: ev.warmupStatus === "passed" ? "pass" : ev.warmupStatus === "failed" ? "fail" : "miss",
      tip: `1. Opvarmning: ${ev.warmupStatus === "passed" ? "Bestået" : ev.warmupStatus === "failed" ? "Ikke bestået" : "Ikke registreret"}`
    },
    {
      state: ev.agility.grade === null ? "miss" : (ev.agility.passed ? "pass" : "fail"),
      tip: ev.agility.grade === null ? "2. 8-talsløb: Ikke gennemført" : `2. 8-talsløb: ${ev.agility.bestSec.toFixed(2).replace(".", ",")} s (kar. ${formatGrade(ev.agility.grade)})`
    },
    {
      state: ev.longjump.grade === null ? "miss" : (ev.longjump.passed ? "pass" : "fail"),
      tip: ev.longjump.grade === null ? "3. Længdespring: Ikke gennemført" : `3. Længdespring: ${ev.longjump.bestRawCm} cm → ${ev.longjump.roundedCm} cm (kar. ${formatGrade(ev.longjump.grade)})`
    },
    {
      state: ev.pullups.grade === null ? "miss" : (ev.pullups.passed ? "pass" : "fail"),
      tip: ev.pullups.grade === null ? "4. Kropshævninger: Ikke gennemført" : `4. Kropshævninger: ${ev.pullups.reps} reps (kar. ${formatGrade(ev.pullups.grade)})`
    },
    {
      state: ev.bench.grade === null ? "miss" : (ev.bench.passed ? "pass" : "fail"),
      tip: ev.bench.grade === null ? "5. Bænkpres: Ikke gennemført" : `5. Bænkpres: ${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps} (kar. ${formatGrade(ev.bench.grade)})`
    },
    {
      state: ev.run2400.grade === null ? "miss" : (ev.run2400.passed ? "pass" : "fail"),
      tip: ev.run2400.grade === null ? "6. 2400 m løb: Ikke gennemført" : `6. 2400 m løb: ${ev.run2400.formatted} (kar. ${formatGrade(ev.run2400.grade)})`
    }
  ];

  const overallCls = ev.overallPassed ? "is-pass" : ev.isComplete ? "is-fail" : "is-inc";
  const overallIcon = ev.overallPassed ? "✓" : ev.isComplete ? "✕" : "!";
  const statusTxt = ev.overallPassed
    ? `BESTÅET (sum ${ev.gradeSum})`
    : ev.isComplete
    ? `IKKE BESTÅET (sum ${ev.gradeSum} — ${ev.failedParts.join(", ")})`
    : `Ufuldstændig (${ev.completedCount}/6 — mangler: ${ev.missingParts.join(", ")})`;

  const fullTip = `${t.roundLabel || t.name || `Prøve #${idx + 1}`}${t.date ? ` (${t.date})` : ""} — ${statusTxt}\n` +
    dots.map((d) => `• ${d.tip}`).join("\n");

  const isActiveTest = ath.id === state.activeAthleteId && t.id === state.activeTestId;

  return `
    <button
      type="button"
      class="uv-test-chip ${overallCls} ${isActiveTest ? "is-selected-test" : ""}"
      data-pick="${esc(ath.id)}"
      data-pick-tid="${esc(t.id)}"
      title="${esc(fullTip)}"
    >
      <span class="uv-tc-lbl">${esc(lbl)}</span>
      <strong class="mono uv-tc-sum">${ev.gradeSum !== null ? ev.gradeSum : "–"}</strong>
      <span class="uv-tc-dots" aria-hidden="true">
        ${dots.map((d) => `<span class="pd-dot is-${d.state}"></span>`).join("")}
        <span class="pd-sep"></span>
        <span class="pd-overall ${overallCls}">${overallIcon}</span>
      </span>
    </button>
  `;
}

export function renderUsersView({
  container,
  state,
  onSelectAthleteTest,
  onOpenEditAthleteModal,
  onCreateTestForAthlete,
  onDeleteAthlete,
  onMutate,
  onClosePage
}) {
  if (!container) return;
  captureCurrentFocusBeforeRender(container);

  const all = (state.athletes || []).filter((a) => state.labSettings?.showExamples !== false || a.profile?.category !== "Eksempel");
  const filtered = all.filter((a) => {
    if (Boolean(a.profile?.archived) !== showArchivedMode) return false;
    if (userGroupFilter && !parseAthleteTags(a.profile).some((t) => tagMatchesFilterOrScope(t, userGroupFilter))) return false;
    if (userSexFilter && a.profile?.sex !== userSexFilter) return false;
    if (userSearch && !`${a.profile?.name} ${a.profile?.groupTag}`.toLowerCase().includes(userSearch.toLowerCase())) return false;
    return true;
  });

  const getValidSortedTests = (a) =>
    (a.tests || []).filter((t) => !t.invalidTest).sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")));

  const getLatestSum = (a) => {
    const valid = getValidSortedTests(a);
    const last = valid[valid.length - 1];
    if (!last) return -999;
    const ev = evaluatePolitiSession(last, a.profile.sex, state.labSettings);
    return ev?.gradeSum ?? -999;
  };

  filtered.sort((a, b) => {
    const na = String(a.profile?.name || "").trim();
    const nb = String(b.profile?.name || "").trim();
    if (userSortMode === "name_desc") return nb.localeCompare(na, "da", { sensitivity: "base" });
    if (userSortMode === "sum_desc") {
      const diff = getLatestSum(b) - getLatestSum(a);
      if (diff !== 0) return diff;
      return na.localeCompare(nb, "da", { sensitivity: "base" });
    }
    if (userSortMode === "tests_desc") {
      const diff = getValidSortedTests(b).length - getValidSortedTests(a).length;
      if (diff !== 0) return diff;
      return na.localeCompare(nb, "da", { sensitivity: "base" });
    }
    if (userSortMode === "recent") {
      const diff = (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
      if (diff !== 0) return diff;
      return na.localeCompare(nb, "da", { sensitivity: "base" });
    }
    return na.localeCompare(nb, "da", { sensitivity: "base" });
  });

  const allTags = Array.from(new Set([
    ...(state.labSettings?.teams || []).map((t) => t.tag),
    ...(state.labSettings?.knownGroups || [])
  ])).filter(Boolean);

  const rerenderSelf = () => renderUsersView({ container, state, onSelectAthleteTest, onOpenEditAthleteModal, onCreateTestForAthlete, onDeleteAthlete, onMutate, onClosePage });

  container.innerHTML = `
    <div class="sticky-hub-deck">
      <div class="hub-filter-bar-card">
        <div class="hub-filter-row">
          <div class="archive-mode-switch">
            <button type="button" class="archive-mode-btn ${!showArchivedMode ? "active" : ""}" id="uvActBtn">Aktive (${all.filter((a) => !a.profile?.archived).length})</button>
            <button type="button" class="archive-mode-btn ${showArchivedMode ? "active" : ""}" id="uvArchBtn">📦 Arkiv (${all.filter((a) => a.profile?.archived).length})</button>
          </div>
          <input id="uvSearchInp" type="search" class="text-input hub-search-inp" placeholder="Søg navn eller hold..." value="${esc(userSearch)}" />
          ${renderTagPickerHtml({ id: "uvGroupSel", value: userGroupFilter, allLabel: "🏟️ Alle hold" })}
          <select id="uvSexSel" class="select-input hub-sel-xs">
            <option value="">Alle køn</option>
            <option value="Mand" ${userSexFilter === "Mand" ? "selected" : ""}>♂ Mand</option>
            <option value="Kvinde" ${userSexFilter === "Kvinde" ? "selected" : ""}>♀ Kvinde</option>
          </select>
          <select id="uvSortSel" class="select-input hub-sel-sm" title="Sortér deltagerlisten">
            <option value="name_asc" ${userSortMode === "name_asc" ? "selected" : ""}>🔤 Navn (A–Å)</option>
            <option value="name_desc" ${userSortMode === "name_desc" ? "selected" : ""}>🔤 Navn (Å–A)</option>
            <option value="sum_desc" ${userSortMode === "sum_desc" ? "selected" : ""}>🏆 Højeste sum (seneste)</option>
            <option value="tests_desc" ${userSortMode === "tests_desc" ? "selected" : ""}>📋 Flest prøver</option>
            <option value="recent" ${userSortMode === "recent" ? "selected" : ""}>📅 Senest opdateret</option>
          </select>
          <div class="hub-filter-right">
            <span class="badge badge-neutral" title="Viser ${filtered.length} deltagere">${filtered.length} vist</span>
            <button type="button" id="uvCloseBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
          </div>
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:7px;" class="mt-8">
      ${filtered.map((ath) => {
        const validTests = getValidSortedTests(ath);
        const invalidCnt = (ath.tests || []).length - validTests.length;
        const isF = ath.profile?.sex === "Kvinde";

        // Beregn fremgang fra første til sidste prøve hvis deltageren har 2+ prøver med sum
        let deltaHtml = "";
        if (validTests.length >= 2) {
          const evFirst = evaluatePolitiSession(validTests[0], ath.profile.sex, state.labSettings);
          const evLast = evaluatePolitiSession(validTests[validTests.length - 1], ath.profile.sex, state.labSettings);
          if (evFirst.gradeSum !== null && evLast.gradeSum !== null) {
            const d = evLast.gradeSum - evFirst.gradeSum;
            const dCls = d > 0 ? "is-pos" : d < 0 ? "is-neg" : "is-flat";
            deltaHtml = `<span class="uv-delta-pill mono ${dCls}" title="Udvikling i karaktersum fra 1. prøve (${evFirst.gradeSum}) til seneste prøve (${evLast.gradeSum})">${d > 0 ? "+" : ""}${d} pt</span>`;
          }
        }

        return `
          <div class="user-list-item user-list-item-slim ${ath.id === state.activeAthleteId ? "active-user" : ""}">
            <div class="user-row-mainline" style="gap:10px;">
              <div class="uv-person-col">
                <button type="button" class="user-name-link" data-pick="${esc(ath.id)}" data-pick-tid="${esc(validTests[validTests.length - 1]?.id || "")}">${esc(ath.profile?.name)}</button>
                <button type="button" class="sex-toggle-pill ${isF ? "is-female" : "is-male"}" data-togsex="${esc(ath.id)}" title="Skift køn">${isF ? "♀ K" : "♂ M"}</button>
                ${parseAthleteTags(ath.profile).map((tg) => `<span class="user-tag-chip">${esc(tg)}</span>`).join("")}
                <span class="uv-test-count-badge" title="${validTests.length} gyldig${validTests.length === 1 ? "" : "e"} prøve${validTests.length === 1 ? "" : "r"}${invalidCnt > 0 ? ` (+ ${invalidCnt} markeret ugyldig)` : ""}">
                  ${validTests.length} ${validTests.length === 1 ? "prøve" : "prøver"}
                </span>
              </div>

              <div class="uv-tests-timeline">
                ${validTests.length
                  ? validTests.map((t, idx) => renderTestChipWithDotsHtml(ath, t, idx, state)).join(`<span class="uv-tl-arrow" aria-hidden="true">→</span>`)
                  : `<span class="help-text" style="font-size:11.8px;">Ingen prøver registreret endnu</span>`
                }
                ${deltaHtml}
              </div>
            </div>

            <div class="user-row-actions">
              <button type="button" class="btn btn-secondary btn-xs" data-sheet="${esc(ath.id)}">📄 Prøvebevis</button>
              <button type="button" class="btn btn-ghost btn-xs" data-newt="${esc(ath.id)}" title="Tilføj ny prøve til ${esc(ath.profile?.name)}">+ Prøve</button>
              <button type="button" class="btn btn-ghost btn-xs" data-edit="${esc(ath.id)}" title="Redigér deltager">✎</button>
              <button type="button" class="btn btn-ghost btn-xs" data-arch="${esc(ath.id)}" title="${ath.profile?.archived ? "Gendan fra arkiv" : "Sæt i arkiv"}">📦</button>
              <button type="button" class="btn btn-danger btn-xs" data-del="${esc(ath.id)}" title="Slet til papirkurv">🗑</button>
            </div>
          </div>
        `;
      }).join("") || `<div class="card"><div class="card-body"><p class="help-text">Ingen deltagere matcher filteret.</p></div></div>`}
    </div>
  `;

  container.querySelector("#uvActBtn").onclick = () => { showArchivedMode = false; rerenderSelf(); };
  container.querySelector("#uvArchBtn").onclick = () => { showArchivedMode = true; rerenderSelf(); };
  container.querySelector("#uvSearchInp").oninput = (e) => { userSearch = e.target.value; rerenderSelf(); };
  container.querySelector("#uvSexSel").onchange = (e) => { userSexFilter = e.target.value; rerenderSelf(); };
  container.querySelector("#uvSortSel").onchange = (e) => { userSortMode = e.target.value; rerenderSelf(); };
  container.querySelector("#uvCloseBtn").onclick = () => onClosePage && onClosePage();
  wireTagPicker({ container, id: "uvGroupSel", tags: allTags, value: userGroupFilter, allLabel: "🏟️ Alle hold", onChange: (v) => { userGroupFilter = v; rerenderSelf(); } });

  container.querySelectorAll("[data-pick]").forEach((b) => {
    b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.pick, b.dataset.pickTid || null, "data");
  });
  container.querySelectorAll("[data-sheet]").forEach((b) => { b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.sheet, null, "overview"); });
  container.querySelectorAll("[data-newt]").forEach((b) => { b.onclick = () => onCreateTestForAthlete && onCreateTestForAthlete(b.dataset.newt); });
  container.querySelectorAll("[data-edit]").forEach((b) => { b.onclick = () => onOpenEditAthleteModal && onOpenEditAthleteModal(b.dataset.edit); });
  container.querySelectorAll("[data-del]").forEach((b) => { b.onclick = () => onDeleteAthlete && onDeleteAthlete(b.dataset.del); });
  container.querySelectorAll("[data-togsex]").forEach((b) => {
    b.onclick = () => {
      const a = (state.athletes || []).find((x) => x.id === b.dataset.togsex);
      if (!a) return;
      a.profile.sex = a.profile.sex === "Kvinde" ? "Mand" : "Kvinde";
      a.updatedAt = Date.now();
      onMutate({ athlete: a, rerender: true });
    };
  });
  container.querySelectorAll("[data-arch]").forEach((b) => {
    b.onclick = () => {
      const a = (state.athletes || []).find((x) => x.id === b.dataset.arch);
      if (!a) return;
      a.profile.archived = !a.profile.archived;
      a.updatedAt = Date.now();
      onMutate({ athlete: a, rerender: true });
    };
  });

  restorePendingFocus(container);
}
