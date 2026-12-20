// Öffentliche Projektkonfiguration.
// Die Supabase-URL und der Publishable/Anon-Key sind für das Frontend gedacht
// und dürfen hier stehen – der Zugriff wird über Row Level Security geschützt.
// Der Gemini-Key gehört NIEMALS hierher, sondern als Secret in die Edge Function.
//
// Solange beide Werte leer sind, startet die App im Demo-Modus mit Beispieldaten.

export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";

export const IMAGE_BUCKET = "food-images";
export const ANALYZE_FUNCTION = "analyze-food";
