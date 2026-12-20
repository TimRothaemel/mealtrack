# Mealtrack

Minimalistischer Kalorien- und Gewichtstracker für das iPhone. Mahlzeit fotografieren, Nährwerte per KI schätzen lassen, prüfen, speichern. Gewicht mit zwei Tipps eintragen.

Privates Projekt: HTML, CSS und Vanilla JavaScript (ES Modules), Capacitor für iOS, Supabase für Auth, Datenbank, Storage und Edge Functions, Google Gemini für die Fotoanalyse und Chart.js für Diagramme. Kein Framework, kein Build-Schritt.

## Funktionen

- **Home:** Kalorienring (Ziel, gegessen, übrig), Protein/Kohlenhydrate/Fett mit Zielen, letztes Gewicht mit Veränderung und 30-Tage-Trend, Mahlzeiten des Tages
- **Plus-Button:** Bottom Sheet mit Kamera, Galerie, manueller Eingabe und Gewicht
- **Fotoanalyse:** Bild wird verkleinert, über die Edge Function an Gemini geschickt, Ergebnis (Lebensmittel, Gramm, kcal, Makros, Sicherheit) ist vollständig editierbar. Gespeichert wird erst nach Bestätigung. Änderst du die Grammzahl, werden die Nährwerte anteilig angepasst.
- **Ernährung:** Tag wechseln (Pfeile, Wochenstreifen, Datumsauswahl, Wischen), Tagesübersicht, Mahlzeiten bearbeiten, löschen, manuell hinzufügen
- **Verlauf:** Gewichtsdiagramm (7 / 30 / 90 Tage / Gesamt) mit 7-Tage-Durchschnitt und Ziellinie, Veränderung zur Vorwoche, Einträge bearbeiten und löschen
- **Profil:** Alter, Größe, Gewicht, Zielgewicht, Aktivität, Kalorien- und Makroziele (speichert automatisch, prüft Makros gegen das Kalorienziel)
- Light/Dark Mode nach iOS-Einstellung, Safe Areas, Haptik, Tastatur verdeckt keine Felder, PWA-fähig

Ohne Supabase-Konfiguration startet die App im **Demo-Modus** mit Beispieldaten. Speichern ist dort bewusst deaktiviert.

## Projektstruktur

```
src/                         Web-App (Capacitor webDir)
  index.html
  manifest.webmanifest, sw.js, icons/
  css/  themes.css (Tokens, Light/Dark) · style.css (Layout) · components.css
  js/
    app.js                   Start, Auth-Status, Screens
    config.js                Supabase-URL + Publishable Key
    supabase.js              Datenebene: Auth, Tabellen, Storage, Edge Function, Demo-Daten
    store.js                 Zustand, Events, Aktionen
    navigation.js            Tab-Bar und Screenwechsel
    dashboard.js · food.js · weight.js · profile.js · auth.js
    charts.js                Chart.js-Verlauf, SVG-Sparkline
    native.js                Capacitor: Kamera, Haptik, Statusbar, Tastatur
    utils.js · icons.js
    components/
      bottom-sheet.js        iOS-Sheet mit Drag-to-dismiss
      add-sheet.js           Plus-Menü
      food-modal.js          Foto → Analyse → Editor
      weight-modal.js
      ui.js · toast.js
supabase/
  migrations/20261220120000_init.sql   Tabellen, FKs, Indizes, RLS, Storage, RPC
  functions/analyze-food/index.ts      Gemini-Proxy
  config.toml
scripts/ios-permissions.sh             Kamera-/Foto-Texte in die Info.plist
capacitor.config.json
```

## Einrichtung

Voraussetzungen: Node.js 20+, ein Supabase-Projekt, ein Gemini-API-Key ([Google AI Studio](https://aistudio.google.com/apikey)), für iOS ein Mac mit Xcode.

```bash
npm install
```

### 1. Datenbank

```bash
npx supabase login
npx supabase link --project-ref <dein-project-ref>
npx supabase db push
```

Alternativ den Inhalt von `supabase/migrations/20261220120000_init.sql` im SQL-Editor des Dashboards ausführen.

Die Migration legt an:

- `profiles`, `food_entries`, `food_items`, `weight_entries` mit Fremdschlüsseln, Prüfregeln und Indizes
- Row Level Security: jede Tabelle nur für den eigenen Nutzer lesbar und schreibbar (`food_items` über den zugehörigen Eintrag)
- Trigger, der beim Registrieren ein Profil anlegt
- RPC `save_food_entry`, die Mahlzeit und Positionen atomar speichert und die Summen serverseitig berechnet
- privaten Bucket `food-images` (max. 5 MB, nur JPEG/PNG/WebP) mit Zugriff nur auf den eigenen Ordner `<user_id>/…`

Gewicht: ein Eintrag pro Tag. Ein neuer Wert am selben Tag ersetzt den alten.

### 2. Edge Function

```bash
npx supabase secrets set GEMINI_API_KEY=<dein-key>
# optional:
npx supabase secrets set GEMINI_MODEL=gemini-2.5-flash
npx supabase secrets set ALLOWED_ORIGINS=capacitor://localhost,http://localhost:5173

npx supabase functions deploy analyze-food
```

Die Function prüft das JWT, akzeptiert nur JPEG/PNG/WebP bis 4 MB, ruft Gemini mit strukturiertem JSON-Schema auf, validiert und begrenzt alle Zahlen und berechnet die Summen selbst. Der Key liegt nur als Secret vor und taucht weder im Frontend noch im Repository auf.

Antwortformat:

```json
{
  "meal_name": "Hähnchen mit Reis",
  "foods": [{ "name": "Hähnchenbrust", "amount_g": 150, "calories": 248, "protein": 46, "carbs": 0, "fat": 5 }],
  "total": { "calories": 587, "protein": 55, "carbs": 59, "fat": 10 },
  "confidence": "medium"
}
```

### 3. Frontend verbinden

In `src/js/config.js` eintragen (Dashboard → Project Settings → API):

```js
export const SUPABASE_URL = "https://<ref>.supabase.co";
export const SUPABASE_ANON_KEY = "<publishable/anon key>";
```

Der Publishable Key ist für Clients gedacht; geschützt wird über RLS.

Unter Authentication → Providers ist E-Mail/Passwort aktiv. Für die rein private Nutzung kannst du „Confirm email“ ausschalten und nach deiner Registrierung „Allow new users to sign up“ deaktivieren.

### 4. Im Browser testen

```bash
npm run dev        # http://localhost:5173
```

In den Chrome DevTools auf ein iPhone-Profil umschalten. Kamera und Galerie fallen im Browser auf die normale Dateiauswahl zurück.

### 5. iOS-App

```bash
npx cap add ios
npm run ios:permissions     # Kamera-/Foto-Berechtigungstexte setzen
npx cap sync ios
npx cap open ios
```

In Xcode dein Team unter Signing & Capabilities wählen und auf dem iPhone starten. Nach Änderungen an `src/` reicht `npx cap sync ios` (oder `npx cap copy ios`).

App-Icon: `src/icons/icon-1024.png` in Xcode unter `App/Assets.xcassets/AppIcon` einsetzen.

### 6. PWA (optional)

`src/` auf einem beliebigen HTTPS-Host ausliefern (z. B. Netlify) und in Safari „Zum Home-Bildschirm“ wählen. Die Origin dann zu `ALLOWED_ORIGINS` hinzufügen.

## Architektur

- **Datenfluss:** Screens lesen aus `store.state` und rendern bei Events (`profile`, `weights`, `day`). Schreibaktionen laufen über `store.js` → `supabase.js` und laden danach neu – es gibt keine optimistischen oder simulierten Speichervorgänge.
- **Abhängigkeiten ohne Build:** `@supabase/supabase-js` und Chart.js kommen per Import-Map von jsDelivr und werden vom Service Worker gecacht. Capacitor-Plugins werden in der nativen App über `window.Capacitor` angesprochen und brauchen keinen Bundler.
- **Bilder:** clientseitig auf max. 1280 px als JPEG komprimiert, erst nach Bestätigung hochgeladen, über signierte URLs angezeigt und beim Löschen einer Mahlzeit entfernt.
- **Tastatur:** `Keyboard.resize = none`; die Tastaturhöhe wird als CSS-Variable `--keyboard` gesetzt, Sheets rücken nach oben und das fokussierte Feld wird in den sichtbaren Bereich gescrollt.

## Hinweise

Alle KI-Werte sind Schätzungen und ersetzen keine Ernährungsberatung.
