// Profil & Ziele: Körperdaten und Tagesziele, automatisch gespeichert.

import * as store from "./store.js";
import { auth } from "./supabase.js";
import { toast, showError } from "./components/toast.js";
import { confirmSheet } from "./components/bottom-sheet.js";
import { demoBanner } from "./components/ui.js";
import { $, esc, parseNum, fmt0, debounce } from "./utils.js";

const ACTIVITY = [
  { id: "sedentary", label: "Kaum aktiv" },
  { id: "light", label: "Leicht aktiv" },
  { id: "moderate", label: "Mäßig aktiv" },
  { id: "active", label: "Sehr aktiv" },
  { id: "very_active", label: "Extrem aktiv" },
];

// Feldregeln (entsprechen den Constraints in der Migration)
const FIELDS = {
  age: { min: 10, max: 120, int: true },
  height_cm: { min: 100, max: 250 },
  current_weight: { min: 20, max: 400 },
  target_weight: { min: 20, max: 400 },
  daily_calorie_goal: { min: 500, max: 10000, int: true, required: true },
  protein_goal: { min: 0, max: 1000, int: true, required: true },
  carbs_goal: { min: 0, max: 1500, int: true, required: true },
  fat_goal: { min: 0, max: 1000, int: true, required: true },
};

let root;
let pending = {};

export function mountProfile(el) {
  root = el;
  root.innerHTML = `<div class="screen-inner">
    <header class="screen-header">
      <div>
        <p class="screen-eyebrow" data-email></p>
        <h1 class="screen-title">Profil</h1>
      </div>
    </header>
    <div data-content></div>
  </div>`;
  store.on("profile", () => { if (!root.contains(document.activeElement)) render(); });
}

const row = (key, label, unit, value, mode = "decimal") => `
  <label class="list-row">
    <span class="grow">${label}</span>
    <input class="inline" data-field="${key}" inputmode="${mode}" enterkeyhint="done" placeholder="–"
      value="${value == null || value === "" ? "" : esc(String(value).replace(".", ","))}" autocomplete="off">
    <span class="unit">${unit}</span>
  </label>`;

export async function render() {
  if (!root || !store.state.profile) return;
  const p = store.state.profile;
  $("[data-email]", root).textContent = await auth.userEmail();

  $("[data-content]", root).innerHTML = `
    ${demoBanner()}
    <section class="section">
      <div class="section-head"><h2 class="section-title">Körper</h2></div>
      <div class="list">
        ${row("age", "Alter", "J.", p.age, "numeric")}
        ${row("height_cm", "Größe", "cm", p.height_cm)}
        ${row("current_weight", "Aktuelles Gewicht", "kg", p.current_weight)}
        ${row("target_weight", "Zielgewicht", "kg", p.target_weight)}
        <label class="list-row">
          <span class="grow">Aktivität</span>
          <select class="inline" data-field="activity_level">
            <option value="">–</option>
            ${ACTIVITY.map((a) => `<option value="${a.id}" ${p.activity_level === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </label>
      </div>
      <p class="list-caption">Das aktuelle Gewicht wird automatisch aus deinem neuesten Eintrag übernommen.</p>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">Tagesziele</h2></div>
      <div class="list">
        ${row("daily_calorie_goal", "Kalorien", "kcal", p.daily_calorie_goal, "numeric")}
        ${row("protein_goal", '<i class="dot" style="--c:var(--protein)"></i>Protein', "g", p.protein_goal, "numeric")}
        ${row("carbs_goal", '<i class="dot" style="--c:var(--carbs)"></i>Kohlenhydrate', "g", p.carbs_goal, "numeric")}
        ${row("fat_goal", '<i class="dot" style="--c:var(--fat)"></i>Fett', "g", p.fat_goal, "numeric")}
      </div>
      <p class="list-caption" data-macro-check></p>
    </section>

    <section class="section">
      <div class="list">
        <button class="list-row" type="button" data-signout style="color:var(--danger);justify-content:center">Abmelden</button>
      </div>
      <p class="list-caption" style="text-align:center;margin-top:24px">Mealtrack · KI-Werte sind Schätzungen</p>
    </section>`;

  updateMacroCheck();

  const content = $("[data-content]", root);
  content.querySelectorAll("[data-field]").forEach((input) => {
    const commit = () => queue(input);
    input.addEventListener(input.tagName === "SELECT" ? "change" : "blur", commit);
    if (input.tagName === "INPUT") {
      input.addEventListener("focus", () => input.select());
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
      input.addEventListener("input", updateMacroCheck);
    }
  });
  content.querySelector("[data-signout]").addEventListener("click", signOut);
}

function readValue(input) {
  const key = input.dataset.field;
  if (key === "activity_level") return { ok: true, value: input.value || null };
  const rule = FIELDS[key];
  const raw = input.value.trim();
  if (!raw) return rule.required ? { ok: false } : { ok: true, value: null };
  let v = parseNum(raw);
  if (!Number.isFinite(v) || v < rule.min || v > rule.max) return { ok: false, msg: `Bitte einen Wert zwischen ${rule.min} und ${rule.max} eingeben.` };
  if (rule.int) v = Math.round(v);
  return { ok: true, value: v };
}

function queue(input) {
  const key = input.dataset.field;
  const res = readValue(input);
  const current = store.state.profile[key];
  if (!res.ok) {
    toast(res.msg ?? "Dieses Feld darf nicht leer sein.", { error: true });
    input.value = current == null ? "" : String(current).replace(".", ",");
    updateMacroCheck();
    return;
  }
  if (String(res.value ?? "") === String(current ?? "")) return;
  pending[key] = res.value;
  flush();
}

const flush = debounce(async () => {
  const patch = pending;
  pending = {};
  if (!Object.keys(patch).length) return;
  try {
    await store.saveProfile(patch);
    toast("Gespeichert");
  } catch (err) {
    showError(err);
    render();
  }
}, 250);

function updateMacroCheck() {
  const el = $("[data-macro-check]", root);
  if (!el) return;
  const val = (k) => parseNum($(`[data-field="${k}"]`, root)?.value) || 0;
  const kcal = val("protein_goal") * 4 + val("carbs_goal") * 4 + val("fat_goal") * 9;
  const goal = val("daily_calorie_goal");
  const diff = kcal - goal;
  el.textContent = `Deine Makroziele ergeben ${fmt0(kcal)} kcal` +
    (goal && Math.abs(diff) > 50 ? ` – ${fmt0(Math.abs(diff))} kcal ${diff > 0 ? "über" : "unter"} dem Kalorienziel.` : ".");
}

async function signOut() {
  const ok = await confirmSheet({ title: "Abmelden?", confirmLabel: "Abmelden" });
  if (!ok) return;
  await auth.signOut();
}
