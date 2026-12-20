// Einstiegspunkt: Native-Setup, Auth-Status, Screens und Datenladen.

import { initClient, auth, isConfigured } from "./supabase.js";
import * as store from "./store.js";
import { initNative, initViewportKeyboard } from "./native.js";
import { mountTabbar, navigate, registerScreen } from "./navigation.js";
import { mountDashboard, render as renderDashboard } from "./dashboard.js";
import { mountFood, onShow as showFood } from "./food.js";
import { mountWeight, onShow as showWeight, onHide as hideWeight } from "./weight.js";
import { mountProfile, render as renderProfile } from "./profile.js";
import { renderAuth } from "./auth.js";
import { showError } from "./components/toast.js";
import { $, toDateKey } from "./utils.js";

const SCREENS = ["home", "history", "food", "profile"];
let mounted = false;
let loadedFor = null;

async function boot() {
  initNative();
  initViewportKeyboard();
  registerServiceWorker();

  try {
    await initClient();
  } catch (err) {
    console.error("Supabase konnte nicht geladen werden", err);
    showError(new Error("Verbindung zum Server fehlgeschlagen."));
  }

  if (!isConfigured) {
    await enterApp("demo");
    return finishBoot();
  }

  const session = await auth.session();
  if (session) await enterApp(session.user.id);
  else showAuth();
  finishBoot();

  auth.onChange(async (s) => {
    if (s && loadedFor !== s.user.id) await enterApp(s.user.id);
    if (!s && loadedFor) {
      loadedFor = null;
      store.reset();
      showAuth();
    }
  });
}

function finishBoot() {
  const b = $("#boot");
  b.classList.add("is-done");
  setTimeout(() => b.remove(), 400);
}

function showAuth() {
  const el = $("#auth");
  el.hidden = false;
  $("#tabbar").hidden = true;
  renderAuth(el);
}

async function enterApp(userKey) {
  loadedFor = userKey;
  $("#auth").hidden = true;
  $("#auth").innerHTML = "";
  $("#tabbar").hidden = false;

  if (!mounted) {
    mounted = true;
    mountTabbar($("#tabbar"));
    mountDashboard($('[data-screen="home"]'));
    mountWeight($('[data-screen="history"]'));
    mountFood($('[data-screen="food"]'));
    mountProfile($('[data-screen="profile"]'));
    registerScreen("home", { onShow: renderDashboard });
    registerScreen("history", { onShow: showWeight, onHide: hideWeight });
    registerScreen("food", { onShow: showFood });
    registerScreen("profile", { onShow: renderProfile });
  }

  const initial = location.hash.slice(1);
  navigate(SCREENS.includes(initial) ? initial : "home");

  try {
    await store.loadAll();
  } catch (err) {
    showError(err);
  }
}

// Beim Zurückkehren in die App (z. B. am nächsten Tag) Daten auffrischen
let lastActive = Date.now();
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { lastActive = Date.now(); return; }
  if (!loadedFor) return;
  const dayChanged = toDateKey(lastActive) !== toDateKey();
  if (dayChanged || Date.now() - lastActive > 5 * 60_000) {
    store.state.days.clear();
    if (dayChanged) store.state.foodDate = toDateKey();
    try { await store.loadAll(); } catch (err) { console.warn(err); }
  }
  lastActive = Date.now();
});

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (window.Capacitor?.isNativePlatform?.()) return; // in der nativen App nicht nötig
  if (!/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW", err));
}

boot().catch((err) => {
  console.error(err);
  finishBoot();
  showError(err);
});
