// Mahlzeit erfassen: Foto → KI-Analyse → prüfen/bearbeiten → speichern.
// Wird auch zum manuellen Anlegen und Bearbeiten bestehender Einträge genutzt.

import { openSheet, confirmSheet } from "./bottom-sheet.js";
import { toast, showError } from "./toast.js";
import { icons } from "../icons.js";
import { pickImage, haptic } from "../native.js";
import { analyzeFood, imageUrl, DemoModeError } from "../supabase.js";
import * as store from "../store.js";
import {
  h, esc, fmt0, parseNum, round1, sumMacros, MEAL_TYPES, suggestMealType,
  toLocalInput, compressImage, blobToBase64, fromDateKey, toDateKey,
} from "../utils.js";

const FIELDS = [
  { key: "amount_g", label: "g" },
  { key: "calories", label: "kcal" },
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Kohlenh." },
  { key: "fat", label: "Fett" },
];

const emptyItem = () => ({ name: "", amount_g: 0, calories: 0, protein: 0, carbs: 0, fat: 0 });

/** Standard-Zeitpunkt: jetzt – oder 12:00 am gewählten Tag, wenn nicht heute. */
function defaultTime(dateKey) {
  if (!dateKey || dateKey === toDateKey()) return new Date();
  const d = fromDateKey(dateKey);
  d.setHours(12, 0, 0, 0);
  return d;
}

// ─────────────────────────────────────────────────────────────
// Einstieg: Foto aufnehmen oder auswählen und analysieren
// ─────────────────────────────────────────────────────────────
export async function startPhotoFlow(source, preset = {}) {
  let raw;
  try {
    raw = await pickImage(source);
  } catch (err) {
    return showError(err);
  }
  if (!raw) return;

  let blob;
  try {
    blob = await compressImage(raw);
  } catch (err) {
    return showError(err);
  }

  const previewUrl = URL.createObjectURL(blob);
  const when = defaultTime(preset.dateKey);
  const draft = {
    meal_name: "",
    meal_type: preset.mealType ?? suggestMealType(when),
    consumed_at: when.toISOString(),
    items: [],
    confidence: null,
    imageBlob: blob,
    previewUrl,
  };

  const content = h(`<div></div>`);
  const sheet = openSheet({
    title: "Analyse",
    full: true,
    content,
    left: { label: "Abbrechen", onClick: (s) => s.close() },
    onClose: () => { aborted = true; setTimeout(() => URL.revokeObjectURL(previewUrl), 400); },
  });
  let aborted = false;

  const renderAnalyzing = () => {
    content.innerHTML = `
      <div class="photo-preview is-analyzing" style="background-image:url('${previewUrl}')"></div>
      <div class="analyzing">
        <div class="spinner"></div>
        <div><b style="color:var(--text)">Mahlzeit wird analysiert</b><br>Lebensmittel, Portionen und Nährwerte werden geschätzt.</div>
      </div>`;
  };

  const renderError = (err) => {
    const demo = err instanceof DemoModeError;
    content.innerHTML = `
      <div class="photo-preview" style="background-image:url('${previewUrl}')"></div>
      <div class="error-box">${esc(err.message)}</div>
      <div style="display:grid;gap:10px;margin-top:16px">
        ${demo ? "" : `<button class="btn btn-primary btn-block" data-retry>Erneut analysieren</button>`}
        <button class="btn btn-secondary btn-block" data-manual>Manuell eingeben</button>
      </div>`;
    content.querySelector("[data-retry]")?.addEventListener("click", run);
    content.querySelector("[data-manual]").addEventListener("click", () => {
      draft.items = [emptyItem()];
      mountEditor(sheet, draft, { fromAnalysis: false });
    });
  };

  async function run() {
    renderAnalyzing();
    try {
      const base64 = await blobToBase64(blob);
      const result = await analyzeFood(base64, "image/jpeg");
      if (aborted) return;
      haptic("success");
      draft.meal_name = result.meal_name ?? "";
      draft.items = (result.foods ?? []).map((f) => ({
        name: f.name, amount_g: f.amount_g, calories: f.calories,
        protein: f.protein, carbs: f.carbs, fat: f.fat,
      }));
      if (!draft.items.length) draft.items = [emptyItem()];
      draft.confidence = result.confidence ?? "medium";
      mountEditor(sheet, draft, { fromAnalysis: true });
    } catch (err) {
      if (aborted) return;
      console.error(err);
      renderError(err);
    }
  }

  run();
}

// ─────────────────────────────────────────────────────────────
// Manuell anlegen
// ─────────────────────────────────────────────────────────────
export function openManualFood(preset = {}) {
  const when = defaultTime(preset.dateKey);
  const draft = {
    meal_name: "",
    meal_type: preset.mealType ?? suggestMealType(when),
    consumed_at: when.toISOString(),
    items: [emptyItem()],
    confidence: null,
  };
  const sheet = openSheet({
    title: "Lebensmittel",
    full: true,
    content: h(`<div></div>`),
    left: { label: "Abbrechen", onClick: (s) => s.close() },
  });
  mountEditor(sheet, draft, { fromAnalysis: false, focusName: true });
}

// ─────────────────────────────────────────────────────────────
// Bestehende Mahlzeit bearbeiten
// ─────────────────────────────────────────────────────────────
export function openFoodEditor(entry) {
  const draft = {
    id: entry.id,
    meal_name: entry.meal_name,
    meal_type: entry.meal_type,
    consumed_at: entry.consumed_at,
    image_url: entry.image_url,
    items: (entry.food_items?.length ? entry.food_items : [{
      name: entry.meal_name, amount_g: 0, calories: entry.calories,
      protein: entry.protein, carbs: entry.carbs, fat: entry.fat,
    }]).map(({ name, amount_g, calories, protein, carbs, fat }) => ({ name, amount_g, calories, protein, carbs, fat })),
    confidence: null,
  };
  const sheet = openSheet({
    title: "Mahlzeit",
    full: true,
    content: h(`<div></div>`),
    left: { label: "Abbrechen", onClick: (s) => s.close() },
  });
  mountEditor(sheet, draft, { existing: entry });
}

// ─────────────────────────────────────────────────────────────
// Editor
// ─────────────────────────────────────────────────────────────
function mountEditor(sheet, draft, { fromAnalysis = false, existing = null, focusName = false } = {}) {
  const body = sheet.body;
  let dirty = false;
  let saving = false;

  sheet.el.querySelector(".sheet-header h2").textContent =
    existing ? "Mahlzeit bearbeiten" : fromAnalysis ? "Ergebnis prüfen" : "Lebensmittel hinzufügen";

  const confText = { high: "Hohe Sicherheit", medium: "Mittlere Sicherheit", low: "Geringe Sicherheit" };

  body.innerHTML = `
    ${draft.previewUrl || draft.image_url ? `<div class="photo-preview" data-photo ${draft.previewUrl ? `style="background-image:url('${draft.previewUrl}')"` : ""}></div>` : ""}
    ${fromAnalysis ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:16px">
        <span class="confidence ${esc(draft.confidence)}">${icons.sparkle.replace("<svg", '<svg width="12" height="12"')} ${confText[draft.confidence] ?? "Schätzung"}</span>
        <span class="hint">Alle Werte sind Schätzungen</span>
      </div>` : ""}
    <div class="form-stack">
      <label class="field">
        <span>Name der Mahlzeit</span>
        <input class="input" data-meal-name maxlength="120" placeholder="z. B. Hähnchen mit Reis" value="${esc(draft.meal_name)}" enterkeyhint="done" autocomplete="off">
      </label>
      <div class="field">
        <span>Mahlzeit</span>
        <div class="meal-type-picker" role="radiogroup">
          ${MEAL_TYPES.map((m) => `<button type="button" role="radio" data-type="${m.id}" class="${m.id === draft.meal_type ? "is-active" : ""}" aria-checked="${m.id === draft.meal_type}">${m.label === "Mittagessen" ? "Mittag" : m.label === "Abendessen" ? "Abend" : m.label === "Snacks" ? "Snack" : m.label}</button>`).join("")}
        </div>
      </div>
      <label class="field">
        <span>Zeitpunkt</span>
        <input class="input" type="datetime-local" data-time value="${toLocalInput(draft.consumed_at)}">
      </label>
    </div>
    <div class="totals" data-totals></div>
    <div class="section-head" style="margin-top:8px">
      <h3 class="section-title">Lebensmittel</h3>
    </div>
    <p class="hint" style="margin:-6px 4px 4px">Änderst du die Grammzahl, werden Kalorien und Makros anteilig angepasst.</p>
    <div data-items></div>
    <button type="button" class="btn btn-ghost" data-add-item style="margin-top:8px;padding-left:0">${icons.plus.replace("<svg", '<svg width="18" height="18"')} Lebensmittel hinzufügen</button>
  `;

  // Gespeichertes Bild laden
  if (!draft.previewUrl && draft.image_url) {
    imageUrl(draft.image_url).then((url) => {
      const el = body.querySelector("[data-photo]");
      if (url && el) el.style.backgroundImage = `url('${url}')`;
      else el?.remove();
    });
  }

  const itemsEl = body.querySelector("[data-items]");
  const totalsEl = body.querySelector("[data-totals]");
  const nameInput = body.querySelector("[data-meal-name]");

  nameInput.addEventListener("input", () => { draft.meal_name = nameInput.value; dirty = true; });
  body.querySelector("[data-time]").addEventListener("change", (e) => {
    const d = new Date(e.target.value);
    if (!Number.isNaN(d.getTime())) { draft.consumed_at = d.toISOString(); dirty = true; }
  });
  body.querySelectorAll("[data-type]").forEach((b) => b.addEventListener("click", () => {
    draft.meal_type = b.dataset.type;
    body.querySelectorAll("[data-type]").forEach((x) => {
      x.classList.toggle("is-active", x === b);
      x.setAttribute("aria-checked", String(x === b));
    });
    haptic("light");
    dirty = true;
  }));

  function renderTotals() {
    const t = sumMacros(draft.items);
    totalsEl.innerHTML = `
      <div><span class="label">Kalorien</span><b>${fmt0(t.calories)}</b></div>
      <div><span class="label"><i class="dot" style="--c:var(--protein)"></i>Protein</span><b>${fmt0(t.protein)} g</b></div>
      <div><span class="label"><i class="dot" style="--c:var(--carbs)"></i>Kohlenh.</span><b>${fmt0(t.carbs)} g</b></div>
      <div><span class="label"><i class="dot" style="--c:var(--fat)"></i>Fett</span><b>${fmt0(t.fat)} g</b></div>`;
  }

  function itemRow(item, index) {
    const row = h(`
      <div class="food-item" data-index="${index}">
        <div class="food-item-top">
          <input class="name" data-f="name" maxlength="120" placeholder="Lebensmittel" value="${esc(item.name)}" autocomplete="off" enterkeyhint="next">
          <button type="button" class="remove" data-remove aria-label="Entfernen">${icons.minus}</button>
        </div>
        <div class="food-item-grid">
          ${FIELDS.map((f) => `
            <label class="mini-field">
              <span>${f.label}</span>
              <input data-f="${f.key}" inputmode="decimal" enterkeyhint="next" value="${fmtField(item[f.key], f.key)}" autocomplete="off">
            </label>`).join("")}
        </div>
      </div>`);

    row.querySelector('[data-f="name"]').addEventListener("input", (e) => { item.name = e.target.value; dirty = true; });

    row.querySelectorAll(".mini-field input").forEach((input) => {
      const key = input.dataset.f;
      let amountAtFocus = 0;
      input.addEventListener("focus", () => {
        amountAtFocus = Number(item.amount_g) || 0;
        input.select();
      });
      input.addEventListener("input", () => {
        const v = parseNum(input.value);
        if (Number.isNaN(v) || v < 0) return;
        item[key] = v;
        dirty = true;
        renderTotals();
      });
      input.addEventListener("change", () => {
        const v = parseNum(input.value);
        if (Number.isNaN(v) || v < 0) {
          input.value = fmtField(item[key], key);
          return;
        }
        // Grammzahl geändert: Nährwerte anteilig skalieren
        if (key === "amount_g" && amountAtFocus > 0 && v !== amountAtFocus) {
          const factor = v / amountAtFocus;
          for (const k of ["calories", "protein", "carbs", "fat"]) {
            item[k] = round1(Number(item[k]) * factor);
            row.querySelector(`[data-f="${k}"]`).value = fmtField(item[k], k);
          }
          renderTotals();
        }
        amountAtFocus = Number(item.amount_g) || 0;
      });
    });

    row.querySelector("[data-remove]").addEventListener("click", () => {
      if (draft.items.length === 1) {
        Object.assign(item, emptyItem());
      } else {
        draft.items.splice(draft.items.indexOf(item), 1);
      }
      haptic("light");
      dirty = true;
      renderItems();
    });
    return row;
  }

  function renderItems() {
    itemsEl.replaceChildren(...draft.items.map(itemRow));
    renderTotals();
  }

  body.querySelector("[data-add-item]").addEventListener("click", () => {
    draft.items.push(emptyItem());
    renderItems();
    const last = itemsEl.lastElementChild?.querySelector(".name");
    last?.focus();
    last?.scrollIntoView({ block: "center", behavior: "smooth" });
  });

  renderItems();

  // ── Footer ────────────────────────────────────────────────
  const footer = h(`
    <div style="display:grid;grid-template-columns:${existing ? "auto 1fr" : "1fr"};gap:10px">
      ${existing ? `<button class="btn btn-danger" data-delete aria-label="Löschen" style="padding:0 16px">${icons.trash}</button>` : ""}
      <button class="btn btn-primary btn-block" data-save>${existing ? "Änderungen speichern" : "Speichern"}</button>
    </div>`);
  sheet.footer?.remove();
  const footerWrap = h(`<footer class="sheet-footer"></footer>`);
  footerWrap.append(footer);
  sheet.el.append(footerWrap);
  sheet.footer = footerWrap;

  const saveBtn = footer.querySelector("[data-save]");
  saveBtn.addEventListener("click", save);
  footer.querySelector("[data-delete]")?.addEventListener("click", async () => {
    const ok = await confirmSheet({ title: "Mahlzeit löschen?", message: "Dieser Eintrag wird dauerhaft entfernt." });
    if (!ok) return;
    try {
      await store.deleteFood(existing);
      toast("Mahlzeit gelöscht");
      sheet.close(true);
    } catch (err) { showError(err); }
  });

  // Ungespeicherte Änderungen nicht versehentlich verwerfen
  const guardClose = () => {
    if (saving) return false;
    if (!dirty && !fromAnalysis) return true;
    confirmSheet({
      title: "Änderungen verwerfen?",
      message: "Die Mahlzeit wurde noch nicht gespeichert.",
      confirmLabel: "Verwerfen",
    }).then((ok) => { if (ok) sheet.close(true); });
    return false;
  };
  sheet.canClose = guardClose;

  async function save() {
    const items = draft.items
      .map((i) => ({ ...i, name: String(i.name ?? "").trim() }))
      .filter((i) => i.name || Number(i.calories) > 0);

    if (!items.length) return toast("Füge mindestens ein Lebensmittel hinzu.", { error: true });
    items.forEach((i) => { if (!i.name) i.name = "Lebensmittel"; });
    const mealName = draft.meal_name.trim() || items.map((i) => i.name).slice(0, 2).join(" & ");

    saving = true;
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<span class="spinner"></span>`;
    try {
      await store.saveFood({
        entry: {
          id: draft.id ?? null,
          meal_name: mealName.slice(0, 120),
          meal_type: draft.meal_type,
          consumed_at: draft.consumed_at,
          image_url: draft.image_url ?? null,
        },
        items: items.map((i) => ({
          name: i.name.slice(0, 120),
          amount_g: round1(i.amount_g), calories: round1(i.calories),
          protein: round1(i.protein), carbs: round1(i.carbs), fat: round1(i.fat),
        })),
        imageBlob: draft.imageBlob ?? null,
      });
      haptic("success");
      toast(existing ? "Gespeichert" : "Mahlzeit hinzugefügt");
      saving = false;
      sheet.close(true);
    } catch (err) {
      saving = false;
      saveBtn.disabled = false;
      saveBtn.textContent = existing ? "Änderungen speichern" : "Speichern";
      showError(err);
    }
  }

  if (focusName) setTimeout(() => itemsEl.querySelector(".name")?.focus(), 350);
}

function fmtField(v, key) {
  const n = Number(v) || 0;
  if (key === "calories" || key === "amount_g") return String(Math.round(n));
  return String(round1(n)).replace(".", ",");
}
