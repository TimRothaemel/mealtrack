// Datenzugriff: Supabase-Client, Auth, Tabellen, Storage und Edge Function.
// Ist kein Backend konfiguriert, liefert die Schicht Beispieldaten (nur lesend).

import { SUPABASE_URL, SUPABASE_ANON_KEY, IMAGE_BUCKET, ANALYZE_FUNCTION } from "./config.js";
import { toDateKey, addDays, dayRange, uuid } from "./utils.js";

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client = null;

export class DemoModeError extends Error {
  constructor() {
    super("Demo-Modus: Verbinde Supabase, um Daten zu speichern.");
    this.name = "DemoModeError";
  }
}

export async function initClient() {
  if (!isConfigured) return null;
  if (client) return client;
  const { createClient } = await import("@supabase/supabase-js");
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: "mealtrack-auth",
    },
  });
  return client;
}

function must(result) {
  if (result.error) throw normalizeError(result.error);
  return result.data;
}

function normalizeError(err) {
  const msg = err?.message || String(err);
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return new Error("Keine Verbindung. Bitte prüfe dein Internet.");
  if (/Invalid login credentials/i.test(msg)) return new Error("E-Mail oder Passwort ist falsch.");
  if (/Email not confirmed/i.test(msg)) return new Error("Bitte bestätige zuerst deine E-Mail-Adresse.");
  if (/User already registered/i.test(msg)) return new Error("Für diese E-Mail gibt es bereits ein Konto.");
  if (/duplicate key|23505/i.test(msg + (err?.code ?? ""))) return new Error("Für dieses Datum gibt es bereits einen Eintrag.");
  if (/Password should be/i.test(msg)) return new Error("Das Passwort muss mindestens 6 Zeichen haben.");
  return new Error(msg);
}

function guard() {
  if (!client) throw new DemoModeError();
}

async function uid() {
  const { data } = await client.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new Error("Nicht angemeldet.");
  return id;
}

// ─────────────────────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────────────────────
export const auth = {
  async session() {
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data.session;
  },
  onChange(cb) {
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((_event, session) => cb(session));
    return () => data.subscription.unsubscribe();
  },
  async signIn(email, password) {
    guard();
    return must(await client.auth.signInWithPassword({ email, password }));
  },
  async signUp(email, password) {
    guard();
    return must(await client.auth.signUp({ email, password }));
  },
  async signOut() {
    if (!client) return;
    await client.auth.signOut();
  },
  async userEmail() {
    if (!client) return "demo@mealtrack.app";
    const { data } = await client.auth.getSession();
    return data.session?.user?.email ?? "";
  },
};

// ─────────────────────────────────────────────────────────────
// Profil
// ─────────────────────────────────────────────────────────────
export async function getProfile() {
  if (!client) return structuredClone(demo.profile);
  const id = await uid();
  const data = must(await client.from("profiles").select("*").eq("id", id).maybeSingle());
  if (data) return data;
  // Falls der Trigger (z. B. bei Altkonten) kein Profil angelegt hat
  return must(await client.from("profiles").insert({ id }).select().single());
}

export async function updateProfile(patch) {
  guard();
  return must(await client.from("profiles").update(patch).eq("id", await uid()).select().single());
}

// ─────────────────────────────────────────────────────────────
// Mahlzeiten
// ─────────────────────────────────────────────────────────────
const ENTRY_SELECT = "id, meal_name, meal_type, image_url, calories, protein, carbs, fat, consumed_at, food_items(id, name, amount_g, calories, protein, carbs, fat)";

export async function listFoodEntries(fromKey, toKey = fromKey) {
  const [from] = dayRange(fromKey);
  const [, to] = dayRange(toKey);
  if (!client) {
    return demo.entries()
      .filter((e) => e.consumed_at >= from && e.consumed_at < to)
      .sort((a, b) => a.consumed_at.localeCompare(b.consumed_at));
  }
  return must(
    await client.from("food_entries").select(ENTRY_SELECT)
      .gte("consumed_at", from).lt("consumed_at", to)
      .order("consumed_at", { ascending: true }),
  );
}

/** Speichert Mahlzeit + Positionen atomar über die RPC save_food_entry. */
export async function saveFoodEntry(entry, items) {
  guard();
  return must(await client.rpc("save_food_entry", { entry, items }));
}

export async function deleteFoodEntry(entry) {
  guard();
  must(await client.from("food_entries").delete().eq("id", entry.id));
  if (entry.image_url) {
    // Bild aufräumen; Fehler hier blockieren das Löschen nicht
    await client.storage.from(IMAGE_BUCKET).remove([entry.image_url]).catch(() => {});
    imageUrlCache.delete(entry.image_url);
  }
}

// ─────────────────────────────────────────────────────────────
// Bilder (privater Bucket, signierte URLs)
// ─────────────────────────────────────────────────────────────
const imageUrlCache = new Map();

export async function uploadFoodImage(blob) {
  guard();
  const path = `${await uid()}/${uuid()}.jpg`;
  must(await client.storage.from(IMAGE_BUCKET).upload(path, blob, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  }));
  return path;
}

export async function removeFoodImage(path) {
  if (!client || !path) return;
  await client.storage.from(IMAGE_BUCKET).remove([path]).catch(() => {});
  imageUrlCache.delete(path);
}

export async function imageUrl(path) {
  if (!path) return null;
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  if (!client) return null;
  const hit = imageUrlCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await client.storage.from(IMAGE_BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  imageUrlCache.set(path, { url: data.signedUrl, exp: Date.now() + 3500_000 });
  return data.signedUrl;
}

// ─────────────────────────────────────────────────────────────
// Gewicht
// ─────────────────────────────────────────────────────────────
export async function listWeights() {
  if (!client) return structuredClone(demo.weights);
  return must(
    await client.from("weight_entries").select("id, weight_kg, recorded_at")
      .order("recorded_at", { ascending: true }),
  );
}

/** Ein Eintrag pro Tag: gleicher Tag überschreibt den vorhandenen Wert. */
export async function saveWeight({ id, weight_kg, recorded_at }) {
  guard();
  if (id) {
    return must(await client.from("weight_entries")
      .update({ weight_kg, recorded_at }).eq("id", id).select().single());
  }
  return must(await client.from("weight_entries")
    .upsert({ weight_kg, recorded_at }, { onConflict: "user_id,recorded_at" })
    .select().single());
}

export async function deleteWeight(id) {
  guard();
  must(await client.from("weight_entries").delete().eq("id", id));
}

// ─────────────────────────────────────────────────────────────
// KI-Analyse über Edge Function (nie direkt Gemini aus dem Frontend)
// ─────────────────────────────────────────────────────────────
export async function analyzeFood(base64, mimeType = "image/jpeg") {
  guard();
  const { data, error } = await client.functions.invoke(ANALYZE_FUNCTION, {
    body: { image: base64, mime_type: mimeType },
  });
  if (error) {
    let message = "Analyse fehlgeschlagen. Bitte erneut versuchen.";
    try {
      const body = await error.context?.json?.();
      if (body?.error) message = body.error;
    } catch { /* Antwort ohne JSON */ }
    if (/Failed to send|fetch/i.test(error.message)) message = "Keine Verbindung zur Analyse.";
    throw new Error(message);
  }
  return data;
}

// ─────────────────────────────────────────────────────────────
// Beispieldaten – nur ohne Backend-Konfiguration
// ─────────────────────────────────────────────────────────────
const demo = {
  profile: {
    id: "demo",
    age: 29,
    height_cm: 182,
    current_weight: 81.4,
    target_weight: 77,
    activity_level: "moderate",
    daily_calorie_goal: 2300,
    protein_goal: 160,
    carbs_goal: 230,
    fat_goal: 75,
  },
  weights: (() => {
    const out = [];
    const today = toDateKey();
    let w = 84.2;
    for (let i = 95; i >= 0; i--) {
      if (i % 3 === 1 && i > 10) continue;
      w += -0.032 + Math.sin(i * 1.7) * 0.18;
      out.push({ id: `w${i}`, weight_kg: Math.round(w * 10) / 10, recorded_at: addDays(today, -i) });
    }
    return out;
  })(),
  entries() {
    const make = (dayOffset, hour, type, name, items) => {
      const d = new Date();
      d.setDate(d.getDate() - dayOffset);
      d.setHours(hour, 12, 0, 0);
      const t = items.reduce((s, i) => ({
        calories: s.calories + i.calories, protein: s.protein + i.protein,
        carbs: s.carbs + i.carbs, fat: s.fat + i.fat,
      }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
      return {
        id: `e${dayOffset}${hour}`, meal_name: name, meal_type: type, image_url: null,
        consumed_at: d.toISOString(), ...t,
        food_items: items.map((i, n) => ({ id: `i${dayOffset}${hour}${n}`, ...i })),
      };
    };
    const list = [];
    for (let day = 0; day < 6; day++) {
      list.push(make(day, 8, "breakfast", "Skyr mit Beeren und Haferflocken", [
        { name: "Skyr", amount_g: 250, calories: 158, protein: 28, carbs: 10, fat: 0.5 },
        { name: "Heidelbeeren", amount_g: 80, calories: 46, protein: 0.5, carbs: 10, fat: 0.3 },
        { name: "Haferflocken", amount_g: 40, calories: 150, protein: 5, carbs: 24, fat: 3 },
      ]));
      list.push(make(day, 13, "lunch", "Hähnchen mit Reis", [
        { name: "Hähnchenbrust", amount_g: 150, calories: 248, protein: 46, carbs: 0, fat: 5 },
        { name: "Basmatireis", amount_g: 180, calories: 234, protein: 5, carbs: 51, fat: 0.5 },
        { name: "Brokkoli", amount_g: 120, calories: 41, protein: 3.4, carbs: 4, fat: 0.5 },
      ]));
      if (day > 0) {
        list.push(make(day, 19, "dinner", "Vollkornpasta mit Tomatensoße", [
          { name: "Vollkornpasta", amount_g: 110, calories: 385, protein: 15, carbs: 70, fat: 2.5 },
          { name: "Tomatensoße", amount_g: 150, calories: 90, protein: 2, carbs: 12, fat: 3.5 },
          { name: "Parmesan", amount_g: 15, calories: 60, protein: 5, carbs: 0, fat: 4.3 },
        ]));
      }
      list.push(make(day, 16, "snack", "Banane", [
        { name: "Banane", amount_g: 120, calories: 107, protein: 1.3, carbs: 24, fat: 0.4 },
      ]));
    }
    return list;
  },
};
