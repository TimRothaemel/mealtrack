// Anmeldung / Registrierung mit E-Mail und Passwort (Supabase Auth).

import { auth } from "./supabase.js";
import { icons } from "./icons.js";
import { $, esc } from "./utils.js";

export function renderAuth(container) {
  let mode = "signin";

  const draw = (message = "", isError = false) => {
    container.innerHTML = `
      <div class="auth-inner">
        <div class="auth-mark">${icons.logo}</div>
        <h1>${mode === "signin" ? "Willkommen zurück" : "Konto erstellen"}</h1>
        <p class="lead">Mahlzeiten fotografieren, Gewicht festhalten – mehr nicht.</p>
        <form novalidate>
          <label class="field">
            <span>E-Mail</span>
            <input class="input" type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="off" required enterkeyhint="next">
          </label>
          <label class="field">
            <span>Passwort</span>
            <input class="input" type="password" name="password" autocomplete="${mode === "signin" ? "current-password" : "new-password"}" minlength="6" required enterkeyhint="go">
          </label>
          ${message ? `<div class="${isError ? "error-box" : "hint"}" role="${isError ? "alert" : "status"}">${esc(message)}</div>` : ""}
          <button class="btn btn-primary btn-block" type="submit" style="margin-top:8px">${mode === "signin" ? "Anmelden" : "Registrieren"}</button>
        </form>
        <div class="switch">
          ${mode === "signin" ? "Noch kein Konto?" : "Schon registriert?"}
          <button type="button" data-switch>${mode === "signin" ? "Registrieren" : "Anmelden"}</button>
        </div>
      </div>`;

    $("[data-switch]", container).addEventListener("click", () => {
      mode = mode === "signin" ? "signup" : "signin";
      draw();
    });

    const form = $("form", container);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = form.email.value.trim();
      const password = form.password.value;
      if (!email || !password) return draw("Bitte E-Mail und Passwort eingeben.", true);
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span>`;
      try {
        if (mode === "signin") {
          await auth.signIn(email, password);
          // Weiter geht's über onAuthStateChange in app.js
        } else {
          const data = await auth.signUp(email, password);
          if (!data.session) {
            mode = "signin";
            draw("Fast geschafft: Bestätige deine E-Mail und melde dich dann an.");
            $('[name="email"]', container).value = email;
          }
        }
      } catch (err) {
        const keepEmail = email;
        draw(err.message, true);
        $('[name="email"]', container).value = keepEmail;
      }
    });
  };

  draw();
}
