// js/politi-grading.js — Dedikeret karaktermotor, officielle 00/-3 kravtabeller, DQ-håndtering & træningsfeedback til Politiets Fysiske Optagelsesprøve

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

// ==================== STANDARD KRAVTABELLER (INKL. OFFICIELLE 00 / -3 GRÆNSER) ====================
export const DEFAULT_POLITI_CONFIG = {
  minPassingSum: 18,             // Samlet karaktersum >= 18 (gennemsnit >= 3,6) + min 02 i alle 5 + opvarmning bestået
  minGradePerExercise: 2,        // Mindst 02 i hver delprøve
  agilityRoundingMode: "round1", // 'round1' (17,54 -> 17,5) | 'strict' (<= 17,50)
  // 2. Hurtighedstest (8-talsløb) — maks. tid i sekunder for karakteren (over 00-grænsen eller DQ = -3)
  agility: {
    Mand:   { 12: 15.0, 10: 15.6, 7: 16.2, 4: 16.8, 2: 17.5, 0: 18.1 },
    Kvinde: { 12: 16.4, 10: 17.1, 7: 17.7, 4: 18.3, 2: 18.7, 0: 19.3 }
  },
  // 3. Længdespring — min. tællende cm efter nedrunding til nærmeste 5 cm (under 00-grænsen eller DQ = -3)
  longjump: {
    Mand:   { 12: 255, 10: 240, 7: 230, 4: 220, 2: 210, 0: 200 },
    Kvinde: { 12: 205, 10: 190, 7: 180, 4: 170, 2: 160, 0: 150 }
  },
  // 4. Kropshævninger — min. godkendte gentagelser (under 00-grænsen = 0-2 reps eller DQ = -3)
  pullups: {
    Mand:   { 12: 12, 10: 10, 7: 8, 4: 6, 2: 4, 0: 3 },
    Kvinde: { 12: 20, 10: 15, 7: 10, 4: 8, 2: 5, 0: 3 }
  },
  // 5. Bænkpres — 2D-matrix: faste vægttrin (kg) × reps (8-9 reps vs 10-12 reps; under 8 reps / lavere vægt / DQ = -3)
  bench: {
    Mand: {
      weights: [50, 60, 70, 80, 90],
      trainingWeights: [35, 40, 45],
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
      trainingWeights: [20, 25],
      matrix: {
        30: { r8: 0,  r10: 2  },
        35: { r8: 2,  r10: 4  },
        40: { r8: 4,  r10: 7  },
        45: { r8: 7,  r10: 10 },
        50: { r8: 10, r10: 12 }
      }
    }
  },
  // 6. 2400 meter løb — maks. tid i sekunder (over 00-grænsen = >12:30 M / >14:00 K eller DQ/DNF = -3)
  run2400: {
    Mand:   { 12: 9 * 60 + 0,  10: 9 * 60 + 40,  7: 10 * 60 + 20, 4: 11 * 60 + 0,  2: 12 * 60 + 0,  0: 12 * 60 + 30 },
    Kvinde: { 12: 10 * 60 + 30, 10: 11 * 60 + 30, 7: 12 * 60 + 0,  4: 12 * 60 + 40, 2: 13 * 60 + 30, 0: 14 * 60 + 0  }
  },
  // Redigerbare YouTube-links pr. øvelse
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
    description: "Afsluttende løbetest på 2400 meter. Gennemfør distancen så hurtigt som muligt (standard 6 omgange på 400 m bane)."
  }
];

function mergeSexTable(defObj, custObj) {
  return {
    Mand: { ...defObj.Mand, ...(custObj?.Mand || {}) },
    Kvinde: { ...defObj.Kvinde, ...(custObj?.Kvinde || {}) }
  };
}

export function getEffectivePolitiConfig(labSettings = null) {
  const custom = labSettings?.politiConfig || {};
  return {
    ...DEFAULT_POLITI_CONFIG,
    ...custom,
    agility: mergeSexTable(DEFAULT_POLITI_CONFIG.agility, custom.agility),
    longjump: mergeSexTable(DEFAULT_POLITI_CONFIG.longjump, custom.longjump),
    pullups: mergeSexTable(DEFAULT_POLITI_CONFIG.pullups, custom.pullups),
    bench: {
      Mand: {
        ...DEFAULT_POLITI_CONFIG.bench.Mand,
        ...(custom.bench?.Mand || {}),
        matrix: { ...DEFAULT_POLITI_CONFIG.bench.Mand.matrix, ...(custom.bench?.Mand?.matrix || {}) }
      },
      Kvinde: {
        ...DEFAULT_POLITI_CONFIG.bench.Kvinde,
        ...(custom.bench?.Kvinde || {}),
        matrix: { ...DEFAULT_POLITI_CONFIG.bench.Kvinde.matrix, ...(custom.bench?.Kvinde?.matrix || {}) }
      }
    },
    run2400: mergeSexTable(DEFAULT_POLITI_CONFIG.run2400, custom.run2400),
    youtubeUrls: { ...DEFAULT_POLITI_CONFIG.youtubeUrls, ...(custom.youtubeUrls || {}) }
  };
}

export function getSelectableBenchWeights(benchSpec, extraValues = []) {
  const official = benchSpec?.weights || [];
  const training = benchSpec?.trainingWeights || [];
  const extras = (extraValues || []).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
  const all = Array.from(new Set([...training, ...official, ...extras])).sort((a, b) => a - b);
  const minOfficial = official.length ? Math.min(...official) : 0;
  return all.map((w) => ({
    kg: w,
    isTraining: w < minOfficial,
    label: w < minOfficial ? `${w} kg (træning)` : `${w} kg`
  }));
}

// ==================== TIDSPARSER & FORMATERING (mm:ss) ====================
export function parseMmSsToSeconds(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const s = String(raw).trim();
  if (!s) return null;

  const m = s.match(/^(\d{1,2})\s*[:.,]\s*(\d{1,2})$/);
  if (m) {
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    if (secs >= 0 && secs < 60 && mins >= 0) return mins * 60 + secs;
  }

  const c = s.match(/^(\d{3,4})$/);
  if (c) {
    const digits = c[1];
    const mins = parseInt(digits.slice(0, -2), 10);
    const secs = parseInt(digits.slice(-2), 10);
    if (secs >= 0 && secs < 60 && mins >= 4 && mins <= 30) {
      return mins * 60 + secs;
    }
  }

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
export function gradeAgility(trials = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG, { isDq = false } = {}) {
  const s = normalizeSex(sex);
  const tbl = cfg.agility[s] || DEFAULT_POLITI_CONFIG.agility.Mand;
  const nums = (Array.isArray(trials) ? trials : [trials])
    .map((v) => (v === "" || v === null || v === undefined ? NaN : Number(String(v).replace(",", "."))))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (isDq) {
    const bestSec = nums.length ? +Math.min(...nums).toFixed(2) : null;
    return {
      bestSec,
      evalSec: bestSec,
      grade: -3,
      passed: false,
      isDq: true,
      nextHint: `Diskvalificeret (DQ = -3) · Krav for 02: ≤ ${Number(tbl[2]).toFixed(1).replace(".", ",")} sek.`,
      isMax: false
    };
  }

  if (!nums.length) {
    return { bestSec: null, evalSec: null, grade: null, passed: null, isDq: false, nextHint: "", isMax: false };
  }

  const bestSec = Math.min(...nums);
  const evalSec = cfg.agilityRoundingMode === "strict"
    ? +bestSec.toFixed(2)
    : +(Math.round(bestSec * 10) / 10).toFixed(1);

  const levels = [12, 10, 7, 4, 2];
  const zeroMax = tbl[0] ?? (s === "Kvinde" ? 19.3 : 18.1);
  let grade = evalSec <= zeroMax + 1e-9 ? 0 : -3;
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
    const nextG = grade <= 0 ? 2 : levels[levels.indexOf(grade) - 1];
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
    isDq: false,
    nextHint,
    isMax
  };
}

// 3. Længdespring (rå cm -> rundes NED til nærmeste 5 cm ved karakterberegning)
export function gradeLongJump(trials = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG, { isDq = false } = {}) {
  const s = normalizeSex(sex);
  const tbl = cfg.longjump[s] || DEFAULT_POLITI_CONFIG.longjump.Mand;
  const nums = (Array.isArray(trials) ? trials : [trials])
    .map((v) => (v === "" || v === null || v === undefined ? NaN : Math.round(Number(String(v).replace(",", ".")))))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (isDq) {
    const bestRawCm = nums.length ? Math.max(...nums) : null;
    const roundedCm = bestRawCm !== null ? floorTo5Cm(bestRawCm) : null;
    return {
      bestRawCm,
      roundedCm,
      grade: -3,
      passed: false,
      isDq: true,
      nextHint: `Diskvalificeret (DQ = -3) · Krav for 02: ≥ ${tbl[2]} cm`,
      isMax: false
    };
  }

  if (!nums.length) {
    return { bestRawCm: null, roundedCm: null, grade: null, passed: null, isDq: false, nextHint: "", isMax: false };
  }

  const bestRawCm = Math.max(...nums);
  const roundedCm = floorTo5Cm(bestRawCm);

  const levels = [12, 10, 7, 4, 2];
  const zeroMin = tbl[0] ?? (s === "Kvinde" ? 150 : 200);
  let grade = roundedCm >= zeroMin ? 0 : -3;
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
    const nextG = grade <= 0 ? 2 : levels[levels.indexOf(grade) - 1];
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
    isDq: false,
    nextHint,
    isMax
  };
}

// 4. Kropshævninger (Mænd: Pullups | Kvinder: Bodyrows)
export function gradePullups(repsRaw, sex = "Mand", cfg = DEFAULT_POLITI_CONFIG, { isDq = false } = {}) {
  const s = normalizeSex(sex);
  const tbl = cfg.pullups[s] || DEFAULT_POLITI_CONFIG.pullups.Mand;

  if (isDq) {
    const parsed = (repsRaw !== "" && repsRaw !== null && repsRaw !== undefined)
      ? Math.round(Number(String(repsRaw).replace(",", ".")))
      : null;
    return {
      reps: Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
      grade: -3,
      passed: false,
      isDq: true,
      nextHint: `Diskvalificeret (DQ = -3) · Krav for 02: ≥ ${tbl[2]} gentagelser`,
      isMax: false
    };
  }

  if (repsRaw === "" || repsRaw === null || repsRaw === undefined) {
    return { reps: null, grade: null, passed: null, isDq: false, nextHint: "", isMax: false };
  }
  const reps = Math.round(Number(String(repsRaw).replace(",", ".")));
  if (!Number.isFinite(reps) || reps < 0) {
    return { reps: null, grade: null, passed: null, isDq: false, nextHint: "", isMax: false };
  }

  const levels = [12, 10, 7, 4, 2];
  const zeroMin = tbl[0] ?? 3;
  let grade = reps >= zeroMin ? 0 : -3;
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
    isDq: false,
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
  let matchedWeight = null;
  for (const w of weights) {
    if (kg >= w) matchedWeight = w;
  }

  // Officiel bænkpres-skala: 00 kræver mindst 8-9 reps på laveste godkendte vægttrin (30 kg K / 50 kg M).
  // Færre end 8 reps eller lavere træningsvægt giver karakteren -3.
  let grade = -3;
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

export function gradeBenchPress(attempts = [], sex = "Mand", cfg = DEFAULT_POLITI_CONFIG, { isDq = false } = {}) {
  const s = normalizeSex(sex);
  const spec = cfg.bench[s] || DEFAULT_POLITI_CONFIG.bench.Mand;
  const weights = [...(spec.weights || [])].sort((a, b) => a - b);

  const evaluated = (Array.isArray(attempts) ? attempts : [])
    .map((att, idx) => {
      const res = gradeSingleBenchAttempt(att?.kg, att?.reps, s, cfg);
      return res ? { ...res, idx } : null;
    })
    .filter(Boolean);

  if (isDq) {
    evaluated.sort((a, b) => b.kg - a.kg || b.reps - a.reps);
    const minW = weights[0] || (s === "Kvinde" ? 30 : 50);
    return {
      bestAttempt: evaluated[0] || null,
      bestIdx: evaluated[0]?.idx ?? -1,
      attemptsEvaluated: evaluated,
      grade: -3,
      passed: false,
      isDq: true,
      nextHint: `Diskvalificeret (DQ = -3) · Krav for 02: ${minW} kg × 10 reps`,
      isMax: false
    };
  }

  if (!evaluated.length) {
    return {
      bestAttempt: null,
      bestIdx: -1,
      attemptsEvaluated: evaluated,
      grade: null,
      passed: null,
      isDq: false,
      nextHint: "",
      isMax: false
    };
  }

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
    isDq: false,
    nextHint,
    isMax
  };
}

// 6. 2400 meter løb (mm:ss)
export function gradeRun2400(rawInput, sex = "Mand", cfg = DEFAULT_POLITI_CONFIG, { isDq = false } = {}) {
  const s = normalizeSex(sex);
  const tbl = cfg.run2400[s] || DEFAULT_POLITI_CONFIG.run2400.Mand;
  const sec = parseMmSsToSeconds(rawInput);

  if (isDq) {
    return {
      seconds: sec,
      formatted: sec !== null ? formatSecondsToMmSs(sec) : "DQ",
      grade: -3,
      passed: false,
      isDq: true,
      nextHint: `Udgået / Diskvalificeret (DQ = -3) · Krav for 02: ≤ ${formatSecondsToMmSs(tbl[2])}`,
      isMax: false
    };
  }

  if (sec === null) {
    return { seconds: null, formatted: "–", grade: null, passed: null, isDq: false, nextHint: "", isMax: false };
  }

  const levels = [12, 10, 7, 4, 2];
  const zeroMax = tbl[0] ?? (s === "Kvinde" ? 14 * 60 : 12 * 60 + 30);
  let grade = sec <= zeroMax ? 0 : -3;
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
    const nextG = grade <= 0 ? 2 : levels[levels.indexOf(grade) - 1];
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
    isDq: false,
    nextHint,
    isMax
  };
}

// ==================== SAMLET EVALUERING AF EN HEL POLITIPRØVE ====================
export function evaluatePolitiSession(session, sex = "Mand", labSettings = null) {
  const cfg = getEffectivePolitiConfig(labSettings);
  const p = session?.politi || {};
  const dq = p.dq || {};

  const warmupStatus = p.warmupStatus || ""; // '' | 'passed' | 'failed'
  const agility = gradeAgility(p.agilityTrials || [], sex, cfg, { isDq: Boolean(dq.agility) });
  const longjump = gradeLongJump(p.longjumpTrials || [], sex, cfg, { isDq: Boolean(dq.longjump) });
  const pullups = gradePullups(p.pullupsReps, sex, cfg, { isDq: Boolean(dq.pullups) });
  const bench = gradeBenchPress(p.benchAttempts || [], sex, cfg, { isDq: Boolean(dq.bench) });
  const run2400 = gradeRun2400(p.run2400Sec ?? p.run2400Str, sex, cfg, { isDq: Boolean(dq.run2400) });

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
      failedParts.push(`${part.label} (${part.res.isDq ? "DQ / -3" : formatGrade(part.res.grade)})`);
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

// Kompakt HTML-hjælper: Karakter-badge + råt delresultat med småt lige efter (holder tabeller knivskarpe)
export function renderGradeWithRawHtml(grade, rawText = "", tooltip = "") {
  const escAttr = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const badge = `<span class="politi-grade-badge ${gradeCssClass(grade)}">${formatGrade(grade)}</span>`;
  if (!rawText) return badge;
  const rawCls = rawText === "DQ" ? "politi-raw-sub is-dq mono" : "politi-raw-sub mono";
  return `<span class="politi-grade-raw-pair"${tooltip ? ` title="${escAttr(tooltip)}"` : ""}>${badge}<span class="${rawCls}">${escAttr(rawText)}</span></span>`;
}

export function formatCompactExerciseRaw(ev, exId) {
  if (!ev) return { raw: "", tip: "" };
  if (exId === "agility") {
    if (ev.agility?.isDq) {
      const sub = ev.agility.bestSec !== null ? ` (${ev.agility.bestSec.toFixed(2).replace(".", ",")}s)` : "";
      return { raw: "DQ", tip: `8-talsløb: Diskvalificeret / DQ${sub} (kar. -3)` };
    }
    if (ev.agility?.bestSec === null || ev.agility?.bestSec === undefined) return { raw: "", tip: "" };
    const s = Number(ev.agility.bestSec);
    const fmt = Number.isInteger(s * 10) ? s.toFixed(1).replace(".", ",") : s.toFixed(2).replace(".", ",");
    return { raw: `${fmt}s`, tip: `8-talsløb: ${s.toFixed(2).replace(".", ",")} sek. (kar. ${formatGrade(ev.agility.grade)})` };
  }
  if (exId === "longjump") {
    if (ev.longjump?.isDq) {
      const sub = ev.longjump.bestRawCm !== null ? ` (${ev.longjump.bestRawCm} cm)` : "";
      return { raw: "DQ", tip: `Længdespring: Diskvalificeret / DQ${sub} (kar. -3)` };
    }
    if (ev.longjump?.roundedCm === null || ev.longjump?.roundedCm === undefined) return { raw: "", tip: "" };
    const r = ev.longjump.bestRawCm;
    const rnd = ev.longjump.roundedCm;
    return {
      raw: `${rnd}cm`,
      tip: r !== rnd
        ? `Længdespring: Tællende ${rnd} cm (rå længde: ${r} cm · kar. ${formatGrade(ev.longjump.grade)})`
        : `Længdespring: Tællende ${rnd} cm (kar. ${formatGrade(ev.longjump.grade)})`
    };
  }
  if (exId === "pullups") {
    if (ev.pullups?.isDq) return { raw: "DQ", tip: "Kropshævninger: Diskvalificeret / DQ (kar. -3)" };
    if (ev.pullups?.reps === null || ev.pullups?.reps === undefined) return { raw: "", tip: "" };
    return { raw: `${ev.pullups.reps}`, tip: `Kropshævninger: ${ev.pullups.reps} godkendte gentagelser (kar. ${formatGrade(ev.pullups.grade)})` };
  }
  if (exId === "bench") {
    if (ev.bench?.isDq) return { raw: "DQ", tip: "Bænkpres: Diskvalificeret / DQ (kar. -3)" };
    const ba = ev.bench?.bestAttempt;
    if (!ba || ba.kg === "" || ba.kg === null || ba.reps === "" || ba.reps === null) return { raw: "", tip: "" };
    return { raw: `${ba.reps}×${ba.kg}`, tip: `Bænkpres: ${ba.reps} reps × ${ba.kg} kg (kar. ${formatGrade(ev.bench.grade)})` };
  }
  if (exId === "run2400") {
    if (ev.run2400?.isDq) return { raw: "DQ", tip: "2400 m løb: Udgået / Diskvalificeret (kar. -3)" };
    if (ev.run2400?.seconds === null || ev.run2400?.seconds === undefined) return { raw: "", tip: "" };
    return { raw: ev.run2400.formatted || "", tip: `2400 m løb: ${ev.run2400.formatted} (kar. ${formatGrade(ev.run2400.grade)})` };
  }
  return { raw: "", tip: "" };
}
