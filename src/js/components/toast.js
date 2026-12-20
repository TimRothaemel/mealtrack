import { haptic } from "../native.js";
import { DemoModeError } from "../supabase.js";

let root;
let timer;

export function toast(message, { error = false, duration = 2600 } = {}) {
  root ??= document.getElementById("toast-root");
  root.innerHTML = "";
  const el = document.createElement("div");
  el.className = `toast${error ? " is-error" : ""}`;
  el.setAttribute("role", error ? "alert" : "status");
  el.textContent = message;
  root.append(el);
  requestAnimationFrame(() => el.classList.add("is-visible"));
  if (error) haptic("error");
  clearTimeout(timer);
  timer = setTimeout(() => {
    el.classList.remove("is-visible");
    setTimeout(() => el.remove(), 300);
  }, duration);
}

/** Einheitliche Fehlerausgabe. */
export function showError(err) {
  console.error(err);
  if (err instanceof DemoModeError) return toast(err.message, { duration: 3200 });
  toast(err?.message || "Etwas ist schiefgelaufen.", { error: true, duration: 3600 });
}
