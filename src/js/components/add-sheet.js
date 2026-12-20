// Plus-Menü: Essen (Kamera, Galerie, manuell) oder Gewicht hinzufügen.

import { openSheet } from "./bottom-sheet.js";
import { startPhotoFlow, openManualFood } from "./food-modal.js";
import { openWeightSheet } from "./weight-modal.js";
import { icons } from "../icons.js";
import { haptic } from "../native.js";
import { h } from "../utils.js";

export function openAddSheet({ onOpen, onClose, preset = {} } = {}) {
  const content = h(`
    <div style="padding-top:4px">
      <div class="sheet-section-label" style="margin-top:0">Essen hinzufügen</div>
      <div class="action-row">
        <button class="action-mini" data-act="camera">${icons.camera}Kamera</button>
        <button class="action-mini" data-act="photos">${icons.photo}Galerie</button>
        <button class="action-mini" data-act="manual">${icons.pencil}Manuell</button>
      </div>
      <p class="hint" style="margin:10px 4px 0">Fotografiere deine Mahlzeit – Nährwerte werden automatisch geschätzt und lassen sich vor dem Speichern anpassen.</p>

      <div class="sheet-section-label">Gewicht</div>
      <button class="action" data-act="weight">
        <span class="ico">${icons.scale}</span>
        <span class="grow">
          <div class="t">Gewicht hinzufügen</div>
          <div class="d">Wert in kg für ein Datum eintragen</div>
        </span>
      </button>
    </div>`);

  const sheet = openSheet({ content, onClose });
  onOpen?.();

  content.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    haptic("light");
    const act = btn.dataset.act;
    // Bei Kamera/Galerie das Sheet sofort schließen, damit der native Picker sauber erscheint
    await sheet.close();
    if (act === "camera" || act === "photos") startPhotoFlow(act, preset);
    else if (act === "manual") openManualFood(preset);
    else if (act === "weight") openWeightSheet();
  });
}
