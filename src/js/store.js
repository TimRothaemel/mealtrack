// Zentraler App-Zustand mit einfachem Event-System.
// Screens lesen hier, Aktionen schreiben über die Datenebene und benachrichtigen.

import * as db from "./supabase.js";
import { toDateKey, addDays } from "./utils.js";

const listeners = new Map();

export const state = {
  demo: !db.isConfigured,
  profile: null,
  weights: [],           // aufsteigend nach Datum
  days: new Map(),       // dateKey -> food_entries[]
  foodDate: toDateKey(), // gewählter Tag im Ernährungsbereich
};

export function on(event, cb) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(cb);
  return () => listeners.get(event).delete(cb);
}

export function emit(event, payload) {
  listeners.get(event)?.forEach((cb) => {
    try { cb(payload); } catch (err) { console.error(err); }
  });
}

// ── Laden ─────────────────────────────────────────────────────
export async function loadProfile() {
  state.profile = await db.getProfile();
  emit("profile");
  return state.profile;
}

export async function loadWeights() {
  state.weights = await db.listWeights();
  emit("weights");
  return state.weights;
}

export async function loadDay(key, { force = false } = {}) {
  if (!force && state.days.has(key)) return state.days.get(key);
  const entries = await db.listFoodEntries(key);
  state.days.set(key, entries);
  emit("day", key);
  return entries;
}

/** Lädt mehrere Tage in einer Abfrage (z. B. für den Wochenstreifen). */
export async function loadRange(fromKey, toKey) {
  const entries = await db.listFoodEntries(fromKey, toKey);
  for (let k = fromKey; k <= toKey; k = addDays(k, 1)) state.days.set(k, []);
  for (const e of entries) {
    const k = toDateKey(e.consumed_at);
    if (state.days.has(k)) state.days.get(k).push(e);
  }
  emit("day", null);
}

export async function loadAll() {
  await Promise.all([loadProfile(), loadWeights(), loadDay(toDateKey(), { force: true })]);
}

export function reset() {
  state.profile = null;
  state.weights = [];
  state.days.clear();
  state.foodDate = toDateKey();
}

// ── Aktionen ──────────────────────────────────────────────────
export async function saveFood({ entry, items, imageBlob }) {
  let image_url = entry.image_url ?? null;
  if (imageBlob) image_url = await db.uploadFoodImage(imageBlob);
  const previousKey = entry.id ? findEntryDay(entry.id) : null;
  let id;
  try {
    id = await db.saveFoodEntry({ ...entry, image_url }, items);
  } catch (err) {
    // Hochgeladenes Bild nicht verwaist zurücklassen
    if (imageBlob && image_url) await db.removeFoodImage(image_url);
    throw err;
  }
  const key = toDateKey(entry.consumed_at);
  await loadDay(key, { force: true });
  if (previousKey && previousKey !== key) await loadDay(previousKey, { force: true });
  emit("food-changed", key);
  return id;
}

export async function deleteFood(entry) {
  await db.deleteFoodEntry(entry);
  const key = toDateKey(entry.consumed_at);
  await loadDay(key, { force: true });
  emit("food-changed", key);
}

export async function saveWeight(data) {
  await db.saveWeight(data);
  await loadWeights();
  await syncCurrentWeight();
}

export async function deleteWeight(id) {
  await db.deleteWeight(id);
  await loadWeights();
  await syncCurrentWeight();
}

export async function saveProfile(patch) {
  state.profile = await db.updateProfile(patch);
  emit("profile");
}

/** Hält profiles.current_weight mit dem neuesten Gewichtseintrag synchron. */
async function syncCurrentWeight() {
  const latest = state.weights.at(-1);
  if (!latest || !state.profile) return;
  if (Number(state.profile.current_weight) === Number(latest.weight_kg)) return;
  try {
    state.profile = await db.updateProfile({ current_weight: latest.weight_kg });
    emit("profile");
  } catch (err) {
    console.warn("current_weight nicht aktualisiert", err);
  }
}

function findEntryDay(id) {
  for (const [key, list] of state.days) if (list.some((e) => e.id === id)) return key;
  return null;
}

// ── Abgeleitete Werte ────────────────────────────────────────
export function goals() {
  const p = state.profile ?? {};
  return {
    calories: Number(p.daily_calorie_goal) || 2200,
    protein: Number(p.protein_goal) || 0,
    carbs: Number(p.carbs_goal) || 0,
    fat: Number(p.fat_goal) || 0,
  };
}
