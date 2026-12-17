import { loadState, updateState } from "./storage.js";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "auto", label: "Auto" },
];

const ORIENTATION_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];

const THEME_COLORS = {
  light: "#f3f5f0",
  dark: "#0b1310",
};

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const portraitQuery = window.matchMedia(
  "(orientation: portrait) and (max-width: 900px)"
);

const root = document.documentElement;
let hintDismissed = false;

const SLIDERS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h9M17 8h3M4 16h3M11 16h9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path><circle cx="15" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"></circle><circle cx="9" cy="16" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"></circle></svg>`;
const CLOSE = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg>`;
const ROTATE = `<svg class="rotate-hint__icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="2.5" width="7" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"></rect><path d="M4 15.5a8 8 0 0 0 16 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path><path d="M4 19.5v-4h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;

function effectiveTheme(preference) {
  if (preference === "dark" || preference === "light") return preference;
  return systemDark.matches ? "dark" : "light";
}

function readPrefs() {
  const state = loadState();
  return {
    theme: state.theme,
    orientation: state.orientation,
  };
}

function setPref(key, value) {
  updateState((state) => {
    state[key] = value;
    return state;
  });
}

function paintTheme(theme) {
  root.setAttribute("data-theme", theme);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
}

function paintOrientation(preference) {
  root.setAttribute("data-orient", preference);
}

function buildControls() {
  const header = document.querySelector(".site-header__inner");
  if (header && !header.querySelector("[data-display-open]")) {
    const button = document.createElement("button");
    button.className = "display-btn";
    button.type = "button";
    button.dataset.displayOpen = "";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", "Display settings");
    button.innerHTML = SLIDERS;
    header.append(button);
  }

  const main = document.querySelector("main");
  if (!document.querySelector("[data-display-panel]")) {
    const panel = document.createElement("dialog");
    panel.className = "display-panel";
    panel.dataset.displayPanel = "";
    panel.setAttribute("aria-labelledby", "display-title");
    panel.innerHTML = `
      <div class="display-panel__inner">
        <div class="display-panel__head">
          <div>
            <p class="eyebrow">
              <span class="eyebrow__dot" aria-hidden="true"></span>
              Display
            </p>
            <h2 class="display-panel__title" id="display-title">How you play</h2>
          </div>
          <button
            class="display-panel__close"
            type="button"
            data-display-close
            aria-label="Close display settings"
          >
            ${CLOSE}
          </button>
        </div>

        <div class="display-panel__body">
          <fieldset class="display-group">
            <legend class="display-group__label">Theme</legend>
            <div class="segmented" data-theme-options>
              ${THEME_OPTIONS.map(
                (option) => `
                <button
                  class="segment"
                  type="button"
                  data-theme-value="${option.value}"
                  aria-pressed="false"
                >
                  ${option.label}
                </button>`
              ).join("")}
            </div>
          </fieldset>

          <fieldset class="display-group">
            <legend class="display-group__label">Layout</legend>
            <div class="segmented" data-orient-options>
              ${ORIENTATION_OPTIONS.map(
                (option) => `
                <button
                  class="segment"
                  type="button"
                  data-orient-value="${option.value}"
                  aria-pressed="false"
                >
                  ${option.label}
                </button>`
              ).join("")}
            </div>
            <p class="display-group__hint">
              Landscape uses the wide screen when you turn the phone sideways.
              Auto follows the phone.
            </p>
          </fieldset>
        </div>

        <p class="display-panel__note">Saved on this device.</p>
      </div>
    `;
    (main ? main.parentNode : document.body).append(panel);
  }

  const headerEl = document.querySelector(".site-header");
  if (headerEl && !document.querySelector("[data-rotate-hint]")) {
    const hint = document.createElement("div");
    hint.className = "rotate-hint";
    hint.dataset.rotateHint = "";
    hint.hidden = true;
    hint.setAttribute("role", "status");
    hint.innerHTML = `
      ${ROTATE}
      <p class="rotate-hint__text">
        Landscape is on. Turn your phone sideways for the wide view.
      </p>
      <div class="rotate-hint__actions">
        <button class="rotate-hint__btn" type="button" data-rotate-portrait>
          Use portrait
        </button>
        <button
          class="rotate-hint__close"
          type="button"
          data-rotate-dismiss
          aria-label="Dismiss"
        >
          ${CLOSE}
        </button>
      </div>
    `;
    headerEl.after(hint);
  }
}

function wireControls() {
  document.querySelectorAll("[data-display-open]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelector("[data-display-panel]")?.showModal();
    });
  });

  const panel = document.querySelector("[data-display-panel]");
  panel?.addEventListener("click", (event) => {
    if (event.target === panel) panel.close();
  });

  document
    .querySelector("[data-display-close]")
    ?.addEventListener("click", () => panel?.close());

  panel?.querySelectorAll("[data-theme-value]").forEach((button) => {
    button.addEventListener("click", () => setPref("theme", button.dataset.themeValue));
  });

  panel?.querySelectorAll("[data-orient-value]").forEach((button) => {
    button.addEventListener("click", () => {
      hintDismissed = false;
      setPref("orientation", button.dataset.orientValue);
    });
  });

  document
    .querySelector("[data-rotate-portrait]")
    ?.addEventListener("click", () => setPref("orientation", "portrait"));

  document
    .querySelector("[data-rotate-dismiss]")
    ?.addEventListener("click", () => {
      hintDismissed = true;
      render();
    });
}

function render() {
  const prefs = readPrefs();

  paintTheme(effectiveTheme(prefs.theme));
  paintOrientation(prefs.orientation);

  document.querySelectorAll("[data-theme-value]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.themeValue === prefs.theme)
    );
  });

  document.querySelectorAll("[data-orient-value]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.orientValue === prefs.orientation)
    );
  });

  const hint = document.querySelector("[data-rotate-hint]");
  if (hint) {
    const show =
      prefs.orientation === "landscape" &&
      portraitQuery.matches &&
      !hintDismissed;
    hint.hidden = !show;
  }
}

buildControls();
wireControls();
render();

systemDark.addEventListener("change", render);
portraitQuery.addEventListener("change", render);
window.addEventListener("ffc:statechange", render);
