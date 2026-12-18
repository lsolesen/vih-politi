// js/roster-importer.js — Deltager-navneliste import (CSV / Excel / kopiér-indsæt) & Smart Dublet-fletning (Merge) til Politi Test Lab
import { recomputeTestSessionMetrics, normalizeSexValue, normalizeNestedTagPath, uid } from "./storage.js?v=15";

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

export function splitNameTokens(str) {
  return normName(str).split(" ").filter(Boolean);
}

export function hasRealSurname(str) {
  const tokens = splitNameTokens(str);
  if (tokens.length < 2) return false;
  // mindst ét ekstra navneled ud over fornavnet (initial som "T" tæller som delvist efternavn, >=2 tegn er fuldt efternavn)
  return tokens.slice(1).some((t) => t.length >= 2);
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

function getNormalizedTagsSet(ath) {
  const raw = Array.isArray(ath?.profile?.tags) && ath.profile.tags.length
    ? ath.profile.tags
    : String(ath?.profile?.groupTag || "").split(",");
  return new Set(raw.map((t) => normalizeNestedTagPath(t).toLowerCase()).filter(Boolean));
}

export function athletesShareAnyTeam(a, b) {
  const setA = getNormalizedTagsSet(a);
  const setB = getNormalizedTagsSet(b);
  if (!setA.size || !setB.size) return false;
  for (const tg of setA) {
    if (setB.has(tg)) return true;
  }
  return false;
}

export function findTeamMergeSuggestions(athletes, options = {}) {
  const active = (athletes || []).filter((a) => !a.profile?.archived);
  if (active.length < 2) return [];
  const dismissedSet = new Set((options?.labSettings?.dismissedMergePairs || []).map(String));
  const lockedIdSet = new Set((options?.labSettings?.doNotMergeIds || []).map(String));
  const includeDismissed = Boolean(options?.includeDismissed);
  const includeFirstNameCrossTeam = Boolean(options?.includeFirstNameCrossTeam);
  const out = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const pairKey = makeCanonicalMergePairKey(a.id, b.id);
      const isDismissedPair = dismissedSet.has(pairKey);
      const isLockedPerson = lockedIdSet.has(String(a.id)) || lockedIdSet.has(String(b.id));
      if (!includeDismissed && (isDismissedPair || isLockedPerson)) continue;

      const nameA = a.profile?.name || "";
      const nameB = b.profile?.name || "";
      const tokA = splitNameTokens(nameA);
      const tokB = splitNameTokens(nameB);
      if (!tokA.length || !tokB.length) continue;

      const bothHaveSurname = hasRealSurname(nameA) && hasRealSurname(nameB);
      const bothMultiToken = tokA.length >= 2 && tokB.length >= 2;
      const isFirstNameOnlyPair = !bothMultiToken;
      const sameTeam = athletesShareAnyTeam(a, b);
      const sameSex = normalizeSexValue(a.profile?.sex) === normalizeSexValue(b.profile?.sex);

      const emailA = String(a.profile?.email || "").trim().toLowerCase();
      const emailB = String(b.profile?.email || "").trim().toLowerCase();
      const sameEmail = Boolean(emailA && emailB && emailA === emailB);

      const sim = diceSimilarity(nameA, nameB);
      const dobCmp = compareAthleteDobs(a.profile?.dob, b.profile?.dob);
      if (dobCmp.status === "different" && sim < 0.98 && !sameTeam) continue;

      // Tjek fornavn + efternavn særskilt hvis begge har flere navneled
      const firstSim = diceSimilarity(tokA[0], tokB[0]);
      const lastSim = bothMultiToken ? diceSimilarity(tokA[tokA.length - 1], tokB[tokB.length - 1]) : 0;
      const isFullNameMatch = bothHaveSurname && firstSim >= 0.85 && lastSim >= 0.85;
      const isInitialMatch = bothMultiToken && !bothHaveSurname && firstSim >= 0.92 && tokA[tokA.length - 1][0] === tokB[tokB.length - 1][0];

      // Hvis en eller begge KUN har fornavn (f.eks. "Sofie" i F21 og "Sofie" i E26) og er på forskellige hold uden fødselsdato/email-match:
      // Nedprioritér kraftigt og vis KUN hvis brugeren slår "Kun fornavn på tværs af hold" til!
      const verifiedIdentity = dobCmp.status === "exact_match" || sameEmail;
      if (isFirstNameOnlyPair && !sameTeam && !verifiedIdentity) {
        if (sim < 0.94 || !sameSex) continue;
        if (!includeFirstNameCrossTeam) continue;
      }

      // Hvis begge har rigtigt efternavn, men efternavnene er helt forskellige (f.eks. "Laura Nielsen" vs "Laura Nørgaard"), afvis medmindre de deler fødselsdato/email
      if (bothHaveSurname && lastSim < 0.55 && !verifiedIdentity) {
        continue;
      }

      // Beregn prioriteret rangscore (tier + score):
      // Tier 1 (score 1.15 - 1.35): Samme hold (eller verificeret fødselsdato/email)
      // Tier 2 (score 0.95 - 1.12): Forskelligt hold, men fuldt fornavn + efternavn matcher
      // Tier 3 (score 0.45 - 0.65): Kun fornavn på tværs af forskellige hold (lav sandsynlighed)
      let priorityScore = sim;
      let matchCategory = "other"; // 'same_team' | 'full_name_cross_team' | 'firstname_cross_team'
      let reason = "";
      let badgeTone = "badge-warning";

      if (sameTeam) {
        matchCategory = "same_team";
        if (sim >= 0.76 || (firstSim >= 0.92 && isFirstNameOnlyPair)) {
          priorityScore = 1.20 + sim * 0.15 + (isFullNameMatch ? 0.05 : 0);
          reason = isFullNameMatch
            ? "Samme hold · Fuldt navn matcher"
            : (sim >= 0.99 ? "Samme hold · Samme navn" : `Samme hold · Ligner ${Math.round(sim * 100)} %`);
          badgeTone = "badge-success";
        } else {
          continue;
        }
      } else if (verifiedIdentity && sim >= 0.65) {
        matchCategory = "full_name_cross_team";
        priorityScore = 1.18 + sim * 0.12;
        reason = sameEmail ? "Samme e-mail på tværs af hold" : "Samme fødselsdato på tværs af hold";
        badgeTone = "badge-success";
      } else if (isFullNameMatch || isInitialMatch) {
        matchCategory = "full_name_cross_team";
        priorityScore = 0.92 + ((firstSim + lastSim) / 2) * 0.18;
        reason = sim >= 0.99
          ? "Fornavn + efternavn matcher (forskellige hold)"
          : `Fornavn + efternavn ligner ${Math.round(sim * 100)} % (forskellige hold)`;
        badgeTone = "badge-warning";
      } else if (isFirstNameOnlyPair && sim >= 0.94) {
        matchCategory = "firstname_cross_team";
        priorityScore = 0.45 + sim * 0.10;
        reason = "Kun samme fornavn (forskellige hold — ofte 2 personer)";
        badgeTone = "badge-neutral";
      } else {
        continue;
      }

      if (!sameSex) {
        priorityScore -= 0.25;
      }

      let dobBadge = "";
      if (dobCmp.status === "exact_match") {
        dobBadge = `🎂 Samme fødselsdato (${dobCmp.dA})`;
      } else if (dobCmp.status === "different") {
        dobBadge = `⚠️ Forskellig fødselsdato (${dobCmp.dA} ≠ ${dobCmp.dB})`;
        priorityScore -= 0.35;
      }

      const keepAth = (a.tests?.length || 0) >= (b.tests?.length || 0) ? a : b;
      const mergeAth = keepAth === a ? b : a;
      out.push({
        pairKey,
        keepAth,
        mergeAth,
        score: priorityScore,
        rawSim: sim,
        sameTeam,
        sameSex,
        isFullNameMatch,
        isFirstNameOnlyPair,
        matchCategory,
        badgeTone,
        reason,
        dobStatus: dobCmp.status,
        dobBadge,
        isDismissedPair,
        isLockedPerson
      });
    }
  }
  out.sort((x, y) => y.score - x.score || (x.keepAth.profile?.name || "").localeCompare(y.keepAth.profile?.name || "", "da"));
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

      // Bevar op til 2 bedste 8-tals-forsøg uden at tabe tider fra nogen af profilerne
      const agCombined = [...(matchTarget.politi.agilityTrials || []), ...(sp.agilityTrials || [])]
        .filter((v) => v !== "" && v !== null && v !== undefined);
      if (agCombined.length) {
        matchTarget.politi.agilityTrials = [agCombined[0] ?? "", agCombined[1] ?? ""];
      }

      // Bevar op til 3 bedste længdesprings-forsøg
      const ljCombined = [...(matchTarget.politi.longjumpTrials || []), ...(sp.longjumpTrials || [])]
        .filter((v) => v !== "" && v !== null && v !== undefined);
      if (ljCombined.length) {
        matchTarget.politi.longjumpTrials = [ljCombined[0] ?? "", ljCombined[1] ?? "", ljCombined[2] ?? ""];
      }

      if ((matchTarget.politi.pullupsReps === "" || matchTarget.politi.pullupsReps === undefined) && sp.pullupsReps !== "" && sp.pullupsReps !== undefined) {
        matchTarget.politi.pullupsReps = sp.pullupsReps;
      }

      // Bevar bænkpresforsøg uden at tabe ekstra forsøg
      const bnCombined = [...(matchTarget.politi.benchAttempts || []), ...(sp.benchAttempts || [])]
        .filter((a) => a && a.kg !== "" && a.kg !== null && a.reps !== "" && a.reps !== null);
      if (bnCombined.length) {
        matchTarget.politi.benchAttempts = [
          bnCombined[0] || { kg: "", reps: "" },
          bnCombined[1] || { kg: "", reps: "" }
        ];
      }

      if (!matchTarget.politi.run2400Str && sp.run2400Str) {
        matchTarget.politi.run2400Str = sp.run2400Str;
        matchTarget.politi.run2400Sec = sp.run2400Sec;
      }
      if (!matchTarget.comment && srcTest.comment) matchTarget.comment = srcTest.comment;
      else if (matchTarget.comment && srcTest.comment && !matchTarget.comment.includes(srcTest.comment)) {
        matchTarget.comment = `${matchTarget.comment} · ${srcTest.comment}`;
      }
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
