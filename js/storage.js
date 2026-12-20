// js/storage.js — Local-First IndexedDB + localStorage + BroadcastChannel State Engine til Politi Test Lab (v1)
import {
  DEFAULT_POLITI_CONFIG,
  getEffectivePolitiConfig,
  evaluatePolitiSession,
  parseMmSsToSeconds,
  formatSecondsToMmSs,
  normalizeSex
} from "./politi-grading.js?v=21";

export const STORAGE_KEY = "politi_test_lab_state_v1";
export const APP_ID = "politi-test-lab";
export const APP_NAME = "Politi Test Lab";
export const SCHEMA_VERSION = 1;

export const STATIC_DEFAULT_LOGO_CANDIDATES = [
  "./assets/logo.png",
  "assets/logo.png",
  "./assets/logo.svg",
  "assets/logo.svg",
  "./assets/pwa-icon.svg",
  "assets/pwa-icon.svg"
];

export const DEFAULT_CATEGORIES = ["Eksempel", "Højskoleelev", "Politi-linje", "Efterskoleelev", "Ekstern"];
export const DEFAULT_TEAM_CATEGORIES = ["VIH", "VIES", "Politi", "Ekstern"];

export const DEFAULT_LAB_SETTINGS = {
  knownCategories: [...DEFAULT_CATEGORIES],
  knownTeamCategories: [...DEFAULT_TEAM_CATEGORIES],
  knownGroups: [],
  teams: [
    {
      id: "team_politi_foraar26",
      name: "Politi/Forår 26",
      tag: "Politi/Forår 26",
      teamCategory: "VIH",
      sex: "Begge",
      createdAt: "2026-01-15",
      plannedRounds: [
        { id: "pr_1", roundLabel: "Test #1 — Feb '26", name: "Test #1 — Feb '26", date: "2026-02-10", tester: "" },
        { id: "pr_2", roundLabel: "Generalprøve — Maj '26", name: "Generalprøve — Maj '26", date: "2026-05-12", tester: "" }
      ]
    }
  ],
  politiConfig: JSON.parse(JSON.stringify(DEFAULT_POLITI_CONFIG)),
  branding: {
    showLogoOnReport: true,
    customLogoDataUrl: "",
    orgName: "Politi Test Lab — Fysisk Optagelsesprøve"
  },
  lastTester: "",
  knownTesters: [],
  dismissedMergePairs: [],
  doNotMergeIds: [],
  showExamples: true
};

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeSexValue(rawSex) {
  return normalizeSex(rawSex);
}

// ==================== NESTED TAGS & MAPPE-HIERARKI (ÅRGANGSSIKKER) ====================
const SEASON_SLASH_SENTINEL = "\uE000";
function protectSeasonSlashes(str) {
  return String(str || "").replace(/\b(\d{2})\/(\d{2})\b/g, `$1${SEASON_SLASH_SENTINEL}$2`);
}
function restoreSeasonSlashes(str) {
  return String(str || "").split(SEASON_SLASH_SENTINEL).join("/");
}

export function splitNestedTagSegments(rawTag) {
  const s = String(rawTag || "").replace(/\s+/g, " ").trim();
  if (!s) return [];
  return protectSeasonSlashes(s)
    .split(/(?:\s*\/\s*|\s*::\s*|\s*:\s*)/)
    .map((seg) => restoreSeasonSlashes(seg).trim())
    .filter(Boolean);
}

export function normalizeNestedTagPath(rawTag, { canonicalSep = "/" } = {}) {
  const segs = splitNestedTagSegments(rawTag);
  if (!segs.length) return String(rawTag || "").trim();
  return segs.join(canonicalSep);
}

export function getNestedTagAncestors(rawTag) {
  const segs = splitNestedTagSegments(rawTag);
  if (segs.length <= 1) return [];
  const res = [];
  for (let i = 1; i < segs.length; i++) res.push(segs.slice(0, i).join("/"));
  return res;
}

export function tagMatchesFilterOrScope(candidateTag, filterTag) {
  const fSegs = splitNestedTagSegments(filterTag).map((x) => x.toLowerCase());
  if (!fSegs.length) return true;
  const cSegs = splitNestedTagSegments(candidateTag).map((x) => x.toLowerCase());
  if (cSegs.length < fSegs.length) return false;
  for (let i = 0; i < fSegs.length; i++) {
    if (cSegs[i] !== fSegs[i]) return false;
  }
  return true;
}

export function buildHierarchicalTagOptions(rawTags = []) {
  const exactMap = new Map();
  const childrenCountByParent = new Map();
  for (const raw of rawTags || []) {
    const norm = normalizeNestedTagPath(raw);
    if (!norm) continue;
    const low = norm.toLowerCase();
    if (!exactMap.has(low)) exactMap.set(low, norm);
    for (const anc of getNestedTagAncestors(norm)) {
      const ancLow = anc.toLowerCase();
      if (!exactMap.has(ancLow)) exactMap.set(ancLow, anc);
      if (!childrenCountByParent.has(ancLow)) childrenCountByParent.set(ancLow, new Set());
      childrenCountByParent.get(ancLow).add(low);
    }
  }
  const items = Array.from(exactMap.entries()).map(([low, value]) => {
    const segs = splitNestedTagSegments(value);
    const childCount = childrenCountByParent.get(low)?.size || 0;
    return {
      value, low, segs,
      depth: Math.max(0, segs.length - 1),
      shortLabel: segs[segs.length - 1] || value,
      parentPath: segs.length > 1 ? segs.slice(0, -1).join("/") : "",
      isParent: childCount > 0,
      childCount
    };
  });
  items.sort((a, b) => {
    const minLen = Math.min(a.segs.length, b.segs.length);
    for (let i = 0; i < minLen; i++) {
      const cmp = a.segs[i].localeCompare(b.segs[i], "da", { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp;
    }
    return a.segs.length - b.segs.length;
  });
  return items;
}

export function parseAthleteTags(profileOrRaw) {
  let raw = "";
  if (typeof profileOrRaw === "string") raw = profileOrRaw;
  else if (profileOrRaw && typeof profileOrRaw === "object") {
    const cleanArr = Array.isArray(profileOrRaw.tags)
      ? profileOrRaw.tags.map((t) => String(t || "").trim()).filter(Boolean)
      : [];
    raw = cleanArr.length ? cleanArr.join(", ") : (profileOrRaw.groupTag || "");
  }
  const seen = new Set();
  const out = [];
  for (const part of String(raw || "").split(/[,;]+/)) {
    const t = normalizeNestedTagPath(part, { canonicalSep: "/" });
    if (!t || t.includes("@")) continue;
    const low = t.toLowerCase();
    if (!seen.has(low)) { seen.add(low); out.push(t); }
  }
  return out;
}

function buildTagRemapper(fromNorm, toNorm, cascadeChildren = true) {
  const fromSegsLow = splitNestedTagSegments(fromNorm).map((x) => x.toLowerCase());
  const toSegs = splitNestedTagSegments(toNorm);
  return (tRaw) => {
    const curSegs = splitNestedTagSegments(tRaw);
    if (!curSegs.length) return String(tRaw || "").trim();
    if (curSegs.length < fromSegsLow.length) return curSegs.join("/");
    for (let i = 0; i < fromSegsLow.length; i++) {
      if (curSegs[i].toLowerCase() !== fromSegsLow[i]) return curSegs.join("/");
    }
    if (curSegs.length === fromSegsLow.length) return toSegs.join("/");
    return cascadeChildren ? [...toSegs, ...curSegs.slice(fromSegsLow.length)].join("/") : curSegs.join("/");
  };
}

export function previewRenameTagAcrossWorkspace(stateObj, oldTagRaw, newTagRaw, { cascadeChildren = true } = {}) {
  const fromNorm = normalizeNestedTagPath(oldTagRaw);
  const toNorm = normalizeNestedTagPath(newTagRaw);
  if (!fromNorm || !toNorm) return { ok: false, fromTag: fromNorm, toTag: toNorm, athletesCount: 0, teamsCount: 0 };
  const remap = buildTagRemapper(fromNorm, toNorm, cascadeChildren);
  let teamsCount = 0;
  for (const tm of stateObj?.labSettings?.teams || []) {
    const curTag = String(tm.tag || tm.name || "").trim();
    if (remap(curTag) !== curTag) teamsCount++;
  }
  let athletesCount = 0;
  for (const ath of stateObj?.athletes || []) {
    if (parseAthleteTags(ath.profile).some((tg) => remap(tg) !== tg)) athletesCount++;
  }
  return { ok: true, fromTag: fromNorm, toTag: toNorm, athletesCount, teamsCount };
}

export function renameTagAcrossWorkspace(stateObj, oldTagRaw, newTagRaw, { cascadeChildren = true, touchAthleteTimestamps = true } = {}) {
  const fromNorm = normalizeNestedTagPath(oldTagRaw);
  const toNorm = normalizeNestedTagPath(newTagRaw);
  if (!fromNorm || !toNorm) return { ok: false, reason: "Angiv både nuværende og nyt tag.", athletesUpdated: 0, teamsUpdated: 0, touchedAthletes: [] };
  const remap = buildTagRemapper(fromNorm, toNorm, cascadeChildren);
  const fromLow = fromNorm.toLowerCase();

  let teamsUpdated = 0;
  for (const tm of stateObj?.labSettings?.teams || []) {
    const curTag = String(tm.tag || tm.name || "").trim();
    const nextTag = remap(curTag);
    if (nextTag && nextTag !== curTag) {
      tm.tag = nextTag;
      if (!tm.name || normalizeNestedTagPath(tm.name).toLowerCase() === fromLow || tm.name === curTag) tm.name = nextTag;
      tm.updatedAt = Date.now();
      teamsUpdated++;
    }
  }
  let athletesUpdated = 0;
  const touchedAthletes = [];
  const nowMs = Date.now();
  for (const ath of stateObj?.athletes || []) {
    const curTags = parseAthleteTags(ath.profile);
    if (!curTags.length) continue;
    let changedHere = false;
    const mapped = [];
    const seen = new Set();
    for (const tg of curTags) {
      const m = remap(tg);
      if (m !== tg) changedHere = true;
      const ml = m.toLowerCase();
      if (m && !seen.has(ml)) { seen.add(ml); mapped.push(m); }
    }
    if (changedHere) {
      ath.profile.tags = mapped;
      ath.profile.groupTag = mapped.join(", ");
      if (touchAthleteTimestamps) ath.updatedAt = nowMs;
      athletesUpdated++;
      touchedAthletes.push(ath);
    }
  }
  ensureLabSettings(stateObj);
  return { ok: true, fromTag: fromNorm, toTag: toNorm, athletesUpdated, teamsUpdated, touchedAthletes };
}

// ==================== POLITI SESSION DATA MODEL ====================
export function createEmptyPolitiData() {
  return {
    warmupStatus: "",              // '' | 'passed' | 'failed'
    agilityTrials: ["", ""],       // sekunder med 2 decimaler (maks 2 forsøg)
    longjumpTrials: ["", "", ""],  // rå cm (2-3 forsøg)
    pullupsReps: "",               // antal godkendte gentagelser
    benchAttempts: [
      { kg: "", reps: "" },
      { kg: "", reps: "" }
    ],
    run2400Str: "",                // "mm:ss"
    run2400Sec: null,              // sekunder
    dq: { agility: false, longjump: false, pullups: false, bench: false, run2400: false }
  };
}

export const POLITI_EXERCISE_KEYS = ["warmup", "agility", "longjump", "pullups", "bench", "run2400"];

export function stampPolitiField(session, exKey, ts = Date.now()) {
  if (!session || !exKey) return;
  session.politiFieldAt = session.politiFieldAt || {};
  session.politiFieldAt[exKey] = ts;
}

function hasExerciseData(politi, exKey) {
  if (!politi) return false;
  if (exKey === "warmup") return Boolean(politi.warmupStatus);
  if (politi.dq?.[exKey]) return true;
  if (exKey === "agility") return Boolean(politi.agilityTrials?.some((v) => v !== "" && v !== null && v !== undefined));
  if (exKey === "longjump") return Boolean(politi.longjumpTrials?.some((v) => v !== "" && v !== null && v !== undefined));
  if (exKey === "pullups") return politi.pullupsReps !== "" && politi.pullupsReps !== null && politi.pullupsReps !== undefined;
  if (exKey === "bench") return Boolean(politi.benchAttempts?.some((a) => (a?.kg !== "" && a?.kg !== null && a?.kg !== undefined) || (a?.reps !== "" && a?.reps !== null && a?.reps !== undefined)));
  if (exKey === "run2400") return Boolean(politi.run2400Str || (politi.run2400Sec !== null && politi.run2400Sec !== undefined));
  return false;
}

function copySingleExercise(dstPoliti, srcPoliti, exKey) {
  dstPoliti.dq = dstPoliti.dq || { agility: false, longjump: false, pullups: false, bench: false, run2400: false };
  if (exKey === "warmup") {
    dstPoliti.warmupStatus = srcPoliti.warmupStatus || "";
  } else if (exKey === "agility") {
    dstPoliti.agilityTrials = JSON.parse(JSON.stringify(srcPoliti.agilityTrials || ["", ""]));
    dstPoliti.dq.agility = Boolean(srcPoliti.dq?.agility);
  } else if (exKey === "longjump") {
    dstPoliti.longjumpTrials = JSON.parse(JSON.stringify(srcPoliti.longjumpTrials || ["", "", ""]));
    dstPoliti.dq.longjump = Boolean(srcPoliti.dq?.longjump);
  } else if (exKey === "pullups") {
    dstPoliti.pullupsReps = srcPoliti.pullupsReps ?? "";
    dstPoliti.dq.pullups = Boolean(srcPoliti.dq?.pullups);
  } else if (exKey === "bench") {
    dstPoliti.benchAttempts = JSON.parse(JSON.stringify(srcPoliti.benchAttempts || [{ kg: "", reps: "" }, { kg: "", reps: "" }]));
    dstPoliti.dq.bench = Boolean(srcPoliti.dq?.bench);
  } else if (exKey === "run2400") {
    dstPoliti.run2400Str = srcPoliti.run2400Str || "";
    dstPoliti.run2400Sec = srcPoliti.run2400Sec ?? null;
    dstPoliti.dq.run2400 = Boolean(srcPoliti.dq?.run2400);
  }
}

// Kirurgisk felt-for-felt fletning mellem PC og iPad, så samtidige indtastninger på hver sin øvelse ALDRIG overskriver hinanden!
export function mergePolitiDataPerExercise(targetTest, incomingPoliti, incomingFieldAt = {}) {
  if (!targetTest || !incomingPoliti) return false;
  targetTest.politi = targetTest.politi || createEmptyPolitiData();
  targetTest.politi.dq = targetTest.politi.dq || { agility: false, longjump: false, pullups: false, bench: false, run2400: false };
  targetTest.politiFieldAt = targetTest.politiFieldAt || {};

  let anyChanged = false;
  for (const exKey of POLITI_EXERCISE_KEYS) {
    const remAt = Number(incomingFieldAt?.[exKey]) || 0;
    const locAt = Number(targetTest.politiFieldAt?.[exKey]) || 0;
    const remHas = hasExerciseData(incomingPoliti, exKey);
    const locHas = hasExerciseData(targetTest.politi, exKey);

    const shouldApply = remAt > locAt || (remAt === 0 && locAt === 0 && remHas && !locHas);
    if (!shouldApply) continue;

    const beforeSnap = JSON.stringify(targetTest.politi);
    copySingleExercise(targetTest.politi, incomingPoliti, exKey);
    if (remAt > locAt) targetTest.politiFieldAt[exKey] = remAt;
    if (JSON.stringify(targetTest.politi) !== beforeSnap) {
      anyChanged = true;
    }
  }
  return anyChanged;
}

export function recomputeTestSessionMetrics(session, sex = "Mand", labSettings = null) {
  if (!session) return session;
  if (!session.politi || typeof session.politi !== "object") {
    session.politi = createEmptyPolitiData();
  }
  const p = session.politi;
  if (!p.dq || typeof p.dq !== "object") {
    p.dq = { agility: false, longjump: false, pullups: false, bench: false, run2400: false };
  }
  if (!Array.isArray(p.agilityTrials) || p.agilityTrials.length < 2) {
    p.agilityTrials = [p.agilityTrials?.[0] ?? "", p.agilityTrials?.[1] ?? ""];
  }
  if (!Array.isArray(p.longjumpTrials) || p.longjumpTrials.length < 2) {
    p.longjumpTrials = [p.longjumpTrials?.[0] ?? "", p.longjumpTrials?.[1] ?? "", p.longjumpTrials?.[2] ?? ""];
  }
  if (!Array.isArray(p.benchAttempts) || p.benchAttempts.length < 2) {
    p.benchAttempts = [
      { kg: p.benchAttempts?.[0]?.kg ?? "", reps: p.benchAttempts?.[0]?.reps ?? "" },
      { kg: p.benchAttempts?.[1]?.kg ?? "", reps: p.benchAttempts?.[1]?.reps ?? "" }
    ];
  }
  if (p.run2400Str && (p.run2400Sec === null || p.run2400Sec === undefined)) {
    p.run2400Sec = parseMmSsToSeconds(p.run2400Str);
  } else if (p.run2400Sec && !p.run2400Str) {
    p.run2400Str = formatSecondsToMmSs(p.run2400Sec);
  }

  const evalRes = evaluatePolitiSession(session, sex, labSettings);
  session.computed = {
    overallStatus: evalRes.overallStatus,
    overallPassed: evalRes.overallPassed,
    gradeSum: evalRes.gradeSum,
    gradeAvg: evalRes.gradeAvg,
    agilityBest: evalRes.agility.bestSec,
    agilityGrade: evalRes.agility.grade,
    longjumpRaw: evalRes.longjump.bestRawCm,
    longjumpRounded: evalRes.longjump.roundedCm,
    longjumpGrade: evalRes.longjump.grade,
    pullupsReps: evalRes.pullups.reps,
    pullupsGrade: evalRes.pullups.grade,
    benchBestKg: evalRes.bench.bestAttempt?.kg ?? null,
    benchBestReps: evalRes.bench.bestAttempt?.reps ?? null,
    benchGrade: evalRes.bench.grade,
    run2400Sec: evalRes.run2400.seconds,
    run2400Grade: evalRes.run2400.grade
  };
  return session;
}

export function createNewTestSession(athlete, labSettings, overrides = {}) {
  const existing = athlete?.tests || [];
  const nextNum = existing.length + 1;
  const todayIso = new Date().toISOString().slice(0, 10);
  const session = {
    id: uid("ptst"),
    updatedAt: Date.now(),
    name: overrides.name || `Test #${nextNum}`,
    roundLabel: overrides.roundLabel || "",
    date: overrides.date || todayIso,
    invalidTest: false,
    comment: overrides.comment || "",
    equipment: {
      tester: overrides.tester ?? labSettings?.lastTester ?? ""
    },
    politi: {
      ...createEmptyPolitiData(),
      ...(overrides.politi || {})
    }
  };
  return recomputeTestSessionMetrics(session, athlete?.profile?.sex || "Mand", labSettings);
}

// ==================== DEMO / EKSEMPEL-DELTAGERE ====================
export function buildSeedAthletes(labSettings = DEFAULT_LAB_SETTINGS) {
  const now = Date.now();
  const kasper = {
    id: "seed_politi_kasper",
    updatedAt: now - 1000,
    profile: {
      name: "Kasper Møller (Eksempel)",
      sex: "Mand",
      dob: "2003-04-12",
      email: "",
      category: "Eksempel",
      groupTag: "Politi/Forår 26",
      tags: ["Politi/Forår 26"],
      consentAccepted: true,
      consentAcceptedAt: now - 86400000 * 60,
      archived: false
    },
    tests: [
      {
        id: "seed_k_t1",
        updatedAt: now - 86400000 * 45,
        name: "Test #1 — Feb '26",
        roundLabel: "Test #1 — Feb '26",
        date: "2026-02-10",
        invalidTest: false,
        equipment: { tester: "" },
        comment: "God styrke og hurtighed, men mangler 15 sek. på 2400 m løb for at bestå samlet.",
        politi: {
          warmupStatus: "passed",
          agilityTrials: [16.92, 16.54],
          longjumpTrials: [214, 219, 217],
          pullupsReps: 7,
          benchAttempts: [{ kg: 70, reps: 8 }, { kg: 70, reps: 10 }],
          run2400Str: "12:15",
          run2400Sec: 735
        }
      },
      {
        id: "seed_k_t2",
        updatedAt: now - 86400000 * 5,
        name: "Generalprøve — Maj '26",
        roundLabel: "Generalprøve — Maj '26",
        date: "2026-05-12",
        invalidTest: false,
        equipment: { tester: "" },
        comment: "Kæmpe fremgang på 2400 m (-1 min 20 sek.) og 9 godkendte pullups. Klar til optagelsesprøven!",
        politi: {
          warmupStatus: "passed",
          agilityTrials: [16.12, 15.88],
          longjumpTrials: [228, 232, 231],
          pullupsReps: 9,
          benchAttempts: [{ kg: 70, reps: 11 }, { kg: 80, reps: 9 }],
          run2400Str: "10:55",
          run2400Sec: 655
        }
      }
    ]
  };

  const freja = {
    id: "seed_politi_freja",
    updatedAt: now - 2000,
    profile: {
      name: "Freja Lindholm (Eksempel)",
      sex: "Kvinde",
      dob: "2004-09-22",
      email: "",
      category: "Eksempel",
      groupTag: "Politi/Forår 26",
      tags: ["Politi/Forår 26"],
      consentAccepted: true,
      consentAcceptedAt: now - 86400000 * 60,
      archived: false
    },
    tests: [
      {
        id: "seed_f_t1",
        updatedAt: now - 86400000 * 45,
        name: "Test #1 — Feb '26",
        roundLabel: "Test #1 — Feb '26",
        date: "2026-02-10",
        invalidTest: false,
        equipment: { tester: "" },
        comment: "Stærkt løb og god koordination. Fokus på skrå kropshævninger (bodyrows) og eksplosivt længdespring.",
        politi: {
          warmupStatus: "passed",
          agilityTrials: [17.95, 17.64],
          longjumpTrials: [173, 178, 174],
          pullupsReps: 11,
          benchAttempts: [{ kg: 35, reps: 10 }, { kg: 40, reps: 8 }],
          run2400Str: "11:48",
          run2400Sec: 708
        }
      },
      {
        id: "seed_f_t2",
        updatedAt: now - 86400000 * 5,
        name: "Generalprøve — Maj '26",
        roundLabel: "Generalprøve — Maj '26",
        date: "2026-05-12",
        invalidTest: false,
        equipment: { tester: "" },
        comment: "Sikker beståelse med højt snit på tværs af alle delprøver.",
        politi: {
          warmupStatus: "passed",
          agilityTrials: [17.10, 16.95],
          longjumpTrials: [184, 189, 187],
          pullupsReps: 16,
          benchAttempts: [{ kg: 40, reps: 10 }, { kg: 45, reps: 9 }],
          run2400Str: "11:18",
          run2400Sec: 678
        }
      }
    ]
  };

  for (const ath of [kasper, freja]) {
    ath.tests = ath.tests.map((t) => recomputeTestSessionMetrics(t, ath.profile.sex, labSettings));
  }
  return [kasper, freja];
}

export function ensureLabSettings(state) {
  state.appId = APP_ID;
  state.schemaVersion = SCHEMA_VERSION;
  if (!state.labSettings) {
    state.labSettings = JSON.parse(JSON.stringify(DEFAULT_LAB_SETTINGS));
  } else {
    state.labSettings = {
      ...DEFAULT_LAB_SETTINGS,
      ...state.labSettings,
      politiConfig: getEffectivePolitiConfig(state.labSettings),
      branding: { ...DEFAULT_LAB_SETTINGS.branding, ...(state.labSettings.branding || {}) },
      teams: Array.isArray(state.labSettings.teams) ? state.labSettings.teams : JSON.parse(JSON.stringify(DEFAULT_LAB_SETTINGS.teams)),
      knownTeamCategories: Array.isArray(state.labSettings.knownTeamCategories) && state.labSettings.knownTeamCategories.length
        ? Array.from(new Set([...DEFAULT_TEAM_CATEGORIES, ...state.labSettings.knownTeamCategories]))
        : [...DEFAULT_TEAM_CATEGORIES],
      dismissedMergePairs: Array.isArray(state.labSettings.dismissedMergePairs) ? state.labSettings.dismissedMergePairs : [],
      doNotMergeIds: Array.isArray(state.labSettings.doNotMergeIds) ? state.labSettings.doNotMergeIds : []
    };
  }
  if (!state.trash) state.trash = { athletes: [], tests: [], rounds: [] };
  if (!Array.isArray(state.trash.athletes)) state.trash.athletes = [];
  if (!Array.isArray(state.trash.tests)) state.trash.tests = [];
  if (!Array.isArray(state.trash.rounds)) state.trash.rounds = [];
  if (!state.deletedIds) state.deletedIds = { athletes: [], tests: [], teams: [], plannedRounds: [] };

  const activeTesters = new Set(
    [...(state.labSettings.knownTesters || []), state.labSettings.lastTester || ""]
      .map((s) => String(s || "").trim()).filter(Boolean)
  );
  const activeGroups = new Set();

  for (const tm of state.labSettings.teams || []) {
    const cleanName = String(tm.name || tm.tag || "").trim();
    if (cleanName) { tm.name = cleanName; tm.tag = cleanName; activeGroups.add(cleanName); }
    if (!tm.sex || !["Mand", "Kvinde", "Begge"].includes(tm.sex)) tm.sex = "Begge";
    if (!Array.isArray(tm.plannedRounds)) tm.plannedRounds = [];
  }

  for (const ath of state.athletes || []) {
    if (!ath.profile) ath.profile = { name: "Deltager", sex: "Mand", dob: "", email: "", category: "", groupTag: "" };
    ath.profile.sex = normalizeSexValue(ath.profile.sex);
    const tags = parseAthleteTags(ath.profile);
    ath.profile.tags = tags;
    ath.profile.groupTag = tags.join(", ");
    tags.forEach((tg) => activeGroups.add(tg));
    for (const t of ath.tests || []) {
      if (!t.equipment) t.equipment = { tester: "" };
      if (t.equipment.tester?.trim()) activeTesters.add(t.equipment.tester.trim());
      recomputeTestSessionMetrics(t, ath.profile.sex, state.labSettings);
    }
  }

  state.labSettings.knownTesters = Array.from(activeTesters);
  state.labSettings.knownGroups = Array.from(activeGroups);
  return state;
}

// ==================== PER-ATHLETE INDEXEDDB + BROADCASTCHANNEL (100% ISOLATED) ====================
const IDB_DB_NAME = "politi_test_lab_idb";
const IDB_DB_VERSION = 1;
const IDB_ATHLETES_STORE = "athletes_store";
const IDB_META_STORE = "meta_store";
const IDB_META_KEY = "workspace_meta";
const TAB_SYNC_CHANNEL_NAME = "politi_test_lab_tab_sync_v1";

export const CURRENT_TAB_INSTANCE_ID = `ptab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
let _tabBroadcastChannel = null;
const _sameOriginSyncListeners = [];
let _idbDbPromise = null;
let _knownSavedAthleteIds = new Set();

function getTabBroadcastChannel() {
  if (_tabBroadcastChannel) return _tabBroadcastChannel;
  if (typeof window === "undefined" || typeof window.BroadcastChannel !== "function") return null;
  try {
    _tabBroadcastChannel = new window.BroadcastChannel(TAB_SYNC_CHANNEL_NAME);
    _tabBroadcastChannel.onmessage = (ev) => {
      const msg = ev?.data;
      if (!msg || msg.senderTabId === CURRENT_TAB_INSTANCE_ID) return;
      for (const fn of _sameOriginSyncListeners) { try { fn(msg); } catch {} }
    };
  } catch { _tabBroadcastChannel = null; }
  return _tabBroadcastChannel;
}

export function onSameOriginTabSync(listenerFn) {
  _sameOriginSyncListeners.push(listenerFn);
  getTabBroadcastChannel();
}

function broadcastTabMutation(writeOpts = {}, stateObj = null) {
  const ch = getTabBroadcastChannel();
  if (!ch) return;
  try {
    const dirtyIds = Array.isArray(writeOpts.dirtyAthletes) ? writeOpts.dirtyAthletes.map((a) => String(a?.id || "")).filter(Boolean) : null;
    const deletedIds = Array.isArray(writeOpts.deletedAthleteIds) ? writeOpts.deletedAthleteIds.map(String).filter(Boolean) : [];
    ch.postMessage({
      senderTabId: CURRENT_TAB_INSTANCE_ID,
      at: Date.now(),
      fullRewrite: Boolean(writeOpts.fullRewrite || dirtyIds === null),
      metaOnly: Boolean(writeOpts.metaOnly),
      dirtyAthleteIds: dirtyIds || [],
      deletedAthleteIds: deletedIds,
      activeAthleteId: stateObj?.activeAthleteId || null,
      activeTestId: stateObj?.activeTestId || null
    });
  } catch {}
}

function openIdbDatabase() {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  if (_idbDbPromise) return _idbDbPromise;
  _idbDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_ATHLETES_STORE)) db.createObjectStore(IDB_ATHLETES_STORE, { keyPath: "id" });
        if (!db.objectStoreNames.contains(IDB_META_STORE)) db.createObjectStore(IDB_META_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { _idbDbPromise = null; resolve(null); };
    } catch { _idbDbPromise = null; resolve(null); }
  });
  return _idbDbPromise;
}

function buildMetaRecordFromState(stateObj) {
  const athletes = Array.isArray(stateObj?.athletes) ? stateObj.athletes : [];
  return {
    appId: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    savedAt: Date.now(),
    activeAthleteId: stateObj.activeAthleteId || null,
    activeTestId: stateObj.activeTestId || null,
    labSettings: stateObj.labSettings || DEFAULT_LAB_SETTINGS,
    trash: stateObj.trash || { athletes: [], tests: [], rounds: [] },
    deletedIds: stateObj.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] },
    athleteOrder: athletes.map((a) => a?.id).filter(Boolean)
  };
}

export async function readStateFromIndexedDb() {
  const db = await openIdbDatabase();
  if (!db) return null;
  const res = await new Promise((resolve) => {
    try {
      const tx = db.transaction([IDB_META_STORE, IDB_ATHLETES_STORE], "readonly");
      let meta = null, athletes = [];
      tx.objectStore(IDB_META_STORE).get(IDB_META_KEY).onsuccess = (e) => { meta = e.target.result || null; };
      tx.objectStore(IDB_ATHLETES_STORE).getAll().onsuccess = (e) => { athletes = Array.isArray(e.target.result) ? e.target.result : []; };
      tx.oncomplete = () => resolve(meta || athletes.length ? { meta, athletes } : null);
      tx.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  if (!res) return null;
  const byId = new Map(res.athletes.filter((a) => a?.id).map((a) => [String(a.id), a]));
  const ordered = [];
  const seen = new Set();
  for (const id of res.meta?.athleteOrder || []) {
    const s = String(id);
    if (byId.has(s) && !seen.has(s)) { ordered.push(byId.get(s)); seen.add(s); }
  }
  for (const [s, a] of byId.entries()) if (!seen.has(s)) ordered.push(a);
  _knownSavedAthleteIds = new Set(ordered.map((a) => String(a.id)));
  return {
    appId: res.meta?.appId || APP_ID,
    schemaVersion: res.meta?.schemaVersion || SCHEMA_VERSION,
    activeAthleteId: res.meta?.activeAthleteId || ordered[0]?.id || null,
    activeTestId: res.meta?.activeTestId || ordered[0]?.tests?.[0]?.id || null,
    labSettings: res.meta?.labSettings || JSON.parse(JSON.stringify(DEFAULT_LAB_SETTINGS)),
    trash: res.meta?.trash || { athletes: [], tests: [], rounds: [] },
    deletedIds: res.meta?.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] },
    athletes: ordered
  };
}

export async function readTargetedSyncFromIndexedDb({ athleteIds = [], includeMeta = true } = {}) {
  const db = await openIdbDatabase();
  if (!db) return null;
  const cleanIds = Array.from(new Set((athleteIds || []).map(String).filter(Boolean)));
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([IDB_META_STORE, IDB_ATHLETES_STORE], "readonly");
      let meta = null;
      const athletes = [];
      if (includeMeta) tx.objectStore(IDB_META_STORE).get(IDB_META_KEY).onsuccess = (e) => { meta = e.target.result || null; };
      const aStore = tx.objectStore(IDB_ATHLETES_STORE);
      for (const idStr of cleanIds) {
        aStore.get(idStr).onsuccess = (e) => { if (e.target.result?.id) athletes.push(e.target.result); };
      }
      tx.oncomplete = () => resolve({ meta, athletes });
      tx.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function writeStateToIndexedDb(stateObj, { dirtyAthletes = null, deletedAthleteIds = null, metaOnly = false, fullRewrite = false } = {}) {
  if (!stateObj) return false;
  const db = await openIdbDatabase();
  if (!db) return false;
  const allAthletes = Array.isArray(stateObj.athletes) ? stateObj.athletes : [];
  const currentIds = new Set(allAthletes.map((a) => (a?.id ? String(a.id) : "")).filter(Boolean));
  const mustFullSync = fullRewrite || (_knownSavedAthleteIds.size === 0 && !metaOnly && !Array.isArray(dirtyAthletes));

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([IDB_META_STORE, IDB_ATHLETES_STORE], "readwrite");
      tx.objectStore(IDB_META_STORE).put(buildMetaRecordFromState(stateObj), IDB_META_KEY);
      const athStore = tx.objectStore(IDB_ATHLETES_STORE);
      if (mustFullSync) {
        athStore.getAllKeys().onsuccess = (e) => {
          for (const k of e.target.result || []) if (!currentIds.has(String(k))) athStore.delete(k);
          for (const ath of allAthletes) if (ath?.id) athStore.put(ath);
        };
      } else {
        for (const remId of deletedAthleteIds || []) if (remId && !currentIds.has(String(remId))) athStore.delete(String(remId));
        if (!metaOnly) {
          for (const ath of (Array.isArray(dirtyAthletes) ? dirtyAthletes : allAthletes)) {
            if (ath?.id && currentIds.has(String(ath.id))) athStore.put(ath);
          }
        }
      }
      tx.oncomplete = () => { _knownSavedAthleteIds = currentIds; resolve(true); };
      tx.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

export async function clearIndexedDbState() {
  const db = await openIdbDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([IDB_META_STORE, IDB_ATHLETES_STORE], "readwrite");
      tx.objectStore(IDB_META_STORE).clear();
      tx.objectStore(IDB_ATHLETES_STORE).clear();
      tx.oncomplete = () => { _knownSavedAthleteIds = new Set(); resolve(true); };
      tx.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

function buildCompactLocalStoragePointer(stateObj) {
  try {
    const slim = {
      appId: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      activeAthleteId: stateObj.activeAthleteId || null,
      activeTestId: stateObj.activeTestId || null,
      labSettings: stateObj.labSettings || DEFAULT_LAB_SETTINGS,
      _storedInIndexedDb: true,
      _senderTabId: CURRENT_TAB_INSTANCE_ID,
      _savedAt: Date.now(),
      athletes: []
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {}
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seedSettings = JSON.parse(JSON.stringify(DEFAULT_LAB_SETTINGS));
      const athletes = buildSeedAthletes(seedSettings);
      return ensureLabSettings({
        activeAthleteId: athletes[0]?.id || null,
        activeTestId: athletes[0]?.tests?.[athletes[0].tests.length - 1]?.id || null,
        labSettings: seedSettings,
        trash: { athletes: [], tests: [], rounds: [] },
        deletedIds: { athletes: [], tests: [], teams: [], plannedRounds: [] },
        _isUnsavedSeedFallback: true,
        athletes
      });
    }
    return ensureLabSettings(JSON.parse(raw));
  } catch {
    const athletes = buildSeedAthletes();
    return ensureLabSettings({
      activeAthleteId: athletes[0]?.id || null,
      activeTestId: athletes[0]?.tests?.[0]?.id || null,
      labSettings: JSON.parse(JSON.stringify(DEFAULT_LAB_SETTINGS)),
      trash: { athletes: [], tests: [], rounds: [] },
      deletedIds: { athletes: [], tests: [], teams: [], plannedRounds: [] },
      _isUnsavedSeedFallback: true,
      athletes
    });
  }
}

export async function hydrateStateFromIndexedDb(currentState) {
  const savedIdb = await readStateFromIndexedDb();
  if (!savedIdb) {
    if (currentState && !currentState._storedInIndexedDb) {
      delete currentState._isUnsavedSeedFallback;
      await writeStateToIndexedDb(currentState, { fullRewrite: true });
      buildCompactLocalStoragePointer(currentState);
    }
    return { state: currentState, hydratedFromIdb: false };
  }
  return { state: ensureLabSettings(savedIdb), hydratedFromIdb: true };
}

let _pendingSaveState = null;
let _pendingDirty = new Map();
let _pendingDeleted = new Set();
let _saveTimer = null;

export function flushSaveStateNow(explicitState = null, { fullRewrite = false } = {}) {
  const target = explicitState || _pendingSaveState;
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  _pendingSaveState = null;
  const dirtyAthletes = fullRewrite ? null : Array.from(_pendingDirty.values());
  const deletedAthleteIds = Array.from(_pendingDeleted);
  _pendingDirty.clear();
  _pendingDeleted.clear();
  if (!target) return Promise.resolve(false);
  return writeStateToIndexedDb(target, { dirtyAthletes, deletedAthleteIds, fullRewrite }).then((ok) => {
    if (ok) {
      buildCompactLocalStoragePointer(target);
      broadcastTabMutation({ dirtyAthletes, deletedAthleteIds, fullRewrite }, target);
    }
    return ok;
  });
}

export function saveState(state, { immediate = false, athlete = null, athletes = null, deletedAthleteIds = null, metaOnly = false, fullRewrite = false } = {}) {
  if (!state) return Promise.resolve(false);
  if (athlete?.id) _pendingDirty.set(String(athlete.id), athlete);
  if (Array.isArray(athletes)) athletes.forEach((a) => { if (a?.id) _pendingDirty.set(String(a.id), a); });
  if (Array.isArray(deletedAthleteIds)) deletedAthleteIds.forEach((id) => { _pendingDeleted.add(String(id)); _pendingDirty.delete(String(id)); });
  if (immediate || fullRewrite) return flushSaveStateNow(state, { fullRewrite });
  _pendingSaveState = state;
  if (_saveTimer) return Promise.resolve(true);
  _saveTimer = setTimeout(() => { void flushSaveStateNow(); }, 90);
  return Promise.resolve(true);
}

// ==================== TEAM HELPERS & PLANNED ROUNDS ====================
export function getEffectiveTeamSex(team) {
  const raw = String(team?.sex || "").trim();
  if (raw === "Mand" || raw === "Kvinde" || raw === "Begge") return raw;
  return "Begge";
}

export function inferTeamCategoryFromName(team) {
  const nm = String(team?.name || team?.tag || "").toLowerCase();
  if (/\bpoliti\b/.test(nm)) return "Politi";
  if (/\bvies\b|efterskole/.test(nm)) return "VIES";
  if (/\bvih\b|højskole/.test(nm)) return "VIH";
  if (/\bekstern\b/.test(nm)) return "Ekstern";
  return "";
}

export function getEffectiveTeamCategory(team) {
  if (!team) return "";
  if (typeof team.teamCategory === "string") return team.teamCategory.trim();
  return inferTeamCategoryFromName(team);
}

export function formatTeamCategoryBadge(catVal) {
  const c = String(catVal || "").trim();
  if (c === "Politi") return { label: "🛡️ Politi", short: "Politi", bg: "#e3ecf9", border: "#93c5fd", color: "#0f2b5c" };
  if (c === "VIH") return { label: "🏫 VIH", short: "VIH", bg: "#fff7ed", border: "#fed7aa", color: "#c2410c" };
  if (c === "VIES") return { label: "🏫 VIES", short: "VIES", bg: "#ecfdf5", border: "#a7f3d0", color: "#047857" };
  if (c === "Ekstern") return { label: "🌐 Ekstern", short: "Ekstern", bg: "#f1f5f9", border: "#cbd5e1", color: "#334155" };
  return c ? { label: `🏷️ ${c}`, short: c, bg: "#f8fafc", border: "#cbd5e1", color: "#334155" } : null;
}

export function teamCategoryToDefaultAthleteCategory(teamCat) {
  const c = String(teamCat || "").trim();
  if (c === "Politi") return "Politi-linje";
  if (c === "VIH") return "Højskoleelev";
  if (c === "VIES") return "Efterskoleelev";
  if (c === "Ekstern") return "Ekstern";
  return "Politi-linje";
}

export function upsertPlannedRoundOnTeam(team, roundSpec = {}, oldKeyLow = "") {
  if (!team) return null;
  if (!Array.isArray(team.plannedRounds)) team.plannedRounds = [];
  const lbl = String(roundSpec.roundLabel || roundSpec.name || "Test #1").trim() || "Test #1";
  const newKey = lbl.toLowerCase();
  const matchKey = String(oldKeyLow || newKey).trim().toLowerCase();
  let entry = team.plannedRounds.find((pr) => String(pr.roundLabel || pr.name || "").trim().toLowerCase() === matchKey)
    || team.plannedRounds.find((pr) => String(pr.roundLabel || pr.name || "").trim().toLowerCase() === newKey);
  if (!entry) {
    entry = {
      id: roundSpec.id || uid("pround"),
      roundLabel: lbl,
      name: roundSpec.name || lbl,
      date: roundSpec.date || new Date().toISOString().slice(0, 10),
      tester: roundSpec.tester || "",
      updatedAt: Date.now()
    };
    team.plannedRounds.push(entry);
  } else {
    entry.roundLabel = lbl;
    entry.name = roundSpec.name || lbl;
    if (roundSpec.date !== undefined) entry.date = roundSpec.date;
    if (roundSpec.tester !== undefined) entry.tester = roundSpec.tester;
    entry.updatedAt = Date.now();
  }
  team.plannedRounds.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  team.updatedAt = Date.now();
  return entry;
}

export function removePlannedRoundFromTeam(team, roundKeyLow) {
  if (!team || !Array.isArray(team.plannedRounds)) return null;
  const k = String(roundKeyLow || "").trim().toLowerCase();
  const idx = team.plannedRounds.findIndex((pr) => String(pr.roundLabel || pr.name || "").trim().toLowerCase() === k);
  if (idx === -1) return null;
  const [removed] = team.plannedRounds.splice(idx, 1);
  team.updatedAt = Date.now();
  return removed;
}

export function syncPlannedRoundsToAthlete(ath, team, labSettings = null) {
  if (!ath || !team || !Array.isArray(team.plannedRounds) || !team.plannedRounds.length) return false;
  ath.tests = Array.isArray(ath.tests) ? ath.tests : [];
  let added = false;
  for (const pr of team.plannedRounds) {
    const lbl = String(pr.roundLabel || pr.name || "").trim();
    if (!lbl) continue;
    const rKey = lbl.toLowerCase();
    if (!ath.tests.some((t) => String(t.roundLabel || t.name || "").trim().toLowerCase() === rKey)) {
      ath.tests.push(createNewTestSession(ath, labSettings, {
        name: pr.name || lbl,
        roundLabel: lbl,
        date: pr.date || new Date().toISOString().slice(0, 10),
        tester: pr.tester || ""
      }));
      added = true;
    }
  }
  if (added) {
    ath.tests.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
    ath.updatedAt = Date.now();
  }
  return added;
}

export function syncTeamPlannedRoundsForAllTags(ath, labSettings = null) {
  if (!ath || !labSettings?.teams?.length) return false;
  const aTagsLow = (ath.profile?.tags || []).map((t) => String(t || "").trim().toLowerCase());
  let changed = false;
  for (const tm of labSettings.teams) {
    const tgLow = String(tm.tag || tm.name || "").trim().toLowerCase();
    if (tgLow && aTagsLow.includes(tgLow)) {
      if (syncPlannedRoundsToAthlete(ath, tm, labSettings)) changed = true;
    }
  }
  return changed;
}

// ==================== REMOTE CLOUD MERGE ====================
export function mergeSingleRemoteAthleteIntoLocal(localAth, remoteAth, { deletedTestIdsSet = new Set(), isLocalDirty = false, labSettings = null } = {}) {
  if (!localAth || !remoteAth) return false;
  const remNewer = (Number(remoteAth.updatedAt) || 0) > (Number(localAth.updatedAt) || 0);
  let changed = false;
  if (remNewer && !isLocalDirty) {
    localAth.profile = { ...localAth.profile, ...(remoteAth.profile || {}) };
    changed = true;
  }
  localAth.tests = Array.isArray(localAth.tests) ? localAth.tests : [];
  if (deletedTestIdsSet.size > 0 && !isLocalDirty) {
    const beforeLen = localAth.tests.length;
    localAth.tests = localAth.tests.filter((t) => !deletedTestIdsSet.has(String(t?.id)));
    if (localAth.tests.length !== beforeLen) changed = true;
  }
  for (const remT of remoteAth.tests || []) {
    if (!remT || deletedTestIdsSet.has(String(remT.id))) continue;
    const idx = localAth.tests.findIndex((t) => t.id === remT.id);
    if (idx === -1) {
      localAth.tests.push(recomputeTestSessionMetrics(JSON.parse(JSON.stringify(remT)), localAth.profile.sex, labSettings));
      changed = true;
    } else if ((Number(remT.updatedAt) || 0) > (Number(localAth.tests[idx].updatedAt) || 0) && !isLocalDirty) {
      localAth.tests[idx] = recomputeTestSessionMetrics(JSON.parse(JSON.stringify(remT)), localAth.profile.sex, labSettings);
      changed = true;
    }
  }
  if (changed) {
    localAth.tests.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
    localAth.updatedAt = Math.max(Number(localAth.updatedAt) || 0, Number(remoteAth.updatedAt) || 0);
  }
  return changed;
}

export function mergeRemoteLabSettingsIntoLocal(localSettings, remoteSync, deletedTeamIdsSet = new Set()) {
  if (!localSettings || !remoteSync) return false;
  let changed = false;
  if (Array.isArray(remoteSync.teams)) {
    for (const rTm of remoteSync.teams) {
      if (!rTm?.name || (rTm.id && deletedTeamIdsSet.has(String(rTm.id)))) continue;
      const idx = (localSettings.teams || []).findIndex((t) => t.id === rTm.id);
      if (idx === -1) { localSettings.teams.push(JSON.parse(JSON.stringify(rTm))); changed = true; }
      else if ((Number(rTm.updatedAt) || 0) > (Number(localSettings.teams[idx].updatedAt) || 0)) {
        localSettings.teams[idx] = JSON.parse(JSON.stringify(rTm));
        changed = true;
      }
    }
  }
  if (remoteSync.politiConfig && typeof remoteSync.politiConfig === "object") {
    const remAt = Number(remoteSync.politiConfigUpdatedAt) || 0;
    const locAt = Number(localSettings.politiConfigUpdatedAt) || 0;
    if (remAt > locAt) {
      localSettings.politiConfig = {
        ...JSON.parse(JSON.stringify(DEFAULT_POLITI_CONFIG)),
        ...JSON.parse(JSON.stringify(remoteSync.politiConfig))
      };
      localSettings.politiConfigUpdatedAt = remAt;
      changed = true;
    }
  }
  if (Array.isArray(remoteSync.dismissedMergePairs)) {
    const set = new Set(localSettings.dismissedMergePairs || []);
    const before = set.size;
    remoteSync.dismissedMergePairs.forEach((k) => { if (k) set.add(String(k)); });
    if (set.size !== before) { localSettings.dismissedMergePairs = Array.from(set); changed = true; }
  }
  if (Array.isArray(remoteSync.doNotMergeIds)) {
    const set = new Set(localSettings.doNotMergeIds || []);
    const before = set.size;
    remoteSync.doNotMergeIds.forEach((k) => { if (k) set.add(String(k)); });
    if (set.size !== before) { localSettings.doNotMergeIds = Array.from(set); changed = true; }
  }
  if (Array.isArray(remoteSync.knownTesters)) {
    const set = new Set(localSettings.knownTesters || []);
    const before = set.size;
    remoteSync.knownTesters.forEach((k) => { if (k) set.add(String(k)); });
    if (set.size !== before) { localSettings.knownTesters = Array.from(set); changed = true; }
  }
  return changed;
}

// ==================== BACKUP ENVELOPE & VALIDATION ====================
export function summarizeBackupJson(obj) {
  const athletes = Array.isArray(obj?.athletes) ? obj.athletes : [];
  const teams = Array.isArray(obj?.labSettings?.teams) ? obj.labSettings.teams : [];
  const testsCount = athletes.reduce((acc, a) => acc + (a?.tests?.length || 0), 0);
  return {
    appId: obj?.appId || null,
    appName: obj?.appName || null,
    schemaVersion: obj?.schemaVersion ?? null,
    appVersion: obj?.appVersion || null,
    exportedAt: obj?.exportedAt || null,
    athletesCount: athletes.length,
    teamsCount: teams.length,
    testsCount
  };
}

export function stampBackupEnvelope(stateObj, appVersion = "v1") {
  const copy = { ...(stateObj || {}) };
  delete copy._storedInIndexedDb;
  delete copy._isUnsavedSeedFallback;
  return {
    appId: APP_ID,
    appName: APP_NAME,
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    ...copy
  };
}

export function validateIncomingBackupJson(incoming) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    return { ok: false, reason: "Filen er ikke et gyldigt JSON-backupobjekt." };
  }
  if (incoming.appId !== APP_ID) {
    return {
      ok: false,
      reason: `Forkert app! Denne JSON-fil har appId "${incoming.appId || "ukendt"}" — Politi Test Lab kræver appId "${APP_ID}" for aldrig at blande data med Kraft Test Lab.`
    };
  }
  if (!Array.isArray(incoming.athletes)) {
    return { ok: false, reason: "Backupfilen mangler deltagerlisten (athletes)." };
  }
  return { ok: true, schemaVersion: Number(incoming.schemaVersion || 1), summary: summarizeBackupJson(incoming) };
}
