// js/app.js — Hovedcontroller til Politi Test Lab (v1 — 100 % isoleret fra Kraft Test Lab)
import {
  STORAGE_KEY,
  APP_ID,
  APP_NAME,
  SCHEMA_VERSION,
  stampBackupEnvelope,
  validateIncomingBackupJson,
  summarizeBackupJson,
  STATIC_DEFAULT_LOGO_CANDIDATES,
  loadState,
  CURRENT_TAB_INSTANCE_ID,
  readStateFromIndexedDb,
  readTargetedSyncFromIndexedDb,
  onSameOriginTabSync,
  clearIndexedDbState,
  hydrateStateFromIndexedDb,
  saveState,
  flushSaveStateNow,
  ensureLabSettings,
  buildSeedAthletes,
  createNewTestSession,
  parseAthleteTags,
  recomputeTestSessionMetrics,
  mergeSingleRemoteAthleteIntoLocal,
  mergeRemoteLabSettingsIntoLocal,
  syncTeamPlannedRoundsForAllTags,
  uid
} from "./storage.js?v=21";
import { installGlobalFocusGuard, flushActiveFocusedInput } from "./focus-guard.js?v=21";
import {
  loadCloudConfig,
  saveCloudConfig,
  getCloudState,
  isBrowserOffline,
  getPendingCloudCount,
  isAthleteDirtyInCloudQueue,
  onCloudStatusChange,
  parseFirebaseConfigInput,
  initCloudSync,
  pingCloudNow,
  pushFullStateToCloud,
  queueCloudSync,
  deleteAthleteFromCloud,
  unmarkAthleteDeleted,
  signInWithGoogle,
  signOutFromGoogle
} from "./cloud-sync.js?v=21";
import {
  isIpadHelperMode,
  initIpadHelperMode,
  openHostIpadQrModal,
  resumeActiveHostLiveCaptures,
  buildFirestoreSecurityRulesSnippet
} from "./ipad-helper.js?v=21";
import { DEFAULT_POLITI_CONFIG, getEffectivePolitiConfig, formatSecondsToMmSs, parseMmSsToSeconds } from "./politi-grading.js?v=21";
import { renderDataView } from "./views/data-view.js?v=21";
import { renderProfileView } from "./views/profile-view.js?v=21";
import { renderOverviewReportView } from "./views/overview-report-view.js?v=21";
import { renderTeamsFloorView, openTeamsMergeForTeam, openTeamImportDrawer } from "./views/teams-floor-view.js?v=21";
import { mergeAthletesInState } from "./roster-importer.js?v=21";
import { renderLabAnalyticsView } from "./views/lab-analytics-view.js?v=21";
import { renderTestsHubView, setTestsHubActiveTeam } from "./views/tests-hub-view.js?v=21";
import { renderUsersView, setUsersViewTeamFilter, clearUsersFromTeamsFlag } from "./views/users-view.js?v=21";

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const NAV_PERSIST_KEY = "politi_test_lab_active_nav_v1";
const RECENT_ATHLETES_KEY = "politi_test_lab_recent_athletes_v1";
const APP_UPDATED_FLAG_KEY = "politi_test_lab_app_updated_flag";
const CURRENT_APP_VERSION = "v21";

function readRecentViewedMap() {
  try { return JSON.parse(localStorage.getItem(RECENT_ATHLETES_KEY) || "{}"); } catch { return {}; }
}
function touchRecentViewedAthlete(athId) {
  if (!athId) return;
  try {
    const map = readRecentViewedMap();
    map[String(athId)] = Date.now();
    localStorage.setItem(RECENT_ATHLETES_KEY, JSON.stringify(map));
  } catch {}
}
function readPersistedNav() {
  try { return JSON.parse(sessionStorage.getItem(NAV_PERSIST_KEY) || "null"); } catch { return null; }
}
function writePersistedNav(hub, sub) {
  try { sessionStorage.setItem(NAV_PERSIST_KEY, JSON.stringify({ hub: hub || null, sub: sub || "data" })); } catch {}
}

const savedNav = readPersistedNav();
let state = loadState();
let activeHubPage = savedNav ? (savedNav.hub ?? null) : null;
let activeSubTab = savedNav ? (savedNav.sub || "data") : "data";
let editingAthleteId = null;
let isHandlingPopState = false;
let deferredRenderPending = false;

function isUserActivelyEditingField() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const tp = (el.type || "").toLowerCase();
    return tp === "date" || tp === "number" || tp === "text" || tp === "url" || tp === "email";
  }
  return false;
}

function safeBackgroundRenderApp() {
  if (isUserActivelyEditingField()) {
    if (!deferredRenderPending) {
      deferredRenderPending = true;
      const active = document.activeElement;
      const onDone = () => {
        active?.removeEventListener("blur", onDone);
        deferredRenderPending = false;
        renderApp();
      };
      active?.addEventListener("blur", onDone, { once: true });
    }
    return;
  }
  renderApp();
}

function currentNavSnap() {
  return {
    hub: activeHubPage,
    sub: activeSubTab,
    athId: state.activeAthleteId,
    tstId: state.activeTestId
  };
}

function sameNavSnap(a, b) {
  if (!a || !b) return false;
  return a.hub === b.hub && a.sub === b.sub && a.athId === b.athId && a.tstId === b.tstId;
}

function navigateTo({ hub = activeHubPage, sub = activeSubTab, athId = state.activeAthleteId, tstId = state.activeTestId } = {}) {
  flushActiveFocusedInput();
  const prev = currentNavSnap();
  const next = { hub, sub, athId, tstId };
  if (sameNavSnap(prev, next)) {
    renderApp();
    return;
  }
  activeHubPage = hub;
  activeSubTab = sub;
  writePersistedNav(activeHubPage, activeSubTab);
  if (athId !== undefined) { state.activeAthleteId = athId; if (athId) touchRecentViewedAthlete(athId); }
  if (tstId !== undefined) state.activeTestId = tstId;
  if (!isHandlingPopState && typeof history !== "undefined" && !isIpadHelperMode()) {
    try { history.pushState(next, ""); } catch {}
  }
  renderApp();
}

function getVisibleAthletes() {
  return (state.athletes || []).filter((a) => !a.profile?.archived && (state.labSettings?.showExamples !== false || a.profile?.category !== "Eksempel"));
}

function getActiveAthlete() {
  const vis = getVisibleAthletes();
  let ath = (state.athletes || []).find((a) => a.id === state.activeAthleteId);
  if (!ath || ath.profile?.archived) {
    ath = vis[0] || state.athletes?.[0] || null;
    state.activeAthleteId = ath?.id || null;
  }
  return ath;
}

function getActiveTest(athlete) {
  if (!athlete) return null;
  const tests = athlete.tests || [];
  let tst = tests.find((t) => t.id === state.activeTestId);
  if (!tst) { tst = tests[tests.length - 1] || null; state.activeTestId = tst?.id || null; }
  return tst;
}

function persistAndSync({ athlete = null, athletes = [], deletedAthleteIds = [], syncMeta = false, rerender = true } = {}) {
  const list = [...athletes];
  if (athlete) list.push(athlete);
  saveState(state, { athlete, athletes, deletedAthleteIds, metaOnly: list.length === 0 && deletedAthleteIds.length === 0 });
  if (list.length || syncMeta) queueCloudSync({ athletes: list, syncMeta, state });
  if (rerender) renderApp();
}

function syncBrandLogoAndDatalists() {
  const customLogo = state.labSettings?.branding?.customLogoDataUrl || "";
  const showLogo = state.labSettings?.branding?.showLogoOnReport !== false;
  const topImg = document.getElementById("topbarLogoImg");
  const topFb = document.getElementById("topbarLogoFallback");
  if (topImg && topFb) {
    if (customLogo && showLogo) {
      topImg.src = customLogo;
      topImg.classList.remove("hidden");
      topFb.classList.add("hidden");
    } else {
      topImg.classList.add("hidden");
      topFb.classList.remove("hidden");
    }
  }

  const grpList = document.getElementById("knownGroupsList");
  if (grpList) {
    const allGroups = Array.from(new Set([
      ...(state.labSettings?.teams || []).map((t) => t.tag),
      ...(state.labSettings?.knownGroups || [])
    ])).filter(Boolean);
    grpList.innerHTML = allGroups.map((g) => `<option value="${esc(g)}"></option>`).join("");
  }

  const tstList = document.getElementById("knownTestersList");
  if (tstList) {
    const allTesters = (state.labSettings?.knownTesters || []).filter(Boolean);
    tstList.innerHTML = allTesters.map((t) => `<option value="${esc(t)}"></option>`).join("");
  }
}

function renderTopbar(athlete) {
  syncBrandLogoAndDatalists();
  const shell = document.getElementById("appShell");
  const hubTitleBox = document.getElementById("topbarHubTitleBox");
  const searchBox = document.getElementById("athleteSearchBox");
  const editBtn = document.getElementById("editActiveAthleteBtn");
  const metaBox = document.getElementById("athleteHeaderMeta");
  const searchInp = document.getElementById("athleteSearchInput");
  const isHub = Boolean(activeHubPage);
  shell.classList.toggle("is-sticky-hub-mode", isHub);

  const navMap = { tests: "openTestsHubBtn", teams: "openTeamsFloorBtn", users: "openUsersPageBtn", lab: "openLabPageBtn" };
  for (const [k, id] of Object.entries(navMap)) {
    document.getElementById(id)?.classList.toggle("is-active-nav", activeHubPage === k);
  }
  hubTitleBox.classList.toggle("hidden", !isHub);
  searchBox.classList.toggle("hidden", isHub);
  editBtn.classList.toggle("hidden", isHub || !athlete);
  metaBox.classList.toggle("hidden", isHub);

  if (isHub) {
    const titles = { tests: "📋 Testrunder", teams: "🏟️ Hold & Mapper", users: "👤 Deltagere", lab: "📊 Holdoverblik" };
    hubTitleBox.innerHTML = `
      <span class="tht-name">${titles[activeHubPage] || ""}</span>
      ${activeHubPage === "users" ? `<button type="button" id="topbarNewUserBtn" class="btn btn-primary btn-xs tht-new-user-btn">+ Ny deltager</button>` : ""}
    `;
    const nu = document.getElementById("topbarNewUserBtn");
    if (nu) nu.onclick = () => openUserFormModal(null);
  } else if (athlete) {
    if (document.activeElement !== searchInp) searchInp.value = athlete.profile?.name || "";
    const tags = parseAthleteTags(athlete.profile);
    metaBox.innerHTML = `<span class="badge badge-tag-pill">${athlete.profile?.sex === "Kvinde" ? "♀ Kvinde" : "♂ Mand"}</span>` +
      tags.map((tg) => `<span class="badge badge-tag-pill">${esc(tg)}</span>`).join("");
  }
}

function renderTestTabs(athlete, activeTest) {
  const hideWs = Boolean(activeHubPage);
  document.getElementById("testTabBar").classList.toggle("hidden", hideWs);
  document.getElementById("subNavBar").classList.toggle("hidden", hideWs);
  document.getElementById("workspaceMain").classList.toggle("hidden", hideWs);
  document.getElementById("teamsFloorPageSection").classList.toggle("hidden", activeHubPage !== "teams");
  document.getElementById("labPageSection").classList.toggle("hidden", activeHubPage !== "lab");
  document.getElementById("testsHubPageSection").classList.toggle("hidden", activeHubPage !== "tests");
  document.getElementById("usersPageSection").classList.toggle("hidden", activeHubPage !== "users");

  if (hideWs || !athlete) return;
  const listEl = document.getElementById("testTabsList");
  const tests = athlete.tests || [];
  listEl.innerHTML = tests.map((t) => `
    <div class="tab-pill ${t.id === activeTest?.id ? "active" : ""}" data-tabtid="${esc(t.id)}">
      <span class="pill-select">${esc(t.name)}</span>
      <button type="button" class="pill-del" data-deltid="${esc(t.id)}" title="Flyt prøve til papirkurv">×</button>
    </div>
  `).join("");

  listEl.querySelectorAll("[data-tabtid]").forEach((pill) => {
    pill.onclick = (e) => {
      if (e.target.closest("[data-deltid]")) return;
      flushActiveFocusedInput();
      state.activeTestId = pill.dataset.tabtid;
      saveState(state, { metaOnly: true });
      renderApp();
    };
  });
  listEl.querySelectorAll("[data-deltid]").forEach((del) => {
    del.onclick = (e) => {
      e.stopPropagation();
      const idx = athlete.tests.findIndex((x) => x.id === del.dataset.deltid);
      if (idx === -1 || !confirm("Flyt denne prøve til papirkurven?")) return;
      const [removed] = athlete.tests.splice(idx, 1);
      state.deletedIds = state.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] };
      if (removed?.id && !state.deletedIds.tests.includes(removed.id)) state.deletedIds.tests.push(removed.id);
      state.trash.tests.unshift({ trashId: uid("tr_tst"), deletedAt: Date.now(), athleteId: athlete.id, athleteName: athlete.profile?.name, test: removed });
      state.activeTestId = athlete.tests[athlete.tests.length - 1]?.id || null;
      athlete.updatedAt = Date.now();
      persistAndSync({ athlete, syncMeta: true, rerender: true });
    };
  });

  document.querySelectorAll("#subNavBar .sub-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.subtab === activeSubTab));
  document.querySelectorAll("#workspaceMain .sub-panel").forEach((p) => p.classList.toggle("active", p.id === `subtab-${activeSubTab}`));
}

export function renderApp() {
  const athlete = getActiveAthlete();
  const activeTest = activeHubPage ? null : getActiveTest(athlete);
  renderTopbar(athlete);
  renderTestTabs(athlete, activeTest);

  if (activeHubPage === "teams") {
    renderTeamsFloorView({
      container: document.getElementById("teamsFloorPageContent"),
      state,
      onMutate: (opts) => persistAndSync(opts),
      onMergeAthletes: (keepId, mergeId) => {
        const kept = mergeAthletesInState(state, keepId, mergeId);
        if (kept) {
          deleteAthleteFromCloud(mergeId, state);
          persistAndSync({ athlete: kept, deletedAthleteIds: [mergeId], syncMeta: true, rerender: true });
        }
      },
      onOpenTeamParticipants: (teamTag) => { setUsersViewTeamFilter(teamTag); navigateTo({ hub: "users" }); },
      onJumpToTestsForTeam: (teamId) => { setTestsHubActiveTeam(teamId); navigateTo({ hub: "tests" }); },
      onClosePage: () => navigateTo({ hub: null })
    });
    return;
  }
  if (activeHubPage === "lab") {
    renderLabAnalyticsView({
      container: document.getElementById("labPageContent"),
      state,
      onSelectAthleteTest: (athId, tstId) => navigateTo({ hub: null, sub: "data", athId, tstId }),
      onClosePage: () => navigateTo({ hub: null })
    });
    return;
  }
  if (activeHubPage === "tests") {
    renderTestsHubView({
      container: document.getElementById("testsHubPageContent"),
      state,
      onSelectAthleteTest: (athId, tstId, tab = "data") => navigateTo({ hub: null, sub: tab, athId, tstId }),
      onOpenRoundIpadQr: ({ team, roundName, roundDate, initialStationId }) => {
        openHostIpadQrModal({
          mode: "round", state, team, roundName, roundDate, initialStationId,
          onRemoteDataApplied: (changed) => persistAndSync({ athletes: changed, rerender: true })
        });
      },
      onMutate: (opts) => persistAndSync(opts),
      onClosePage: () => navigateTo({ hub: null })
    });
    return;
  }
  if (activeHubPage === "users") {
    renderUsersView({
      container: document.getElementById("usersPageContent"),
      state,
      onSelectAthleteTest: (athId, tstId, tab = "data") => navigateTo({ hub: null, sub: tab, athId, tstId }),
      onOpenEditAthleteModal: (athId) => openUserFormModal(athId),
      onCreateTestForAthlete: (athId) => { state.activeAthleteId = athId; activeHubPage = null; openNewTestModal(); },
      onDeleteAthlete: (athId) => {
        const idx = state.athletes.findIndex((a) => a.id === athId);
        if (idx === -1 || !confirm("Flyt deltageren til papirkurven?")) return;
        const [ath] = state.athletes.splice(idx, 1);
        state.trash.athletes.unshift({ trashId: uid("tr_ath"), deletedAt: Date.now(), athlete: ath });
        deleteAthleteFromCloud(athId, state);
        persistAndSync({ deletedAthleteIds: [athId], syncMeta: true, rerender: true });
      },
      onMutate: (opts) => persistAndSync(opts),
      onClosePage: () => navigateTo({ hub: null })
    });
    return;
  }

  if (activeSubTab === "data") {
    renderDataView({
      container: document.getElementById("dataContent"),
      state, athlete, test: activeTest,
      onMutate: (opts) => persistAndSync(opts),
      onOpenIpadQr: (ath, tst) => openHostIpadQrModal({
        mode: "athlete", state, athlete: ath, test: tst,
        onRemoteDataApplied: (changed) => persistAndSync({ athletes: changed, rerender: true })
      })
    });
  } else if (activeSubTab === "profile") {
    renderProfileView({ container: document.getElementById("profileContent"), state, athlete, test: activeTest });
  } else if (activeSubTab === "overview") {
    renderOverviewReportView({ container: document.getElementById("overviewContent"), state, athlete });
  }
}

function setupAthleteSearchDropdown() {
  const inp = document.getElementById("athleteSearchInput");
  const btn = document.getElementById("athleteDropdownToggleBtn");
  const menu = document.getElementById("athleteDropdownMenu");
  const renderMenu = (query = "") => {
    const q = query.trim().toLowerCase();
    const list = getVisibleAthletes().filter((a) => !q || `${a.profile?.name} ${a.profile?.groupTag}`.toLowerCase().includes(q)).sort((a, b) => String(a.profile?.name || "").localeCompare(String(b.profile?.name || ""), "da", { sensitivity: "base" })).slice(0, 40);
    menu.innerHTML = list.map((a) => `
      <button type="button" class="athlete-dd-option ${a.id === state.activeAthleteId ? "active" : ""}" data-ddpick="${esc(a.id)}">
        <span>${esc(a.profile?.name)} (${a.profile?.sex === "Kvinde" ? "K" : "M"})</span>
        <span class="help-text" style="font-size:11px;">${esc(a.profile?.groupTag || "")}</span>
      </button>
    `).join("") + (q ? `<button type="button" class="athlete-dd-option athlete-dd-create" id="quickCreateAthBtn">+ Opret ny deltager "${esc(query.trim())}"</button>` : "");
    menu.classList.remove("hidden");
    menu.querySelectorAll("[data-ddpick]").forEach((opt) => {
      opt.onclick = () => {
        const a = state.athletes.find((x) => x.id === opt.dataset.ddpick);
        menu.classList.add("hidden");
        navigateTo({ hub: null, sub: activeSubTab, athId: a?.id, tstId: a?.tests?.[a.tests.length - 1]?.id || null });
      };
    });
    const qc = menu.querySelector("#quickCreateAthBtn");
    if (qc) qc.onclick = () => { menu.classList.add("hidden"); openUserFormModal(null, query.trim()); };
  };
  inp.onfocus = () => { inp.select(); renderMenu(""); };
  inp.oninput = () => renderMenu(inp.value);
  btn.onclick = (e) => { e.stopPropagation(); menu.classList.contains("hidden") ? renderMenu("") : menu.classList.add("hidden"); };
  document.addEventListener("click", (e) => { if (!e.target.closest("#athleteSearchBox")) menu.classList.add("hidden"); });
}

function openUserFormModal(athId = null, prefillName = "") {
  editingAthleteId = athId;
  const ath = athId ? state.athletes.find((a) => a.id === athId) : null;
  document.getElementById("userFormModalTitle").textContent = ath ? "Redigér deltager" : "Opret ny deltager";
  document.getElementById("ufNameInput").value = ath ? (ath.profile?.name || "") : prefillName;
  document.getElementById("ufSexInput").value = ath?.profile?.sex || "Mand";
  document.getElementById("ufDobInput").value = ath?.profile?.dob || "";
  document.getElementById("ufCategorySelect").value = ath?.profile?.category || "";
  document.getElementById("ufGroupTagInput").value = ath?.profile?.groupTag || "";
  document.getElementById("ufEmailInput").value = ath?.profile?.email || "";
  document.getElementById("ufConsentCheckbox").checked = Boolean(ath?.profile?.consentAccepted);
  document.getElementById("ufArchivedCheckbox").checked = Boolean(ath?.profile?.archived);
  document.getElementById("userFormModal").classList.remove("hidden");
}

function saveUserFormModal() {
  const name = document.getElementById("ufNameInput").value.trim();
  if (!name) return alert("Indtast venligst et navn.");
  const sex = document.getElementById("ufSexInput").value;
  const dob = document.getElementById("ufDobInput").value;
  const category = document.getElementById("ufCategorySelect").value;
  const tags = parseAthleteTags(document.getElementById("ufGroupTagInput").value);
  const email = document.getElementById("ufEmailInput").value.trim();
  const consentAccepted = document.getElementById("ufConsentCheckbox").checked;
  const archived = document.getElementById("ufArchivedCheckbox").checked;

  let target = editingAthleteId ? state.athletes.find((a) => a.id === editingAthleteId) : null;
  if (target) {
    Object.assign(target.profile, { name, sex, dob, category, tags, groupTag: tags.join(", "), email, consentAccepted, archived });
    for (const t of target.tests || []) recomputeTestSessionMetrics(t, sex, state.labSettings);
    target.updatedAt = Date.now();
  } else {
    target = {
      id: uid("ath"), updatedAt: Date.now(),
      profile: { name, sex, dob, category, tags, groupTag: tags.join(", "), email, consentAccepted, archived },
      tests: []
    };
    const inherited = syncTeamPlannedRoundsForAllTags(target, state.labSettings);
    if (!inherited) target.tests.push(createNewTestSession(target, state.labSettings));
    state.athletes.push(target);
    state.activeAthleteId = target.id;
    state.activeTestId = target.tests[target.tests.length - 1]?.id || null;
  }
  document.getElementById("userFormModal").classList.add("hidden");
  persistAndSync({ athlete: target, rerender: true });
}

function openNewTestModal() {
  const athlete = getActiveAthlete();
  if (!athlete) return;
  document.getElementById("ntNameInp").value = `Test #${(athlete.tests || []).length + 1}`;
  document.getElementById("ntRoundLblInp").value = "";
  document.getElementById("ntDateInp").value = new Date().toISOString().slice(0, 10);
  document.getElementById("newTestModal").classList.remove("hidden");
}

function setupSettingsModal() {
  const modal = document.getElementById("cloudSettingsModal");
  document.getElementById("openCloudModalBtn").onclick = () => { refreshSettingsUi(); modal.classList.remove("hidden"); };
  document.getElementById("closeCloudModalBtn").onclick = () => modal.classList.add("hidden");
  modal.querySelectorAll(".settings-tab-btn").forEach((btn) => {
    btn.onclick = () => {
      modal.querySelectorAll(".settings-tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      const tab = btn.dataset.settab;
      document.getElementById("settingsTabBackup").classList.toggle("hidden", tab !== "backup");
      document.getElementById("settingsTabBranding").classList.toggle("hidden", tab !== "branding");
      document.getElementById("settingsTabGrading").classList.toggle("hidden", tab !== "grading");
      document.getElementById("settingsTabCloud").classList.toggle("hidden", tab !== "cloud");
      if (tab === "grading") renderGradingAndVideoEditor();
      document.getElementById("settingsTabTrash").classList.toggle("hidden", tab !== "trash");
      if (tab === "trash") renderTrashList();
    };
  });

  document.getElementById("brandOrgNameInp").onchange = (e) => { state.labSettings.branding.orgName = e.target.value.trim(); persistAndSync({ syncMeta: true, rerender: true }); };
  document.getElementById("brandShowLogoToggle").onchange = (e) => { state.labSettings.branding.showLogoOnReport = e.target.checked; persistAndSync({ syncMeta: true, rerender: true }); };
  document.getElementById("settingsShowExamplesToggle").onchange = (e) => { state.labSettings.showExamples = e.target.checked; persistAndSync({ rerender: true }); };
  document.getElementById("politiMinSumInp").onchange = (e) => {
    state.labSettings.politiConfig.minPassingSum = Math.max(10, Math.round(Number(e.target.value) || 18));
    state.labSettings.politiConfigUpdatedAt = Date.now();
    ensureLabSettings(state);
    persistAndSync({ syncMeta: true, rerender: true });
  };
  document.getElementById("politiRoundStepInp").onchange = (e) => {
    state.labSettings.politiConfig.agilityRoundingMode = e.target.value;
    state.labSettings.politiConfigUpdatedAt = Date.now();
    ensureLabSettings(state);
    persistAndSync({ syncMeta: true, rerender: true });
  };

  document.getElementById("brandLogoFileInput").onchange = (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const r = new FileReader();
    r.onload = () => { state.labSettings.branding.customLogoDataUrl = String(r.result || ""); persistAndSync({ syncMeta: true, rerender: true }); refreshSettingsUi(); };
    r.readAsDataURL(file);
  };
  document.getElementById("brandResetDefaultLogoBtn").onclick = () => { state.labSettings.branding.customLogoDataUrl = ""; persistAndSync({ syncMeta: true, rerender: true }); refreshSettingsUi(); };

  document.getElementById("exportJsonBtn").onclick = () => {
    const blob = new Blob([JSON.stringify(stampBackupEnvelope(state, CURRENT_APP_VERSION))], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `politi-test-lab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  document.getElementById("importJsonFileInput").onchange = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const incomingRaw = JSON.parse(await file.text());
      const check = validateIncomingBackupJson(incomingRaw);
      if (!check.ok) { alert(`⛔ Import blokeret!\n\n${check.reason}`); e.target.value = ""; return; }
      const incoming = ensureLabSettings(incomingRaw);
      const doMerge = Boolean(document.getElementById("mergeImportCheckbox")?.checked);

      if (!doMerge) {
        const curCnt = (state.athletes || []).length;
        if (curCnt > 0 && !confirm(`⚠️ "Flet med eksisterende" er slået FRA.\n\nDette erstatter dine nuværende ${curCnt} deltagere med ${incoming.athletes.length} deltagere fra filen.\n\nVil du fortsætte?`)) {
          e.target.value = "";
          return;
        }
        state = incoming;
      } else {
        // Sikker fletning (Merge): bevar eksisterende hold, deltagere og prøver uden at overskrive lokale data!
        mergeRemoteLabSettingsIntoLocal(state.labSettings, {
          teams: incoming.labSettings?.teams || [],
          dismissedMergePairs: incoming.labSettings?.dismissedMergePairs || [],
          doNotMergeIds: incoming.labSettings?.doNotMergeIds || [],
          knownTesters: incoming.labSettings?.knownTesters || []
        });
        for (const incAth of incoming.athletes || []) {
          if (!incAth?.id) continue;
          const idx = state.athletes.findIndex((a) => a.id === incAth.id);
          if (idx === -1) {
            state.athletes.push(incAth);
          } else {
            mergeSingleRemoteAthleteIntoLocal(state.athletes[idx], incAth, { isLocalDirty: false, labSettings: state.labSettings });
          }
        }
        ensureLabSettings(state);
      }

      await flushSaveStateNow(state, { fullRewrite: true });
      if (loadCloudConfig()?.enabled) {
        void pushFullStateToCloud(state);
      }
      renderApp();
      alert(`✓ Backup ${doMerge ? "flettet ind" : "indlæst"} (${state.athletes.length} deltagere i alt).`);
    } catch (err) { alert("Fejl ved JSON-import: " + err.message); }
    e.target.value = "";
  };
  document.getElementById("loadSampleDataBtn").onclick = () => {
    for (const s of buildSeedAthletes(state.labSettings)) {
      if (!state.athletes.some((a) => a.id === s.id)) state.athletes.unshift(s);
    }
    state.labSettings.showExamples = true;
    persistAndSync({ rerender: true });
    modal.classList.add("hidden");
  };
  document.getElementById("purgeExamplesBtn").onclick = () => {
    state.athletes = state.athletes.filter((a) => a.profile?.category !== "Eksempel");
    state.labSettings.showExamples = false;
    persistAndSync({ syncMeta: true, rerender: true });
  };
  document.getElementById("resetAllStorageBtn").onclick = async () => {
    if (!confirm("Nulstil alle lokale data i Politi Test Lab?")) return;
    localStorage.removeItem(STORAGE_KEY);
    await clearIndexedDbState();
    state = loadState();
    await flushSaveStateNow(state, { fullRewrite: true });
    renderApp();
    modal.classList.add("hidden");
  };

  // Cloud Sync
  document.getElementById("cloudRequireAuthToggle").onchange = (e) => document.getElementById("cloudAuthBox").classList.toggle("hidden", !e.target.checked);
  document.getElementById("cloudGoogleSignInBtn").onclick = () => signInWithGoogle();
  document.getElementById("cloudGoogleSignOutBtn").onclick = () => signOutFromGoogle();
  document.getElementById("saveCloudConfigBtn").onclick = async () => {
    const rawCfg = document.getElementById("cloudFirebaseConfigInput").value.trim();
    const parsed = parseFirebaseConfigInput(rawCfg);
    const enabled = document.getElementById("cloudEnableToggle").checked;
    if (enabled && !parsed) return alert("Indsæt gyldig Firebase Web App konfiguration.");
    saveCloudConfig({
      enabled,
      forceLongPolling: document.getElementById("cloudForceLongPollingToggle").checked,
      workspaceId: document.getElementById("cloudWorkspaceInput").value.trim() || "politi-test-lab-default",
      requireGoogleAuth: document.getElementById("cloudRequireAuthToggle").checked,
      allowedEmails: document.getElementById("cloudAllowedEmailsInput").value.trim(),
      firebaseConfigRaw: rawCfg,
      firebaseConfig: parsed
    });
    await bootCloud();
    refreshSettingsUi();
  };
  document.getElementById("cloudPingNowBtn").onclick = async () => { const r = await pingCloudNow(); refreshSettingsUi(); if (!r.ok) alert(r.message); };
  document.getElementById("cloudPushNowBtn").onclick = async () => { await pushFullStateToCloud(state); refreshSettingsUi(); };
  document.getElementById("emptyTrashBtn").onclick = () => { state.trash = { athletes: [], tests: [], rounds: [] }; persistAndSync({ syncMeta: true, rerender: true }); renderTrashList(); };
}

function refreshSettingsUi() {
  document.getElementById("brandOrgNameInp").value = state.labSettings?.branding?.orgName || "";
  document.getElementById("brandShowLogoToggle").checked = state.labSettings?.branding?.showLogoOnReport !== false;
  const customLogo = state.labSettings?.branding?.customLogoDataUrl || "";
  const prevImg = document.getElementById("brandLogoPreviewImg");
  const emptyHint = document.getElementById("brandLogoEmptyHint");
  if (prevImg && emptyHint) {
    if (customLogo) {
      prevImg.src = customLogo;
      prevImg.classList.remove("hidden");
      emptyHint.classList.add("hidden");
    } else {
      prevImg.src = "";
      prevImg.classList.add("hidden");
      emptyHint.classList.remove("hidden");
    }
  }
  document.getElementById("settingsShowExamplesToggle").checked = state.labSettings?.showExamples !== false;
  document.getElementById("politiMinSumInp").value = state.labSettings?.politiConfig?.minPassingSum ?? 18;
  document.getElementById("politiRoundStepInp").value = state.labSettings?.politiConfig?.agilityRoundingMode || "round1";
  document.getElementById("settingsTrashCountBadge").textContent = String((state.trash?.athletes?.length || 0) + (state.trash?.tests?.length || 0));

  const cfg = loadCloudConfig();
  const cs = getCloudState();
  document.getElementById("cloudEnableToggle").checked = Boolean(cfg.enabled);
  document.getElementById("cloudForceLongPollingToggle").checked = Boolean(cfg.forceLongPolling);
  document.getElementById("cloudWorkspaceInput").value = cfg.workspaceId || "politi-test-lab-default";
  document.getElementById("cloudRequireAuthToggle").checked = Boolean(cfg.requireGoogleAuth);
  document.getElementById("cloudAllowedEmailsInput").value = cfg.allowedEmails || "";
  document.getElementById("cloudFirebaseConfigInput").value = cfg.firebaseConfigRaw || "";
  document.getElementById("cloudAuthBox").classList.toggle("hidden", !cfg.requireGoogleAuth);
  const heroEl = document.getElementById("cloudVisualHero");
  if (heroEl) {
    const cls = cs.status === "online" ? "is-online"
      : cs.status === "syncing" || cs.status === "auth_required" ? "is-syncing"
      : cs.status === "offline" ? "is-offline"
      : cs.status === "error" ? "is-error"
      : "is-local";
    heroEl.className = `cloud-hero-card mb-12 ${cls}`;
  }
  document.getElementById("cloudHeroHeadline").textContent = cs.message || "Kun lokal lagring";
  document.getElementById("cloudTelePingVal").textContent = cs.telemetry?.pingMs ? `${cs.telemetry.pingMs} ms` : "–";
  document.getElementById("cloudTeleDocsVal").textContent = cs.telemetry?.remoteAthleteCount ?? "–";
  document.getElementById("cloudRulesPreview").textContent = buildFirestoreSecurityRulesSnippet(cfg.requireGoogleAuth ? "request.auth != null" : "true");
}


function renderGradingAndVideoEditor() {
  state.labSettings.politiConfig = getEffectivePolitiConfig(state.labSettings);
  const cfg = state.labSettings.politiConfig;
  const ytBox = document.getElementById("politiYoutubeFieldsBox");
  const tblBox = document.getElementById("politiTablesEditorBox");
  if (!ytBox || !tblBox) return;

  const ytSpecs = [
    { key: "warmup", label: "1. Opvarmning / Koordination" },
    { key: "agility", label: "2. 8-talsløb" },
    { key: "longjump", label: "3. Længdespring" },
    { key: "pullups_m", label: "4a. Pullups (Mænd)" },
    { key: "pullups_k", label: "4b. Bodyrows (Kvinder)" },
    { key: "bench", label: "5. Bænkpres" },
    { key: "run2400", label: "6. 2400 m løb" }
  ];
  ytBox.innerHTML = ytSpecs.map((s) => `
    <div class="form-field">
      <label>${esc(s.label)}</label>
      <input type="url" class="text-input politi-yt-inp" data-ytkey="${s.key}" value="${esc(cfg.youtubeUrls?.[s.key] || "")}" placeholder="https://youtu.be/..." />
    </div>
  `).join("");

  ytBox.querySelectorAll(".politi-yt-inp").forEach((inp) => {
    inp.onchange = () => {
      cfg.youtubeUrls = cfg.youtubeUrls || {};
      cfg.youtubeUrls[inp.dataset.ytkey] = inp.value.trim();
      state.labSettings.politiConfigUpdatedAt = Date.now();
      persistAndSync({ syncMeta: true, rerender: false });
    };
  });

  const grades = [12, 10, 7, 4, 2, 0];
  const sections = [
    { id: "agility", title: "2. 8-talsløb (maks. sek.)", type: "num" },
    { id: "longjump", title: "3. Længdespring (min. cm)", type: "int" },
    { id: "pullups", title: "4. Kropshævninger (min. reps)", type: "int" },
    { id: "run2400", title: "6. 2400 m løb (maks. mm:ss)", type: "mmss" }
  ];

  tblBox.innerHTML = sections.map((sec) => `
    <div class="mb-10" style="border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
      <div style="background:#f1f5f9;padding:5px 10px;font-weight:800;font-size:12px;">${esc(sec.title)}</div>
      <table class="data-table" style="font-size:11.5px;">
        <thead><tr><th>Køn</th>${grades.map((g) => `<th>${g === 2 ? "02" : g === 0 ? "00 (grænse mod -3)" : g}</th>`).join("")}</tr></thead>
        <tbody>
          ${["Mand", "Kvinde"].map((sx) => `
            <tr>
              <td><strong>${sx === "Mand" ? "♂ Mand" : "♀ Kvinde"}</strong></td>
              ${grades.map((g) => {
                const rawV = cfg[sec.id]?.[sx]?.[g];
                const disp = sec.type === "mmss" ? formatSecondsToMmSs(rawV) : (rawV ?? "");
                return `<td><input type="text" class="cell-input mono politi-tbl-inp" style="width:62px;" data-sec="${sec.id}" data-sex="${sx}" data-g="${g}" data-t="${sec.type}" value="${esc(disp)}" /></td>`;
              }).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `).join("");

  tblBox.querySelectorAll(".politi-tbl-inp").forEach((inp) => {
    inp.onchange = () => {
      const { sec, sex, g, t } = inp.dataset;
      let val = null;
      if (t === "mmss") val = parseMmSsToSeconds(inp.value);
      else if (t === "int") val = Math.round(Number(inp.value.replace(",", ".")));
      else val = Number(inp.value.replace(",", "."));
      if (val !== null && Number.isFinite(val)) {
        cfg[sec][sex][Number(g)] = val;
        state.labSettings.politiConfigUpdatedAt = Date.now();
        ensureLabSettings(state);
        persistAndSync({ syncMeta: true, rerender: true });
      }
    };
  });

  const rstBtn = document.getElementById("resetPolitiTablesBtn");
  if (rstBtn) {
    rstBtn.onclick = () => {
      if (!confirm("Nulstil alle karaktertabeller til Politiskolens standardværdier?")) return;
      const keepYt = { ...(state.labSettings.politiConfig?.youtubeUrls || {}) };
      state.labSettings.politiConfig = JSON.parse(JSON.stringify(DEFAULT_POLITI_CONFIG));
      state.labSettings.politiConfig.youtubeUrls = keepYt;
      state.labSettings.politiConfigUpdatedAt = Date.now();
      ensureLabSettings(state);
      persistAndSync({ syncMeta: true, rerender: true });
      renderGradingAndVideoEditor();
    };
  }
}

function renderTrashList() {
  const box = document.getElementById("trashListContainer");
  const aList = state.trash?.athletes || [];
  const tList = state.trash?.tests || [];
  if (!aList.length && !tList.length) { box.innerHTML = `<p class="help-text">Papirkurven er tom.</p>`; return; }
  box.innerHTML = aList.map((it) => `
    <div class="user-list-item mb-8"><span>👤 ${esc(it.athlete?.profile?.name)}</span><button type="button" class="btn btn-secondary btn-xs" data-ra="${esc(it.trashId)}">↩ Gendan</button></div>
  `).join("") + tList.map((it) => `
    <div class="user-list-item mb-8"><span>📋 ${esc(it.test?.name)} — ${esc(it.athleteName)}</span><button type="button" class="btn btn-secondary btn-xs" data-rt="${esc(it.trashId)}">↩ Gendan</button></div>
  `).join("");
  box.querySelectorAll("[data-ra]").forEach((b) => {
    b.onclick = () => {
      const i = state.trash.athletes.findIndex((x) => x.trashId === b.dataset.ra);
      if (i === -1) return;
      const [it] = state.trash.athletes.splice(i, 1);
      if (it?.athlete) {
        unmarkAthleteDeleted(it.athlete.id);
        if (Array.isArray(state.deletedIds?.athletes)) {
          state.deletedIds.athletes = state.deletedIds.athletes.filter((id) => String(id) !== String(it.athlete.id));
        }
        if (!state.athletes.some((x) => x.id === it.athlete.id)) state.athletes.push(it.athlete);
        it.athlete.updatedAt = Date.now();
        persistAndSync({ athlete: it.athlete, syncMeta: true, rerender: true });
      }
      renderTrashList();
    };
  });
  box.querySelectorAll("[data-rt]").forEach((b) => {
    b.onclick = () => {
      const i = state.trash.tests.findIndex((x) => x.trashId === b.dataset.rt);
      if (i === -1) return;
      const [it] = state.trash.tests.splice(i, 1);
      const a = state.athletes.find((x) => x.id === it.athleteId);
      if (a && it.test) {
        if (Array.isArray(state.deletedIds?.tests)) {
          state.deletedIds.tests = state.deletedIds.tests.filter((id) => String(id) !== String(it.test.id));
        }
        if (!a.tests.some((t) => t.id === it.test.id)) a.tests.push(it.test);
        a.tests.sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")));
        a.updatedAt = Date.now();
        persistAndSync({ athlete: a, syncMeta: true, rerender: true });
      }
      renderTrashList();
    };
  });
}

async function bootCloud() {
  await initCloudSync({
    getCurrentLocalState: () => state,
    onRemoteMetaMerge: (meta) => {
      if (meta?.appId && meta.appId !== APP_ID) return;
      let metaChanged = false;
      if (meta?.deletedIds) {
        state.deletedIds = state.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] };
        for (const key of ["athletes", "tests", "teams", "plannedRounds"]) {
          const set = new Set(state.deletedIds[key] || []);
          const before = set.size;
          for (const id of meta.deletedIds[key] || []) if (id) set.add(String(id));
          if (set.size !== before) { state.deletedIds[key] = Array.from(set); metaChanged = true; }
        }
      }
      const delTeamsSet = new Set((state.deletedIds?.teams || []).map(String));
      if (meta?.labSettingsSync && mergeRemoteLabSettingsIntoLocal(state.labSettings, meta.labSettingsSync, delTeamsSet)) {
        metaChanged = true;
      }
      if (metaChanged) {
        ensureLabSettings(state);
        saveState(state, { metaOnly: true });
        safeBackgroundRenderApp();
      }
    },
    onRemoteStateMerge: (remoteAthletes) => {
      const touched = [];
      const delTestsSet = new Set((state.deletedIds?.tests || []).map(String));
      const delAthSet = new Set((state.deletedIds?.athletes || []).map(String));
      for (const rAth of remoteAthletes) {
        if (!rAth?.id || delAthSet.has(String(rAth.id))) continue;
        const idx = state.athletes.findIndex((a) => a.id === rAth.id);
        if (idx === -1) {
          rAth.tests = (rAth.tests || []).filter((t) => !delTestsSet.has(String(t?.id)));
          state.athletes.push(rAth);
          touched.push(rAth);
        } else if (mergeSingleRemoteAthleteIntoLocal(state.athletes[idx], rAth, {
          deletedTestIdsSet: delTestsSet,
          isLocalDirty: isAthleteDirtyInCloudQueue(rAth.id),
          labSettings: state.labSettings
        })) {
          touched.push(state.athletes[idx]);
        }
      }
      if (touched.length) { saveState(state, { athletes: touched }); safeBackgroundRenderApp(); }
    }
  });
  resumeActiveHostLiveCaptures({
    state,
    onRemoteDataApplied: (changed) => persistAndSync({ athletes: changed, rerender: true })
  });
}

(async function init() {
  if (isIpadHelperMode()) { await initIpadHelperMode(); return; }
  installGlobalFocusGuard();
  setupAthleteSearchDropdown();
  setupSettingsModal();

  document.getElementById("brandHomeBtn").onclick = () => navigateTo({ hub: null });
  document.getElementById("openTeamsFloorBtn").onclick = () => navigateTo({ hub: activeHubPage === "teams" ? null : "teams" });
  document.getElementById("openLabPageBtn").onclick = () => navigateTo({ hub: activeHubPage === "lab" ? null : "lab" });
  document.getElementById("openTestsHubBtn").onclick = () => navigateTo({ hub: activeHubPage === "tests" ? null : "tests" });
  document.getElementById("openUsersPageBtn").onclick = () => { clearUsersFromTeamsFlag(); navigateTo({ hub: activeHubPage === "users" ? null : "users" }); };
  document.getElementById("editActiveAthleteBtn").onclick = () => { const a = getActiveAthlete(); if (a) openUserFormModal(a.id); };
  document.getElementById("closeUserFormModalBtn").onclick = () => document.getElementById("userFormModal").classList.add("hidden");
  document.getElementById("cancelUserFormBtn").onclick = () => document.getElementById("userFormModal").classList.add("hidden");
  document.getElementById("saveUserFormBtn").onclick = saveUserFormModal;
  document.getElementById("openNewTestModalBtn").onclick = openNewTestModal;
  document.getElementById("closeNewTestModalBtn").onclick = () => document.getElementById("newTestModal").classList.add("hidden");
  document.getElementById("cancelNewTestWizardBtn").onclick = () => document.getElementById("newTestModal").classList.add("hidden");
  document.getElementById("confirmCreateTestBtn").onclick = () => {
    const a = getActiveAthlete(); if (!a) return;
    const nt = createNewTestSession(a, state.labSettings, {
      name: document.getElementById("ntNameInp").value.trim() || `Test #${(a.tests || []).length + 1}`,
      roundLabel: document.getElementById("ntRoundLblInp").value.trim(),
      date: document.getElementById("ntDateInp").value
    });
    a.tests.push(nt);
    a.updatedAt = Date.now();
    state.activeTestId = nt.id;
    document.getElementById("newTestModal").classList.add("hidden");
    activeSubTab = "data";
    persistAndSync({ athlete: a, rerender: true });
  };

  document.querySelectorAll("#subNavBar .sub-nav-btn").forEach((b) => { b.onclick = () => navigateTo({ hub: null, sub: b.dataset.subtab }); });

  // Browser Tilbage-knap (Back/Forward) & Escape til at lukke modaler
  try { history.replaceState(currentNavSnap(), ""); } catch {}
  window.addEventListener("popstate", (e) => {
    const openModal = document.querySelector(".modal-backdrop:not(.hidden)");
    if (openModal) {
      openModal.classList.add("hidden");
    }
    if (e.state && typeof e.state === "object") {
      isHandlingPopState = true;
      activeHubPage = e.state.hub ?? null;
      activeSubTab = e.state.sub || "data";
      writePersistedNav(activeHubPage, activeSubTab);
      if (e.state.athId !== undefined) state.activeAthleteId = e.state.athId;
      if (e.state.tstId !== undefined) state.activeTestId = e.state.tstId;
      saveState(state, { metaOnly: true });
      renderApp();
      isHandlingPopState = false;
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const openModal = document.querySelector(".modal-backdrop:not(.hidden)");
      if (openModal) openModal.classList.add("hidden");
    }
  });

  // På localhost / 127.0.0.1: afregistrér Service Worker automatisk så reload aldrig mister CSS eller viser gammel cache!
  const isLocalDevHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(location.hostname);
  if ("serviceWorker" in navigator) {
    if (isLocalDevHost || location.protocol === "file:") {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister().catch(() => {}));
      }).catch(() => {});
      if ("caches" in window) {
        caches.keys().then((keys) => {
          keys.filter((k) => k.startsWith("politi-test-lab-")).forEach((k) => caches.delete(k).catch(() => {}));
        }).catch(() => {});
      }
    } else {
      navigator.serviceWorker.register("./sw.js?v=21", { updateViaCache: "none" }).catch(() => {});
    }
  }

  const manualUpdBtn = document.getElementById("manualCheckAppUpdateBtn");
  if (manualUpdBtn) {
    manualUpdBtn.onclick = async () => {
      manualUpdBtn.disabled = true;
      manualUpdBtn.textContent = "⏳ Opdaterer...";
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
        }
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => k.startsWith("politi-test-lab-")).map((k) => caches.delete(k).catch(() => {})));
        }
      } catch {}
      window.location.reload();
    };
  }

  onCloudStatusChange((snap) => {
    const dot = document.getElementById("cloudStatusDot");
    if (dot) dot.className = `cloud-status-dot ${snap.status === "online" ? "online" : snap.status === "error" ? "error" : snap.status === "offline" || snap.status === "syncing" ? "syncing" : ""}`.trim();
    const modalEl = document.getElementById("cloudSettingsModal");
    if (modalEl && !modalEl.classList.contains("hidden")) refreshSettingsUi();
  });

  // Sikr at både et aktivt fokus-felt OG 90ms debounce-saves altid skylles i IndexedDB før fanen lukkes eller minimeres
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushActiveFocusedInput();
      void flushSaveStateNow();
    }
  });
  window.addEventListener("pagehide", () => {
    flushActiveFocusedInput();
    void flushSaveStateNow();
  });

  // Multi-fane synkronisering: hvis brugeren har 2 faner åbne samtidigt, opdateres denne fane straks fra IndexedDB
  onSameOriginTabSync(async (msg) => {
    if (msg.fullRewrite) {
      const fresh = await readStateFromIndexedDb();
      if (fresh) { state = ensureLabSettings(fresh); renderApp(); }
      return;
    }
    const target = await readTargetedSyncFromIndexedDb({ athleteIds: msg.dirtyAthleteIds || [], includeMeta: true });
    if (!target) return;
    if (target.meta?.labSettings) state.labSettings = target.meta.labSettings;
    if (target.meta?.trash) state.trash = target.meta.trash;
    if (target.meta?.deletedIds) state.deletedIds = target.meta.deletedIds;
    if (Array.isArray(msg.deletedAthleteIds) && msg.deletedAthleteIds.length) {
      const rem = new Set(msg.deletedAthleteIds.map(String));
      state.athletes = (state.athletes || []).filter((a) => !rem.has(String(a.id)));
    }
    for (const updAth of target.athletes || []) {
      const i = state.athletes.findIndex((a) => a.id === updAth.id);
      if (i === -1) state.athletes.push(updAth);
      else state.athletes[i] = updAth;
    }
    ensureLabSettings(state);
    safeBackgroundRenderApp();
  });

  // Vis tydelig Offline-indikator i topbaren når nettet ryger
  const syncOfflineBadge = () => {
    const b = document.getElementById("topbarOfflineBadge");
    if (b) b.classList.toggle("hidden", !isBrowserOffline());
  };
  window.addEventListener("online", syncOfflineBadge);
  window.addEventListener("offline", syncOfflineBadge);
  syncOfflineBadge();

  renderApp();
  const res = await hydrateStateFromIndexedDb(state);
  if (res?.hydratedFromIdb && res.state) { state = res.state; renderApp(); }
  bootCloud();
})();
