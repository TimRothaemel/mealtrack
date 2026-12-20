// Brücke zu Capacitor-Plugins. Ohne Build-System werden Plugins über
// window.Capacitor angesprochen; im Browser greifen Web-Fallbacks.

const Cap = () => window.Capacitor;
export const isNative = () => Boolean(Cap()?.isNativePlatform?.());
export const platform = () => Cap()?.getPlatform?.() ?? "web";

function plugin(name) {
  const c = Cap();
  if (!c || !isNative()) return null;
  return c.Plugins?.[name] ?? c.registerPlugin?.(name) ?? null;
}

// ── Kamera / Galerie ──────────────────────────────────────────
/**
 * Öffnet Kamera ("camera") oder Galerie ("photos").
 * Gibt einen Blob zurück oder null, wenn abgebrochen wurde.
 */
export async function pickImage(source = "camera") {
  const Camera = plugin("Camera");
  if (Camera) {
    try {
      const photo = await Camera.getPhoto({
        source: source === "camera" ? "CAMERA" : "PHOTOS",
        resultType: "uri",
        quality: 85,
        width: 1600,
        correctOrientation: true,
        saveToGallery: false,
        promptLabelHeader: "Foto",
        promptLabelPhoto: "Aus Galerie",
        promptLabelPicture: "Foto aufnehmen",
        promptLabelCancel: "Abbrechen",
      });
      const res = await fetch(photo.webPath);
      return await res.blob();
    } catch (err) {
      if (/cancel/i.test(err?.message ?? "")) return null;
      if (/denied|permission/i.test(err?.message ?? "")) {
        throw new Error(source === "camera"
          ? "Kein Zugriff auf die Kamera. Bitte in den iOS-Einstellungen erlauben."
          : "Kein Zugriff auf Fotos. Bitte in den iOS-Einstellungen erlauben.");
      }
      throw err;
    }
  }
  return pickImageWeb(source);
}

function pickImageWeb(source) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (source === "camera") input.capture = "environment";
    input.style.display = "none";
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; input.remove(); resolve(v); } };
    input.addEventListener("change", () => done(input.files?.[0] ?? null));
    input.addEventListener("cancel", () => done(null));
    document.body.append(input);
    input.click();
  });
}

// ── Haptik ────────────────────────────────────────────────────
export function haptic(style = "light") {
  const Haptics = plugin("Haptics");
  if (Haptics) {
    if (style === "success" || style === "error") {
      Haptics.notification({ type: style === "success" ? "SUCCESS" : "ERROR" }).catch(() => {});
    } else {
      Haptics.impact({ style: style.toUpperCase() }).catch(() => {});
    }
    return;
  }
  navigator.vibrate?.(style === "heavy" ? 15 : 8);
}

// ── Statusbar, Tastatur, Splash ──────────────────────────────
export async function initNative() {
  document.documentElement.dataset.platform = platform();
  if (!isNative()) return;

  const StatusBar = plugin("StatusBar");
  const Keyboard = plugin("Keyboard");
  const SplashScreen = plugin("SplashScreen");

  const applyStatusBar = (dark) => {
    // "DARK" = helle Schrift (für dunklen Hintergrund)
    StatusBar?.setStyle({ style: dark ? "DARK" : "LIGHT" }).catch(() => {});
  };
  const mq = matchMedia("(prefers-color-scheme: dark)");
  applyStatusBar(mq.matches);
  mq.addEventListener("change", (e) => applyStatusBar(e.matches));

  if (Keyboard) {
    Keyboard.setAccessoryBarVisible?.({ isVisible: true }).catch(() => {});
    Keyboard.addListener("keyboardWillShow", (info) => setKeyboard(info.keyboardHeight));
    Keyboard.addListener("keyboardWillHide", () => setKeyboard(0));
  }

  SplashScreen?.hide({ fadeOutDuration: 200 }).catch(() => {});
}

// Web/PWA: Tastaturhöhe über visualViewport ermitteln
export function initViewportKeyboard() {
  if (isNative() || !window.visualViewport) return;
  const vv = window.visualViewport;
  const update = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    setKeyboard(kb > 80 ? kb : 0);
  };
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
}

function setKeyboard(height) {
  document.documentElement.style.setProperty("--keyboard", `${height}px`);
  document.documentElement.classList.toggle("keyboard-open", height > 0);
  window.dispatchEvent(new CustomEvent("keyboard", { detail: { height } }));
  if (height > 0) {
    // Fokussiertes Feld sichtbar halten
    requestAnimationFrame(() => {
      const el = document.activeElement;
      if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) el.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }
}
