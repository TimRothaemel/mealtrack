// Kleine, framework-freie Helfer für DOM, Datum, Zahlen und Bilder.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** HTML-Escaping für alle Nutzer- und KI-Daten, die per innerHTML landen. */
export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// ── Zahlen ────────────────────────────────────────────────────
const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const fmt0 = (n) => nf0.format(Math.round(Number(n) || 0));
export const fmt1 = (n) => nf1.format(Number(n) || 0);
export const fmtSigned1 = (n) => (n > 0 ? "+" : n < 0 ? "−" : "±") + nf1.format(Math.abs(n));

/** Akzeptiert "72,4" und "72.4". Gibt NaN bei leerer/ungültiger Eingabe. */
export function parseNum(value) {
  if (typeof value === "number") return value;
  const s = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s) return NaN;
  return Number(s);
}

export const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

// ── Datum (immer lokale Zeit) ─────────────────────────────────
export function toDateKey(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export function fromDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

export function dayRange(key) {
  const start = fromDateKey(key);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return [start.toISOString(), end.toISOString()];
}

export function daysBetween(a, b) {
  return Math.round((fromDateKey(b) - fromDateKey(a)) / 86400000);
}

const dfLong = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" });
const dfShort = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" });
const dfWeekday = new Intl.DateTimeFormat("de-DE", { weekday: "short" });
const dfTime = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });

export function relativeDayLabel(key) {
  const today = toDateKey();
  if (key === today) return "Heute";
  if (key === addDays(today, -1)) return "Gestern";
  if (key === addDays(today, 1)) return "Morgen";
  return dfLong.format(fromDateKey(key));
}
export const longDate = (key) => dfLong.format(fromDateKey(key));
export const shortDate = (key) => dfShort.format(fromDateKey(key));
export const weekdayShort = (key) => dfWeekday.format(fromDateKey(key)).replace(".", "");
export const timeOf = (iso) => dfTime.format(new Date(iso));

/** Wert für <input type="datetime-local"> aus Datum + Uhrzeit. */
export function toLocalInput(date) {
  const d = new Date(date);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

// ── Mahlzeiten ────────────────────────────────────────────────
export const MEAL_TYPES = [
  { id: "breakfast", label: "Frühstück", icon: "☕️" },
  { id: "lunch", label: "Mittagessen", icon: "🥗" },
  { id: "dinner", label: "Abendessen", icon: "🍝" },
  { id: "snack", label: "Snacks", icon: "🍎" },
];
export const mealLabel = (id) => MEAL_TYPES.find((m) => m.id === id)?.label ?? "Mahlzeit";

/** Schlägt die Mahlzeit anhand der Uhrzeit vor. */
export function suggestMealType(date = new Date()) {
  const h = new Date(date).getHours();
  if (h >= 4 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 17 && h < 22) return "dinner";
  return "snack";
}

export function sumMacros(list) {
  return list.reduce(
    (t, x) => ({
      calories: t.calories + (Number(x.calories) || 0),
      protein: t.protein + (Number(x.protein) || 0),
      carbs: t.carbs + (Number(x.carbs) || 0),
      fat: t.fat + (Number(x.fat) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

// ── Bilder ────────────────────────────────────────────────────
/**
 * Skaliert ein Bild auf max. `maxSide` Pixel und komprimiert es als JPEG.
 * Spart Upload-Zeit, Speicher und Gemini-Tokens.
 */
export async function compressImage(source, maxSide = 1280, quality = 0.82) {
  const blob = source instanceof Blob ? source : await (await fetch(source)).blob();
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Bild konnte nicht gelesen werden"));
      img.src = URL.createObjectURL(blob);
    });
  }
  const w = bitmap.width, hgt = bitmap.height;
  const scale = Math.min(1, maxSide / Math.max(w, hgt));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const out = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!out) throw new Error("Bild konnte nicht verarbeitet werden");
  return out;
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function uuid() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
