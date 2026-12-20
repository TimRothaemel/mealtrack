// Supabase Edge Function: analyze-food
// Nimmt ein Essensfoto (Base64) entgegen, prüft Auth und Größe,
// ruft die Google Gemini API auf und gibt validiertes JSON zurück.
// Der Gemini-Key liegt ausschließlich als Supabase Secret vor.

import { createClient } from "npm:@supabase/supabase-js@2";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "*")
  .split(",").map((s) => s.trim()).filter(Boolean);

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB nach Dekodierung
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = ALLOWED_ORIGINS.includes("*")
    ? "*"
    : origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] ?? "";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

const PROMPT = `Du bist Ernährungsexperte. Analysiere das Foto einer Mahlzeit.
Erkenne jedes sichtbare Lebensmittel einzeln, schätze die Portion in Gramm
und berechne Kalorien (kcal), Protein, Kohlenhydrate und Fett in Gramm für genau diese Portion.
Berücksichtige typische Zubereitung (Öl, Soßen), wenn sie sichtbar oder sehr wahrscheinlich ist.
Benenne Lebensmittel und Mahlzeit kurz auf Deutsch.
confidence: "high" bei klar erkennbaren Portionen, "medium" bei üblichen Unsicherheiten,
"low" wenn das Bild unscharf ist oder Mengen kaum abschätzbar sind.
Wenn auf dem Bild kein Essen zu sehen ist, gib foods als leeres Array zurück und confidence "low".`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    meal_name: { type: "STRING" },
    foods: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          amount_g: { type: "NUMBER" },
          calories: { type: "NUMBER" },
          protein: { type: "NUMBER" },
          carbs: { type: "NUMBER" },
          fat: { type: "NUMBER" },
        },
        required: ["name", "amount_g", "calories", "protein", "carbs", "fat"],
      },
    },
    confidence: { type: "STRING", enum: ["low", "medium", "high"] },
  },
  required: ["meal_name", "foods", "confidence"],
};

type Food = { name: string; amount_g: number; calories: number; protein: number; carbs: number; fat: number };

const num = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 10) / 10, max);
};

function sanitize(raw: any) {
  const foods: Food[] = (Array.isArray(raw?.foods) ? raw.foods : [])
    .slice(0, 30)
    .map((f: any) => ({
      name: String(f?.name ?? "Lebensmittel").trim().slice(0, 120) || "Lebensmittel",
      amount_g: num(f?.amount_g, 5000),
      calories: Math.round(num(f?.calories, 10000)),
      protein: num(f?.protein, 1000),
      carbs: num(f?.carbs, 1000),
      fat: num(f?.fat, 1000),
    }));
  const total = foods.reduce(
    (t, f) => ({
      calories: t.calories + f.calories,
      protein: Math.round((t.protein + f.protein) * 10) / 10,
      carbs: Math.round((t.carbs + f.carbs) * 10) / 10,
      fat: Math.round((t.fat + f.fat) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const confidence = ["low", "medium", "high"].includes(raw?.confidence) ? raw.confidence : "low";
  const meal_name = String(raw?.meal_name ?? "").trim().slice(0, 120) || foods[0]?.name || "Mahlzeit";
  return { meal_name, foods, total, confidence };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "Methode nicht erlaubt" }, 405, origin);

  if (!GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY fehlt");
    return json({ error: "Server ist nicht konfiguriert" }, 500, origin);
  }

  // ── Authentifizierung ────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Nicht angemeldet" }, 401, origin);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.slice(7));
  if (authError || !user) return json({ error: "Sitzung ungültig" }, 401, origin);

  // ── Eingabe validieren ───────────────────────────────────
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_IMAGE_BYTES * 1.4 + 1024) {
    return json({ error: "Bild ist zu groß (max. 4 MB)" }, 413, origin);
  }

  let body: { image?: string; mime_type?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ungültige Anfrage" }, 400, origin);
  }

  const mime = body.mime_type ?? "image/jpeg";
  if (!ALLOWED_MIME.has(mime)) return json({ error: "Bildformat nicht unterstützt" }, 415, origin);

  const image = (body.image ?? "").replace(/^data:[^;]+;base64,/, "");
  if (!image || !/^[A-Za-z0-9+/=\s]+$/.test(image)) {
    return json({ error: "Kein gültiges Bild übermittelt" }, 400, origin);
  }
  const approxBytes = Math.floor((image.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) return json({ error: "Bild ist zu groß (max. 4 MB)" }, 413, origin);

  // ── Gemini aufrufen ──────────────────────────────────────
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { inline_data: { mime_type: mime, data: image } },
              { text: PROMPT },
            ],
          }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      },
    );

    if (!res.ok) {
      const detail = await res.text();
      console.error("Gemini-Fehler", res.status, detail.slice(0, 500));
      const status = res.status === 429 ? 429 : 502;
      return json({
        error: status === 429 ? "Zu viele Anfragen – bitte kurz warten" : "Analyse fehlgeschlagen",
      }, status, origin);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
    if (!text) {
      const reason = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason;
      console.error("Leere Gemini-Antwort", reason);
      return json({ error: "Das Bild konnte nicht analysiert werden" }, 422, origin);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.error("Kein gültiges JSON", text.slice(0, 300));
      return json({ error: "Antwort der KI war unlesbar" }, 502, origin);
    }

    const result = sanitize(parsed);
    if (result.foods.length === 0) {
      return json({ error: "Auf dem Foto wurde kein Essen erkannt" }, 422, origin);
    }
    return json(result, 200, origin);
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    console.error("Analysefehler", err);
    return json({ error: aborted ? "Zeitüberschreitung bei der Analyse" : "Analyse fehlgeschlagen" }, 504, origin);
  } finally {
    clearTimeout(timeout);
  }
});
