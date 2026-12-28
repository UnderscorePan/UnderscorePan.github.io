/* Runs in <head> before anything is drawn, so a saved light mode never shows dark first. No saved choice means dark. */
const setTheme = (light) => document.documentElement.classList.toggle("light", light);
try { setTheme(JSON.parse(localStorage.getItem("comet.settings"))?.light === true); } catch { setTheme(false); }
