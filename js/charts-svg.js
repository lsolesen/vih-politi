// js/charts-svg.js — Dedikerede SVG-udviklingsgrafer & sparklines til Politi Test Lab
function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderMiniSparkBars(values, { dir = "higher", width = 88, height = 22 } = {}) {
  const pts = [];
  (values || []).forEach((v, idx) => {
    if (typeof v === "number" && Number.isFinite(v)) pts.push({ idx, v });
  });
  if (pts.length < 2) return "";

  const firstV = pts[0].v;
  const lastV = pts[pts.length - 1].v;
  const diff = lastV - firstV;
  const isGood = dir === "lower" ? diff < 0 : diff > 0;
  const stroke = Math.abs(diff) < 1e-6 ? "#64748b" : (isGood ? "#16a34a" : "#dc2626");

  const minRaw = Math.min(...pts.map((p) => p.v));
  const maxRaw = Math.max(...pts.map((p) => p.v));
  const span = Math.max(maxRaw - minRaw, 1e-3);
  const padX = 5, padY = 4;
  const w = width - padX * 2;
  const h = height - padY * 2;
  const n = Math.max(1, values.length - 1);

  const coords = pts.map((p) => {
    const x = +(padX + (p.idx / n) * w).toFixed(1);
    const norm = dir === "lower"
      ? (maxRaw - p.v) / span
      : (p.v - minRaw) / span;
    const y = +(padY + h - norm * h).toFixed(1);
    return { x, y };
  });

  const poly = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const last = coords[coords.length - 1];
  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="vertical-align:middle;overflow:visible;" aria-hidden="true">
      <polyline fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
      ${coords.slice(0, -1).map((c) => `<circle cx="${c.x}" cy="${c.y}" r="2.2" fill="#ffffff" stroke="${stroke}" stroke-width="1.5" />`).join("")}
      <circle cx="${last.x}" cy="${last.y}" r="3.2" fill="${stroke}" />
    </svg>
  `;
}

// Visuel SVG-graf over Karaktersum på tværs af testrunder (med 18-points beståelseslinje)
export function renderPolitiSumProgressionSvg(evalEntries = [], { minPassingSum = 18, compact = false } = {}) {
  const valid = (evalEntries || []).filter((e) => e?.ev && e.ev.gradeSum !== null && Number.isFinite(Number(e.ev.gradeSum)));
  if (valid.length < 2) return "";

  const W = compact ? 680 : 760;
  const H = compact ? 148 : 185;
  const padL = 44, padR = 28, padT = 26, padB = compact ? 36 : 44;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const sums = valid.map((e) => Number(e.ev.gradeSum));
  const yMin = Math.min(0, ...sums, minPassingSum - 6);
  const yMax = Math.max(60, ...sums);
  const ySpan = Math.max(10, yMax - yMin);

  const toX = (i) => +(padL + (valid.length === 1 ? plotW / 2 : (i / (valid.length - 1)) * plotW)).toFixed(1);
  const toY = (val) => +(padT + plotH - ((val - yMin) / ySpan) * plotH).toFixed(1);

  const passY = toY(minPassingSum);
  const gridTicks = [0, minPassingSum, 35, 50, 60].filter((v, idx, arr) => v >= yMin && v <= yMax && arr.indexOf(v) === idx);

  const pts = valid.map((e, i) => {
    const sum = Number(e.ev.gradeSum);
    const x = toX(i);
    const y = toY(sum);
    const color = e.ev.overallPassed ? "#16a34a" : e.ev.isComplete ? "#dc2626" : "#d97706";
    const lbl = String(e.t?.roundLabel || e.t?.name || `Test #${i + 1}`).trim();
    const shortLbl = lbl.length > 18 ? lbl.slice(0, 17) + "…" : lbl;
    const dt = e.t?.date || "";
    return { x, y, sum, color, shortLbl, dt, status: e.ev.overallStatus };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${toY(Math.max(0, yMin))} L ${pts[0].x} ${toY(Math.max(0, yMin))} Z`;

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:${H}px;display:block;overflow:visible;" role="img" aria-label="Udvikling i karaktersum">
      <defs>
        <linearGradient id="politiSumAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f2b5c" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#0f2b5c" stop-opacity="0.01" />
        </linearGradient>
      </defs>

      ${gridTicks.map((tv) => {
        const gy = toY(tv);
        const isPass = tv === minPassingSum;
        return `
          <line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="${isPass ? "#16a34a" : "#e2e8f0"}" stroke-width="${isPass ? "1.6" : "1"}" ${isPass ? 'stroke-dasharray="5,4"' : ""} />
          <text x="${padL - 7}" y="${gy + 3.5}" text-anchor="end" font-size="10.5" font-weight="${isPass ? "800" : "600"}" fill="${isPass ? "#15803d" : "#64748b"}" font-family="ui-monospace, monospace">${tv}</text>
        `;
      }).join("")}

      <text x="${W - padR}" y="${passY - 5}" text-anchor="end" font-size="10" font-weight="800" fill="#15803d">Krav ≥ ${minPassingSum} pt</text>

      <path d="${areaPath}" fill="url(#politiSumAreaGrad)" />
      <path d="${linePath}" fill="none" stroke="#0f2b5c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />

      ${pts.map((p) => `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="6" fill="${p.color}" stroke="#ffffff" stroke-width="2" />
          <text x="${p.x}" y="${p.y - 10}" text-anchor="middle" font-size="12" font-weight="900" fill="${p.color}" font-family="ui-monospace, monospace">${p.sum} pt</text>
          <text x="${p.x}" y="${H - (compact ? 16 : 22)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f1d2d">${esc(p.shortLbl)}</text>
          ${!compact && p.dt ? `<text x="${p.x}" y="${H - 8}" text-anchor="middle" font-size="9.8" fill="#64748b" font-family="ui-monospace, monospace">${esc(p.dt)}</text>` : ""}
        </g>
      `).join("")}
    </svg>
  `;
}
