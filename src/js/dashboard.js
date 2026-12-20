// Startseite: Kalorien, Makros, Gewicht, Mahlzeiten des heutigen Tages.

import * as store from "./store.js";
import { calorieCard, mealGroups, animateMeters, demoBanner, skeleton } from "./components/ui.js";
import { openAddSheet } from "./components/add-sheet.js";
import { openWeightSheet } from "./components/weight-modal.js";
import { sparkline } from "./charts.js";
import { navigate } from "./navigation.js";
import { $, toDateKey, longDate, fmt1, fmtSigned1, addDays } from "./utils.js";

let root;

export function mountDashboard(el) {
  root = el;
  root.innerHTML = `<div class="screen-inner">
    <header class="screen-header">
      <div>
        <p class="screen-eyebrow" data-date></p>
        <h1 class="screen-title">Heute</h1>
      </div>
    </header>
    <div data-content>${skeleton()}</div>
  </div>`;

  root.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add-meal]");
    if (add) {
      e.stopPropagation();
      return openAddSheet({ preset: { mealType: add.dataset.addMeal, dateKey: toDateKey() } });
    }
    if (e.target.closest("[data-weight-card]")) {
      return store.state.weights.length ? navigate("history") : openWeightSheet();
    }
    if (e.target.closest("[data-meal]")) {
      store.state.foodDate = toDateKey();
      navigate("food");
    }
  });

  ["profile", "weights", "day"].forEach((ev) => store.on(ev, render));
}

export function render() {
  if (!root || !store.state.profile) return;
  const today = toDateKey();
  const entries = store.state.days.get(today);
  if (!entries) {
    store.loadDay(today).catch(() => {});
    return;
  }

  $("[data-date]", root).textContent = longDate(today);
  const content = $("[data-content]", root);
  content.innerHTML = `
    ${demoBanner()}
    ${calorieCard(entries, store.goals())}
    <div class="section">${weightCard()}</div>
    <section class="section">
      <div class="section-head"><h2 class="section-title">Mahlzeiten</h2></div>
      ${mealGroups(entries)}
    </section>`;
  animateMeters(content);
}

function weightCard() {
  const w = store.state.weights;
  if (!w.length) {
    return `
      <div class="card card-pressable weight-card" data-weight-card role="button" tabindex="0">
        <div>
          <div class="label">Gewicht</div>
          <div class="big-num" style="color:var(--text-3)">– <small>kg</small></div>
          <div class="delta flat">Ersten Wert eintragen</div>
        </div>
      </div>`;
  }
  const last = w.at(-1);
  const prev = w.at(-2);
  const diff = prev ? Number(last.weight_kg) - Number(prev.weight_kg) : 0;
  const cls = !prev || Math.abs(diff) < 0.05 ? "flat" : diff < 0 ? "down" : "up";
  const since = addDays(toDateKey(), -30);
  const recent = w.filter((x) => x.recorded_at >= since).map((x) => Number(x.weight_kg));
  return `
    <div class="card card-pressable weight-card" data-weight-card role="button" tabindex="0">
      <div>
        <div class="label">Gewicht</div>
        <div class="big-num">${fmt1(last.weight_kg)}<small>kg</small></div>
        <div class="delta ${cls}">${prev ? `${fmtSigned1(diff)} kg zum letzten Eintrag` : "Erster Eintrag"}</div>
      </div>
      ${sparkline(recent.length >= 2 ? recent : w.slice(-10).map((x) => Number(x.weight_kg)))}
    </div>`;
}
