// Tab-Navigation mit Bottom Bar und zentralem Plus-Button.

import { icons } from "./icons.js";
import { haptic } from "./native.js";
import { openAddSheet } from "./components/add-sheet.js";
import { $, $$ } from "./utils.js";

const TABS = [
  { id: "home", label: "Home", icon: icons.home },
  { id: "history", label: "Verlauf", icon: icons.chart },
  { id: "add" },
  { id: "food", label: "Ernährung", icon: icons.food },
  { id: "profile", label: "Profil", icon: icons.user },
];

const hooks = {};
let current = null;

/** Registriert onShow/onHide-Hooks für einen Screen. */
export function registerScreen(id, { onShow, onHide } = {}) {
  hooks[id] = { onShow, onHide };
}

export function mountTabbar(nav) {
  nav.innerHTML = TABS.map((t) => t.id === "add"
    ? `<button class="tab-add" type="button" data-add aria-label="Hinzufügen" aria-haspopup="dialog" aria-expanded="false">${icons.plus}</button>`
    : `<button class="tab" type="button" data-tab="${t.id}" aria-label="${t.label}">${t.icon}<span>${t.label}</span></button>`,
  ).join("");

  nav.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) {
      if (tab.dataset.tab === current) {
        // erneutes Tippen scrollt nach oben (wie iOS)
        $(`[data-screen="${current}"]`)?.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        haptic("light");
        navigate(tab.dataset.tab);
      }
      return;
    }
    const add = e.target.closest("[data-add]");
    if (add) {
      haptic("medium");
      add.setAttribute("aria-expanded", "true");
      openAddSheet({ onClose: () => add.setAttribute("aria-expanded", "false") });
    }
  });
}

export function navigate(id) {
  if (id === current) return;
  const prev = current;
  current = id;
  $$(".screen").forEach((s) => {
    const active = s.dataset.screen === id;
    s.classList.toggle("is-active", active);
    s.setAttribute("aria-hidden", String(!active));
    if (active) s.removeAttribute("inert"); else s.setAttribute("inert", "");
  });
  $$(".tab").forEach((t) => {
    const active = t.dataset.tab === id;
    t.classList.toggle("is-active", active);
    if (active) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  // Home-Icon gefüllt, wenn aktiv
  const homeTab = $('[data-tab="home"] svg');
  if (homeTab) homeTab.outerHTML = id === "home" ? icons.homeFill : icons.home;

  if (prev) hooks[prev]?.onHide?.();
  hooks[id]?.onShow?.();
  try { history.replaceState(null, "", `#${id}`); } catch { /* file:// etc. */ }
}

export const currentScreen = () => current;
