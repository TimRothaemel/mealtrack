// iOS-ähnliches Bottom Sheet mit Drag-to-dismiss, Tastatur-Anpassung und Fokus-Handling.

import { h, esc } from "../utils.js";
import { haptic } from "../native.js";

const stack = [];

/**
 * @param {object} opts
 * @param {string} [opts.title]
 * @param {string|HTMLElement} opts.content
 * @param {string|HTMLElement} [opts.footer]
 * @param {{label:string, onClick:Function, primary?:boolean}} [opts.left]
 * @param {{label:string, onClick:Function, primary?:boolean}} [opts.right]
 * @param {boolean} [opts.full]  volle Höhe
 * @param {Function} [opts.onClose]
 * @param {Function} [opts.canClose] gibt false zurück, um Schließen zu verhindern
 */
export function openSheet(opts) {
  const backdrop = h(`<div class="sheet-backdrop"></div>`);
  const sheet = h(`
    <section class="sheet ${opts.full ? "is-full" : ""}" role="dialog" aria-modal="true" ${opts.title ? `aria-label="${esc(opts.title)}"` : ""}>
      <div class="sheet-grabber"></div>
      ${opts.title || opts.left || opts.right ? `
        <header class="sheet-header">
          <div class="left"></div>
          <h2>${esc(opts.title ?? "")}</h2>
          <div class="right"></div>
        </header>` : ""}
      <div class="sheet-body"></div>
    </section>`);

  const body = sheet.querySelector(".sheet-body");
  if (typeof opts.content === "string") body.innerHTML = opts.content;
  else if (opts.content) body.append(opts.content);

  let footer = null;
  if (opts.footer) {
    footer = h(`<footer class="sheet-footer"></footer>`);
    if (typeof opts.footer === "string") footer.innerHTML = opts.footer;
    else footer.append(opts.footer);
    sheet.append(footer);
  }

  const headerBtn = (slot, cfg) => {
    if (!cfg) return;
    const b = h(`<button class="btn-ghost btn" type="button" ${cfg.primary ? 'style="font-weight:600"' : ""}>${esc(cfg.label)}</button>`);
    b.addEventListener("click", () => cfg.onClick?.(api));
    sheet.querySelector(`.sheet-header .${slot}`)?.append(b);
    return b;
  };
  const leftBtn = headerBtn("left", opts.left);
  const rightBtn = headerBtn("right", opts.right);

  document.body.append(backdrop, sheet);
  const previousFocus = document.activeElement;

  requestAnimationFrame(() => {
    backdrop.classList.add("is-open");
    sheet.classList.add("is-open");
  });

  let closed = false;
  function close(force = false) {
    if (closed) return Promise.resolve();
    const canClose = api.canClose ?? opts.canClose;
    if (!force && canClose && canClose() === false) {
      resetPosition();
      return Promise.resolve();
    }
    closed = true;
    document.activeElement?.blur?.();
    sheet.style.transform = "";
    sheet.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    const i = stack.indexOf(api);
    if (i >= 0) stack.splice(i, 1);
    window.removeEventListener("keyboard", onKeyboard);
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("touchend", onEnd);
    window.removeEventListener("mouseup", onEnd);
    opts.onClose?.();
    return new Promise((resolve) => {
      setTimeout(() => {
        backdrop.remove();
        sheet.remove();
        if (previousFocus?.focus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
        resolve();
      }, 300);
    });
  }

  backdrop.addEventListener("click", () => close());

  // ── Drag to dismiss ───────────────────────────────────────
  let startY = 0, dy = 0, dragging = false, startT = 0;
  const dragZones = [sheet.querySelector(".sheet-grabber"), sheet.querySelector(".sheet-header")].filter(Boolean);

  const onStart = (e) => {
    if (e.target.closest("button, input, select")) return;
    dragging = true;
    startY = e.touches ? e.touches[0].clientY : e.clientY;
    startT = performance.now();
    dy = 0;
    sheet.classList.add("is-dragging");
  };
  const onMove = (e) => {
    if (!dragging) return;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    dy = Math.max(0, y - startY);
    // leichter Widerstand nach oben
    sheet.style.transform = `translateY(${dy}px)`;
    backdrop.style.opacity = String(1 - Math.min(dy / 400, 0.8));
  };
  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove("is-dragging");
    const velocity = dy / Math.max(1, performance.now() - startT);
    if (dy > 120 || velocity > 0.6) {
      haptic("light");
      close();
    } else {
      resetPosition();
    }
  };
  function resetPosition() {
    sheet.style.transform = "";
    backdrop.style.opacity = "";
  }
  dragZones.forEach((z) => {
    z.addEventListener("touchstart", onStart, { passive: true });
    z.addEventListener("mousedown", onStart);
  });
  window.addEventListener("touchmove", onMove, { passive: true });
  window.addEventListener("mousemove", onMove);
  window.addEventListener("touchend", onEnd);
  window.addEventListener("mouseup", onEnd);

  // ── Tastatur ──────────────────────────────────────────────
  const onKeyboard = (e) => sheet.classList.toggle("has-keyboard", e.detail.height > 0);
  window.addEventListener("keyboard", onKeyboard);

  const api = { el: sheet, body, footer, close, leftBtn, rightBtn };
  stack.push(api);
  return api;
}

export function closeTopSheet() {
  return stack.at(-1)?.close();
}

export function hasOpenSheet() {
  return stack.length > 0;
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && stack.length) closeTopSheet();
});

/** Bestätigungsdialog als kompaktes Sheet. */
export function confirmSheet({ title, message, confirmLabel = "Löschen", danger = true }) {
  return new Promise((resolve) => {
    let result = false;
    const content = h(`
      <div style="text-align:center;padding:4px 4px 0">
        <h3 style="margin:8px 0 6px;font-size:17px">${esc(title)}</h3>
        ${message ? `<p class="hint" style="margin:0 0 20px">${esc(message)}</p>` : ""}
        <div style="display:grid;gap:10px">
          <button class="btn btn-block ${danger ? "btn-danger" : "btn-primary"}" data-ok>${esc(confirmLabel)}</button>
          <button class="btn btn-block btn-secondary" data-cancel>Abbrechen</button>
        </div>
      </div>`);
    const s = openSheet({ content, onClose: () => resolve(result) });
    content.querySelector("[data-ok]").addEventListener("click", () => { result = true; haptic("medium"); s.close(); });
    content.querySelector("[data-cancel]").addEventListener("click", () => s.close());
  });
}
