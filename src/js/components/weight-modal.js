// Gewicht eintragen oder bearbeiten – großes Zahlenfeld, Datum, speichern.

import { openSheet, confirmSheet } from "./bottom-sheet.js";
import { toast, showError } from "./toast.js";
import { haptic } from "../native.js";
import { icons } from "../icons.js";
import * as store from "../store.js";
import { h, esc, parseNum, toDateKey, round1 } from "../utils.js";

export function openWeightSheet(existing = null) {
  const last = store.state.weights.at(-1);
  const start = existing?.weight_kg ?? last?.weight_kg ?? store.state.profile?.current_weight ?? "";
  const startDate = existing?.recorded_at ?? toDateKey();

  const content = h(`
    <div>
      <label class="hero-input">
        <input data-weight inputmode="decimal" enterkeyhint="done" placeholder="0,0" aria-label="Gewicht in Kilogramm"
          value="${start === "" ? "" : esc(Number(start).toFixed(1).replace(".", ","))}" autocomplete="off">
        <span>kg</span>
      </label>
      <p class="hint" data-msg style="text-align:center;min-height:20px;margin:0 0 20px"></p>
      <div class="list">
        <label class="list-row">
          <span class="grow">Datum</span>
          <input type="date" class="inline" data-date value="${esc(startDate)}" max="${toDateKey()}" style="width:auto">
        </label>
      </div>
      <p class="list-caption">Pro Tag wird ein Wert gespeichert. Ein neuer Eintrag am selben Tag ersetzt den alten.</p>
    </div>`);

  const footer = h(`
    <div style="display:grid;grid-template-columns:${existing ? "auto 1fr" : "1fr"};gap:10px">
      ${existing ? `<button class="btn btn-danger" data-delete aria-label="Löschen" style="padding:0 16px">${icons.trash}</button>` : ""}
      <button class="btn btn-primary btn-block" data-save>Speichern</button>
    </div>`);

  const sheet = openSheet({
    title: existing ? "Gewicht bearbeiten" : "Gewicht",
    content,
    footer,
    left: { label: "Abbrechen", onClick: (s) => s.close() },
  });

  const weightInput = content.querySelector("[data-weight]");
  const dateInput = content.querySelector("[data-date]");
  const msg = content.querySelector("[data-msg]");
  const saveBtn = footer.querySelector("[data-save]");

  const validate = () => {
    const v = parseNum(weightInput.value);
    const ok = Number.isFinite(v) && v >= 20 && v <= 400 && Boolean(dateInput.value);
    saveBtn.disabled = !ok;
    if (ok && last && !existing && dateInput.value >= last.recorded_at) {
      const diff = round1(v - Number(last.weight_kg));
      msg.textContent = diff === 0 ? "Unverändert zum letzten Eintrag"
        : `${diff > 0 ? "+" : "−"}${String(Math.abs(diff)).replace(".", ",")} kg zum letzten Eintrag`;
    } else {
      msg.textContent = "";
    }
    return ok ? v : null;
  };
  weightInput.addEventListener("input", validate);
  dateInput.addEventListener("change", validate);
  weightInput.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  validate();

  setTimeout(() => { weightInput.focus(); weightInput.select(); }, 320);

  async function save() {
    const v = validate();
    if (v == null) return;
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<span class="spinner"></span>`;
    try {
      await store.saveWeight({ id: existing?.id, weight_kg: round1(v), recorded_at: dateInput.value });
      haptic("success");
      toast("Gewicht gespeichert");
      sheet.close(true);
    } catch (err) {
      saveBtn.disabled = false;
      saveBtn.textContent = "Speichern";
      showError(err);
    }
  }
  saveBtn.addEventListener("click", save);

  footer.querySelector("[data-delete]")?.addEventListener("click", async () => {
    const ok = await confirmSheet({ title: "Eintrag löschen?", message: "Der Gewichtseintrag wird dauerhaft entfernt." });
    if (!ok) return;
    try {
      await store.deleteWeight(existing.id);
      toast("Eintrag gelöscht");
      sheet.close(true);
    } catch (err) { showError(err); }
  });
}
