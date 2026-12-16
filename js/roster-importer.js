// js/roster-importer.js — Deltager-navneliste import (CSV / Excel / kopiér-indsæt) & Dublet-fletning (Merge) til Politi Test Lab
import { recomputeTestSessionMetrics, normalizeSexValue, uid } from "./storage.js?v=12";

export function parseDelimitedCsvMatrix(rawText) {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const sampleLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 12);

  const countOutsideQuotes = (line, ch) => {
    let inQ = false, cnt = 0;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') inQ = !inQ;
      else if (!inQ && line[i] === ch) cnt++;
    }
    return cnt;
  };

  let cComma = 0, cSemi = 0, cTab = 0;
  for (const sl of sampleLines) {
    cComma += countOutsideQuotes(sl, ",");
    cSemi += countOutsideQuotes(sl, ";");
    cTab += countOutsideQuotes(sl, "\t");
  }
  const delim = cTab >= cComma && cTab >= cSemi && cTab > 0 ? "\t" : (cSemi > cComma ? ";" : ",");

  const rows = [];
  let curRow = [];
  let curCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { curCell += '"'; i++; }
        else inQuotes = false;
      } else curCell += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delim) { curRow.push(curCell.trim()); curCell = ""; }
      else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        curRow.push(curCell.trim());
        if (curRow.some((c) => c !== "")) rows.push(curRow);
        curRow = []; curCell = "";
      } else curCell += ch;
    }
  }
  curRow.push(curCell.trim());
  if (curRow.some((c) => c !== "")) rows.push(curRow);
  return rows;
}

export function extractRosterFromMatrix(matrix) {
  if (!Array.isArray(matrix) || !matrix.length) return [];
  const first = matrix[0].map((c) => String(c || "").toLowerCase().trim());
  const hasHeader = first.some((c) =>
    ["navn", "name", "fornavn", "firstname", "køn", "sex", "fødselsdato", "dob", "email", "hold", "tag"].some((k) => c.includes(k))
  );
  const startRow = hasHeader ? 1 : 0;

  let idxName = 0, idxFirst = -1, idxLast = -1, idxSex = -1, idxDob = -1, idxEmail = -1, idxCat = -1;
  if (hasHeader) {
    idxName = first.findIndex((c) => c === "navn" || c === "name" || c.includes("fulde navn"));
    idxFirst = first.findIndex((c) => c.includes("fornavn") || c === "first" || c === "firstname");
    idxLast = first.findIndex((c) => c.includes("efternavn") || c === "last" || c === "lastname");
    idxSex = first.findIndex((c) => c.includes("køn") || c.includes("sex") || c.includes("gender"));
    idxDob = first.findIndex((c) => c.includes("fødsel") || c.includes("dob") || c.includes("birth"));
    idxEmail = first.findIndex((c) => c.includes("mail"));
    idxCat = first.findIndex((c) => c.includes("kategori") || c.includes("category"));
    if (idxName === -1 && idxFirst === -1) idxName = 0;
  } else if (matrix[0].length >= 2) {
    idxName = 0; idxSex = 1; idxDob = matrix[0].length >= 3 ? 2 : -1;
  }

  const out = [];
  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || !row.length) continue;
    let name = "";
    if (idxName >= 0 && row[idxName]) name = String(row[idxName]).trim();
    else if (idxFirst >= 0) name = `${row[idxFirst] || ""} ${idxLast >= 0 ? row[idxLast] || "" : ""}`.trim();
    if (!name) continue;
    const rawSex = idxSex >= 0 ? String(row[idxSex] || "").trim() : "";
    const sex = rawSex ? normalizeSexValue(rawSex) : "";
    let dob = idxDob >= 0 ? String(row[idxDob] || "").trim() : "";
    const dm = dob.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (dm) dob = `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    const email = idxEmail >= 0 ? String(row[idxEmail] || "").trim() : "";
    const category = idxCat >= 0 ? String(row[idxCat] || "").trim() : "";
    out.push({ name, sex, dob, email, category });
  }
  return out;
}

export function normName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[._-]+/g, " ")
    .replace(/[^a-z0-9æøåäöüß\s]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function diceSimilarity(a, b) {
  const s1 = normName(a).replace(/\s+/g, "");
  const s2 = normName(b).replace(/\s+/g, "");
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const map = new Map();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    map.set(bg, (map.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const c = map.get(bg) || 0;
    if (c > 0) { map.set(bg, c - 1); hits++; }
  }
  return (2 * hits) / ((s1.length - 1) + (s2.length - 1));
}

export function makeCanonicalMergePairKey(idA, idB) {
  const a = String(idA || "").trim();
  const b = String(idB || "").trim();
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function normalizeIsoDob(rawDob) {
  const s = String(rawDob || "").trim();
  if (!s) return "";
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dm = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dm) return `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
  return "";
}

export function compareAthleteDobs(dobARaw, dobBRaw) {
  const dA = normalizeIsoDob(dobARaw);
  const dB = normalizeIsoDob(dobBRaw);
  if (!dA && !dB) return { status: "none", dA, dB };
  if (!dA || !dB) return { status: "one_missing", dA, dB };
  if (dA === dB) return { status: "exact_match", dA, dB };
  return { status: "different", dA, dB };
}

export function findTeamMergeSuggestions(athletes, options = {}) {
  const active = (athletes || []).filter((a) => !a.profile?.archived);
  if (active.length < 2) return [];
  const dismissedSet = new Set((options?.labSettings?.dismissedMergePairs || []).map(String));
  const lockedIdSet = new Set((options?.labSettings?.doNotMergeIds || []).map(String));
  const includeDismissed = Boolean(options?.includeDismissed);
  const out = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const pairKey = makeCanonicalMergePairKey(a.id, b.id);
      const isDismissedPair = dismissedSet.has(pairKey);
      const isLockedPerson = lockedIdSet.has(String(a.id)) || lockedIdSet.has(String(b.id));
      if (!includeDismissed && (isDismissedPair || isLockedPerson)) continue;

      const sim = diceSimilarity(a.profile?.name, b.profile?.name);
      const dobCmp = compareAthleteDobs(a.profile?.dob, b.profile?.dob);
      if (dobCmp.status === "different" && sim < 0.96) continue;
      let score = sim;
      let dobBadge = "";
      if (dobCmp.status === "exact_match" && sim >= 0.65) {
        score = Math.min(1.0, sim + 0.1);
        dobBadge = `🎂 Samme fødselsdato (${dobCmp.dA})`;
      } else if (dobCmp.status === "different") {
        dobBadge = `⚠️ Forskellig fødselsdato (${dobCmp.dA} ≠ ${dobCmp.dB})`;
      }
      if (score >= 0.78) {
        const keepAth = (a.tests?.length || 0) >= (b.tests?.length || 0) ? a : b;
        const mergeAth = keepAth === a ? b : a;
        out.push({
          pairKey,
          keepAth,
          mergeAth,
          score,
          reason: sim >= 0.99 ? "Eksakt navnelighed" : `Ligner ${Math.round(sim * 100)} %`,
          dobStatus: dobCmp.status,
          dobBadge,
          isDismissedPair,
          isLockedPerson
        });
      }
    }
  }
  out.sort((x, y) => y.score - x.score);
  return out;
}

export function mergeAthletesInState(state, keepId, mergeId) {
  if (!keepId || !mergeId || keepId === mergeId) return null;
  const keepAth = (state.athletes || []).find((a) => a.id === keepId);
  const mergeIdx = (state.athletes || []).findIndex((a) => a.id === mergeId);
  if (!keepAth || mergeIdx === -1) return null;
  const mergeAth = state.athletes[mergeIdx];

  state.trash = state.trash || { athletes: [], tests: [], rounds: [] };
  state.trash.athletes.unshift({
    trashId: uid("tr_merge"),
    deletedAt: Date.now(),
    athlete: JSON.parse(JSON.stringify(mergeAth))
  });
  state.deletedIds = state.deletedIds || { athletes: [], tests: [], teams: [], plannedRounds: [] };
  if (!state.deletedIds.athletes.includes(mergeId)) state.deletedIds.athletes.push(mergeId);

  if (!keepAth.profile.dob && mergeAth.profile?.dob) keepAth.profile.dob = mergeAth.profile.dob;
  if (!keepAth.profile.email && mergeAth.profile?.email) keepAth.profile.email = mergeAth.profile.email;
  if (!keepAth.profile.category && mergeAth.profile?.category) keepAth.profile.category = mergeAth.profile.category;
  if (!keepAth.profile.consentAccepted && mergeAth.profile?.consentAccepted) {
    keepAth.profile.consentAccepted = true;
    keepAth.profile.consentAcceptedAt = mergeAth.profile.consentAcceptedAt || Date.now();
  }

  const tagSet = new Set([...(keepAth.profile.tags || []), ...(mergeAth.profile?.tags || [])]);
  keepAth.profile.tags = Array.from(tagSet).filter(Boolean);
  keepAth.profile.groupTag = keepAth.profile.tags.join(", ");

  keepAth.tests = keepAth.tests || [];
  for (const srcTest of mergeAth.tests || []) {
    const srcLbl = (srcTest.roundLabel || srcTest.name || "").trim().toLowerCase();
    const matchTarget = keepAth.tests.find((kt) => {
      const ktLbl = (kt.roundLabel || kt.name || "").trim().toLowerCase();
      return (srcLbl && ktLbl && srcLbl === ktLbl) || (srcTest.date && kt.date && srcTest.date === kt.date);
    });
    if (!matchTarget) {
      keepAth.tests.push(JSON.parse(JSON.stringify(srcTest)));
    } else {
      matchTarget.politi = matchTarget.politi || {};
      const sp = srcTest.politi || {};
      if (!matchTarget.politi.warmupStatus && sp.warmupStatus) matchTarget.politi.warmupStatus = sp.warmupStatus;
      if ((!matchTarget.politi.agilityTrials || !matchTarget.politi.agilityTrials.some(Boolean)) && sp.agilityTrials?.some(Boolean)) matchTarget.politi.agilityTrials = [...sp.agilityTrials];
      if ((!matchTarget.politi.longjumpTrials || !matchTarget.politi.longjumpTrials.some(Boolean)) && sp.longjumpTrials?.some(Boolean)) matchTarget.politi.longjumpTrials = [...sp.longjumpTrials];
      if ((matchTarget.politi.pullupsReps === "" || matchTarget.politi.pullupsReps === undefined) && sp.pullupsReps !== "" && sp.pullupsReps !== undefined) matchTarget.politi.pullupsReps = sp.pullupsReps;
      if ((!matchTarget.politi.benchAttempts || !matchTarget.politi.benchAttempts.some((a) => a?.kg && a?.reps !== "")) && sp.benchAttempts?.some((a) => a?.kg && a?.reps !== "")) matchTarget.politi.benchAttempts = JSON.parse(JSON.stringify(sp.benchAttempts));
      if (!matchTarget.politi.run2400Str && sp.run2400Str) {
        matchTarget.politi.run2400Str = sp.run2400Str;
        matchTarget.politi.run2400Sec = sp.run2400Sec;
      }
      if (!matchTarget.comment && srcTest.comment) matchTarget.comment = srcTest.comment;
      matchTarget.updatedAt = Date.now();
      recomputeTestSessionMetrics(matchTarget, keepAth.profile.sex, state.labSettings);
    }
  }

  keepAth.tests.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  keepAth.updatedAt = Date.now();
  state.athletes.splice(mergeIdx, 1);
  if (state.activeAthleteId === mergeId) {
    state.activeAthleteId = keepAth.id;
    state.activeTestId = keepAth.tests[keepAth.tests.length - 1]?.id || null;
  }
  return keepAth;
}
