// js/views/lab-analytics-view.js — Politi Holdoverblik v11:
// - Visuel 6-prik delprøve-stribe (•••••• | ●) med hover-tooltips for øjeblikkeligt overblik
// - Individuel udvikling med disciplin-vælger (Samlet sum + hver enkelt delprøve)
// - Topscorere med både 🏆 Bedste resultater OG 🚀 Største forbedringer (samlet + pr. disciplin)
import {
  evaluatePolitiSession,
  formatGrade,
  gradeCssClass,
  formatSecondsToMmSs,
  normalizeSex,
  renderGradeWithRawHtml,
  formatCompactExerciseRaw
} from "../politi-grading.js?v=21";
import { parseAthleteTags, tagMatchesFilterOrScope } from "../storage.js?v=21";
import { renderTagPickerHtml, wireTagPicker } from "../tag-picker.js?v=21";

let activeSubTab = "progress"; // 'progress' | 'status' | 'topscorers'
let filterTag = "";
let filterSex = "";
let onlyCompleteTests = true;
let selectedRoundKey = "__latest__";

// Progress subtab state
let progressMode = "first_to_last"; // 'first_to_last' | 'specific_rounds'
let cmpRoundA = "";
let cmpRoundB = "";
let indivFocusDisc = "sum"; // 'sum' | 'agility' | 'longjump' | 'pullups' | 'bench' | 'run2400'

// Topscorers subtab state
let topBestPerPerson = true;
let topViewMode = "both"; // 'both' | 'records' | 'improvements'

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fmtNum(v, dec = 1) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "–";
  return Number(v).toFixed(dec).replace(".", ",");
}

function meanOf(arr) {
  const valid = arr.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function fmtSigned(v, dec = 1, unit = "") {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "–";
  const sign = v > 0 ? "+" : "";
  return `${sign}${Number(v).toFixed(dec).replace(".", ",")}${unit ? " " + unit : ""}`;
}

function fmtSignedSecToMinSec(diffSec) {
  if (diffSec === null || diffSec === undefined || !Number.isFinite(Number(diffSec))) return "–";
  const s = Math.round(Number(diffSec));
  const sign = s > 0 ? "+" : s < 0 ? "-" : "";
  const abs = Math.abs(s);
  if (abs >= 60) {
    return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
  }
  return `${sign}${abs} s`;
}

// Kompakt visuel 6-prik delprøve-stribe: •••••• | ●  (med hover-tooltip på hver prik)
function renderSixDotsHtml(ev, roundLabel = "") {
  if (!ev) return `<span class="help-text">–</span>`;

  const dots = [
    {
      short: "1. Opvarmning",
      state: ev.warmupStatus === "passed" ? "pass" : ev.warmupStatus === "failed" ? "fail" : "miss",
      tip: `1. Opvarmning: ${ev.warmupStatus === "passed" ? "Bestået" : ev.warmupStatus === "failed" ? "Ikke bestået" : "Ikke registreret"}`
    },
    {
      short: "2. 8-talsløb",
      state: ev.agility.grade === null ? "miss" : (ev.agility.passed ? "pass" : "fail"),
      tip: ev.agility.grade === null ? "2. 8-talsløb: Ikke gennemført" : `2. 8-talsløb: ${ev.agility.bestSec.toFixed(2).replace(".", ",")} s (kar. ${formatGrade(ev.agility.grade)})`
    },
    {
      short: "3. Længdespring",
      state: ev.longjump.grade === null ? "miss" : (ev.longjump.passed ? "pass" : "fail"),
      tip: ev.longjump.grade === null ? "3. Længdespring: Ikke gennemført" : `3. Længdespring: ${ev.longjump.bestRawCm} cm → ${ev.longjump.roundedCm} cm (kar. ${formatGrade(ev.longjump.grade)})`
    },
    {
      short: "4. Kropshævninger",
      state: ev.pullups.grade === null ? "miss" : (ev.pullups.passed ? "pass" : "fail"),
      tip: ev.pullups.grade === null ? "4. Kropshævninger: Ikke gennemført" : `4. Kropshævninger: ${ev.pullups.reps} reps (kar. ${formatGrade(ev.pullups.grade)})`
    },
    {
      short: "5. Bænkpres",
      state: ev.bench.grade === null ? "miss" : (ev.bench.passed ? "pass" : "fail"),
      tip: ev.bench.grade === null ? "5. Bænkpres: Ikke gennemført" : `5. Bænkpres: ${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps} (kar. ${formatGrade(ev.bench.grade)})`
    },
    {
      short: "6. 2400 m løb",
      state: ev.run2400.grade === null ? "miss" : (ev.run2400.passed ? "pass" : "fail"),
      tip: ev.run2400.grade === null ? "6. 2400 m løb: Ikke gennemført" : `6. 2400 m løb: ${ev.run2400.formatted} (kar. ${formatGrade(ev.run2400.grade)})`
    }
  ];

  const overallCls = ev.overallPassed ? "is-pass" : ev.isComplete ? "is-fail" : "is-inc";
  const overallIcon = ev.overallPassed ? "✓" : ev.isComplete ? "✕" : "!";
  const overallTip = ev.overallPassed
    ? `Samlet BESTÅET (sum ${ev.gradeSum})`
    : ev.isComplete
    ? `Samlet IKKE BESTÅET (${ev.failedParts.join(", ")})`
    : `Ufuldstændig (${ev.completedCount}/6 — mangler: ${ev.missingParts.join(", ")})`;

  return `
    <div class="politi-dots-cell">
      <strong class="mono politi-dots-sum">${ev.gradeSum !== null ? ev.gradeSum : "–"}</strong>
      <span class="politi-dots-strip" aria-label="${esc(overallTip)}">
        ${dots.map((d) => `<span class="pd-dot is-${d.state}" title="${esc(d.tip)}"></span>`).join("")}
        <span class="pd-sep" aria-hidden="true"></span>
        <span class="pd-overall ${overallCls}" title="${esc(overallTip)}">${overallIcon}</span>
      </span>
      ${roundLabel ? `<span class="help-text" style="font-size:11px;">${esc(roundLabel)}</span>` : ""}
    </div>
  `;
}

export function renderLabAnalyticsView({ container, state, onSelectAthleteTest, onClosePage }) {
  if (!container) return;

  const allTags = Array.from(new Set([
    ...(state.labSettings?.teams || []).map((t) => t.tag),
    ...(state.labSettings?.knownGroups || [])
  ])).filter(Boolean);

  const athletes = (state.athletes || []).filter((a) => {
    if (a.profile?.archived) return false;
    if (state.labSettings?.showExamples === false && a.profile?.category === "Eksempel") return false;
    if (filterTag && !parseAthleteTags(a.profile).some((t) => tagMatchesFilterOrScope(t, filterTag))) return false;
    if (filterSex && normalizeSex(a.profile?.sex) !== filterSex) return false;
    return true;
  });

  const roundLabels = new Map();
  for (const a of athletes) {
    for (const t of a.tests || []) {
      if (t.invalidTest) continue;
      const lbl = (t.roundLabel || t.name || "Test #1").trim();
      const k = lbl.toLowerCase();
      if (!roundLabels.has(k)) roundLabels.set(k, { key: k, label: lbl, date: t.date || "" });
    }
  }
  const rounds = Array.from(roundLabels.values()).sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  if (!cmpRoundA || !rounds.some((r) => r.key === cmpRoundA)) cmpRoundA = rounds[0]?.key || "";
  if (!cmpRoundB || !rounds.some((r) => r.key === cmpRoundB)) cmpRoundB = rounds.length >= 2 ? rounds[rounds.length - 1].key : (rounds[0]?.key || "");
  if (selectedRoundKey !== "__latest__" && !rounds.some((r) => r.key === selectedRoundKey)) {
    selectedRoundKey = "__latest__";
  }

  const getValidSortedTests = (ath) =>
    (ath.tests || []).filter((t) => !t.invalidTest).sort((x, y) => (x.date || "").localeCompare(y.date || ""));

  const evalTest = (ath, t) => (t ? { test: t, ev: evaluatePolitiSession(t, ath.profile.sex, state.labSettings) } : null);

  const getRoundEval = (ath, rKey, requireComplete = false) => {
    let valid = getValidSortedTests(ath).map((t) => evalTest(ath, t));
    if (requireComplete) valid = valid.filter((x) => x.ev.isComplete);
    if (!valid.length) return null;
    if (rKey === "__latest__") return valid[valid.length - 1];
    return valid.find((x) => (x.test.roundLabel || x.test.name || "").trim().toLowerCase() === rKey) || null;
  };

  // ==================== 1. PROGRESSION DATA ====================
  const allPairedForDisciplines = [];
  const overallPairedEntries = [];
  let excludedIncompletePairsCount = 0;

  for (const ath of athletes) {
    const allEval = getValidSortedTests(ath).map((t) => evalTest(ath, t));
    if (!allEval.length) continue;

    let dFirst = null, dLast = null;
    if (progressMode === "first_to_last") {
      if (allEval.length >= 2) { dFirst = allEval[0]; dLast = allEval[allEval.length - 1]; }
    } else {
      dFirst = allEval.find((x) => (x.test.roundLabel || x.test.name || "").trim().toLowerCase() === cmpRoundA) || null;
      dLast = cmpRoundB !== cmpRoundA
        ? (allEval.find((x) => (x.test.roundLabel || x.test.name || "").trim().toLowerCase() === cmpRoundB) || null)
        : null;
    }
    if (dFirst && dLast) {
      allPairedForDisciplines.push({ ath, firstObj: dFirst, lastObj: dLast });
    }

    let oFirst = dFirst;
    let oLast = dLast;
    if (onlyCompleteTests) {
      if (progressMode === "first_to_last") {
        const compOnly = allEval.filter((x) => x.ev.isComplete);
        if (compOnly.length >= 2) {
          oFirst = compOnly[0];
          oLast = compOnly[compOnly.length - 1];
        } else {
          if (dFirst && dLast) excludedIncompletePairsCount++;
          oFirst = compOnly[0] || null;
          oLast = null;
        }
      } else {
        const bothComplete = Boolean(dFirst?.ev.isComplete && dLast?.ev.isComplete);
        if (dFirst && dLast && !bothComplete) {
          excludedIncompletePairsCount++;
          oFirst = null;
          oLast = null;
        }
      }
    } else if (progressMode === "first_to_last" && allEval.length === 1) {
      oFirst = allEval[0];
      oLast = null;
    }

    if (oFirst || oLast) {
      const isPaired = Boolean(oFirst && oLast);
      const dSum = (isPaired && oFirst.ev.gradeSum !== null && oLast.ev.gradeSum !== null)
        ? oLast.ev.gradeSum - oFirst.ev.gradeSum
        : null;
      overallPairedEntries.push({ ath, firstObj: oFirst, lastObj: oLast, isPaired, dSum });
    }
  }

  const strictlyPaired = overallPairedEntries.filter((e) => e.isPaired);

  // Per-discipline progression
  const calcExerciseProg = (id, name, unit, dec, lowerIsBetter, getVal, getGrade) => {
    const pairs = [];
    for (const e of allPairedForDisciplines) {
      const v1 = getVal(e.firstObj.ev);
      const v2 = getVal(e.lastObj.ev);
      const g1 = getGrade(e.firstObj.ev);
      const g2 = getGrade(e.lastObj.ev);
      if (v1 !== null && v2 !== null) {
        const diff = v2 - v1;
        const improved = lowerIsBetter ? diff < 0 : diff > 0;
        pairs.push({ v1, v2, diff, improved, g1, g2, dG: (g1 !== null && g2 !== null) ? g2 - g1 : null });
      }
    }
    const n = pairs.length;
    return {
      id, name, unit, dec, lowerIsBetter, n,
      m1: meanOf(pairs.map((p) => p.v1)),
      m2: meanOf(pairs.map((p) => p.v2)),
      mDiff: meanOf(pairs.map((p) => p.diff)),
      mG1: meanOf(pairs.map((p) => p.g1)),
      mG2: meanOf(pairs.map((p) => p.g2)),
      mDG: meanOf(pairs.map((p) => p.dG)),
      impCnt: pairs.filter((p) => p.improved).length,
      pass1: pairs.filter((p) => p.g1 !== null && p.g1 >= 2).length,
      pass2: pairs.filter((p) => p.g2 !== null && p.g2 >= 2).length
    };
  };

  const disciplineProgs = [
    calcExerciseProg("agility", "2. 8-talsløb", "sek.", 2, true, (ev) => ev.agility.bestSec, (ev) => ev.agility.grade),
    calcExerciseProg("longjump", "3. Længdespring (rå)", "cm", 1, false, (ev) => ev.longjump.bestRawCm, (ev) => ev.longjump.grade),
    calcExerciseProg("pullups", "4. Kropshævninger", "reps", 1, false, (ev) => ev.pullups.reps, (ev) => ev.pullups.grade),
    calcExerciseProg("bench", "5. Bænkpres (karakter)", "kar.", 1, false, (ev) => ev.bench.grade, (ev) => ev.bench.grade),
    calcExerciseProg("run2400", "6. 2400 m løb", "sek.", 0, true, (ev) => ev.run2400.seconds, (ev) => ev.run2400.grade)
  ];

  const pairedSum1 = meanOf(strictlyPaired.map((e) => e.firstObj.ev.gradeSum));
  const pairedSum2 = meanOf(strictlyPaired.map((e) => e.lastObj.ev.gradeSum));
  const pairedDSum = meanOf(strictlyPaired.map((e) => e.dSum));
  const pairedPass1 = strictlyPaired.filter((e) => e.firstObj.ev.overallPassed).length;
  const pairedPass2 = strictlyPaired.filter((e) => e.lastObj.ev.overallPassed).length;
  const pairedPass1Pct = strictlyPaired.length ? Math.round((pairedPass1 / strictlyPaired.length) * 100) : 0;
  const pairedPass2Pct = strictlyPaired.length ? Math.round((pairedPass2 / strictlyPaired.length) * 100) : 0;

  // Hold-mod-hold tabel
  const teamBreakdownMap = new Map();
  for (const e of strictlyPaired) {
    const tg = parseAthleteTags(e.ath.profile)[0] || "Uden hold";
    if (!teamBreakdownMap.has(tg)) teamBreakdownMap.set(tg, []);
    teamBreakdownMap.get(tg).push(e);
  }
  const teamBreakdownRows = Array.from(teamBreakdownMap.entries()).map(([tag, list]) => ({
    tag,
    n: list.length,
    s1: meanOf(list.map((x) => x.firstObj.ev.gradeSum)),
    s2: meanOf(list.map((x) => x.lastObj.ev.gradeSum)),
    ds: meanOf(list.map((x) => x.dSum)),
    p1: Math.round((list.filter((x) => x.firstObj.ev.overallPassed).length / list.length) * 100),
    p2: Math.round((list.filter((x) => x.lastObj.ev.overallPassed).length / list.length) * 100)
  })).sort((a, b) => a.tag.localeCompare(b.tag, "da", { numeric: true }));

  // Build individual discipline rows when indivFocusDisc !== 'sum'
  const buildIndivDiscRows = (discId) => {
    const out = [];
    for (const e of allPairedForDisciplines) {
      const e1 = e.firstObj.ev, e2 = e.lastObj.ev;
      let v1 = null, v2 = null, g1 = null, g2 = null, disp1 = "–", disp2 = "–", diffTxt = "–", sortScore = -999999, isGood = null;
      if (discId === "agility") {
        v1 = e1.agility.bestSec; v2 = e2.agility.bestSec; g1 = e1.agility.grade; g2 = e2.agility.grade;
        if (v1 !== null) disp1 = `${v1.toFixed(2).replace(".", ",")} s`;
        if (v2 !== null) disp2 = `${v2.toFixed(2).replace(".", ",")} s`;
        if (v1 !== null && v2 !== null) {
          const d = +(v2 - v1).toFixed(2);
          diffTxt = fmtSigned(d, 2, "s");
          sortScore = -d; // mere negativ tid = bedre forbedring
          isGood = d < 0 ? true : d > 0 ? false : null;
        }
      } else if (discId === "longjump") {
        v1 = e1.longjump.bestRawCm; v2 = e2.longjump.bestRawCm; g1 = e1.longjump.grade; g2 = e2.longjump.grade;
        if (v1 !== null) disp1 = `${v1} cm`;
        if (v2 !== null) disp2 = `${v2} cm`;
        if (v1 !== null && v2 !== null) {
          const d = v2 - v1;
          diffTxt = fmtSigned(d, 0, "cm");
          sortScore = d;
          isGood = d > 0 ? true : d < 0 ? false : null;
        }
      } else if (discId === "pullups") {
        v1 = e1.pullups.reps; v2 = e2.pullups.reps; g1 = e1.pullups.grade; g2 = e2.pullups.grade;
        if (v1 !== null) disp1 = `${v1} reps`;
        if (v2 !== null) disp2 = `${v2} reps`;
        if (v1 !== null && v2 !== null) {
          const d = v2 - v1;
          diffTxt = fmtSigned(d, 0, "reps");
          sortScore = d;
          isGood = d > 0 ? true : d < 0 ? false : null;
        }
      } else if (discId === "bench") {
        g1 = e1.bench.grade; g2 = e2.bench.grade;
        if (e1.bench.bestAttempt) disp1 = `${e1.bench.bestAttempt.kg} kg × ${e1.bench.bestAttempt.reps}`;
        if (e2.bench.bestAttempt) disp2 = `${e2.bench.bestAttempt.kg} kg × ${e2.bench.bestAttempt.reps}`;
        if (g1 !== null && g2 !== null) {
          const d = g2 - g1;
          const dKg = (e2.bench.bestAttempt?.kg || 0) - (e1.bench.bestAttempt?.kg || 0);
          diffTxt = `${fmtSigned(d, 0, "kar.")}${dKg !== 0 ? ` (${fmtSigned(dKg, 0, "kg")})` : ""}`;
          sortScore = d * 100 + dKg;
          isGood = (d > 0 || (d === 0 && dKg > 0)) ? true : (d < 0 || (d === 0 && dKg < 0)) ? false : null;
        }
      } else if (discId === "run2400") {
        v1 = e1.run2400.seconds; v2 = e2.run2400.seconds; g1 = e1.run2400.grade; g2 = e2.run2400.grade;
        if (v1 !== null) disp1 = e1.run2400.formatted;
        if (v2 !== null) disp2 = e2.run2400.formatted;
        if (v1 !== null && v2 !== null) {
          const d = v2 - v1;
          diffTxt = fmtSignedSecToMinSec(d);
          sortScore = -d;
          isGood = d < 0 ? true : d > 0 ? false : null;
        }
      }
      if (disp1 !== "–" && disp2 !== "–") {
        out.push({ ath: e.ath, firstObj: e.firstObj, lastObj: e.lastObj, disp1, disp2, g1, g2, diffTxt, sortScore, isGood });
      }
    }
    return out.sort((a, b) => b.sortScore - a.sortScore);
  };

  // ==================== 2. STATUS TAB DATA ====================
  const allStatusRowsUnfiltered = athletes.map((a) => {
    const res = getRoundEval(a, selectedRoundKey, false);
    return res ? { ath: a, ...res } : null;
  }).filter(Boolean);

  const completeStatusRows = allStatusRowsUnfiltered.filter((r) => r.ev.isComplete);
  const incompleteStatusCount = allStatusRowsUnfiltered.length - completeStatusRows.length;
  const statusRows = onlyCompleteTests ? completeStatusRows : allStatusRowsUnfiltered;

  const stPassedCnt = statusRows.filter((r) => r.ev.overallPassed).length;
  const stPassPct = statusRows.length ? Math.round((stPassedCnt / statusRows.length) * 100) : 0;
  const stAvgSum = meanOf(statusRows.map((r) => r.ev.gradeSum));
  const stCompletionPct = allStatusRowsUnfiltered.length
    ? Math.round((completeStatusRows.length / allStatusRowsUnfiltered.length) * 100)
    : 0;

  const exStats = [
    { name: "1. Opvarmning", pass: allStatusRowsUnfiltered.filter((r) => r.ev.warmupStatus === "passed").length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.warmupStatus).length },
    { name: "2. 8-talsløb", pass: allStatusRowsUnfiltered.filter((r) => r.ev.agility.passed === true).length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.agility.grade !== null).length },
    { name: "3. Længdespring", pass: allStatusRowsUnfiltered.filter((r) => r.ev.longjump.passed === true).length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.longjump.grade !== null).length },
    { name: "4. Kropshævninger", pass: allStatusRowsUnfiltered.filter((r) => r.ev.pullups.passed === true).length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.pullups.grade !== null).length },
    { name: "5. Bænkpres", pass: allStatusRowsUnfiltered.filter((r) => r.ev.bench.passed === true).length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.bench.grade !== null).length },
    { name: "6. 2400 m løb", pass: allStatusRowsUnfiltered.filter((r) => r.ev.run2400.passed === true).length, tot: allStatusRowsUnfiltered.filter((r) => r.ev.run2400.grade !== null).length }
  ];

  // ==================== 3. TOPSCORERE TAB DATA (REKORDER + STØRSTE FORBEDRINGER PR. DISCIPLIN) ====================
  const buildRecordBoard = ({ title, unit, lowerIsBetter = false, sexFilter = null, requireComplete = false, getVal, formatVal }) => {
    const pool = [];
    const byAth = new Map();
    for (const ath of athletes) {
      if (sexFilter && normalizeSex(ath.profile.sex) !== sexFilter) continue;
      for (const t of getValidSortedTests(ath)) {
        const ev = evaluatePolitiSession(t, ath.profile.sex, state.labSettings);
        if (requireComplete && !ev.isComplete) continue;
        const v = getVal(ev);
        if (v === null || v === undefined || !Number.isFinite(Number(v))) continue;
        const item = { ath, test: t, ev, val: Number(v), disp: formatVal(ev, Number(v)) };
        if (topBestPerPerson) {
          const prev = byAth.get(ath.id);
          const better = !prev || (lowerIsBetter ? item.val < prev.val : item.val > prev.val);
          if (better) byAth.set(ath.id, item);
        } else {
          pool.push(item);
        }
      }
    }
    const rows = (topBestPerPerson ? Array.from(byAth.values()) : pool)
      .sort((a, b) => (lowerIsBetter ? a.val - b.val : b.val - a.val))
      .slice(0, 8);
    return { title, unit, rows };
  };

  const buildImprovementBoard = ({ title, unit, sexFilter = null, requireComplete = false, extractPair }) => {
    const rows = [];
    for (const ath of athletes) {
      if (sexFilter && normalizeSex(ath.profile.sex) !== sexFilter) continue;
      let valid = getValidSortedTests(ath).map((t) => evalTest(ath, t));
      if (requireComplete) valid = valid.filter((x) => x.ev.isComplete);
      if (valid.length < 2) continue;
      const e1 = valid[0].ev;
      const e2 = valid[valid.length - 1].ev;
      const res = extractPair(e1, e2);
      if (!res || res.score <= 0) continue;
      rows.push({
        ath,
        test: valid[valid.length - 1].test,
        score: res.score,
        disp: res.disp,
        sub: res.sub
      });
    }
    rows.sort((a, b) => b.score - a.score);
    return { title, unit, rows: rows.slice(0, 8) };
  };

  const recordBoards = activeSubTab === "topscorers" ? [
    buildRecordBoard({
      title: "🏆 Højeste Karaktersum",
      unit: onlyCompleteTests ? "6/6 fuldførte" : "point (maks. 60)",
      requireComplete: onlyCompleteTests,
      getVal: (ev) => ev.gradeSum,
      formatVal: (ev, v) => `${v} pt (${ev.overallPassed ? "🟢" : "🔴"})`
    }),
    buildRecordBoard({
      title: "⚡ Hurtigste 8-talsløb",
      unit: "sekunder",
      lowerIsBetter: true,
      getVal: (ev) => ev.agility.bestSec,
      formatVal: (ev, v) => `${v.toFixed(2).replace(".", ",")} s`
    }),
    buildRecordBoard({
      title: "🏃 Hurtigste 2400 m løb",
      unit: "min:sek",
      lowerIsBetter: true,
      getVal: (ev) => ev.run2400.seconds,
      formatVal: (ev) => ev.run2400.formatted
    }),
    buildRecordBoard({
      title: "🦘 Længste Længdespring",
      unit: "cm (rå)",
      getVal: (ev) => ev.longjump.bestRawCm,
      formatVal: (ev, v) => `${v} cm`
    }),
    buildRecordBoard({
      title: "💪 Flest Pullups (♂ Mænd)",
      unit: "reps",
      sexFilter: "Mand",
      getVal: (ev) => ev.pullups.reps,
      formatVal: (ev, v) => `${v} reps`
    }),
    buildRecordBoard({
      title: "💪 Flest Bodyrows (♀ Kvinder)",
      unit: "reps",
      sexFilter: "Kvinde",
      getVal: (ev) => ev.pullups.reps,
      formatVal: (ev, v) => `${v} reps`
    }),
    buildRecordBoard({
      title: "🏋️ Stærkeste Bænkpres",
      unit: "kg × reps",
      getVal: (ev) => ev.bench.bestAttempt ? (ev.bench.bestAttempt.kg * 100 + ev.bench.bestAttempt.reps) : null,
      formatVal: (ev) => `${ev.bench.bestAttempt.kg} kg × ${ev.bench.bestAttempt.reps} (${formatGrade(ev.bench.grade)})`
    })
  ].filter((lb) => lb.rows.length > 0) : [];

  const improvementBoards = activeSubTab === "topscorers" ? [
    buildImprovementBoard({
      title: "🚀 Største Samlede Forbedring",
      unit: onlyCompleteTests ? "6/6 fuldførte" : "karaktersum",
      requireComplete: onlyCompleteTests,
      extractPair: (e1, e2) => {
        if (e1.gradeSum === null || e2.gradeSum === null) return null;
        const d = e2.gradeSum - e1.gradeSum;
        return { score: d, disp: `+${d} pt`, sub: `${e1.gradeSum}→${e2.gradeSum}` };
      }
    }),
    buildImprovementBoard({
      title: "⚡ 8-talsløb — Største forbedring",
      unit: "sek. hurtigere",
      extractPair: (e1, e2) => {
        const v1 = e1.agility.bestSec, v2 = e2.agility.bestSec;
        if (v1 === null || v2 === null) return null;
        const gain = +(v1 - v2).toFixed(2);
        return { score: gain, disp: `-${gain.toFixed(2).replace(".", ",")} s`, sub: `${v1.toFixed(2).replace(".", ",")}→${v2.toFixed(2).replace(".", ",")}` };
      }
    }),
    buildImprovementBoard({
      title: "🏃 2400 m — Største forbedring",
      unit: "hurtigere tid",
      extractPair: (e1, e2) => {
        const v1 = e1.run2400.seconds, v2 = e2.run2400.seconds;
        if (v1 === null || v2 === null) return null;
        const gain = v1 - v2;
        return { score: gain, disp: fmtSignedSecToMinSec(-gain), sub: `${e1.run2400.formatted}→${e2.run2400.formatted}` };
      }
    }),
    buildImprovementBoard({
      title: "🦘 Længdespring — Største forbedring",
      unit: "+ cm (rå)",
      extractPair: (e1, e2) => {
        const v1 = e1.longjump.bestRawCm, v2 = e2.longjump.bestRawCm;
        if (v1 === null || v2 === null) return null;
        const gain = v2 - v1;
        return { score: gain, disp: `+${gain} cm`, sub: `${v1}→${v2}` };
      }
    }),
    buildImprovementBoard({
      title: "💪 Pullups (♂) — Største forbedring",
      unit: "+ reps",
      sexFilter: "Mand",
      extractPair: (e1, e2) => {
        const v1 = e1.pullups.reps, v2 = e2.pullups.reps;
        if (v1 === null || v2 === null) return null;
        const gain = v2 - v1;
        return { score: gain, disp: `+${gain} reps`, sub: `${v1}→${v2}` };
      }
    }),
    buildImprovementBoard({
      title: "💪 Bodyrows (♀) — Største forbedring",
      unit: "+ reps",
      sexFilter: "Kvinde",
      extractPair: (e1, e2) => {
        const v1 = e1.pullups.reps, v2 = e2.pullups.reps;
        if (v1 === null || v2 === null) return null;
        const gain = v2 - v1;
        return { score: gain, disp: `+${gain} reps`, sub: `${v1}→${v2}` };
      }
    }),
    buildImprovementBoard({
      title: "🏋️ Bænkpres — Største forbedring",
      unit: "+ karakter / kg",
      extractPair: (e1, e2) => {
        if (e1.bench.grade === null || e2.bench.grade === null || !e1.bench.bestAttempt || !e2.bench.bestAttempt) return null;
        const dG = e2.bench.grade - e1.bench.grade;
        const dKg = e2.bench.bestAttempt.kg - e1.bench.bestAttempt.kg;
        const score = dG * 100 + dKg;
        return {
          score,
          disp: dG > 0 ? `+${dG} kar.` : `+${dKg} kg`,
          sub: `${e1.bench.bestAttempt.kg}×${e1.bench.bestAttempt.reps}→${e2.bench.bestAttempt.kg}×${e2.bench.bestAttempt.reps}`
        };
      }
    })
  ].filter((lb) => lb.rows.length > 0) : [];

  const rerenderSelf = () => renderLabAnalyticsView({ container, state, onSelectAthleteTest, onClosePage });
  const hiddenCount = activeSubTab === "progress" ? excludedIncompletePairsCount : incompleteStatusCount;
  const indivDiscRows = (activeSubTab === "progress" && indivFocusDisc !== "sum") ? buildIndivDiscRows(indivFocusDisc) : [];

  container.innerHTML = `
    <div class="sticky-hub-deck">
      <div class="sub-nav-bar sub-nav-3col hub-prominent-nav" style="margin-top:0;margin-bottom:8px;">
        <button type="button" class="sub-nav-btn ${activeSubTab === "progress" ? "active" : ""}" data-lasub="progress">
          <span class="snav-ico">📈</span><span>1. Fremgang &amp; Sammenligning</span>
        </button>
        <button type="button" class="sub-nav-btn ${activeSubTab === "status" ? "active" : ""}" data-lasub="status">
          <span class="snav-ico">📊</span><span>2. Status &amp; Delprøver</span>
        </button>
        <button type="button" class="sub-nav-btn ${activeSubTab === "topscorers" ? "active" : ""}" data-lasub="topscorers">
          <span class="snav-ico">🏆</span><span>3. Topscorere &amp; Forbedringer</span>
        </button>
      </div>

      <div class="hub-filter-bar-card">
        <div class="hub-filter-row">
          <span class="hub-page-badge">📊 Filter</span>
          ${renderTagPickerHtml({ id: "laTagSel", value: filterTag, allLabel: "🏟️ Alle hold (samlet)" })}

          <select id="laSexSel" class="select-input hub-sel-xs">
            <option value="">Alle køn</option>
            <option value="Mand" ${filterSex === "Mand" ? "selected" : ""}>♂ Mænd</option>
            <option value="Kvinde" ${filterSex === "Kvinde" ? "selected" : ""}>♀ Kvinder</option>
          </select>

          <label class="hub-arch-chk" style="padding:4px 10px;border-radius:999px;border:1.5px solid ${onlyCompleteTests ? "#0f2b5c" : "#cbd5e1"};background:${onlyCompleteTests ? "#e3ecf9" : "#f8fafc"};color:#0b1c36;" title="Slå skadede / ufuldstændige prøver fra i den overordnede sum- og beståelsesstatistik">
            <input type="checkbox" id="laOnlyCompleteChk" ${onlyCompleteTests ? "checked" : ""} />
            <span>✓ Kun fuldførte (6/6)</span>
          </label>

          ${activeSubTab === "progress" ? `
            <div class="file-mode-switch">
              <button type="button" class="file-mode-btn ${progressMode === "first_to_last" ? "active" : ""}" id="laProgFirstLastBtn">🔄 1. test → Sidste</button>
              <button type="button" class="file-mode-btn ${progressMode === "specific_rounds" ? "active" : ""}" id="laProgSpecBtn" ${rounds.length < 2 ? "disabled" : ""}>📅 Specifikke runder</button>
            </div>
            ${progressMode === "specific_rounds" ? `
              <select id="laCmpASel" class="select-input hub-sel-sm">
                ${rounds.map((r) => `<option value="${esc(r.key)}" ${cmpRoundA === r.key ? "selected" : ""}>Fra: ${esc(r.label)}</option>`).join("")}
              </select>
              <span>→</span>
              <select id="laCmpBSel" class="select-input hub-sel-sm">
                ${rounds.map((r) => `<option value="${esc(r.key)}" ${cmpRoundB === r.key ? "selected" : ""}>Til: ${esc(r.label)}</option>`).join("")}
              </select>
            ` : ""}
          ` : activeSubTab === "status" ? `
            <select id="laRoundSel" class="select-input hub-sel-sm" style="min-width:175px;font-weight:700;">
              <option value="__latest__" ${selectedRoundKey === "__latest__" ? "selected" : ""}>📅 Seneste prøve pr. deltager</option>
              ${rounds.map((r) => `<option value="${esc(r.key)}" ${selectedRoundKey === r.key ? "selected" : ""}>${esc(r.label)}</option>`).join("")}
            </select>
          ` : `
            <div class="file-mode-switch">
              <button type="button" class="file-mode-btn ${topViewMode === "both" ? "active" : ""}" data-topmode="both">Alle</button>
              <button type="button" class="file-mode-btn ${topViewMode === "records" ? "active" : ""}" data-topmode="records">🏆 Bedste</button>
              <button type="button" class="file-mode-btn ${topViewMode === "improvements" ? "active" : ""}" data-topmode="improvements">🚀 Forbedringer</button>
            </div>
            <label class="hub-arch-chk">
              <input type="checkbox" id="laTopBestChk" ${topBestPerPerson ? "checked" : ""} />
              <span>Kun bedste pr. person</span>
            </label>
          `}

          <div class="hub-filter-right">
            ${onlyCompleteTests && hiddenCount > 0 && activeSubTab !== "topscorers" ? `
              <span class="badge badge-warning" title="Prøver hvor én eller flere delprøver mangler (fx pga. skade) er udeladt af samlet gns. og beståelsesprocent">
                🩹 ${hiddenCount} ufuldstændige frafiltreret
              </span>
            ` : ""}
            <button type="button" id="laCloseBtn" class="btn btn-ghost btn-xs hub-close-x">✕</button>
          </div>
        </div>
      </div>
    </div>

    ${activeSubTab === "progress" ? `
      <!-- ==================== FANE 1: FREMGANG & SAMMENLIGNING ==================== -->
      <div class="ana-kpi-grid mt-8 mb-12">
        <div class="ana-kpi-tile is-pos">
          <span class="ana-kpi-lbl">Beståelsesprocent (Før → Efter)</span>
          <span class="ana-kpi-val">${pairedPass1Pct}% → ${pairedPass2Pct}%</span>
          <span class="ana-kpi-sub">${pairedPass1} → ${pairedPass2} bestod (${strictlyPaired.length} ${onlyCompleteTests ? "fuldførte par" : "par"})</span>
        </div>
        <div class="ana-kpi-tile is-info">
          <span class="ana-kpi-lbl">Gns. Karaktersum (Før → Efter)</span>
          <span class="ana-kpi-val">${fmtNum(pairedSum1, 1)} → ${fmtNum(pairedSum2, 1)}</span>
          <span class="ana-kpi-sub">Samlet løft: <strong style="color:${(pairedDSum || 0) >= 0 ? "#15803d" : "#b91c1c"};">${fmtSigned(pairedDSum, 1, "point")}</strong></span>
        </div>
        <div class="ana-kpi-tile is-gold">
          <span class="ana-kpi-lbl">Forbedrede deltagere</span>
          <span class="ana-kpi-val">${strictlyPaired.filter((e) => (e.dSum || 0) > 0).length} / ${strictlyPaired.length}</span>
          <span class="ana-kpi-sub">${strictlyPaired.length ? `${Math.round((strictlyPaired.filter((e) => (e.dSum || 0) > 0).length / strictlyPaired.length) * 100)} % løftede deres karaktersum` : "Ingen parrede prøver"}</span>
        </div>
      </div>

      <!-- DELPRØVENIVEAU -->
      <div class="card mb-12">
        <div class="card-header">
          <div>
            <h2>🎯 Fremgang på delprøveniveau (${esc(filterTag || "Alle hold samlet")})</h2>
            <p class="card-sub">Hver delprøve tæller alle deltagere med måling i begge runder. Klik på en delprøve for at se individuel forbedring nedenfor.</p>
          </div>
        </div>
        <div class="card-body table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Delprøve</th><th>Antal (n)</th><th>Første test (Gns.)</th><th>Sidste test (Gns.)</th><th>Ændring (Rå)</th><th>Karakter (Før → Efter)</th><th>Bestået (Før → Efter)</th><th>Forbedrede sig</th>
              </tr>
            </thead>
            <tbody>
              ${disciplineProgs.map((d) => {
                const isGood = d.mDiff !== null ? (d.lowerIsBetter ? d.mDiff < 0 : d.mDiff > 0) : null;
                const col = isGood === true ? "#15803d" : isGood === false ? "#b91c1c" : "#475569";
                const fmtRaw = (val) => d.id === "run2400" ? formatSecondsToMmSs(val) : `${fmtNum(val, d.dec)} ${d.unit}`;
                const diffTxt = d.mDiff === null ? "–" : d.id === "run2400" ? fmtSignedSecToMinSec(d.mDiff) : fmtSigned(d.mDiff, d.dec, d.unit);
                const p1Pct = d.n ? Math.round((d.pass1 / d.n) * 100) : 0;
                const p2Pct = d.n ? Math.round((d.pass2 / d.n) * 100) : 0;
                return `
                  <tr class="${indivFocusDisc === d.id ? "active-user" : ""}">
                    <td><button type="button" class="user-name-link la-indiv-disc-pick" data-disc="${d.id}">${esc(d.name)}</button></td>
                    <td class="mono">${d.n}</td>
                    <td class="mono">${d.m1 !== null ? fmtRaw(d.m1) : "–"}</td>
                    <td class="mono"><strong>${d.m2 !== null ? fmtRaw(d.m2) : "–"}</strong></td>
                    <td class="mono" style="font-weight:900;color:${col};">${diffTxt}</td>
                    <td class="mono">${fmtNum(d.mG1, 1)} → <strong>${fmtNum(d.mG2, 1)}</strong> <span style="color:${(d.mDG || 0) >= 0 ? "#15803d" : "#b91c1c"};">(${fmtSigned(d.mDG, 1)})</span></td>
                    <td class="mono">${p1Pct}% → <strong>${p2Pct}%</strong></td>
                    <td class="mono">${d.n ? `${d.impCnt}/${d.n} (${Math.round((d.impCnt / d.n) * 100)}%)` : "–"}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>

      ${teamBreakdownRows.length >= 2 ? `
        <div class="card mb-12">
          <div class="card-header">
            <div>
              <h2>🏟️ Sammenligning på tværs af hold (${onlyCompleteTests ? "kun fuldførte 6/6 prøver" : "alle prøver"})</h2>
              <p class="card-sub">Klik på et hold for at filtrere oversigten ned til det pågældende hold.</p>
            </div>
          </div>
          <div class="card-body table-responsive">
            <table class="data-table">
              <thead>
                <tr><th>Hold</th><th>Deltagere (n)</th><th>Bestået (1. → Sidste)</th><th>Gns. Sum (1. → Sidste)</th><th>Gns. Fremgang</th></tr>
              </thead>
              <tbody>
                ${teamBreakdownRows.map((tb) => `
                  <tr>
                    <td><button type="button" class="user-name-link la-pick-team-btn" data-tag="${esc(tb.tag)}">🏟️ ${esc(tb.tag)}</button></td>
                    <td class="mono">${tb.n}</td>
                    <td class="mono">${tb.p1}% → <strong>${tb.p2}%</strong></td>
                    <td class="mono">${fmtNum(tb.s1, 1)} → <strong>${fmtNum(tb.s2, 1)}</strong></td>
                    <td class="mono" style="font-weight:900;color:${(tb.ds || 0) >= 0 ? "#15803d" : "#b91c1c"};">${fmtSigned(tb.ds, 1, "point")}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      ` : ""}

      <!-- INDIVIDUEL UDVIKLING MED •••••• | ● VISUELLE DELPRØVER & DISCIPLIN-VÆLGER -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2>👤 Individuel udvikling (${indivFocusDisc === "sum" ? `${strictlyPaired.length} parrede` : `${indivDiscRows.length} målt i valgt delprøve`})</h2>
            <p class="card-sub">
              ${indivFocusDisc === "sum"
                ? `Prikrækkefølge: <strong>Opv · 8-tal · Længde · Kropsh. · Bænk · 2400m</strong> | <strong>Samlet</strong> (<span class="pd-dot is-pass" style="display:inline-block;vertical-align:middle;"></span> Bestået · <span class="pd-dot is-fail" style="display:inline-block;vertical-align:middle;"></span> Dumpet · <span class="pd-dot is-miss" style="display:inline-block;vertical-align:middle;"></span> Mangler — hold musen over for detaljer)`
                : "Rangeret efter størst forbedring i den valgte delprøve."}
            </p>
          </div>
          <div class="filter-chip-bar">
            ${[
              { id: "sum", lbl: "Samlet sum" },
              { id: "agility", lbl: "8-tal" },
              { id: "longjump", lbl: "Længde" },
              { id: "pullups", lbl: "Kropsh." },
              { id: "bench", lbl: "Bænkpres" },
              { id: "run2400", lbl: "2400 m" }
            ].map((opt) => `
              <button type="button" class="filter-chip ${indivFocusDisc === opt.id ? "active" : ""} la-indiv-disc-pick" data-disc="${opt.id}">${opt.lbl}</button>
            `).join("")}
          </div>
        </div>
        <div class="card-body table-responsive">
          ${indivFocusDisc === "sum" ? `
            <table class="data-table">
              <thead>
                <tr><th>Deltager</th><th>Hold</th><th>Første prøve (Sum · 6 delprøver | Samlet)</th><th>Sidste prøve (Sum · 6 delprøver | Samlet)</th><th>Udvikling</th></tr>
              </thead>
              <tbody>
                ${overallPairedEntries.sort((a, b) => (b.dSum ?? -999) - (a.dSum ?? -999)).map(({ ath, firstObj, lastObj, dSum }) => `
                  <tr>
                    <td><button type="button" class="user-name-link" data-jump-a="${esc(ath.id)}" data-jump-t="${esc(lastObj?.test?.id || firstObj?.test?.id || "")}">${esc(ath.profile.name)}</button> <span class="help-text">(${ath.profile.sex === "Kvinde" ? "K" : "M"})</span></td>
                    <td class="help-text">${esc(ath.profile.groupTag || "–")}</td>
                    <td>${firstObj ? renderSixDotsHtml(firstObj.ev, firstObj.test.roundLabel || firstObj.test.date) : "–"}</td>
                    <td>${lastObj ? renderSixDotsHtml(lastObj.ev, lastObj.test.roundLabel || lastObj.test.date) : `<span class="help-text">Kun 1 ${onlyCompleteTests ? "fuldført " : ""}prøve</span>`}</td>
                    <td class="mono" style="font-weight:900;color:${dSum > 0 ? "#15803d" : dSum < 0 ? "#b91c1c" : "#475569"};">${dSum !== null ? `${dSum > 0 ? "+" : ""}${dSum} point` : "–"}</td>
                  </tr>
                `).join("") || `<tr><td colspan="5" class="help-text">Ingen prøver matcher filteret.</td></tr>`}
              </tbody>
            </table>
          ` : `
            <table class="data-table">
              <thead>
                <tr><th>Deltager</th><th>Hold</th><th>Første prøve</th><th>Sidste prøve</th><th>Forbedring</th></tr>
              </thead>
              <tbody>
                ${indivDiscRows.map((r) => `
                  <tr>
                    <td><button type="button" class="user-name-link" data-jump-a="${esc(r.ath.id)}" data-jump-t="${esc(r.lastObj.test.id)}">${esc(r.ath.profile.name)}</button> <span class="help-text">(${r.ath.profile.sex === "Kvinde" ? "K" : "M"})</span></td>
                    <td class="help-text">${esc(r.ath.profile.groupTag || "–")}</td>
                    <td class="mono">${esc(r.disp1)} <span class="politi-grade-badge ${gradeCssClass(r.g1)}" style="height:22px;font-size:11.5px;min-width:28px;">${formatGrade(r.g1)}</span></td>
                    <td class="mono"><strong>${esc(r.disp2)}</strong> <span class="politi-grade-badge ${gradeCssClass(r.g2)}" style="height:22px;font-size:11.5px;min-width:28px;">${formatGrade(r.g2)}</span></td>
                    <td class="mono" style="font-weight:900;color:${r.isGood === true ? "#15803d" : r.isGood === false ? "#b91c1c" : "#475569"};">${esc(r.diffTxt)}</td>
                  </tr>
                `).join("") || `<tr><td colspan="5" class="help-text">Ingen deltagere har måling i begge runder for denne delprøve.</td></tr>`}
              </tbody>
            </table>
          `}
        </div>
      </div>

    ` : activeSubTab === "status" ? `
      <!-- ==================== FANE 2: STATUS & DELPRØVER ==================== -->
      <div class="ana-kpi-grid mt-8 mb-12">
        <div class="ana-kpi-tile is-pos">
          <span class="ana-kpi-lbl">Beståelsesprocent (${onlyCompleteTests ? "fuldførte 6/6" : "alle"})</span>
          <span class="ana-kpi-val">${stPassPct} %</span>
          <span class="ana-kpi-sub">${stPassedCnt} af ${statusRows.length} bestod samlet</span>
        </div>
        <div class="ana-kpi-tile is-info">
          <span class="ana-kpi-lbl">Gns. Karaktersum</span>
          <span class="ana-kpi-val">${fmtNum(stAvgSum, 1)}</span>
          <span class="ana-kpi-sub">Krav: min. ${state.labSettings?.politiConfig?.minPassingSum ?? 18}</span>
        </div>
        <div class="ana-kpi-tile is-gold">
          <span class="ana-kpi-lbl">Fuldførelsesgrad (alle 6/6)</span>
          <span class="ana-kpi-val">${stCompletionPct} %</span>
          <span class="ana-kpi-sub">${completeStatusRows.length} af ${allStatusRowsUnfiltered.length} fuldførte alle delprøver</span>
        </div>
      </div>

      <div class="card mb-12">
        <div class="card-header"><h2>🎯 Beståelsesprocent pr. delprøve</h2></div>
        <div class="card-body">
          <div class="grid-3col" style="gap:10px;">
            ${exStats.map((s) => {
              const pct = s.tot ? Math.round((s.pass / s.tot) * 100) : 0;
              const col = pct >= 80 ? "#16a34a" : pct >= 55 ? "#d97706" : "#dc2626";
              return `
                <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:8px 11px;">
                  <div class="flex-between mb-4">
                    <strong style="font-size:12.5px;">${esc(s.name)}</strong>
                    <span class="mono" style="font-weight:900;color:${col};">${s.tot ? `${pct}%` : "–"} (${s.pass}/${s.tot})</span>
                  </div>
                  <div class="util-gauge-track"><div class="util-gauge-fill" style="width:${pct}%;background:${col};"></div></div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2>📋 Samlet Karakteroversigt (${statusRows.length} deltagere${onlyCompleteTests && incompleteStatusCount > 0 ? ` · ${incompleteStatusCount} ufuldstændige skjult` : ""})</h2></div>
        <div class="card-body table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Deltager</th><th>Hold</th><th>Prøve</th><th>Overblik (6 | Samlet)</th><th>Opv.</th><th>8-tal</th><th>Længde</th><th>Kropsh.</th><th>Bænkpres</th><th>2400m</th>
              </tr>
            </thead>
            <tbody>
              ${statusRows.map(({ ath, test, ev }) => `
                <tr>
                  <td><button type="button" class="user-name-link" data-jump-a="${esc(ath.id)}" data-jump-t="${esc(test.id)}">${esc(ath.profile.name)}</button> <span class="help-text">(${ath.profile.sex === "Kvinde" ? "K" : "M"})</span></td>
                  <td>${esc(ath.profile.groupTag || "–")}</td>
                  <td class="help-text">${esc(test.roundLabel || test.name)}</td>
                  <td>${renderSixDotsHtml(ev)}</td>
                  <td>${ev.warmupStatus === "passed" ? "🟢" : ev.warmupStatus === "failed" ? "🔴" : "–"}</td>
                  <td>${(() => { const r = formatCompactExerciseRaw(ev, "agility"); return renderGradeWithRawHtml(ev.agility.grade, r.raw, r.tip); })()}</td>
                  <td>${(() => { const r = formatCompactExerciseRaw(ev, "longjump"); return renderGradeWithRawHtml(ev.longjump.grade, r.raw, r.tip); })()}</td>
                  <td>${(() => { const r = formatCompactExerciseRaw(ev, "pullups"); return renderGradeWithRawHtml(ev.pullups.grade, r.raw, r.tip); })()}</td>
                  <td>${(() => { const r = formatCompactExerciseRaw(ev, "bench"); return renderGradeWithRawHtml(ev.bench.grade, r.raw, r.tip); })()}</td>
                  <td>${(() => { const r = formatCompactExerciseRaw(ev, "run2400"); return renderGradeWithRawHtml(ev.run2400.grade, r.raw, r.tip); })()}</td>
                </tr>
              `).join("") || `<tr><td colspan="10" class="help-text">Ingen gennemførte prøver matcher filteret.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

    ` : `
      <!-- ==================== FANE 3: TOPSCORERE & STØRSTE FORBEDRINGER ==================== -->
      ${topViewMode !== "improvements" ? `
        <h3 class="mt-8 mb-8" style="font-size:14.5px;color:#0b1c36;">🏆 Bedste resultater (Rekorder)</h3>
        <div class="toplist-grid mb-16">
          ${recordBoards.map((lb) => `
            <div class="toplist-card">
              <div class="toplist-header">
                <span class="toplist-title">${esc(lb.title)}</span>
                <span class="toplist-unit">${esc(lb.unit)}</span>
              </div>
              <div class="toplist-rows">
                ${lb.rows.map((item, idx) => `
                  <div class="toplist-row" data-jump-a="${esc(item.ath.id)}" data-jump-t="${esc(item.test.id)}">
                    <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                      <span class="toplist-rank ${idx === 0 ? "r1" : idx === 1 ? "r2" : idx === 2 ? "r3" : ""}">${idx + 1}</span>
                      <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        <span class="toplist-name">${esc(item.ath.profile.name)}</span>
                        <span class="help-text" style="font-size:10.5px;"> (${esc(item.ath.profile.groupTag || "")})</span>
                      </div>
                    </div>
                    <span class="toplist-val">${esc(item.disp)}</span>
                  </div>
                `).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${topViewMode !== "records" ? `
        <h3 class="mt-8 mb-8" style="font-size:14.5px;color:#15803d;">🚀 Største forbedringer (1. test → Sidste test — samlet &amp; pr. disciplin)</h3>
        <div class="toplist-grid mb-12">
          ${improvementBoards.map((lb) => `
            <div class="toplist-card" style="border-top:3px solid #16a34a;">
              <div class="toplist-header">
                <span class="toplist-title" style="color:#15803d;">${esc(lb.title)}</span>
                <span class="toplist-unit">${esc(lb.unit)}</span>
              </div>
              <div class="toplist-rows">
                ${lb.rows.map((item, idx) => `
                  <div class="toplist-row" data-jump-a="${esc(item.ath.id)}" data-jump-t="${esc(item.test.id)}">
                    <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                      <span class="toplist-rank ${idx === 0 ? "r1" : idx === 1 ? "r2" : idx === 2 ? "r3" : ""}">${idx + 1}</span>
                      <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        <span class="toplist-name">${esc(item.ath.profile.name)}</span>
                        <span class="help-text" style="font-size:10.5px;"> (${esc(item.ath.profile.groupTag || "")})</span>
                      </div>
                    </div>
                    <div class="toplist-val-stack">
                      <span class="toplist-val" style="color:#15803d;">${esc(item.disp)}</span>
                      <span class="toplist-subval">${esc(item.sub)}</span>
                    </div>
                  </div>
                `).join("")}
              </div>
            </div>
          `).join("") || `<p class="help-text">Ingen parrede forbedringer fundet i dette filter endnu.</p>`}
        </div>
      ` : ""}
    `}
  `;

  // ==================== EVENT WIRING ====================
  container.querySelectorAll("[data-lasub]").forEach((b) => { b.onclick = () => { activeSubTab = b.dataset.lasub; rerenderSelf(); }; });
  wireTagPicker({ container, id: "laTagSel", tags: allTags, value: filterTag, allLabel: "🏟️ Alle hold (samlet)", onChange: (v) => { filterTag = v; rerenderSelf(); } });
  container.querySelector("#laSexSel").onchange = (e) => { filterSex = e.target.value; rerenderSelf(); };
  container.querySelector("#laOnlyCompleteChk").onchange = (e) => { onlyCompleteTests = e.target.checked; rerenderSelf(); };
  container.querySelector("#laCloseBtn").onclick = () => onClosePage && onClosePage();

  const flBtn = container.querySelector("#laProgFirstLastBtn"); if (flBtn) flBtn.onclick = () => { progressMode = "first_to_last"; rerenderSelf(); };
  const spBtn = container.querySelector("#laProgSpecBtn"); if (spBtn) spBtn.onclick = () => { progressMode = "specific_rounds"; rerenderSelf(); };
  const aSel = container.querySelector("#laCmpASel"); if (aSel) aSel.onchange = (e) => { cmpRoundA = e.target.value; rerenderSelf(); };
  const bSel = container.querySelector("#laCmpBSel"); if (bSel) bSel.onchange = (e) => { cmpRoundB = e.target.value; rerenderSelf(); };
  const rSel = container.querySelector("#laRoundSel"); if (rSel) rSel.onchange = (e) => { selectedRoundKey = e.target.value; rerenderSelf(); };
  const tbChk = container.querySelector("#laTopBestChk"); if (tbChk) tbChk.onchange = (e) => { topBestPerPerson = e.target.checked; rerenderSelf(); };

  container.querySelectorAll("[data-topmode]").forEach((b) => { b.onclick = () => { topViewMode = b.dataset.topmode; rerenderSelf(); }; });
  container.querySelectorAll(".la-indiv-disc-pick").forEach((b) => { b.onclick = () => { indivFocusDisc = b.dataset.disc; rerenderSelf(); }; });
  container.querySelectorAll(".la-pick-team-btn").forEach((b) => { b.onclick = () => { filterTag = b.dataset.tag; rerenderSelf(); }; });
  container.querySelectorAll("[data-jump-a]").forEach((b) => { b.onclick = () => onSelectAthleteTest && onSelectAthleteTest(b.dataset.jumpA, b.dataset.jumpT); });
}
