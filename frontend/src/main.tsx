import i18n, { loadLanguage } from "./i18n"; // Initialize i18next before React renders
// Every font is bundled, so the app looks the same without an internet
// connection: Inter for Latin text, Cairo after it in the font stack for the
// Arabic glyphs, and the icon and Riyal fonts from fonts.css.
import "@fontsource-variable/inter";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/500.css";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/700.css";
import React from "react";
import ReactDOM from "react-dom/client";
import "./fonts.css";
import App from "./App";
import "./print.css";
import "./rtl.css";
import { installAppUpdateGuard } from "./lib/appUpdateGuard";
import { preloadDetectedLocale } from "./i18n/customLocales";
import { loadCurrencyFont } from "./lib/currency";

installAppUpdateGuard();

function render() {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

// A saved non-English language is loaded before the first render, so the app
// never flashes English before switching (English itself is bundled): a
// built-in one from its lazy chunk, a custom (admin-added) one from the API,
// the latter for at most a few seconds. The Riyal sign comes first too: charts
// draw it on a canvas, which does not repaint when a font arrives.
void Promise.allSettled([loadLanguage(i18n.language), preloadDetectedLocale(), loadCurrencyFont()]).finally(render);
