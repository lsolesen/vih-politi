// js/views/users-view.js — Deltageroversigt til Politi Test Lab
import { DEFAULT_CATEGORIES, parseAthleteTags, tagMatchesFilterOrScope, syncTeamPlannedRoundsForAllTags } from "../storage.js?v=15";
import { evaluatePolitiSession } from "../politi-grading.js?v=15";
import { renderTagPickerHtml, wireTagPicker } from "../tag-picker.js?v=15";
import { captureCurrentFocusBeforeRender, restorePendingFocus } from "../focus-guard.js?v=15";

let showArchivedMode = false;
let userSearch = "";
let userGroupFilter = "";
let userSexFilter = "";
let userSortMode = "name_asc"; // "name_asc" | "name_desc" | "sum_desc" | "recent"

export function setUsersViewTeamFilter(teamTag) {
  showArchivedMode = false;
  userSearch = "";
  userGroupFilter = String(teamTag || "").trim();
}
export function clearUsersFromTeamsFlag() {}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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

  const getLatestSum = (a) => {
    const valid = (a.tests || []).filter((t) => !t.invalidTest);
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
            <option value="sum_desc" ${userSortMode === "sum_desc" ? "selected" : ""}>🏆 Højeste sum</option>
            <option value="recent" ${userSortMode === "recent" ? "selected" : ""}>📅 Senest opdateret</option>
          </select>
          <div class="hub-filter-right">
            <button type="button" id="uvCloseBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
          </div>
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:7px;" class="mt-8">
      ${filtered.map((ath) => {
        const lastT = (ath.tests || [])[ath.tests.length - 1] || null;
        const ev = lastT ? evaluatePolitiSession(lastT, ath.profile.sex, state.labSettings) : null;
        const isF = ath.profile?.sex === "Kvinde";
        return `
          <div class="user-list-item user-list-item-slim ${ath.id === state.activeAthleteId ? "active-user" : ""}">
            <div class="user-row-mainline">
              <button type="button" class="user-name-link" data-pick="${esc(ath.id)}">${esc(ath.profile?.name)}</button>
              <button type="button" class="sex-toggle-pill ${isF ? "is-female" : "is-male"}" data-togsex="${esc(ath.id)}">${isF ? "♀ K" : "♂ M"}</button>
              ${parseAthleteTags(ath.profile).map((tg) => `<span class="user-tag-chip">${esc(tg)}</span>`).join("")}
              ${ev ? `<span class="badge ${ev.overallStatus === "passed" ? "badge-success" : ev.overallStatus === "failed" ? "badge-error" : "badge-neutral"}">${ev.overallStatus === "passed" ? `🟢 Bestået (${ev.gradeSum})` : ev.overallStatus === "failed" ? `🔴 Ikke bestået (${ev.gradeSum ?? "–"})` : "⏳ Igangværende"}</span>` : ""}
            </div>
            <div class="user-row-actions">
              <button type="button" class="btn btn-secondary btn-xs" data-sheet="${esc(ath.id)}">📄 Prøvebevis</button>
              <button type="button" class="btn btn-ghost btn-xs" data-newt="${esc(ath.id)}">+ Prøve</button>
              <button type="button" class="btn btn-ghost btn-xs" data-edit="${esc(ath.id)}">✎</button>
              <button type="button" class="btn btn-ghost btn-xs" data-arch="${esc(ath.id)}">📦</button>
              <button type="button" class="btn btn-danger btn-xs" data-del="${esc(ath.id)}">🗑</button>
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

  container.querySelectorAll("[data-pick]").forEach((b) => { b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.pick, null, "data"); });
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
