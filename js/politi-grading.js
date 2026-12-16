// js/politi-grading.js — Dedikeret karaktermotor, kravtabeller & træningsfeedback til Politiets Fysiske Optagelsesprøve
// Alle grænser er struktureret rent her og kan overskrives fra labSettings.politiConfig.

export const GRADES_ASC = [-3, 0, 2, 4, 7, 10, 12];

export function formatGrade(g) {
  if (g === null || g === undefined || !Number.isFinite(Number(g))) return "–";
  const n = Number(g);
  if (n === 2) return "02";
  if (n === 0) return "00";
  if (n === -3) return "-3";
  return String(n);
}

export function gradeCssClass(g) {
  if (g === null || g === undefined) return "g-none";
  const n = Number(g);
  if (n >= 12) return "g-12";
  if (n >= 10) return "g-10";
  if (n >= 7) return "g-7";
  if (n >= 4) return "g-4";
  if (n >= 2) return "g-02";
  if (n === 0) return "g-00";
  return "g--3";
}

export function normalizeSex(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (["kvinde", "k", "female", "f", "w", "pige", "dame"].includes(s)) return "Kvinde";
  return "Mand";
}

// ==================== STANDARD KRAVTABELLER (POLITIETS FYSISKE OPTAGELSESPRØVE) ====================
export const DEFAULT_POLITI_CONFIG = {
  minPassingSum: 18,             // Samlet karaktersum >= 18 (gennemsnit >= 3,6) + min 02 i alle 5 + opvarmning bestået
  minGradePerExercise: 2,        // Mindst 02 i hver delprøve
  agilityRoundingMode: "round1", // 'round1' (17,54 -> 17,5) | 'strict' (<= 17,50)
  // 2. Hurtighedstest (8-talsløb) — maks. tid i sekunder for karakteren (lavere er bedre)
  agility: {
    Mand:   { 12: 15.0, 10: 15.6, 7: 16.2, 4: 16.8, 2: 17.5 },
    Kvinde: { 12: 16.4, 10: 17.1, 7: 17.7, 4: 18.3, 2: 18.7 }
  },
  // 3. Længdespring — min. cm (efter automatisk nedrunding til nærmeste 5 cm)
  longjump: {
    Mand:   { 12: 255, 10: 240, 7: 230, 4: 220, 2: 210 },
    Kvinde: { 12: 205, 10: 190, 7: 180, 4: 170, 2: 160 }
  },
  // 4. Kropshævninger — min. godkendte gentagelser
  pullups: {
    Mand:   { 12: 12, 10: 10, 7: 8, 4: 6, 2: 4 },
    Kvinde: { 12: 20, 10: 15, 7: 10, 4: 8, 2: 5 }
  },
  // 5. Bænkpres — 2D-matrix: faste vægttrin (kg) × reps (8-9 reps vs 10-12 reps)
  bench: {
    Mand: {
      weights: [50, 60, 70, 80, 90],
      // { kg: { reps8_9: grade, reps10_12: grade } }
      matrix: {
        50: { r8: 0,  r10: 2  },
        60: { r8: 2,  r10: 4  },
        70: { r8: 4,  r10: 7  },
        80: { r8: 7,  r10: 10 },
        90: { r8: 10, r10: 12 }
      }
    },
    Kvinde: {
      weights: [30, 35, 40, 45, 50],
      matrix: {
        30: { r8: 0,  r10: 2  },
        35: { r8: 2,  r10: 4  },
        40: { r8: 4,  r10: 7  },
        45: { r8: 7,  r10: 10 },
        50: { r8: 10, r10: 12 }
      }
    }
  },
  // 6. 2400 meter løb — maks. tid i sekunder (lavere er bedre)
  run2400: {
    Mand:   { 12: 9 * 60 + 0,  10: 9 * 60 + 40,  7: 10 * 60 + 20, 4: 11 * 60 + 0,  2: 12 * 60 + 0  },
    Kvinde: { 12: 10 * 60 + 30, 10: 11 * 60 + 30, 7: 12 * 60 + 0,  4: 12 * 60 + 40, 2: 13 * 60 + 30 }
  },
  // Redigerbare YouTube-links pr. øvelse (udfyldes frit i Indstillinger eller direkte her)
  youtubeUrls: {
    warmup: "",
    agility: "",
    longjump: "",
    pullups_m: "",
    pullups_k: "",
    bench: "",
    run2400: ""
  }
};

export const POLITI_EXERCISES = [
  {
    id: "warmup",
    num: 1,
    name: "Opvarmning / Koordinationstest",
    shortName: "Opvarmning",
    isGatekeeper: true,
    trialsHint: "Ca. 15 min · Bestået / Ikke bestået",
    description: "Fælles opvarmning og koordinationstest (ca. 15 min). Vurderes samlet som Bestået eller Ikke bestået. Skal være bestået for at bestå optagelsesprøven."
  },
  {
    id: "agility",
    num: 2,
    name: "Hurtighedstest (8-talsløb)",
    shortName: "8-talsløb",
    unit: "sek.",
    trialsHint: "Maks. 2 forsøg · laveste tid tæller",
    description: "Udgangsstilling bag startlinjen med hænder, knæ og underbøjede tæer i gulvet (lår og arme lodret). Kegler med 13,40 m afstand. Løb 2¼ gang i 8-tal uden at røre keglerne."
  },
  {
    id: "longjump",
    num: 3,
    name: "Længdespring (stående)",
    shortName: "Længdespring",
    unit: "cm",
    trialsHint: "Maks. 2–3 forsøg · rundes ned til nærmeste 5 cm",
    description: "Stå med begge fødder bag 0-cm markeringen og spring fremad med samlet afsæt. Land stående på fødderne. Korteste afstand fra 0-cm til hælene måles og rundes ned til nærmeste 5 cm."
  },
  {
    id: "pullups",
    num: 4,
    name: "Kropshævninger",
    shortName: "Kropshævninger",
    unit: "reps",
    trialsHint: "1 forsøg · maks. antal godkendte gentagelser",
    descriptionMand: "Pullups i frithængende bom med overhåndsgreb. Start fra strakte arme uden gulvkontakt, træk hagen over bommens overkant og kontrolleret ned igen.",
    descriptionKvinde: "Bodyrows i 90 cm bom med overhåndsgreb og hælene på 40 cm plint. Gennemstrakt krop fra strakte arme til brystberøring af bommens underkant og tilbage."
  },
  {
    id: "bench",
    num: 5,
    name: "Bænkpres",
    shortName: "Bænkpres",
    unit: "kg × reps",
    trialsHint: "Op til 2 forsøg · frit vægtskift · bedste karakter tæller (maks. 12 reps)",
    description: "Læg dig på ryggen med vægtstangen i strakte arme. Sænk stangen til berøring af brystet og pres tilbage til strakte arme. Skulderparti og sæde skal have kontakt med bænken under hele løftet."
  },
  {
    id: "run2400",
    num: 6,
    name: "2400 meter løb",
    shortName: "2400 m løb",
    unit: "mm:ss",
    trialsHint: "1 løb · hurtigste tid i min:sek",
    description: "Afsluttende løbetest på 2400 meter. Gennemfør distancen så hurtigt som muligt (6 omgange på 400 m udendørs bane eller 12 omgange på 200 m indendørs bane)."
  }
];

export function getEffectivePolitiConfig(labSettings = null) {
  const custom = labSettings?.politiConfig || {};
  return {
    ...DEFAULT_POLITI_CONFIG,
    ...custom,
    agility: { ...DEFAULT_POLITI_CONFIG.agility, ...(custom.agility || {}) },
    longjump: { ...DEFAULT_POLITI_CONFIG.longjump, ...(custom.longjump || {}) },
    pullups: { ...DEFAULT_POLITI_CONFIG.pullups, ...(custom.pullups || {}) },
    bench: { ...DEFAULT_POLITI_CONFIG.bench, ...(custom.bench || {}) },
    run2400: { ...DEFAULT_POLITI_CONFIG.run2400, ...(custom.run2400 || {}) },
    youtubeUrls: { ...DEFAULT_POLITI_CONFIG.youtubeUrls, ...(custom.youtubeUrls || {}) }
  };
}

// ==================== TIDSPARSER & FORMATERING (mm:ss) ====================
export function parseMmSsToSeconds(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const s = String(raw).trim();
  if (!s) return null;

  // Format mm:ss or mm.ss (e.g. "10:15" or "10.15")
  const m = s.match(/^(\d{1,2})\s*[:.,]\s*(\d{1,2})$/);
  if (m) {
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    if (secs >= 0 && secs < 60 && mins >= 0) return mins * 60 + secs;
  }

  // Compact 3-4 digits like "940" -> 9:40, "1015" -> 10:15
  const c = s.match(/^(\d{3,4})$/);
  if (c) {
    const digits = c[1];
    const mins = parseInt(digits.slice(0, -2), 10);
    const secs = parseInt(digits.slice(-2), 10);
    if (secs >= 0 && secs < 60 && mins >= 4 && mins <= 30) {
      return mins * 60 + secs;
    }
  }

  // Raw seconds if >= 300 (e.g. "615")
  const n = Number(s.replace(",", "."));
  if (Number.isFinite(n) && n >= 240 && n <= 2400) return Math.round(n);
  return null;
}

export function formatSecondsToMmSs(totalSec) {
  if (totalSec === null || totalSec === undefined || !Number.isFinite(Number(totalSec)) || Number(totalSec) <= 0) {
    return "–";
  }
  const s = Math.round(Number(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function floorTo5Cm(rawCm) {
  const n = Number(String(rawCm ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n / 5) * 5;
}

// ==================== DELPRØVE-BEREGNINGER ====================

// 2. Hurtighedstest (8-talsløb)
export function gradeAgility(trials = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const tbl = cfg.agility[s] || DEFAULT_POLITI_CONFIG.agility.Mand;
  const nums = (Array.isArray(trials) ? trials : [trials])
    .map((v) => (v === "" || v === null || v === undefined ? NaN : Number(String(v).replace(",", "."))))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (!nums.length) {
    return { bestSec: null, evalSec: null, grade: null, passed: null, nextHint: "", isMax: false };
  }

  const bestSec = Math.min(...nums);
  const evalSec = cfg.agilityRoundingMode === "strict"
    ? +bestSec.toFixed(2)
    : +(Math.round(bestSec * 10) / 10).toFixed(1);

  const levels = [12, 10, 7, 4, 2];
  let grade = 0;
  for (const g of levels) {
    if (evalSec <= tbl[g] + 1e-9) {
      grade = g;
      break;
    }
  }

  let nextHint = "";
  let isMax = false;
  if (grade === 12) {
    isMax = true;
    nextHint = "Topkarakter (12) opnået!";
  } else {
    const nextG = grade === 0 ? 2 : levels[levels.indexOf(grade) - 1];
    const targetSec = tbl[nextG];
    const diff = Math.max(0.01, +(bestSec - targetSec).toFixed(2));
    const gTxt = formatGrade(nextG);
    nextHint = nextG === 2
      ? `Mangler ${diff.toFixed(2).replace(".", ",")} sek. til 02 (Bestået)`
      : `Mangler ${diff.toFixed(2).replace(".", ",")} sek. til karakteren ${gTxt}`;
  }

  return {
    bestSec: +bestSec.toFixed(2),
    evalSec,
    grade,
    passed: grade >= (cfg.minGradePerExercise ?? 2),
    nextHint,
    isMax
  };
}

// 3. Længdespring (rå cm -> rundes NED til nærmeste 5 cm ved karakterberegning)
export function gradeLongJump(trials = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const tbl = cfg.longjump[s] || DEFAULT_POLITI_CONFIG.longjump.Mand;
  const nums = (Array.isArray(trials) ? trials : [trials])
    .map((v) => (v === "" || v === null || v === undefined ? NaN : Math.round(Number(String(v).replace(",", ".")))))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (!nums.length) {
    return { bestRawCm: null, roundedCm: null, grade: null, passed: null, nextHint: "", isMax: false };
  }

  const bestRawCm = Math.max(...nums);
  const roundedCm = floorTo5Cm(bestRawCm);

  const levels = [12, 10, 7, 4, 2];
  let grade = 0;
  for (const g of levels) {
    if (roundedCm >= tbl[g]) {
      grade = g;
      break;
    }
  }

  let nextHint = "";
  let isMax = false;
  if (grade === 12) {
    isMax = true;
    nextHint = "Topkarakter (12) opnået!";
  } else {
    const nextG = grade === 0 ? 2 : levels[levels.indexOf(grade) - 1];
    const targetCm = tbl[nextG];
    const diffCm = Math.max(1, targetCm - bestRawCm);
    const gTxt = formatGrade(nextG);
    nextHint = nextG === 2
      ? `Mangler ${diffCm} cm til 02 (Bestået)`
      : `Mangler ${diffCm} cm til karakteren ${gTxt}`;
  }

  return {
    bestRawCm,
    roundedCm,
    grade,
    passed: grade >= (cfg.minGradePerExercise ?? 2),
    nextHint,
    isMax
  };
}

// 4. Kropshævninger (Mænd: Pullups | Kvinder: Bodyrows)
export function gradePullups(repsRaw, sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const tbl = cfg.pullups[s] || DEFAULT_POLITI_CONFIG.pullups.Mand;
  if (repsRaw === "" || repsRaw === null || repsRaw === undefined) {
    return { reps: null, grade: null, passed: null, nextHint: "", isMax: false };
  }
  const reps = Math.round(Number(String(repsRaw).replace(",", ".")));
  if (!Number.isFinite(reps) || reps < 0) {
    return { reps: null, grade: null, passed: null, nextHint: "", isMax: false };
  }

  const levels = [12, 10, 7, 4, 2];
  let grade = reps === 0 ? -3 : 0;
  for (const g of levels) {
    if (reps >= tbl[g]) {
      grade = g;
      break;
    }
  }

  let nextHint = "";
  let isMax = false;
  if (grade === 12) {
    isMax = true;
    nextHint = "Topkarakter (12) opnået!";
  } else {
    const nextG = grade <= 0 ? 2 : levels[levels.indexOf(grade) - 1];
    const targetReps = tbl[nextG];
    const diffReps = Math.max(1, targetReps - reps);
    const gTxt = formatGrade(nextG);
    nextHint = nextG === 2
      ? `Mangler ${diffReps} gentagelse${diffReps === 1 ? "" : "r"} til 02 (Bestået)`
      : `Mangler ${diffReps} gentagelse${diffReps === 1 ? "" : "r"} til karakteren ${gTxt}`;
  }

  return {
    reps,
    grade,
    passed: grade >= (cfg.minGradePerExercise ?? 2),
    nextHint,
    isMax
  };
}

// 5. Bænkpres — 2D-matrix (kg × reps), op til 2 forsøg, automatisk højeste karakter!
export function gradeSingleBenchAttempt(kgRaw, repsRaw, sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const spec = cfg.bench[s] || DEFAULT_POLITI_CONFIG.bench.Mand;
  if ((kgRaw === "" || kgRaw === null || kgRaw === undefined) && (repsRaw === "" || repsRaw === null || repsRaw === undefined)) {
    return null;
  }
  const kg = Number(String(kgRaw ?? "").replace(",", "."));
  const reps = Math.round(Number(String(repsRaw ?? "").replace(",", ".")));
  if (!Number.isFinite(kg) || kg <= 0 || !Number.isFinite(reps) || reps < 0) return null;

  const weights = [...(spec.weights || [])].sort((a, b) => a - b);
  // Find højeste godkendte vægttrin <= valgt kg
  let matchedWeight = null;
  for (const w of weights) {
    if (kg >= w) matchedWeight = w;
  }

  let grade = reps === 0 ? -3 : 0;
  if (matchedWeight !== null && reps >= 8) {
    const row = spec.matrix[matchedWeight];
    if (row) {
      grade = reps >= 10 ? row.r10 : row.r8;
    }
  }

  return {
    kg,
    reps: Math.min(12, reps),
    rawReps: reps,
    matchedWeight,
    grade,
    tonnage: kg * Math.min(12, reps)
  };
}

export function gradeBenchPress(attempts = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const spec = cfg.bench[s] || DEFAULT_POLITI_CONFIG.bench.Mand;
  const weights = [...(spec.weights || [])].sort((a, b) => a - b);

  const evaluated = (Array.isArray(attempts) ? attempts : [])
    .map((att, idx) => {
      const res = gradeSingleBenchAttempt(att?.kg, att?.reps, s, cfg);
      return res ? { ...res, idx } : null;
    })
    .filter(Boolean);

  if (!evaluated.length) {
    return {
      bestAttempt: null,
      bestIdx: -1,
      attemptsEvaluated: evaluated,
      grade: null,
      passed: null,
      nextHint: "",
      isMax: false
    };
  }

  // Vælg forsøget med højeste karakter (ved lighed: højeste kg, derefter højeste reps)
  evaluated.sort((a, b) => {
    if (b.grade !== a.grade) return b.grade - a.grade;
    if (b.kg !== a.kg) return b.kg - a.kg;
    return b.reps - a.reps;
  });
  const best = evaluated[0];
  const grade = best.grade;

  let nextHint = "";
  let isMax = false;
  if (grade === 12) {
    isMax = true;
    nextHint = "Topkarakter (12) opnået!";
  } else {
    const levels = [12, 10, 7, 4, 2];
    const nextG = grade <= 0 ? 2 : levels[levels.indexOf(grade) - 1];
    const gTxt = formatGrade(nextG);

    // Find de 2 konkret nemmeste veje til næste karakter i 2D-matricen (flere reps på samme vægt eller +1 vægttrin)
    const ways = [];
    for (const w of weights) {
      const row = spec.matrix[w];
      if (!row) continue;
      if (row.r8 === nextG) ways.push({ kg: w, reps: 8 });
      if (row.r10 === nextG) ways.push({ kg: w, reps: 10 });
    }
    const sameWeightWay = ways.find((w) => w.kg === best.matchedWeight && w.reps > best.reps);
    const lightestWay = ways.sort((a, b) => a.kg - b.kg || a.reps - b.reps)[0];

    if (sameWeightWay) {
      const diffR = sameWeightWay.reps - best.reps;
      nextHint = nextG === 2
        ? `Mangler ${diffR} rep${diffR === 1 ? "" : "s"} på ${sameWeightWay.kg} kg til 02 (Bestået)`
        : `Mangler ${diffR} rep${diffR === 1 ? "" : "s"} på ${sameWeightWay.kg} kg til karakteren ${gTxt}`;
    } else if (lightestWay) {
      const altWay = ways.find((w) => w.kg > lightestWay.kg && w.reps === 8);
      const targetStr = altWay
        ? `${lightestWay.kg} kg × 10 reps (el. ${altWay.kg} kg × 8)`
        : `${lightestWay.kg} kg × ${lightestWay.reps} reps`;
      nextHint = nextG === 2
        ? `Kræver ${targetStr} til 02 (Bestået)`
        : `Kræver ${targetStr} til karakteren ${gTxt}`;
    }
  }

  return {
    bestAttempt: best,
    bestIdx: best.idx,
    attemptsEvaluated: evaluated,
    grade,
    passed: grade >= (cfg.minGradePerExercise ?? 2),
    nextHint,
    isMax
  };
}

// 6. 2400 meter løb (mm:ss)
export function gradeRun2400(rawInput, sex = "Mand", cfg = DEFAULT_POLITI_CONFIG) {
  const s = normalizeSex(sex);
  const tbl = cfg.run2400[s] || DEFAULT_POLITI_CONFIG.run2400.Mand;
  const sec = parseMmSsToSeconds(rawInput);

  if (sec === null) {
    return { seconds: null, formatted: "–", grade: null, passed: null, nextHint: "", isMax: false };
  }

  const levels = [12, 10, 7, 4, 2];
  let grade = 0;
  for (const g of levels) {
    if (sec <= tbl[g]) {
      grade = g;
      break;
    }
  }

  let nextHint = "";
  let isMax = false;
  if (grade === 12) {
    isMax = true;
    nextHint = "Topkarakter (12) opnået!";
  } else {
    const nextG = grade === 0 ? 2 : levels[levels.indexOf(grade) - 1];
    const targetSec = tbl[nextG];
    const diffSec = Math.max(1, sec - targetSec);
    const gTxt = formatGrade(nextG);
    const diffLabel = diffSec >= 60
      ? `${Math.floor(diffSec / 60)} min ${diffSec % 60} sek.`
      : `${diffSec} sek.`;
    nextHint = nextG === 2
      ? `Mangler ${diffLabel} på 2400m til 02 (Bestået)`
      : `Mangler ${diffLabel} på 2400m til karakteren ${gTxt}`;
  }

  return {
    seconds: sec,
    formatted: formatSecondsToMmSs(sec),
    grade,
    passed: grade >= (cfg.minGradePerExercise ?? 2),
    nextHint,
    isMax
  };
}

// ==================== SAMLET EVALUERING AF EN HEL POLITIPRØVE ====================
export function evaluatePolitiSession(session, sex = "Mand", labSettings = null) {
  const cfg = getEffectivePolitiConfig(labSettings);
  const p = session?.politi || {};

  const warmupStatus = p.warmupStatus || ""; // '' | 'passed' | 'failed'
  const agility = gradeAgility(p.agilityTrials || [], sex, cfg);
  const longjump = gradeLongJump(p.longjumpTrials || [], sex, cfg);
  const pullups = gradePullups(p.pullupsReps, sex, cfg);
  const bench = gradeBenchPress(p.benchAttempts || [], sex, cfg);
  const run2400 = gradeRun2400(p.run2400Sec ?? p.run2400Str, sex, cfg);

  const gradedParts = [
    { id: "agility", label: "8-talsløb", res: agility },
    { id: "longjump", label: "Længdespring", res: longjump },
    { id: "pullups", label: normalizeSex(sex) === "Kvinde" ? "Bodyrows" : "Pullups", res: pullups },
    { id: "bench", label: "Bænkpres", res: bench },
    { id: "run2400", label: "2400 m løb", res: run2400 }
  ];

  const completedGraded = gradedParts.filter((x) => x.res.grade !== null);
  const allFiveDone = completedGraded.length === 5;
  const sum = completedGraded.reduce((acc, x) => acc + Number(x.res.grade), 0);
  const avg = completedGraded.length > 0 ? +(sum / completedGraded.length).toFixed(2) : null;

  const failedParts = [];
  if (warmupStatus === "failed") failedParts.push("Opvarmning (Ikke bestået)");
  for (const part of gradedParts) {
    if (part.res.grade !== null && part.res.grade < cfg.minGradePerExercise) {
      failedParts.push(`${part.label} (${formatGrade(part.res.grade)})`);
    }
  }

  const missingParts = [];
  if (!warmupStatus) missingParts.push("Opvarmning");
  for (const part of gradedParts) {
    if (part.res.grade === null) missingParts.push(part.label);
  }

  const minSum = Number(cfg.minPassingSum) || 18;
  const meetsSum = allFiveDone && sum >= minSum;
  if (allFiveDone && !meetsSum) {
    failedParts.push(`Karaktersum ${sum} (kræver min. ${minSum})`);
  }

  let overallStatus = "incomplete"; // 'passed' | 'failed' | 'incomplete'
  if (failedParts.length > 0) {
    overallStatus = "failed";
  } else if (warmupStatus === "passed" && allFiveDone && meetsSum) {
    overallStatus = "passed";
  }

  return {
    sex: normalizeSex(sex),
    minPassingSum: minSum,
    warmupStatus,
    agility,
    longjump,
    pullups,
    bench,
    run2400,
    completedCount: completedGraded.length + (warmupStatus ? 1 : 0),
    completedGradedCount: completedGraded.length,
    totalCount: 6,
    allFiveGradedDone: allFiveDone,
    isComplete: Boolean(warmupStatus && allFiveDone),
    gradeSum: completedGraded.length ? sum : null,
    gradeAvg: avg,
    overallStatus,
    overallPassed: overallStatus === "passed",
    failedParts,
    missingParts
  };
}
