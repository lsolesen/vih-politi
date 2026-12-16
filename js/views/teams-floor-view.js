// js/views/teams-floor-view.js — Hold, Drag & Drop Mappe-hierarki, Navneliste-import & Dublet-fletning (Politi Test Lab)
import {
  DEFAULT_TEAM_CATEGORIES,
  getEffectiveTeamSex,
  getEffectiveTeamCategory,
  inferTeamCategoryFromName,
  formatTeamCategoryBadge,
  teamCategoryToDefaultAthleteCategory,
  syncPlannedRoundsToAthlete,
  normalizeNestedTagPath,
  splitNestedTagSegments,
  renameTagAcrossWorkspace,
  uid
} from "../storage.js?v=12";
import { captureCurrentFocusBeforeRender, restorePendingFocus } from "../focus-guard.js?v=12";
import { openBatchFeedbackModal } from "./overview-report-view.js?v=12";
import {
  parseDelimitedCsvMatrix,
  extractRosterFromMatrix,
  findTeamMergeSuggestions,
  compareAthleteDobs,
  normName
} from "../roster-importer.js?v=12";

const COLLAPSED_FOLDERS_KEY = "politi_test_lab_collapsed_team_folders_v1";
const collapsedTeamFolders = new Set((() => {
  try {
    const arr = JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) || "[]");
    return Array.isArray(arr) ? arr.map((s) => String(s).toLowerCase()) : [];
  } catch { return []; }
})());
function persistCollapsedFolders() {
  try { localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(Array.from(collapsedTeamFolders))); } catch {}
}

let activeSubTab = "teams_list"; // 'teams_list' | 'merge'
let teamSearchQuery = "";
let showNewTeamDrawer = false;
let editingTeamId = null;
let importOpenForTeamId = null;
let csvPreviewRows = [];
let teamBannerMsg = "";
let selectedTeamForMerge = "__all__";
let manualKeepId = "";
let manualMergeId = "";

export function openTeamsMergeForTeam(teamId) {
  activeSubTab = "merge";
  selectedTeamForMerge = teamId || "__all__";
}
export function openTeamImportDrawer(teamId) {
  activeSubTab = "teams_list";
  importOpenForTeamId = teamId || null;
  csvPreviewRows = [];
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderTeamsFloorView({
  container,
  state,
  onMutate,
  onMergeAthletes,
  onOpenTeamParticipants,
  onJumpToTestsForTeam,
  onClosePage
}) {
  if (!container) return;
  captureCurrentFocusBeforeRender(container);

  const teams = state.labSettings?.teams || [];
  const allActive = (state.athletes || []).filter(
    (a) => !a.profile?.archived && (state.labSettings?.showExamples !== false || a.profile?.category !== "Eksempel")
  );
  const membersByTagLow = new Map();
  for (const a of allActive) {
    for (const tg of a.profile?.tags || []) {
      const k = normalizeNestedTagPath(tg).toLowerCase();
      if (!membersByTagLow.has(k)) membersByTagLow.set(k, []);
      membersByTagLow.get(k).push(a);
    }
  }

  const filteredTeams = teams.filter((tm) => {
    if (teamSearchQuery && !`${tm.name} ${getEffectiveTeamCategory(tm)}`.toLowerCase().includes(teamSearchQuery.toLowerCase())) return false;
    return true;
  }).sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "da", { numeric: true }));

  const mergePool = selectedTeamForMerge === "__all__"
    ? allActive
    : (membersByTagLow.get(normalizeNestedTagPath(teams.find((t) => t.id === selectedTeamForMerge)?.tag || "").toLowerCase()) || []);
  const mergeSuggestions = activeSubTab === "merge" ? findTeamMergeSuggestions(mergePool, { labSettings: state.labSettings }) : [];

  const rerenderSelf = () => renderTeamsFloorView({ container, state, onMutate, onMergeAthletes, onOpenTeamParticipants, onJumpToTestsForTeam, onClosePage });

  const renderOneTeamCard = (tm, { isNestedChild = false, displayShortName = null } = {}) => {
    const normTag = normalizeNestedTagPath(tm.tag || tm.name || "");
    const count = (membersByTagLow.get(normTag.toLowerCase()) || []).length;
    const isImp = importOpenForTeamId === tm.id;
    const isEdit = editingTeamId === tm.id;
    const tCat = formatTeamCategoryBadge(getEffectiveTeamCategory(tm));

    if (isEdit) {
      return `
        <div class="inline-edit-drawer">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
            <div class="form-field" style="flex:1.4 1 200px;">
              <label>Holdnavn (brug / til mapper, f.eks. Politi/Forår 26)</label>
              <input id="editTmNameInp" type="text" class="text-input" value="${esc(tm.name)}" />
            </div>
            <div class="form-field" style="flex:0.8 1 130px;">
              <label>Kategori</label>
              <select id="editTmCatSel" class="select-input">
                <option value="">Ingen</option>
                ${DEFAULT_TEAM_CATEGORIES.map((c) => `<option value="${esc(c)}" ${getEffectiveTeamCategory(tm) === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
            </div>
            <div class="btn-group">
              <button type="button" class="btn btn-ghost btn-sm" id="cancelEditTmBtn">Annuller</button>
              <button type="button" class="btn btn-primary btn-sm" id="saveEditTmBtn" data-tmid="${esc(tm.id)}">✓ Gem</button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div>
        <div class="team-hub-row" draggable="true" data-drag-tag="${esc(normTag)}" data-drop-team-tag="${esc(normTag)}">
          <div style="flex:1 1 280px;min-width:0;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="team-drag-grip" title="Træk for at lægge i mappe eller flytte til rodniveau">⠿</span>
              <button type="button" class="team-clickable-name open-team-roster-btn" data-tmtag="${esc(tm.tag)}">
                ${isNestedChild ? `↳ ${esc(displayShortName || tm.name)}` : esc(tm.name)}
              </button>
              ${tCat ? `<span class="badge" style="background:${tCat.bg};color:${tCat.color};border:1px solid ${tCat.border};">${esc(tCat.label)}</span>` : ""}
              <button type="button" class="badge badge-tag-pill open-team-roster-btn" data-tmtag="${esc(tm.tag)}" style="cursor:pointer;">👥 ${count} deltagere →</button>
            </div>
          </div>
          <div class="btn-group">
            <button type="button" class="btn ${isImp ? "btn-primary" : "btn-secondary"} btn-sm open-roster-imp-btn" data-tmid="${esc(tm.id)}">👥+ Importér navneliste</button>
            <button type="button" class="btn btn-secondary btn-sm batch-print-tm-btn" data-tmid="${esc(tm.id)}">🖨️ A4 Prøvebeviser</button>
            <button type="button" class="btn btn-primary btn-sm goto-tm-tests-btn" data-tmid="${esc(tm.id)}">📋 Testrunder →</button>
            <button type="button" class="btn btn-ghost btn-xs edit-tm-btn" data-tmid="${esc(tm.id)}">✎</button>
            <button type="button" class="btn btn-ghost btn-xs del-tm-btn" data-tmid="${esc(tm.id)}">🗑</button>
          </div>
        </div>

        ${isImp ? `
          <div class="ezejump-import-drawer mt-8 mb-8">
            <div class="flex-between mb-8">
              <strong>👥 Importér deltagere til ${esc(tm.name)} (CSV, Excel eller kopiér-indsæt)</strong>
              <button type="button" id="closeRosterImpBtn" class="btn btn-ghost btn-xs">✕ Luk</button>
            </div>
            <div class="grid-2col mb-8">
              <div class="form-field">
                <label>Standard-køn (hvis ikke i filen)</label>
                <select id="csvTargetSexSel" class="select-input">
                  <option value="Mand">♂ Mand</option>
                  <option value="Kvinde">♀ Kvinde</option>
                </select>
              </div>
              <div class="form-field">
                <label>Vælg CSV / Excel-fil</label>
                <label class="btn btn-secondary btn-sm" style="cursor:pointer;width:fit-content;">
                  📂 Vælg CSV / Excel
                  <input id="csvRosterFileInput" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" hidden />
                </label>
              </div>
            </div>
            <textarea id="csvPasteArea" rows="4" class="text-input mono-textarea mb-8" placeholder="Navn;Køn;Fødselsdato&#10;Kasper Møller;Mand;2003-04-12&#10;Freja Lindholm;Kvinde;2004-09-22"></textarea>
            <div class="flex-between">
              <button type="button" id="previewCsvPasteBtn" class="btn btn-secondary btn-sm">🔍 Forhåndsvis liste</button>
              <button type="button" id="confirmCsvImportBtn" class="btn btn-primary btn-sm" ${csvPreviewRows.length ? "" : "disabled"}>
                ✓ Tilføj ${csvPreviewRows.length || ""} deltagere til ${esc(tm.name)}
              </button>
            </div>
            ${csvPreviewRows.length ? `<div class="mt-8 help-text"><strong>Klar (${csvPreviewRows.length}):</strong> ${csvPreviewRows.map((r) => `${esc(r.name)}${r.sex ? ` (${r.sex[0]})` : ""}`).join(" · ")}</div>` : ""}
          </div>
        ` : ""}
      </div>
    `;
  };

  // Group into folders
  const folderGroups = new Map();
  const flatTeams = [];
  for (const tm of filteredTeams) {
    const segs = splitNestedTagSegments(tm.tag || tm.name || "");
    if (segs.length > 1) {
      const parentPath = segs.slice(0, -1).join("/");
      const pLow = parentPath.toLowerCase();
      if (!folderGroups.has(pLow)) folderGroups.set(pLow, { parentPath, teams: [] });
      folderGroups.get(pLow).teams.push({ tm, shortName: segs[segs.length - 1] });
    } else {
      flatTeams.push(tm);
    }
  }

  container.innerHTML = `
    <div class="sticky-hub-deck">
      <div class="sub-nav-bar sub-nav-2col hub-prominent-nav" style="margin-top:0;margin-bottom:8px;">
        <button type="button" class="sub-nav-btn ${activeSubTab === "teams_list" ? "active" : ""}" data-tfsub="teams_list">
          <span class="snav-ico">🏟️</span><span>Hold &amp; Mapper (${teams.length})</span>
        </button>
        <button type="button" class="sub-nav-btn ${activeSubTab === "merge" ? "active" : ""}" data-tfsub="merge">
          <span class="snav-ico">🔀</span><span>Flet dubletter / Merge</span>
        </button>
      </div>

      ${activeSubTab === "teams_list" ? `
        <div class="hub-filter-bar-card">
          <div class="hub-filter-row">
            <span class="hub-page-badge">🏟️ Hold (${filteredTeams.length})</span>
            <input id="tmSearchInp" type="search" class="text-input hub-search-inp" placeholder="Søg hold eller mappe..." value="${esc(teamSearchQuery)}" />
            <div class="hub-filter-right">
              <button type="button" id="toggleNewTeamDrawerBtn" class="btn btn-primary btn-sm">+ Opret nyt hold</button>
              <button type="button" id="tfCloseHubBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
            </div>
          </div>
        </div>
      ` : ""}
    </div>

    ${teamBannerMsg ? `<div class="lac-baseline-notice info mt-8 mb-8 flex-between"><span><strong>${esc(teamBannerMsg)}</strong></span><button type="button" id="tmDismissBannerBtn" class="btn btn-ghost btn-xs">✕</button></div>` : ""}

    ${activeSubTab === "teams_list" ? `
      ${showNewTeamDrawer ? `
        <div class="inline-edit-drawer mt-8 mb-12">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
            <div class="form-field" style="flex:1.5 1 220px;">
              <label>Holdnavn (brug / for mapper, f.eks. Politi/Efterår 26)</label>
              <input id="newTeamNameInp" type="text" class="text-input" placeholder="Politi/Efterår 26" />
            </div>
            <div class="form-field" style="flex:0.8 1 130px;">
              <label>Kategori</label>
              <select id="newTeamCatSel" class="select-input">
                <option value="Politi">Politi</option>
                <option value="VIH">VIH</option>
                <option value="VIES">VIES</option>
                <option value="Ekstern">Ekstern</option>
              </select>
            </div>
            <div class="btn-group">
              <button type="button" id="cancelNewTeamBtn" class="btn btn-ghost btn-sm">Annuller</button>
              <button type="button" id="createNewTeamBtn" class="btn btn-primary btn-sm">✓ Opret hold</button>
            </div>
          </div>
        </div>
      ` : ""}

      <div style="display:flex;flex-direction:column;gap:9px;" class="mt-8">
        <div id="tmRootDropZone" class="team-root-dropzone" data-drop-root="1">
          <span><strong>⠿ Drag &amp; Drop mapper:</strong> Træk et hold ind over en 📁 mappe eller et andet hold — eller slip her for rodniveau.</span>
        </div>

        ${Array.from(folderGroups.values()).map((fg) => {
          const fLow = fg.parentPath.toLowerCase();
          const isCol = collapsedTeamFolders.has(fLow);
          return `
            <div class="team-folder-card" data-drop-folder="${esc(fg.parentPath)}">
              <div class="flex-between" style="padding:2px 4px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <button type="button" class="btn btn-ghost btn-xs toggle-folder-btn" data-flow="${esc(fLow)}">${isCol ? "▸" : "▾"}</button>
                  <strong class="toggle-folder-btn" data-flow="${esc(fLow)}" style="cursor:pointer;">${isCol ? "📁" : "📂"} ${esc(fg.parentPath)}</strong>
                  <span class="badge badge-neutral">${fg.teams.length} hold</span>
                </div>
                <button type="button" class="badge badge-tag-pill open-team-roster-btn" data-tmtag="${esc(fg.parentPath)}" style="cursor:pointer;">Vis alle i mappen →</button>
              </div>
              ${!isCol ? `<div style="display:flex;flex-direction:column;gap:7px;padding-left:10px;border-left:3px solid #93c5fd;">${fg.teams.map(({ tm, shortName }) => renderOneTeamCard(tm, { isNestedChild: true, displayShortName: shortName })).join("")}</div>` : ""}
            </div>
          `;
        }).join("")}

        ${flatTeams.map((tm) => renderOneTeamCard(tm)).join("")}
      </div>
    ` : `
      <!-- MERGE TAB -->
      <div class="card mt-8">
        <div class="card-header">
          <div>
            <h2>🔀 Flet dubletter / Merge deltagere</h2>
            <p class="card-sub">Saml dublet-profiler så alle politiprøver og runder ligger samlet på én person.</p>
          </div>
          <select id="mergeTeamSel" class="select-input" style="width:auto;min-width:200px;">
            <option value="__all__">Alle hold (${allActive.length})</option>
            ${teams.map((t) => `<option value="${esc(t.id)}" ${selectedTeamForMerge === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
          </select>
        </div>
        <div class="card-body">
          ${mergeSuggestions.length ? mergeSuggestions.map((s) => `
            <div class="merge-sug-card mb-8">
              <div>
                <strong>${esc(s.keepAth.profile?.name)}</strong> ← <strong>${esc(s.mergeAth.profile?.name)}</strong>
                <span class="badge badge-warning" style="margin-left:6px;">${esc(s.reason)}</span>
              </div>
              <button type="button" class="btn btn-primary btn-sm exec-merge-btn" data-keep="${esc(s.keepAth.id)}" data-merge="${esc(s.mergeAth.id)}">🔀 Flet sammen</button>
            </div>
          `).join("") : `<p class="help-text mb-12">Ingen automatiske dublet-forslag fundet.</p>`}

          <div class="divider"></div>
          <h3 style="font-size:13.5px;">Manuel fletning</h3>
          <div class="grid-2col mb-10">
            <select id="manKeepSel" class="select-input">
              <option value="">1. Behold hovedprofil...</option>
              ${mergePool.map((a) => `<option value="${esc(a.id)}" ${manualKeepId === a.id ? "selected" : ""}>${esc(a.profile?.name)} (${a.tests?.length || 0} prøver)</option>`).join("")}
            </select>
            <select id="manMergeSel" class="select-input">
              <option value="">2. Flet ind fra...</option>
              ${mergePool.filter((a) => a.id !== manualKeepId).map((a) => `<option value="${esc(a.id)}" ${manualMergeId === a.id ? "selected" : ""}>${esc(a.profile?.name)} (${a.tests?.length || 0} prøver)</option>`).join("")}
            </select>
          </div>
          <button type="button" id="execManMergeBtn" class="btn btn-primary btn-sm" ${manualKeepId && manualMergeId && manualKeepId !== manualMergeId ? "" : "disabled"}>🔀 Flet valgte 2 profiler</button>
        </div>
      </div>
    `}
  `;

  container.querySelectorAll("[data-tfsub]").forEach((b) => { b.onclick = () => { activeSubTab = b.dataset.tfsub; rerenderSelf(); }; });
  const closeB = container.querySelector("#tfCloseHubBtn"); if (closeB) closeB.onclick = () => onClosePage && onClosePage();
  const dismB = container.querySelector("#tmDismissBannerBtn"); if (dismB) dismB.onclick = () => { teamBannerMsg = ""; rerenderSelf(); };

  if (activeSubTab === "teams_list") {
    container.querySelector("#tmSearchInp").oninput = (e) => { teamSearchQuery = e.target.value; rerenderSelf(); };
    container.querySelector("#toggleNewTeamDrawerBtn").onclick = () => { showNewTeamDrawer = !showNewTeamDrawer; rerenderSelf(); };
    const cancelNt = container.querySelector("#cancelNewTeamBtn"); if (cancelNt) cancelNt.onclick = () => { showNewTeamDrawer = false; rerenderSelf(); };
    const createNt = container.querySelector("#createNewTeamBtn");
    if (createNt) {
      createNt.onclick = () => {
        const name = (container.querySelector("#newTeamNameInp")?.value || "").trim();
        if (!name) return;
        const cat = container.querySelector("#newTeamCatSel")?.value || inferTeamCategoryFromName({ name });
        state.labSettings.teams.push({ id: uid("team"), name, tag: name, teamCategory: cat, sex: "Begge", createdAt: new Date().toISOString().slice(0, 10), plannedRounds: [] });
        showNewTeamDrawer = false;
        teamBannerMsg = `✓ Holdet "${name}" blev oprettet.`;
        onMutate({ syncMeta: true, rerender: true });
      };
    }

    container.querySelectorAll(".toggle-folder-btn").forEach((b) => {
      b.onclick = () => {
        const f = b.dataset.flow;
        if (collapsedTeamFolders.has(f)) collapsedTeamFolders.delete(f);
        else collapsedTeamFolders.add(f);
        persistCollapsedFolders();
        rerenderSelf();
      };
    });

    // Drag & Drop folder nesting
    let dragTag = "";
    container.querySelectorAll("[data-drag-tag]").forEach((row) => {
      row.ondragstart = (e) => { dragTag = row.dataset.dragTag; row.classList.add("is-dragging"); e.dataTransfer?.setData("text/plain", dragTag); };
      row.ondragend = () => { dragTag = ""; row.classList.remove("is-dragging"); container.querySelectorAll(".is-drop-target").forEach((x) => x.classList.remove("is-drop-target")); };
      row.ondragover = (e) => { if (dragTag && dragTag !== row.dataset.dropTeamTag) { e.preventDefault(); row.classList.add("is-drop-target"); } };
      row.ondragleave = () => row.classList.remove("is-drop-target");
      row.ondrop = (e) => {
        e.preventDefault();
        const dst = row.dataset.dropTeamTag;
        if (!dragTag || !dst || dragTag === dst) return;
        const leaf = splitNestedTagSegments(dragTag).pop();
        const res = renameTagAcrossWorkspace(state, dragTag, `${dst}/${leaf}`);
        if (res.ok) onMutate({ athletes: res.touchedAthletes, syncMeta: true, rerender: true });
      };
    });
    container.querySelectorAll("[data-drop-folder]").forEach((el) => {
      el.ondragover = (e) => { if (dragTag) { e.preventDefault(); el.classList.add("is-drop-target"); } };
      el.ondragleave = () => el.classList.remove("is-drop-target");
      el.ondrop = (e) => {
        e.preventDefault();
        const fp = el.dataset.dropFolder;
        if (!dragTag || !fp) return;
        const leaf = splitNestedTagSegments(dragTag).pop();
        const res = renameTagAcrossWorkspace(state, dragTag, `${fp}/${leaf}`);
        if (res.ok) onMutate({ athletes: res.touchedAthletes, syncMeta: true, rerender: true });
      };
    });
    const rootDz = container.querySelector("#tmRootDropZone");
    if (rootDz) {
      rootDz.ondragover = (e) => { if (dragTag && splitNestedTagSegments(dragTag).length > 1) { e.preventDefault(); rootDz.classList.add("is-drop-target"); } };
      rootDz.ondragleave = () => rootDz.classList.remove("is-drop-target");
      rootDz.ondrop = (e) => {
        e.preventDefault();
        const segs = splitNestedTagSegments(dragTag);
        if (segs.length <= 1) return;
        const res = renameTagAcrossWorkspace(state, dragTag, segs[segs.length - 1]);
        if (res.ok) onMutate({ athletes: res.touchedAthletes, syncMeta: true, rerender: true });
      };
    }

    container.querySelectorAll(".open-team-roster-btn").forEach((b) => { b.onclick = () => onOpenTeamParticipants && onOpenTeamParticipants(b.dataset.tmtag); });
    container.querySelectorAll(".goto-tm-tests-btn").forEach((b) => { b.onclick = () => onJumpToTestsForTeam && onJumpToTestsForTeam(b.dataset.tmid); });
    container.querySelectorAll(".batch-print-tm-btn").forEach((b) => {
      b.onclick = () => {
        const tm = teams.find((t) => t.id === b.dataset.tmid);
        if (tm) openBatchFeedbackModal({ state, team: tm });
      };
    });
    container.querySelectorAll(".edit-tm-btn").forEach((b) => { b.onclick = () => { editingTeamId = b.dataset.tmid; rerenderSelf(); }; });
    const cancelEd = container.querySelector("#cancelEditTmBtn"); if (cancelEd) cancelEd.onclick = () => { editingTeamId = null; rerenderSelf(); };
    const saveEd = container.querySelector("#saveEditTmBtn");
    if (saveEd) {
      saveEd.onclick = () => {
        const tm = teams.find((t) => t.id === saveEd.dataset.tmid);
        if (!tm) return;
        const nextName = (container.querySelector("#editTmNameInp")?.value || "").trim();
        const nextCat = container.querySelector("#editTmCatSel")?.value || "";
        if (!nextName) return;
        const oldTag = tm.tag;
        tm.teamCategory = nextCat;
        if (nextName !== oldTag) {
          const res = renameTagAcrossWorkspace(state, oldTag, nextName);
          editingTeamId = null;
          onMutate({ athletes: res.touchedAthletes, syncMeta: true, rerender: true });
        } else {
          editingTeamId = null;
          onMutate({ syncMeta: true, rerender: true });
        }
      };
    }
    container.querySelectorAll(".del-tm-btn").forEach((b) => {
      b.onclick = () => {
        if (!confirm("Fjern dette hold? (Deltagerne bevares under Deltagere)")) return;
        state.labSettings.teams = state.labSettings.teams.filter((t) => t.id !== b.dataset.tmid);
        onMutate({ syncMeta: true, rerender: true });
      };
    });

    container.querySelectorAll(".open-roster-imp-btn").forEach((b) => {
      b.onclick = () => {
        importOpenForTeamId = importOpenForTeamId === b.dataset.tmid ? null : b.dataset.tmid;
        csvPreviewRows = [];
        rerenderSelf();
      };
    });
    if (importOpenForTeamId) {
      const impTm = teams.find((t) => t.id === importOpenForTeamId);
      const closeImp = container.querySelector("#closeRosterImpBtn"); if (closeImp) closeImp.onclick = () => { importOpenForTeamId = null; rerenderSelf(); };
      const fInp = container.querySelector("#csvRosterFileInput");
      if (fInp) {
        fInp.onchange = async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (/\.(xlsx|xls)$/i.test(file.name) && window.XLSX) {
            const wb = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
            csvPreviewRows = extractRosterFromMatrix(window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false }));
          } else {
            csvPreviewRows = extractRosterFromMatrix(parseDelimitedCsvMatrix(await file.text()));
          }
          rerenderSelf();
        };
      }
      const prevB = container.querySelector("#previewCsvPasteBtn");
      if (prevB) prevB.onclick = () => { csvPreviewRows = extractRosterFromMatrix(parseDelimitedCsvMatrix(container.querySelector("#csvPasteArea").value)); rerenderSelf(); };
      const confB = container.querySelector("#confirmCsvImportBtn");
      if (confB && impTm) {
        confB.onclick = () => {
          const defSex = container.querySelector("#csvTargetSexSel")?.value || "Mand";
          const defCat = teamCategoryToDefaultAthleteCategory(getEffectiveTeamCategory(impTm));
          const touched = [];
          for (const row of csvPreviewRows) {
            const ex = (state.athletes || []).find((a) => normName(a.profile?.name) === normName(row.name) && compareAthleteDobs(row.dob, a.profile?.dob).status !== "different");
            if (ex) {
              ex.profile.tags = Array.from(new Set([...(ex.profile.tags || []), impTm.tag]));
              ex.profile.groupTag = ex.profile.tags.join(", ");
              syncPlannedRoundsToAthlete(ex, impTm, state.labSettings);
              ex.updatedAt = Date.now();
              touched.push(ex);
            } else {
              const nw = {
                id: uid("ath"),
                updatedAt: Date.now(),
                profile: {
                  name: row.name, sex: row.sex || defSex, dob: row.dob || "", email: row.email || "",
                  category: row.category || defCat, groupTag: impTm.tag, tags: [impTm.tag],
                  consentAccepted: false, archived: false
                },
                tests: []
              };
              syncPlannedRoundsToAthlete(nw, impTm, state.labSettings);
              state.athletes.push(nw);
              touched.push(nw);
            }
          }
          const cnt = csvPreviewRows.length;
          csvPreviewRows = [];
          importOpenForTeamId = null;
          teamBannerMsg = `✓ ${cnt} deltagere blev importeret til "${impTm.name}".`;
          onMutate({ athletes: touched, syncMeta: true, rerender: true });
        };
      }
    }
  } else {
    container.querySelector("#mergeTeamSel").onchange = (e) => { selectedTeamForMerge = e.target.value; rerenderSelf(); };
    container.querySelector("#manKeepSel").onchange = (e) => { manualKeepId = e.target.value; rerenderSelf(); };
    container.querySelector("#manMergeSel").onchange = (e) => { manualMergeId = e.target.value; rerenderSelf(); };
    container.querySelectorAll(".exec-merge-btn").forEach((b) => {
      b.onclick = () => onMergeAthletes && onMergeAthletes(b.dataset.keep, b.dataset.merge);
    });
    const mBtn = container.querySelector("#execManMergeBtn");
    if (mBtn) mBtn.onclick = () => { if (manualKeepId && manualMergeId && onMergeAthletes) { const k = manualKeepId, m = manualMergeId; manualMergeId = ""; onMergeAthletes(k, m); } };
  }

  restorePendingFocus(container);
}
