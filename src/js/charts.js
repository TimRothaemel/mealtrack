// Gewichtsdiagramme: Chart.js für den Verlauf, schlanke SVG-Sparkline fürs Dashboard.
// Chart.js wird erst bei Bedarf geladen; ohne Netz greift eine SVG-Darstellung.

import { fromDateKey, shortDate, fmt1 } from "./utils.js";

let ChartLib = null;
let chartLoad = null;

async function loadChart() {
  if (ChartLib) return ChartLib;
  chartLoad ??= import("chart.js/auto").then((m) => (ChartLib = m.default ?? m.Chart)).catch(() => null);
  return chartLoad;
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Gleitender 7-Tage-Durchschnitt (kalenderbasiert) pro Eintrag.
 * @param {{weight_kg:number, recorded_at:string}[]} list aufsteigend sortiert
 */
export function movingAverage(list, days = 7) {
  return list.map((e) => {
    const end = fromDateKey(e.recorded_at).getTime();
    const start = end - (days - 1) * 86400000;
    const win = list.filter((x) => {
      const t = fromDateKey(x.recorded_at).getTime();
      return t >= start && t <= end;
    });
    return win.reduce((s, x) => s + Number(x.weight_kg), 0) / win.length;
  });
}

// ── Sparkline (SVG) ───────────────────────────────────────────
export function sparkline(values, { width = 160, height = 56, pad = 4 } = {}) {
  if (values.length < 2) return `<svg class="spark" viewBox="0 0 ${width} ${height}"></svg>`;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [
    pad + (i / (values.length - 1)) * (width - pad * 2),
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ]);
  const line = smoothPath(pts);
  const area = `${line} L ${pts.at(-1)[0]} ${height} L ${pts[0][0]} ${height} Z`;
  const [lx, ly] = pts.at(-1);
  return `
    <svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <path class="area" d="${area}"/>
      <path class="line" d="${line}" vector-effect="non-scaling-stroke"/>
      <circle cx="${lx}" cy="${ly}" r="3"/>
    </svg>`;
}

function smoothPath(pts) {
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

// ── Verlaufsdiagramm ─────────────────────────────────────────
/**
 * Rendert das Gewichtsdiagramm in `container`. Gibt eine destroy-Funktion zurück.
 */
export async function renderWeightChart(container, list, { target } = {}) {
  container.innerHTML = "";
  if (list.length < 2) {
    container.innerHTML = `<div class="empty" style="padding-top:70px">Mindestens zwei Einträge für ein Diagramm</div>`;
    return () => {};
  }

  const avg = movingAverage(list);
  const Chart = await loadChart();
  if (!Chart) return renderSvgFallback(container, list, avg);

  const canvas = document.createElement("canvas");
  container.append(canvas);

  const text = css("--text");
  const text2 = css("--text-2");
  const text3 = css("--text-3");
  const hair = css("--hairline");
  const accent = css("--accent");

  const values = list.map((e) => Number(e.weight_kg));
  const allVals = target ? [...values, Number(target)] : values;
  const min = Math.min(...allVals), max = Math.max(...allVals);
  const padding = Math.max(0.4, (max - min) * 0.12);

  const chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: list.map((e) => e.recorded_at),
      datasets: [
        {
          label: "Gewicht",
          data: values,
          borderColor: text3,
          backgroundColor: text3,
          borderWidth: 0,
          pointRadius: list.length > 60 ? 1.5 : 2.5,
          pointHoverRadius: 5,
          showLine: false,
        },
        {
          label: "Ø 7 Tage",
          data: avg,
          borderColor: text,
          borderWidth: 2.2,
          pointRadius: 0,
          pointHoverRadius: 0,
          tension: 0.35,
          fill: false,
        },
        ...(target ? [{
          label: "Ziel",
          data: list.map(() => Number(target)),
          borderColor: accent,
          borderWidth: 1.2,
          borderDash: [4, 4],
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
        }] : []),
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      layout: { padding: { top: 6, right: 2 } },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: text2,
            font: { size: 11 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 4,
            callback(_v, i) { return shortDate(this.getLabelForValue(i)); },
          },
        },
        y: {
          position: "right",
          min: Math.floor((min - padding) * 2) / 2,
          max: Math.ceil((max + padding) * 2) / 2,
          grid: { color: hair, drawTicks: false },
          border: { display: false },
          ticks: { color: text2, font: { size: 11 }, padding: 8, maxTicksLimit: 5, callback: (v) => fmt1(v) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: css("--ink"),
          titleColor: css("--on-ink"),
          bodyColor: css("--on-ink"),
          displayColors: false,
          padding: 10,
          cornerRadius: 10,
          titleFont: { weight: "600" },
          filter: (item) => item.datasetIndex !== 2,
          callbacks: {
            title: (items) => shortDate(items[0].label),
            label: (item) => `${item.dataset.label}: ${fmt1(item.raw)} kg`,
          },
        },
      },
    },
  });
  return () => chart.destroy();
}

function renderSvgFallback(container, list, avg) {
  const w = 340, hgt = 200, pad = 8;
  const vals = list.map((e) => Number(e.weight_kg));
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const x = (i) => pad + (i / (list.length - 1)) * (w - pad * 2);
  const y = (v) => pad + (1 - (v - min) / span) * (hgt - pad * 2);
  const dots = vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="2" fill="var(--text-3)"/>`).join("");
  const line = smoothPath(avg.map((v, i) => [x(i), y(v)]));
  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none" role="img" aria-label="Gewichtsverlauf">
      ${dots}
      <path d="${line}" fill="none" stroke="var(--text)" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    </svg>`;
  return () => {};
}
