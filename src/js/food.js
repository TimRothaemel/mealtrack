// Ernährung: Tag wählen, Tagesübersicht, Mahlzeiten anzeigen/bearbeiten/löschen.

import * as store from "./store.js";
import { calorieCard, mealGroups, animateMeters, loadThumbs, demoBanner, skeleton } from "./components/ui.js";
import { openAddSheet } from "./components/add-sheet.js";
import { openFoodEditor, openManualFood } from "./components/food-modal.js";
import { showError } from "./components/toast.js";
import { icons } from "./icons.js";
import { haptic } from "./native.js";
import {
  $, toDateKey, addDays, fromDateKey, relativeDayLabel, weekdayShort, longDate,
} from "./utils.js";

let root;

export function mountFood(el) {
  root = el;
  root.innerHTML = `<div class="screen-inner">
    <header class="screen-header">
      <div>
        <p class="screen-eyebrow" data-eyebrow></p>
        <h1 class="screen-title">Ernährung</h1>
      </div>
    </header>
    <div class="date-nav">
      <button class="icon-btn" data-shift="-1" aria-label="Vorheriger Tag">${icons.chevronLeft}</button>
      <label class="date-label">
        <span data-date-label></span>
        <input type="date" data-date-input aria-label="Datum wählen">
      </label>
      <button class="icon-btn" data-shift="1" aria-label="Nächster Tag">${icons.chevronRight}</button>
    </div>
    <div class="week-strip" data-week></div>
    <div data-content>${skeleton([200, 72, 72, 72, 72])}</div>
  </div>`;

  root.addEventListener("click", (e) => {
    const shift = e.target.closest("[data-shift]");
    if (shift) { haptic("light"); return setDate(addDays(store.state.foodDate, Number(shift.dataset.shift))); }

    const day = e.target.closest("[data-day]");
    if (day) { haptic("light"); return setDate(day.dataset.day); }

    const add = e.target.closest("[data-add-meal]");
    if (add) return openAddSheet({ preset: { mealType: add.dataset.addMeal, dateKey: store.state.foodDate } });

    if (e.target.closest("[data-manual]")) return openManualFood({ dateKey: store.state.foodDate });

    const entryBtn = e.target.closest("[data-entry]");
    if (entryBtn) {
      const entry = (store.state.days.get(store.state.foodDate) ?? []).find((x) => x.id === entryBtn.dataset.entry);
      if (entry) openFoodEditor(entry);
    }
  });

  $("[data-date-input]", root).addEventListener("change", (e) => {
    if (e.target.value) setDate(e.target.value);
  });

  // Wischgeste links/rechts wechselt den Tag
  let sx = 0, sy = 0;
  root.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  root.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && !e.target.closest("input, .sheet")) {
      haptic("light");
      setDate(addDays(store.state.foodDate, dx < 0 ? 1 : -1));
    }
  }, { passive: true });

  ["profile", "day", "food-changed"].forEach((ev) => store.on(ev, render));
}

async function setDate(key) {
  store.state.foodDate = key;
  render();
  try {
    await ensureWeekLoaded(key);
  } catch (err) {
    showError(err);
  }
}

function weekStart(key) {
  const d = fromDateKey(key);
  const dow = (d.getDay() + 6) % 7; // Montag = 0
  return addDays(key, -dow);
}

const loadingWeeks = new Set();
async function ensureWeekLoaded(key) {
  const start = weekStart(key);
  const end = addDays(start, 6);
  let missing = false;
  for (let k = start; k <= end; k = addDays(k, 1)) if (!store.state.days.has(k)) missing = true;
  if (!missing || loadingWeeks.has(start)) return;
  loadingWeeks.add(start);
  try {
    await store.loadRange(start, end);
  } finally {
    loadingWeeks.delete(start);
  }
}

export function render() {
  if (!root || !store.state.profile) return;
  const key = store.state.foodDate;
  const today = toDateKey();

  const label = relativeDayLabel(key);
  $("[data-eyebrow]", root).textContent = label === longDate(key) ? String(fromDateKey(key).getFullYear()) : longDate(key);
  $("[data-date-label]", root).textContent = label;
  $("[data-date-input]", root).value = key;

  // Wochenstreifen
  const start = weekStart(key);
  $("[data-week]", root).innerHTML = Array.from({ length: 7 }, (_, i) => {
    const k = addDays(start, i);
    const has = (store.state.days.get(k) ?? []).length > 0;
    return `
      <button class="week-day ${k === key ? "is-selected" : ""} ${k === today ? "is-today" : ""} ${has ? "has-data" : ""}" data-day="${k}" aria-label="${longDate(k)}">
        ${weekdayShort(k)}<b>${fromDateKey(k).getDate()}</b><i></i>
      </button>`;
  }).join("");

  const entries = store.state.days.get(key);
  const content = $("[data-content]", root);
  if (!entries) {
    content.innerHTML = skeleton([200, 72, 72, 72, 72]);
    ensureWeekLoaded(key).catch(showError);
    return;
  }

  content.innerHTML = `
    ${demoBanner()}
    ${calorieCard(entries, store.goals())}
    <section class="section">
      <div class="section-head">
        <h2 class="section-title">Mahlzeiten</h2>
        <button class="section-link" data-manual>Manuell hinzufügen</button>
      </div>
      ${mealGroups(entries, { detailed: true })}
    </section>`;
  animateMeters(content);
  loadThumbs(content);
}

export function onShow() {
  ensureWeekLoaded(store.state.foodDate).catch(showError);
  render();
}

