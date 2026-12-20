// Verlauf: Gewichtsdiagramm mit Zeiträumen, Kennzahlen und bearbeitbarer Eintragsliste.

import * as store from "./store.js";
import { renderWeightChart } from "./charts.js";
import { openWeightSheet } from "./components/weight-modal.js";
import { demoBanner, skeleton } from "./components/ui.js";
import { icons } from "./icons.js";
import { haptic } from "./native.js";
import {
  $, esc, fmt1, fmtSigned1, toDateKey, addDays, fromDateKey, shortDate, weekdayShort,
} from "./utils.js";

const RANGES = [
  { id: "7", label: "7 T", days: 7 },
  { id: "30", label: "30 T", days: 30 },
  { id: "90", label: "90 T", days: 90 },
  { id: "all", label: "Gesamt", days: null },
];

let root;
let range = "30";
let destroyChart = () => {};
let visible = false;

export function mountWeight(el) {
  root = el;
  root.innerHTML = `<div class="screen-inner">
    <header class="screen-header">
      <div>
        <p class="screen-eyebrow">Gewicht</p>
        <h1 class="screen-title">Verlauf</h1>
      </div>
      <button class="btn btn-secondary btn-sm" data-add-weight>${icons.plus.replace("<svg", '<svg width="16" height="16"')} Eintragen</button>
    </header>
    <div data-content>${skeleton([96, 300, 240])}</div>
  </div>`;

  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-add-weight]")) return openWeightSheet();
    const r = e.target.closest("[data-range]");
    if (r && r.dataset.range !== range) {
      haptic("light");
      range = r.dataset.range;
      updateSegment();
      drawChart();
      return;
    }
    const row = e.target.closest("[data-weight-id]");
    if (row) {
      const entry = store.state.weights.find((w) => w.id === row.dataset.weightId);
      if (entry) openWeightSheet(entry);
    }
  });

  store.on("weights", render);
  store.on("profile", render);
}

export function onShow() {
  visible = true;
  render();
}
export function onHide() {
  visible = false;
}

/** Kennzahlen: aktuell, 7-Tage-Durchschnitt, Veränderung zur Vorwoche. */
export function weightStats(list) {
  if (!list.length) return null;
  const last = list.at(-1);
  const ref = last.recorded_at;
  const avgOf = (from, to) => {
    const win = list.filter((x) => x.recorded_at >= from && x.recorded_at <= to);
    return win.length ? win.reduce((s, x) => s + Number(x.weight_kg), 0) / win.length : null;
  };
  const avg7 = avgOf(addDays(ref, -6), ref);
  const prev7 = avgOf(addDays(ref, -13), addDays(ref, -7));
  return {
    current: Number(last.weight_kg),
    avg7,
    weekChange: avg7 != null && prev7 != null ? avg7 - prev7 : null,
  };
}

function filtered() {
  const r = RANGES.find((x) => x.id === range);
  if (!r.days) return store.state.weights;
  const from = addDays(toDateKey(), -(r.days - 1));
  return store.state.weights.filter((w) => w.recorded_at >= from);
}

export function render() {
  if (!root || !store.state.profile) return;
  const list = store.state.weights;
  const content = $("[data-content]", root);

  if (!list.length) {
    destroyChart();
    content.innerHTML = `
      ${demoBanner()}
      <div class="card empty">
        <b>Noch keine Einträge</b>
        Trage dein Gewicht ein, um deinen Verlauf zu sehen.
        <div style="margin-top:18px"><button class="btn btn-primary" data-add-weight>Gewicht eintragen</button></div>
      </div>`;
    return;
  }

  const s = weightStats(list);
  const target = Number(store.state.profile.target_weight) || null;
  const toGoal = target ? s.current - target : null;
  const change = s.weekChange;
  const changeCls = change == null || Math.abs(change) < 0.05 ? "flat" : change < 0 ? "down" : "up";

  content.innerHTML = `
    ${demoBanner()}
    <div class="stats-row">
      <div class="card stat"><div class="label">Aktuell</div><div class="big-num">${fmt1(s.current)}</div></div>
      <div class="card stat"><div class="label">Ø 7 Tage</div><div class="big-num">${s.avg7 != null ? fmt1(s.avg7) : "–"}</div></div>
      <div class="card stat"><div class="label">Vorwoche</div><div class="big-num delta ${changeCls}" style="margin:4px 0 0;font-size:var(--fs-xl)">${change != null ? fmtSigned1(change) : "–"}</div></div>
    </div>

    <div class="card section" style="margin-top:12px">
      <div class="segmented" data-segment>
        <span class="thumb"></span>
        ${RANGES.map((r) => `<button type="button" data-range="${r.id}" class="${r.id === range ? "is-active" : ""}">${r.label}</button>`).join("")}
      </div>
      <div class="chart-wrap" data-chart></div>
      <div style="display:flex;gap:16px;margin-top:12px;font-size:12px;color:var(--text-2)">
        <span><i class="dot" style="--c:var(--text)"></i>Ø 7 Tage</span>
        <span><i class="dot" style="--c:var(--text-3)"></i>Messwert</span>
        ${target ? `<span><i class="dot" style="--c:var(--accent)"></i>Ziel ${fmt1(target)} kg</span>` : ""}
      </div>
    </div>

    ${target ? `
      <div class="card card-tight" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center">
        <span class="label" style="font-size:15px">Bis zum Zielgewicht</span>
        <b class="tnum">${Math.abs(toGoal) < 0.05 ? "Erreicht 🎉" : `${fmt1(Math.abs(toGoal))} kg ${toGoal > 0 ? "abnehmen" : "zunehmen"}`}</b>
      </div>` : ""}

    <section class="section">
      <div class="section-head"><h2 class="section-title">Einträge</h2><span class="label">${list.length}</span></div>
      <div class="list">
        ${[...list].reverse().slice(0, 120).map((w, i, arr) => {
          const older = arr[i + 1];
          const d = older ? Number(w.weight_kg) - Number(older.weight_kg) : null;
          const cls = d == null || Math.abs(d) < 0.05 ? "flat" : d < 0 ? "down" : "up";
          return `
            <button class="list-row" type="button" data-weight-id="${esc(w.id)}">
              <span class="grow">
                <div>${weekdayShort(w.recorded_at)}, ${shortDate(w.recorded_at)} ${fromDateKey(w.recorded_at).getFullYear() !== new Date().getFullYear() ? fromDateKey(w.recorded_at).getFullYear() : ""}</div>
              </span>
              ${d != null ? `<span class="delta ${cls}" style="margin:0">${fmtSigned1(d)}</span>` : ""}
              <span class="tnum" style="font-weight:600;min-width:64px;text-align:right">${fmt1(w.weight_kg)} kg</span>
            </button>`;
        }).join("")}
      </div>
    </section>`;

  updateSegment();
  if (visible) drawChart();
}

function updateSegment() {
  const seg = $("[data-segment]", root);
  if (!seg) return;
  const buttons = [...seg.querySelectorAll("button")];
  const active = buttons.find((b) => b.dataset.range === range);
  buttons.forEach((b) => b.classList.toggle("is-active", b === active));
  const thumb = seg.querySelector(".thumb");
  requestAnimationFrame(() => {
    thumb.style.width = `${active.offsetWidth}px`;
    thumb.style.transform = `translateX(${active.offsetLeft - 3}px)`;
    thumb.style.left = "3px";
  });
}

async function drawChart() {
  const el = $("[data-chart]", root);
  if (!el) return;
  destroyChart();
  destroyChart = await renderWeightChart(el, filtered(), { target: store.state.profile?.target_weight });
}

