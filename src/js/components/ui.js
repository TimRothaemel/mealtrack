// Gemeinsame Darstellungs-Bausteine für Dashboard und Ernährung.

import { icons } from "../icons.js";
import { esc, fmt0, fmt1, MEAL_TYPES, sumMacros, timeOf } from "../utils.js";
import { state } from "../store.js";

const R = 62;
const C = 2 * Math.PI * R;

export function calorieCard(entries, goals) {
  const t = sumMacros(entries);
  const eaten = Math.round(t.calories);
  const goal = goals.calories;
  const left = goal - eaten;
  const pct = goal > 0 ? Math.min(eaten / goal, 1) : 0;
  const over = left < 0;
  return `
    <div class="card">
      <div class="cal-card">
        <div class="ring ${over ? "is-over" : ""}" role="img" aria-label="${fmt0(eaten)} von ${fmt0(goal)} Kalorien">
          <svg viewBox="0 0 148 148">
            <circle class="ring-track" cx="74" cy="74" r="${R}"/>
            <circle class="ring-bar" cx="74" cy="74" r="${R}"
              stroke-dasharray="${C}" stroke-dashoffset="${C}" data-offset="${C * (1 - pct)}"/>
          </svg>
          <div class="ring-center">
            <div class="big-num">${fmt0(Math.abs(left))}</div>
            <div class="label">${over ? "kcal zu viel" : "kcal übrig"}</div>
          </div>
        </div>
        <div class="cal-stats">
          <div class="cal-stat">
            <div class="label">Gegessen</div>
            <div class="big-num">${fmt0(eaten)}<small>kcal</small></div>
          </div>
          <div class="cal-stat">
            <div class="label">Tagesziel</div>
            <div class="big-num">${fmt0(goal)}<small>kcal</small></div>
          </div>
        </div>
      </div>
      ${macroBars(t, goals)}
    </div>`;
}

export function macroBars(t, goals) {
  const one = (key, label) => {
    const v = t[key], g = goals[key];
    const pct = g > 0 ? Math.min(v / g, 1) : 0;
    return `
      <div class="macro ${key}">
        <span class="label">${label}</span>
        <div class="val">${fmt0(v)}<small> / ${fmt0(g)} g</small></div>
        <div class="bar"><i style="transform:scaleX(0)" data-scale="${pct}"></i></div>
      </div>`;
  };
  return `<div class="macros">${one("protein", "Protein")}${one("carbs", "Kohlenhydrate")}${one("fat", "Fett")}</div>`;
}

/** Startet Ring- und Balkenanimationen nach dem Einfügen ins DOM. */
export function animateMeters(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll("[data-offset]").forEach((el) => el.setAttribute("stroke-dashoffset", el.dataset.offset));
    root.querySelectorAll("[data-scale]").forEach((el) => { el.style.transform = `scaleX(${el.dataset.scale})`; });
  }));
}

/**
 * Mahlzeiten-Gruppen. `detailed` zeigt die Einträge (Ernährung), sonst kompakt (Dashboard).
 */
export function mealGroups(entries, { detailed = false } = {}) {
  return MEAL_TYPES.map((m) => {
    const list = entries.filter((e) => e.meal_type === m.id);
    const t = sumMacros(list);
    const names = list.map((e) => e.meal_name).join(", ");
    return `
      <div class="card card-tight meal-group ${detailed ? "" : "card-pressable"}" data-meal="${m.id}">
        <div class="meal-head" ${detailed ? "" : 'role="button" tabindex="0"'}>
          <span class="meal-icon" aria-hidden="true">${m.icon}</span>
          <span class="grow">
            <div class="title">${m.label}</div>
            <div class="sub">${list.length ? (detailed ? `${fmt0(t.protein)} P · ${fmt0(t.carbs)} K · ${fmt0(t.fat)} F` : esc(names)) : "Noch nichts eingetragen"}</div>
          </span>
          ${list.length ? `<span class="kcal">${fmt0(t.calories)} kcal</span>` : ""}
          <button class="add" type="button" data-add-meal="${m.id}" aria-label="${m.label} hinzufügen">${icons.plus}</button>
        </div>
        ${detailed && list.length ? `
          <div class="meal-entries">
            ${list.map((e) => `
              <button class="entry" type="button" data-entry="${esc(e.id)}">
                <span class="entry-thumb" data-thumb="${esc(e.image_url ?? "")}"></span>
                <span class="grow">
                  <div class="name">${esc(e.meal_name)}</div>
                  <div class="macro-line">${timeOf(e.consumed_at)} · ${fmt1(e.protein)} P · ${fmt1(e.carbs)} K · ${fmt1(e.fat)} F</div>
                </span>
                <span class="kcal">${fmt0(e.calories)}</span>
              </button>`).join("")}
          </div>` : ""}
      </div>`;
  }).join("");
}

export function demoBanner() {
  return state.demo
    ? `<div class="demo-banner"><b>Demo</b> Beispieldaten – trage Supabase in <code>config.js</code> ein, um zu speichern.</div>`
    : "";
}

export function skeleton(heights = [200, 90, 64, 64]) {
  return heights.map((hgt) => `<div class="skeleton" style="height:${hgt}px;margin-bottom:12px;border-radius:22px"></div>`).join("");
}

/** Lädt signierte Bild-URLs für Vorschaubilder; ohne Bild bleibt ein neutrales Feld. */
export async function loadThumbs(root) {
  const { imageUrl } = await import("../supabase.js");
  root.querySelectorAll("[data-thumb]").forEach(async (el) => {
    const path = el.dataset.thumb;
    if (!path) {
      el.innerHTML = `<span style="display:grid;place-items:center;height:100%;color:var(--text-3)">${icons.food.replace("<svg", '<svg width="20" height="20"')}</span>`;
      return;
    }
    const url = await imageUrl(path);
    if (url) el.style.backgroundImage = `url('${url}')`;
  });
}
