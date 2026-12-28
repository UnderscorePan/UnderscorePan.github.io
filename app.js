const $ = (sel, root = document) => root.querySelector(sel);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isNarrow = () => innerWidth <= 720;

// tokens.css holds every colour; canvas code reads them here. ink("--ice") is "#a9dcec", tint("--ice", .5) is that at half strength.
const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rgbOf = (name) => { const h = ink(name); return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const tint = (name, alpha) => `rgba(${rgbOf(name).join()},${alpha})`;

const store = {
  get: (k, d) => JSON.parse(localStorage.getItem("comet." + k) ?? JSON.stringify(d)),
  set: (k, v) => localStorage.setItem("comet." + k, JSON.stringify(v)),
};
const settings = { comets: true, trail: true, twinkle: true, light: false, sfx: true, sfxVolume: 0.6, ...store.get("settings", {}) };
const stats = store.get("stats", { visits: 0, comets: 0, wishes: 0 });
stats.visits++;

/* ---------- registry: every <template data-win> is a window ---------- */
const registry = new Map(
  [...document.querySelectorAll("template[data-win]")].map((t) => {
    const [w, h] = t.dataset.size.split("x").map(Number);
    return [t.dataset.win, { template: t, title: t.dataset.title, icon: t.dataset.icon, place: t.dataset.place, resizable: t.dataset.resize !== "fixed", w, h }];
  })
);

// The site is a record, so each window has a track number. The writing desk is private and stays off the sleeve.
const tracks = [...registry.keys()].filter((id) => id !== "write");
const two = (n) => String(n).padStart(2, "0");
const trackOf = (id) => (tracks.includes(id) ? two(tracks.indexOf(id) + 1) : "");

const desktop = $("#desktop");
const openWindows = new Map();
const lastRect = new Map();
let topZ = 10;

for (const [id, win] of registry) {
  if (win.place === "dock") {
    $("#dock-tabs").insertAdjacentHTML("beforeend",
      `<button class="dock-tab" data-open="${id}"><svg><use href="#${win.icon}"/></svg>${win.title}</button>`);
  } else if (win.place === "desk") {
    $("#desk-icons").insertAdjacentHTML("beforeend",
      `<button class="desk-icon" data-open="${id}"><small aria-hidden="true">${trackOf(id)}</small><svg><use href="#${win.icon}"/></svg><span>${win.title}</span></button>`);
  }
}

function buildSheets(body) {
  const sheets = [...body.querySelectorAll(":scope > .sheet")];
  if (!sheets.length) return;
  body.classList.add("has-sheets");
  sheets.forEach((sheet, i) => {
    const content = document.createElement("div");
    content.className = "sheet-content";
    content.append(...sheet.childNodes);
    sheet.innerHTML = `<button class="sheet-tab" type="button"><span class="num">sheet ${i + 1}</span>${sheet.dataset.label}<span class="rule"></span><span class="pull">pull ↑</span></button>`;
    sheet.append(content);
    sheet.classList.toggle("is-active", i === 0);
    $(".sheet-tab", sheet).addEventListener("click", () => {
      sheets.forEach((s) => s.classList.toggle("is-active", s === sheet));
    });
  });
}

function placeFor(id, win) {
  if (lastRect.has(id)) return lastRect.get(id);
  const n = openWindows.size;
  const w = Math.min(win.w, desktop.clientWidth - 40);
  const h = Math.min(win.h, desktop.clientHeight - 40);
  const x = Math.max(10, (desktop.clientWidth - w) / 2 - 60 + n * 28);
  const y = Math.max(10, (desktop.clientHeight - h) / 2 - 20 + n * 24);
  return { x, y, w, h };
}

function openWin(id) {
  const win = registry.get(id);
  if (!win) return;
  if (id === "welcome" && isNarrow()) return goHome();
  if (isNarrow() && !openWindows.has(id)) {
    stargaze(false);
    for (const other of [...openWindows.keys()]) closeWin(other);
  }
  if (openWindows.has(id)) return focusWin(id);
  sfx.play("open");

  const el = document.createElement("section");
  el.className = "win";
  el.dataset.id = id;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", win.title);
  el.innerHTML = `
    <header class="win-bar">
      <div class="win-tab" title="Drag this tab to move the window"><span class="track" aria-hidden="true">${trackOf(id)}</span><h2>${win.title}</h2></div>
      <div class="win-shoulder">
        <button class="win-btn max" type="button" aria-label="Maximize window"><svg viewBox="0 0 11 11" aria-hidden="true"><path d="M1 1H10V10H1Z"/></svg></button>
        <button class="win-btn close" type="button" aria-label="Close window"><svg viewBox="0 0 11 11" aria-hidden="true"><path d="M1 1L10 10M10 1L1 10"/></svg></button>
      </div>
    </header>
    <div class="win-frame"><div class="win-body"></div>
      <div class="sleeve" aria-hidden="true"><span>comet.desk</span><i></i><svg class="mark-star"><use href="#i-star"/></svg>${trackOf(id) && `<b>${trackOf(id)}</b><em>${two(tracks.length)}</em>`}</div></div>
    ${win.resizable ? `<span class="win-grip" title="Drag to resize · double-click to reset"></span>` : ""}`;
  const body = $(".win-body", el);
  body.append(win.template.content.cloneNode(true));
  buildSheets(body);

  const r = placeFor(id, win);
  Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });

  $(".close", el).addEventListener("click", () => closeWin(id));
  $(".max", el).addEventListener("click", () => el.classList.toggle("is-max"));
  el.addEventListener("pointerdown", () => focusWin(id));
  makeDraggable(el, $(".win-tab", el));
  if (win.resizable) makeResizable(el, $(".win-grip", el), win);

  desktop.append(el);
  openWindows.set(id, el);
  onOpen[id]?.(el);
  focusWin(id);
}

function focusWin(id) {
  const el = openWindows.get(id);
  if (!el) return;
  el.style.zIndex = ++topZ;
  for (const w of openWindows.values()) w.classList.toggle("is-focused", w === el);
  if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  syncDock();
}

function closeWin(id) {
  const el = openWindows.get(id);
  if (!el) return;
  lastRect.set(id, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  openWindows.delete(id);
  sfx.play("close");
  el.classList.add("is-closing");
  el.addEventListener("animationend", () => el.remove(), { once: true });
  if (reduceMotion) el.remove();
  const next = [...openWindows.keys()].at(-1);
  next ? focusWin(next) : history.replaceState(null, "", location.pathname);
  syncDock();
}

function syncDock() {
  document.querySelectorAll(".dock-tab").forEach((b) => b.classList.toggle("is-open", openWindows.has(b.dataset.open)));
}

function makeDraggable(el, handle) {
  handle.addEventListener("pointerdown", (e) => {
    if (isNarrow() || el.classList.contains("is-max")) return;
    const dx = e.clientX - el.offsetLeft;
    const dy = e.clientY - el.offsetTop;
    handle.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const x = Math.min(Math.max(ev.clientX - dx, 80 - el.offsetWidth), desktop.clientWidth - 80);
      const y = Math.min(Math.max(ev.clientY - dy, 0), desktop.clientHeight - 40);
      el.style.left = x + "px";
      el.style.top = y + "px";
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", () => handle.removeEventListener("pointermove", move), { once: true });
  });
}

// The smallest a window may get is 60% of its designed size; its content scrolls below that.
function makeResizable(el, grip, win) {
  const minW = Math.max(260, Math.round(win.w * 0.6));
  const minH = Math.max(180, Math.round(win.h * 0.6));
  const fit = (v, min, room) => Math.max(min, Math.min(v, room));
  const size = (w, h) => {
    el.style.width = fit(w, minW, desktop.clientWidth - el.offsetLeft - 4) + "px";
    el.style.height = fit(h, minH, desktop.clientHeight - el.offsetTop - 4) + "px";
  };
  grip.addEventListener("pointerdown", (e) => {
    if (isNarrow() || el.classList.contains("is-max")) return;
    e.preventDefault();
    const dx = e.clientX - el.offsetWidth;
    const dy = e.clientY - el.offsetHeight;
    grip.setPointerCapture(e.pointerId);
    el.classList.add("is-resizing");
    const move = (ev) => size(ev.clientX - dx, ev.clientY - dy);
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", () => {
      grip.removeEventListener("pointermove", move);
      el.classList.remove("is-resizing");
    }, { once: true });
  });
  grip.addEventListener("dblclick", () => size(win.w, win.h));
}

document.addEventListener("click", (e) => {
  const opener = e.target.closest("[data-open]");
  if (opener) openWin(opener.dataset.open);
});
addEventListener("hashchange", () => openWin(location.hash.slice(1)));
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const top = [...openWindows.entries()].sort((a, b) => b[1].style.zIndex - a[1].style.zIndex)[0];
  if (top) closeWin(top[0]);
});

/* ---------- per-window behavior ---------- */
// Easter eggs: checked in order when a wish is granted; the first that matches replaces the usual message.
const WISH_EGGS = [
  { when: ({ quick }) => quick >= 3, says: "three times before it faded. that one's yours. ☄" },
  { when: ({ made }) => made === 7, says: "seven wishes in. keep shining, diamond in the rough. ☄" },
];
const WISHES = [
  "a comet heard you. it's on its way.",
  "your wish was caught in a tail of stardust.",
  "granted, probably. the stars are busy tonight.",
  "today you will be a little bit cuter than yesterday.",
  "the universe says: ship it.",
  "wish received. please allow 3–5 light years.",
  "something bright is coming your way.",
];

/* ---------- hyperfixations: posts are Markdown files built into data/posts.json at deploy (scripts/posts.mjs) ---------- */
const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const postDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).toLowerCase() : "");
let postsReq;
function renderNotes(box) {
  postsReq ||= fetch("data/posts.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : []));
  const list = (posts) => {
    box.innerHTML = posts.length
      ? `${localStorage.getItem("comet.writeToken") ? `<button type="button" class="mono inline notes-write" data-open="write">✎ write</button>` : ""}
         <p class="notes-intro dim">things i can't stop thinking about, written down before they fade.</p>
         <ol class="post-list">${posts.map((p, i) => `
           <li><button type="button" class="post-card" data-post="${i}">
             <span class="meta">${postDate(p.date)}</span>
             <b>${escHtml(p.title)}</b>
             <span class="excerpt">${escHtml(p.excerpt)}</span>
             ${p.tags.length ? `<span class="tags">${p.tags.map((t) => `<span>${escHtml(t)}</span>`).join("")}</span>` : ""}
           </button></li>`).join("")}</ol>`
      : `<p class="dim">the notebook is empty for now ✦</p>`;
  };
  const open = (p) => {
    box.innerHTML = `
      <button type="button" class="mono inline back" data-back>↳ all notes</button>
      <article class="post">
        <p class="meta">${postDate(p.date)}${p.tags.length ? " · " + p.tags.map(escHtml).join(", ") : ""}</p>
        <h2>${escHtml(p.title)}</h2>
        ${p.html}
      </article>`;
    box.scrollTop = 0;
    box.closest(".win-body").scrollTop = 0;
  };
  postsReq.then((posts) => {
    list(posts);
    box.addEventListener("click", (e) => {
      const card = e.target.closest("[data-post]");
      if (card) open(posts[+card.dataset.post]);
      else if (e.target.closest("[data-back]")) list(posts);
    });
  }).catch(() => (box.innerHTML = `<p class="dim">couldn't open the notebook. try again in a bit ✦</p>`));
}

const onOpen = {
  notes(el) {
    renderNotes($("[data-notes]", el));
  },
  wish(el) {
    const box = $(".wish", el);
    const lead = $("#wish-lead", el);
    const out = $("#wish-out", el);
    const count = $("#wish-count", el);
    const btn = $("#wish-btn", el);
    const text = $("#wish-text", el);
    const whisper = $(".wish-whisper", el);
    const skyBox = $(".wish-sky", el);
    for (let i = 0; i < 26; i++) {
      const s = document.createElement("i");
      s.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;--d:${(Math.random() * 3).toFixed(2)}s;--s:${(1 + Math.random() * 2).toFixed(1)}px`;
      skyBox.append(s);
    }
    count.textContent = stats.wishes;

    // idle → holding (eyes closed) → granted (the comet passes) → idle. Letting go early opens your eyes.
    // A typed wish never leaves the page: it drifts up into the sky and is cleared.
    const HOLD_MS = 1200;
    const QUICK_MS = 9000; // three wishes inside this window count as "said three times before it faded"
    let state = "idle", timer, made = 0, peeks = 0, grants = [];
    const set = (next) => { state = next; box.dataset.state = next; };
    const hold = () => {
      if (state !== "idle") return;
      set("holding");
      lead.innerHTML = "keep them closed…";
      out.textContent = "";
      timer = setTimeout(grant, HOLD_MS);
    };
    const peek = () => {
      if (state !== "holding") return;
      clearTimeout(timer);
      set("idle");
      if (++peeks < 5) return void (lead.innerHTML = "you peeked! the comet's shy.<br>close your eyes and…");
      peeks = 0;
      lead.innerHTML = "…the comet stopped.<br>it's staring back at you.";
      box.classList.add("is-staring");
      setTimeout(() => box.classList.remove("is-staring"), 3200);
    };
    function grant() {
      made++;
      peeks = 0;
      const now = Date.now();
      grants = [...grants.filter((t) => now - t < QUICK_MS), now];
      const egg = WISH_EGGS.find((e) => e.when({ made, quick: grants.length }));
      if (egg) grants = [];
      box.classList.toggle("is-gold", !!egg);
      set("granted");
      let next = egg?.says;
      while (!next || (!egg && next === out.textContent && WISHES.length > 1)) next = WISHES[Math.floor(Math.random() * WISHES.length)];
      out.textContent = next;
      whisper.textContent = text.value.trim();
      text.value = "";
      lead.innerHTML = "a comet passes by.<br>close your eyes and…";
      stats.wishes++;
      saveStats();
      count.textContent = stats.wishes;
      if (egg) sfx.play("chime");
      sky.launch(true);
      setTimeout(() => set("idle"), 1400);
    }
    set("idle");
    btn.addEventListener("pointerdown", (e) => { if (e.button === 0) { btn.setPointerCapture(e.pointerId); hold(); } });
    btn.addEventListener("pointerup", peek);
    btn.addEventListener("pointercancel", peek);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    const isHoldKey = (e) => e.key === " " || e.key === "Enter";
    btn.addEventListener("keydown", (e) => { if (isHoldKey(e) && !e.repeat) { e.preventDefault(); hold(); } });
    btn.addEventListener("keyup", (e) => { if (isHoldKey(e)) peek(); });
    // In the wish box, holding Enter makes the wish; typing "stellar" lights up the whole sky.
    text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.repeat) { e.preventDefault(); hold(); } });
    text.addEventListener("keyup", (e) => { if (e.key === "Enter") peek(); });
    text.addEventListener("input", () => {
      if (!/stellar/i.test(text.value) || box.classList.contains("is-stellar")) return;
      box.classList.add("is-stellar");
      sfx.play("chime");
      setTimeout(() => box.classList.remove("is-stellar"), 1800);
    });
  },
  stats(el) {
    const render = () => {
      $("#stat-visits", el).textContent = stats.visits;
      $("#stat-comets", el).textContent = stats.comets;
      $("#stat-wishes", el).textContent = stats.wishes;
    };
    render();
    const timer = setInterval(() => (el.isConnected ? render() : clearInterval(timer)), 1000);
  },
  settings(el) {
    const form = $("#settings", el);
    const field = (input) => (input.type === "range" ? "valueAsNumber" : "checked");
    for (const input of form.elements) input[field(input)] = settings[input.name];
    form.addEventListener("input", (e) => {
      settings[e.target.name] = e.target[field(e.target)];
      store.set("settings", settings);
      setTheme(settings.light);
      if (e.target.type === "range") sfx.play("tick");
    });
  },
};

function saveStats() { store.set("stats", stats); }
saveStats();

/* ---------- sky: real-feeling starlight, a structured Milky Way, a sleeping city, and constellations under the cursor ---------- */
const sky = (() => {
  const canvas = $("#sky");
  const ctx = canvas.getContext("2d");
  const PARALLAX = 14;
  const LINK_RADIUS = 170;
  // Star colours by temperature, weighted like a real sky: mostly white, some blue, a few warm giants.
  const TEMPS = [
    { rgb: "170,200,255", w: 0.22 }, { rgb: "215,230,255", w: 0.3 }, { rgb: "255,255,255", w: 0.26 },
    { rgb: "255,240,215", w: 0.13 }, { rgb: "255,205,150", w: 0.07 }, { rgb: "255,160,120", w: 0.02 },
  ];
  const rand = (a, b) => a + Math.random() * (b - a);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const pickTemp = () => {
    let r = Math.random();
    for (let i = 0; i < TEMPS.length; i++) if ((r -= TEMPS[i].w) <= 0) return i;
    return 0;
  };

  /* Real constellations: J2000 right ascension (hours), declination (degrees) and magnitude per star,
     plus the stick-figure lines between them. Drawn at one shared scale, so their sizes compare like the real sky. */
  const CONSTELLATIONS = [
    { name: "Orion", gloss: "the hunter",
      stars: [[5.919, 7.41, 0.5], [5.419, 6.35, 1.6], [5.679, -1.94, 1.8], [5.604, -1.2, 1.7], [5.533, -0.3, 2.2], [5.796, -9.67, 2.1], [5.242, -8.2, 0.1], [5.585, 9.93, 3.4]],
      lines: [[7, 0], [7, 1], [0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
    { name: "Ursa Major", gloss: "the great bear",
      stars: [[11.062, 61.75, 1.8], [11.031, 56.38, 2.4], [11.897, 53.69, 2.4], [12.257, 57.03, 3.3], [12.9, 55.96, 1.8], [13.399, 54.93, 2.2], [13.792, 49.31, 1.9]],
      lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]] },
    { name: "Cassiopeia", gloss: "the queen",
      stars: [[0.153, 59.15, 2.3], [0.675, 56.54, 2.2], [0.945, 60.72, 2.5], [1.43, 60.24, 2.7], [1.907, 63.67, 3.4]],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4]] },
    { name: "Cygnus", gloss: "the swan", group: "summer",
      stars: [[20.69, 45.28, 1.3], [20.37, 40.26, 2.2], [20.77, 33.97, 2.5], [19.75, 45.13, 2.9], [19.512, 27.96, 3.1]],
      lines: [[0, 1], [1, 4], [2, 1], [1, 3]] },
    { name: "Lyra", gloss: "the lyre", group: "summer",
      stars: [[18.616, 38.78, 0.0], [18.739, 39.67, 4.7], [18.746, 37.61, 4.3], [18.908, 36.9, 4.3], [18.982, 32.69, 3.3], [18.835, 33.36, 3.5]],
      lines: [[0, 1], [0, 2], [1, 2], [2, 5], [5, 4], [4, 3], [3, 2]] },
    { name: "Aquila", gloss: "the eagle", group: "summer",
      stars: [[19.846, 8.87, 0.8], [19.771, 10.61, 2.7], [19.922, 6.41, 3.7], [19.425, 3.11, 3.4], [19.09, 13.86, 3.0], [19.874, 1.01, 3.9], [20.188, -0.82, 3.2], [19.104, -4.88, 3.4]],
      lines: [[1, 0], [0, 2], [0, 3], [3, 7], [3, 4], [0, 5], [5, 6]] },
    { name: "Scorpius", gloss: "the scorpion",
      stars: [[16.091, -19.81, 2.6], [16.006, -22.62, 2.3], [15.981, -26.11, 2.9], [16.353, -25.59, 2.9], [16.49, -26.43, 1.0], [16.598, -28.22, 2.8], [16.836, -34.29, 2.3], [16.864, -38.05, 3.0],
        [16.91, -42.36, 3.6], [17.203, -43.24, 3.3], [17.622, -43.0, 1.9], [17.793, -40.13, 3.0], [17.708, -39.03, 2.4], [17.56, -37.1, 1.6], [17.513, -37.3, 2.7]],
      lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14]] },
    { name: "Leo", gloss: "the lion",
      stars: [[10.14, 11.97, 1.4], [10.122, 16.76, 3.5], [10.333, 19.84, 2.0], [10.278, 23.42, 3.4], [9.879, 26.01, 3.9], [9.764, 23.77, 3.0], [11.235, 20.52, 2.6], [11.237, 15.43, 3.3], [11.818, 14.57, 2.1]],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 8], [8, 7], [7, 0]] },
    { name: "Crux", gloss: "the southern cross",
      stars: [[12.443, -63.1, 0.8], [12.795, -59.69, 1.3], [12.519, -57.11, 1.6], [12.252, -58.75, 2.8]],
      lines: [[0, 2], [1, 3]] },
    { name: "Taurus", gloss: "the bull",
      stars: [[4.599, 16.51, 0.9], [5.438, 28.61, 1.7], [5.627, 21.14, 3.0], [4.478, 15.87, 3.4], [4.33, 15.63, 3.6], [4.382, 17.54, 3.8], [4.477, 19.18, 3.5], [4.011, 12.49, 3.4]],
      lines: [[7, 4], [4, 5], [5, 6], [6, 1], [4, 3], [3, 0], [0, 2]] },
    { name: "Gemini", gloss: "the twins",
      stars: [[7.577, 31.89, 1.6], [7.755, 28.03, 1.1], [6.629, 16.4, 1.9], [6.732, 25.13, 3.0], [7.335, 21.98, 3.5], [6.383, 22.51, 2.9]],
      lines: [[0, 1], [0, 3], [3, 5], [1, 4], [4, 2]] },
    { name: "Corona Borealis", gloss: "the northern crown",
      stars: [[15.549, 31.36, 4.1], [15.464, 29.11, 3.7], [15.578, 26.71, 2.2], [15.712, 26.3, 3.8], [15.826, 26.07, 4.6], [15.96, 26.88, 4.1]],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
  ];
  // Asterisms are patterns of bright stars from several constellations; each star is [constellation, star index].
  const ASTERISMS = [
    { name: "Summer Triangle", gloss: "vega, deneb and altair", group: "summer", stars: [["Lyra", 0], ["Cygnus", 0], ["Aquila", 0]] },
  ];
  // Constellations that share a group keep their real places relative to each other, so they place as one unit.
  // Each star is flattened with its own cos(dec), east to the left as it looks from the ground.
  const UNITS = Object.values(CONSTELLATIONS.reduce((g, c) => ((g[c.group || c.name] ||= []).push(c), g), {})).map((parts) => {
    const all = parts.flatMap((c) => c.stars);
    const ra0 = all.reduce((s, [r]) => s + r, 0) / all.length;
    const flat = ([r, d, mag]) => ({ dx: -(r - ra0) * 15 * Math.cos((d * Math.PI) / 180), dy: -d, mag });
    const pts = all.map(flat), xs = pts.map((p) => p.dx), ys = pts.map((p) => p.dy);
    const [mx, my] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
    const shapes = parts.map((c) => ({ ...c, pts: c.stars.map(flat).map((p) => ({ ...p, dx: p.dx - mx, dy: p.dy - my })) }));
    return { shapes, asterisms: ASTERISMS.filter((a) => a.group === parts[0].group), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  });

  let W = 0, H = 0, dpr = 1;
  let backdrop, skyline, stars = [], figures = [], beacons = [];
  const meteors = [];
  let nextMeteor = rand(2500, 5000);
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const pointer = { x: -1e4, y: -1e4, presence: 0, target: 0 };
  let revealed = false; // stargazing: show every figure faintly

  function layer(w, h, scale = dpr) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    const g = c.getContext("2d");
    g.scale(scale, scale);
    return [c, g];
  }

  /* value noise + fbm, for the Milky Way's clouds and dust */
  const PERM = Uint8Array.from({ length: 512 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [PERM[i], PERM[j]] = [PERM[j], PERM[i]]; }
  for (let i = 0; i < 256; i++) PERM[i + 256] = PERM[i];
  const fade = (t) => t * t * (3 - 2 * t);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const h = (a, b) => PERM[(PERM[(a & 255)] + (b & 255)) & 511] / 255;
    const u = fade(xf), v = fade(yf);
    const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
    const bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
    return top + (bot - top) * v;
  }
  function fbm(x, y, oct = 5) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  }

  /* star sprites: a soft core with a halo, and lens spikes for the brightest */
  const sprites = TEMPS.map(({ rgb }) => {
    const [c, g] = layer(64, 64, 1);
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,0.85)");
    grd.addColorStop(0.08, `rgba(${rgb},0.7)`);
    grd.addColorStop(0.22, `rgba(${rgb},0.22)`);
    grd.addColorStop(0.5, `rgba(${rgb},0.06)`);
    grd.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return c;
  });
  const spikes = TEMPS.map(({ rgb }) => {
    const [c, g] = layer(128, 128, 1);
    g.translate(64, 64);
    g.rotate(0.21);
    for (const [len, wid, a] of [[64, 1.6, 0.85], [30, 1, 0.35]]) {
      for (let k = 0; k < 2; k++) {
        g.save();
        g.rotate(k * Math.PI / 2 + (len === 30 ? Math.PI / 4 : 0));
        const grd = g.createLinearGradient(-len, 0, len, 0);
        grd.addColorStop(0, `rgba(${rgb},0)`);
        grd.addColorStop(0.5, `rgba(${rgb},${a})`);
        grd.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(-len, 0); g.lineTo(0, -wid); g.lineTo(len, 0); g.lineTo(0, wid);
        g.fill();
        g.restore();
      }
    }
    return c;
  });

  function paintBackdrop() {
    const m = PARALLAX * 2;
    const w = W + m * 2, h = H + m * 2;
    const [c, g] = layer(w, h);

    const night = g.createLinearGradient(0, 0, 0, h);
    ["--sky-top", "--sky-high", "--sky-low", "--sky-horizon"].forEach((n, i) => night.addColorStop([0, 0.5, 0.8, 1][i], ink(n)));
    g.fillStyle = night;
    g.fillRect(0, 0, w, h);

    // Milky Way, rendered from noise at low resolution then smoothed up: clouds, knots and dust lanes.
    const ax = -w * 0.08, ay = h * 0.98, bx = w * 1.08, by = -h * 0.02;
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    const band = Math.min(w, h) * 0.2;
    const S = 3;
    const lw = Math.ceil(w / S), lh = Math.ceil(h / S);
    const img = new ImageData(lw, lh);
    const scale = 3.2 / Math.min(w, h);
    const cool = rgbOf("--milk-cool"), warmth = rgbOf("--milk-warm").map((v, i) => v - cool[i]);
    for (let py = 0; py < lh; py++) {
      for (let px = 0; px < lw; px++) {
        const x = px * S, y = py * S;
        const rx = x - ax, ry = y - ay;
        const t = (rx * ux + ry * uy) / len;
        const d = rx * -uy + ry * ux;
        const wob = (fbm(t * 3.1, 7.3, 3) - 0.5) * band * 0.9;
        const dn = (d - wob) / band;
        const profile = Math.exp(-dn * dn * 1.6);
        if (profile < 0.01) continue;
        const n = fbm(x * scale, y * scale);
        const fine = fbm(x * scale * 3.2 + 11, y * scale * 3.2 - 4, 4);
        const core = Math.exp(-((t - 0.52) ** 2) * 9);
        let glow = profile * (0.25 + 1.15 * n * n) * (0.55 + 0.45 * fine) * (0.6 + 0.6 * core);
        const lane = Math.exp(-(((dn - 0.08 - (fine - 0.5) * 0.5) / 0.16) ** 2)) * Math.min(1, Math.max(0, (n - 0.38) * 3));
        glow *= 1 - 0.8 * lane;
        const warm = core * Math.exp(-dn * dn * 3) * 0.8;
        const i = (py * lw + px) * 4;
        for (let k = 0; k < 3; k++) img.data[i + k] = cool[k] + warmth[k] * warm;
        img.data[i + 3] = Math.min(255, glow * 93.5 * Math.exp(-((t - 0.6) ** 2) * 5));
      }
    }
    const [low, lg] = layer(lw, lh, 1);
    lg.putImageData(img, 0, 0);
    g.globalCompositeOperation = "lighter";
    g.imageSmoothingQuality = "high";
    g.drawImage(low, 0, 0, w, h);

    // Unresolved stars, clustered where the Milky Way's clouds are dense.
    const dust = Math.round(((w * h) / 140) * 0.45);
    for (let i = 0; i < dust; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const rx = x - ax, ry = y - ay;
      const dn = (rx * -uy + ry * ux) / band;
      const dens = 0.25 + 0.75 * Math.exp(-dn * dn * 1.6) * fbm(x * scale, y * scale) * 1.6;
      if (Math.random() > dens) continue;
      const b = Math.random() ** 2.2;
      g.globalAlpha = 0.12 + b * 0.55;
      g.fillStyle = `rgb(${TEMPS[pickTemp()].rgb})`;
      const s = 0.5 + b * 0.7;
      g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;

    // Airglow and the city's light dome along the horizon.
    const air = g.createLinearGradient(0, h, 0, h * 0.5);
    air.addColorStop(0, tint("--sky-air", 0.032));
    air.addColorStop(0.18, tint("--sky-air", 0.012));
    air.addColorStop(0.35, tint("--sky-air", 0.004));
    air.addColorStop(1, tint("--sky-air", 0));
    g.fillStyle = air;
    g.fillRect(0, 0, w, h);
    const dome = g.createRadialGradient(w * 0.62, h * 1.05, 0, w * 0.62, h * 1.05, w * 0.55);
    dome.addColorStop(0, tint("--sky-dome", 0.022));
    dome.addColorStop(0.4, tint("--sky-dome", 0.007));
    dome.addColorStop(1, tint("--sky-dome", 0));
    g.fillStyle = dome;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
    return c;
  }

  /* a far-off town asleep under the sky: two thin layers of rooftops, a few lit windows, beacons on the masts */
  function paintSkyline() {
    const [c, g] = layer(W, H);
    const ground = W > 720 ? H : H - 64; // phones: above the bottom bar
    const lights = [];
    const [lamp, screenGlow, haze] = ["--city-lamp", "--city-screen", "--city-haze"].map((n) => rgbOf(n).join());
    const envelope = (x) => 0.35 + 0.65 * Math.exp(-(((x / W) - 0.62) ** 2) * 9) + 0.25 * (noise(x * 0.01, 3.7) - 0.5);
    for (const [maxH, minW, maxW, color, litP, near] of [
      [46, 4, 13, ink("--city-far"), 0, false],
      [32, 6, 17, ink("--city-near"), 0.07, true],
    ]) {
      g.fillStyle = color;
      g.fillRect(0, ground, W, H - ground);
      for (let x = -10; x < W + 10;) {
        const bw = rand(minW, maxW);
        const bh = Math.max(6, maxH * envelope(x) * rand(0.35, 1));
        const top = ground - bh;
        g.fillStyle = color;
        g.fillRect(x, top, bw, bh + 1);
        const kind = Math.random();
        if (kind < 0.25 && bw > 20) g.fillRect(x + bw * 0.2, top - bh * 0.12, bw * 0.6, bh * 0.12 + 1);
        if (kind > 0.86 && bh > maxH * 0.9) {
          const mx = x + bw / 2, mh = 7;
          g.fillRect(mx - 0.75, top - mh, 1.5, mh);
          beacons.push({ x: mx, y: top - mh, phase: Math.random() * 6.28, near });
        }
        if (near) {
          for (let wy = top + 5; wy < ground - 4; wy += 6) {
            for (let wx = x + 3; wx < x + bw - 3; wx += 5) {
              if (Math.random() < litP) lights.push([wx, wy, Math.random() < 0.72 ? lamp : screenGlow, rand(0.45, 0.95)]);
            }
          }
        } else {
          for (let k = 0; k < bw * bh * 0.004; k++) if (Math.random() < 0.5) lights.push([x + rand(1, bw - 2), top + rand(2, bh - 2), haze, rand(0.25, 0.5)]);
        }
        x += bw + (Math.random() < 0.15 ? rand(2, 10) : 0);
      }
    }
    for (const [x, y, rgb, a] of lights) {
      g.fillStyle = `rgba(${rgb},${a})`;
      g.fillRect(x, y, 1.6, 2);
    }
    return c;
  }

  function makeStars() {
    return Array.from({ length: Math.round((W * H) / 3000) }, () => {
      const b = Math.random() ** 8;
      const y = Math.random() * H * 0.9;
      return {
        x: Math.random() * W,
        y,
        b,
        temp: pickTemp(),
        depth: 0.25 + b * 0.75,
        low: Math.max(0, Math.min(1, (y / H - 0.45) / 0.45)),
        hush: 0,
        want: 0,
        phase: Math.random() * 6.28,
        r1: rand(0.0014, 0.0032),
        r2: rand(0.0041, 0.0077),
      };
    });
  }

  // Scatter the units over open sky in a shuffled order, none overlapping, all above the skyline.
  function placeFigures() {
    const scale = Math.max(5, Math.min(9, Math.min(W, H) / 95)); // pixels per degree of sky
    const boxes = [], placed = [];
    const star = (cx, cy, p) => {
      const b = Math.max(0.5, Math.min(1, 0.95 - p.mag * 0.1));
      return { fixed: true, hush: 0, want: 0, x: cx + p.dx * scale, y: cy + p.dy * scale, b, temp: pickTemp(), depth: 0.25 + b * 0.75, low: 0, phase: Math.random() * 6.28, r1: rand(0.0014, 0.0032), r2: rand(0.0041, 0.0077) };
    };
    // The big grouped unit goes first so it always finds room; the rest come in a fresh order each visit.
    const order = [...UNITS].sort(() => Math.random() - 0.5).sort((a, b) => b.asterisms.length - a.asterisms.length);
    for (const unit of order) {
      const w = unit.w * scale, h = unit.h * scale;
      for (let tries = 0; tries < 40; tries++) {
        const cx = rand(w / 2 + 20, W - w / 2 - 20), cy = rand(h / 2 + 50, H * 0.72 - h / 2);
        const box = { x0: cx - w / 2 - 30, x1: cx + w / 2 + 30, y0: cy - h / 2 - 30, y1: cy + h / 2 + 30 };
        if (box.x0 < 0 || box.x1 > W || cy - h / 2 < 40) continue;
        if (boxes.some((o) => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0)) continue;
        boxes.push(box);
        const byName = {};
        for (const shape of unit.shapes) {
          const members = shape.pts.map((p) => star(cx, cy, p));
          byName[shape.name] = members;
          placed.push({ shape, members, glow: 0, flash: 0 });
        }
        for (const a of unit.asterisms) {
          const members = a.stars.map(([name, i]) => byName[name][i]);
          placed.push({ shape: { ...a, lines: members.map((_, i) => [i, (i + 1) % members.length]) }, members, asterism: true, glow: 0, flash: 0 });
        }
        break;
      }
    }
    return placed;
  }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    beacons = [];
    backdrop = paintBackdrop();
    skyline = paintSkyline();
    stars = makeStars();
    figures = placeFigures();
    stars.push(...figures.filter((f) => !f.asterism).flatMap((f) => f.members));
  }

  // Read once, since these are used on every frame.
  const [CORE, GLOW, TAIL, FIGURE, ASTERISM, BEACON] = ["--comet-core", "--comet-glow", "--comet-tail", "--figure", "--asterism", "--city-beacon"].map((n) => rgbOf(n).join());

  function launch(force = false) {
    if (!force && !settings.comets) return;
    const fireball = force || Math.random() < 0.18;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const angle = rand(0.25, 0.7);
    const speed = fireball ? rand(0.7, 0.95) : rand(0.9, 1.4);
    meteors.push({
      x: dir > 0 ? rand(-0.1, 0.6) * W : rand(0.4, 1.1) * W,
      y: rand(0.02, 0.45) * H,
      vx: Math.cos(angle) * speed * dir,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: fireball ? rand(1100, 1500) : rand(500, 900),
      len: fireball ? rand(260, 380) : rand(110, 220),
      width: fireball ? 2.6 : rand(1, 1.8),
      fireball,
    });
    stats.comets++;
    saveStats();
  }

  function drawMeteor(m) {
    const t = m.age / m.life;
    const alpha = Math.sin(Math.PI * Math.min(t, 1)) ** 0.7;
    const tail = m.len * Math.min(1, t * 2.2) * (1 - t * 0.3);
    const mag = Math.hypot(m.vx, m.vy);
    const tx = m.x - (m.vx / mag) * tail, ty = m.y - (m.vy / mag) * tail;

    const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
    grad.addColorStop(0, `rgba(${CORE},${alpha})`);
    grad.addColorStop(0.12, `rgba(${GLOW},${alpha * 0.8})`);
    grad.addColorStop(1, `rgba(${TAIL},0)`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = m.width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    const head = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.width * (m.fireball ? 7 : 4));
    head.addColorStop(0, `rgba(${CORE},${alpha})`);
    head.addColorStop(0.3, `rgba(${GLOW},${alpha * 0.5})`);
    head.addColorStop(1, `rgba(${GLOW},0)`);
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.width * (m.fireball ? 7 : 4), 0, Math.PI * 2);
    ctx.fill();
  }

  // Stars fade where text sits on the sky, so a bright one never lands behind a letter. Rechecked a few times a second,
  // because icons get dragged, the phone's home scrolls and constellation names come and go.
  const TEXT_ON_SKY = ".dock-brand, .dock-tab, .desk-icon > small, .desk-icon > span, .constellation-name, .home-hero :is(h1, p, h3, .hello, .name, .meta), .home-status, .stargaze-btn, .sky-bar";
  const HUSH_REACH = 14;
  function hush() {
    const zones = [...document.querySelectorAll(TEXT_ON_SKY)].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.getBoundingClientRect()).filter((b) => b.width);
    let changed = false;
    for (const s of stars) {
      const [x, y] = screen(s);
      const want = zones.some((b) => x > b.left - HUSH_REACH && x < b.right + HUSH_REACH && y > b.top - HUSH_REACH && y < b.bottom + HUSH_REACH) ? 1 : 0;
      changed ||= want !== s.want;
      s.want = want;
      if (reduceMotion) s.hush = want;
    }
    if (changed && reduceMotion) frame(0, 0);
  }

  const screen = (s) => [s.x + look.x * PARALLAX * s.depth, s.y + look.y * PARALLAX * s.depth];

  // The real constellation under the cursor traces itself in; a click names it for a moment.
  const HOVER = 70;
  const inside = (pts, x, y) => pts.reduce((inn, [ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inn : inn;
  }, false);
  const reach = (f) => f.asterism ? (inside(f.members.map(screen), pointer.x, pointer.y) ? HOVER - 1 : Infinity) : Math.min(...f.members.map((s) => { const [x, y] = screen(s); return Math.hypot(x - pointer.x, y - pointer.y); }));
  function drawConstellation(dt) {
    pointer.presence += (pointer.target - pointer.presence) * 0.06;
    ctx.lineWidth = 1;
    ctx.lineCap = "round";
    for (const f of figures) {
      f.flash = Math.max(0, f.flash - dt / 2600);
      const want = Math.max(pointer.presence > 0.02 && reach(f) < HOVER ? pointer.presence : 0, Math.min(1, f.flash * 2), revealed ? 0.4 : 0);
      f.glow = reduceMotion ? want : f.glow + (want - f.glow) * 0.08;
      if (f.glow < 0.02) continue;
      ctx.strokeStyle = f.asterism ? `rgba(${ASTERISM},${0.6 * f.glow})` : `rgba(${FIGURE},${0.55 * f.glow})`;
      ctx.setLineDash(f.asterism ? [3, 7] : []);
      for (const [i, j] of f.shape.lines) {
        const [ax, ay] = screen(f.members[i]), [bx, by] = screen(f.members[j]);
        const ang = Math.atan2(by - ay, bx - ax), gap = 5;
        ctx.beginPath();
        ctx.moveTo(ax + Math.cos(ang) * gap, ay + Math.sin(ang) * gap);
        ctx.lineTo(bx - Math.cos(ang) * gap, by - Math.sin(ang) * gap);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.5 * f.glow;
      for (const s of f.members) { const [x, y] = screen(s); ctx.drawImage(sprites[1], x - 9, y - 9, 18, 18); }
      ctx.globalAlpha = 1;
    }
  }

  // The figure a point lands on: an asterism when inside its outline, unless a constellation's star is closer.
  function figureAt(x, y) {
    pointer.x = x;
    pointer.y = y;
    let best = null, bd = HOVER;
    for (const f of figures) { const d = reach(f); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  function nameAt(x, y) {
    const best = figureAt(x, y);
    if (!best) return;
    best.flash = 1;
    const pts = best.members.map(screen);
    const label = document.createElement("span");
    label.className = "constellation-name";
    label.innerHTML = `${best.shape.name}<small>${best.shape.gloss}</small>`;
    // Sit above the figure, unless that would tuck the name under the dock; then hang it below instead.
    const top = Math.min(...pts.map((p) => p[1])), bottom = Math.max(...pts.map((p) => p[1]));
    const below = top - 14 - 32 < $(".dock").getBoundingClientRect().bottom + 6;
    label.style.left = Math.max(70, Math.min(W - 70, pts.reduce((s, p) => s + p[0], 0) / pts.length)) + "px";
    // A name that would land on an icon goes to the figure's other side, or slides left until it is clear.
    const onIcon = () => { const a = label.getBoundingClientRect(); return [...document.querySelectorAll(".desk-icon")].some((e) => { const b = e.getBoundingClientRect(); return b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }); };
    const hang = (under) => { label.classList.toggle("is-below", under); label.style.top = (under ? bottom + 14 : top - 14) + "px"; };
    label.addEventListener("animationend", () => label.remove(), { once: true });
    document.querySelectorAll(".constellation-name").forEach((n) => n.remove());
    document.body.append(label);
    hang(below);
    if (!below && onIcon()) hang(true), onIcon() && hang(false);
    for (let i = 0; i < 12 && onIcon(); i++) label.style.left = parseFloat(label.style.left) - 20 + "px";
  }

  function frame(t, dt) {
    look.x += (look.tx - look.x) * 0.04;
    look.y += (look.ty - look.y) * 0.04;
    const m = PARALLAX * 2;
    ctx.drawImage(backdrop, -m + look.x * PARALLAX * 0.4, -m + look.y * PARALLAX * 0.4, W + m * 2, H + m * 2);

    const twinkle = settings.twinkle && !reduceMotion;
    ctx.globalCompositeOperation = "lighter";
    for (const s of stars) {
      const [x, y] = screen(s);
      s.hush += (s.want - s.hush) * 0.08;
      // Scintillation: steadier overhead, livelier and dimmer toward the horizon where there's more air.
      const amp = 0.1 + 0.4 * s.low;
      const sc = twinkle ? 1 + amp * (0.6 * Math.sin(s.phase + t * s.r1) + 0.4 * Math.sin(s.phase * 1.7 + t * s.r2)) : 1;
      const a = Math.max(0, (0.18 + 0.6 * s.b) * sc * (1 - 0.5 * s.low ** 1.5)) * (1 - 0.85 * s.hush);
      if (s.b < 0.08) {
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = `rgb(${TEMPS[s.temp].rgb})`;
        ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
        continue;
      }
      const d = (6 + s.b * 26) * (s.fixed ? 1 : 0.8);
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(sprites[s.temp], x - d / 2, y - d / 2, d, d);
      if (s.b > 0.8) {
        const sd = 26 + (s.b - 0.8) * 140;
        ctx.globalAlpha = Math.min(1, a) * 0.32;
        ctx.drawImage(spikes[s.temp], x - sd / 2, y - sd / 2, sd, sd);
      }
    }
    ctx.globalAlpha = 1;
    drawConstellation(dt);
    ctx.globalCompositeOperation = "source-over";

    nextMeteor -= dt;
    if (nextMeteor <= 0) {
      launch();
      nextMeteor = rand(5000, 14000);
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const mt = meteors[i];
      mt.age += dt;
      mt.x += mt.vx * dt;
      mt.y += mt.vy * dt;
      if (mt.age >= mt.life) meteors.splice(i, 1);
      else drawMeteor(mt);
    }

    ctx.drawImage(skyline, 0, 0, W, H);
    for (const bc of beacons) {
      const on = reduceMotion ? 0.7 : Math.max(0, Math.sin(t * 0.0021 + bc.phase)) ** 6;
      if (on < 0.03) continue;
      const r = bc.near ? 5 : 3.5;
      const grd = ctx.createRadialGradient(bc.x, bc.y, 0, bc.x, bc.y, r);
      grd.addColorStop(0, `rgba(${BEACON},${on})`);
      grd.addColorStop(1, `rgba(${BEACON},0)`);
      ctx.fillStyle = grd;
      ctx.fillRect(bc.x - r, bc.y - r, r * 2, r * 2);
    }
  }

  let last = performance.now();
  function loop(t) {
    frame(t, Math.min(t - last, 50));
    last = t;
    requestAnimationFrame(loop);
  }

  resize();
  addEventListener("resize", () => {
    resize();
    if (reduceMotion) frame(0, 0);
  });
  addEventListener("pointermove", (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.target = e.target.id === "desktop" ? 1 : 0; // only over empty sky, never under a window or the dock
    if (reduceMotion) return;
    look.tx = (e.clientX / W - 0.5) * -2;
    look.ty = (e.clientY / H - 0.5) * -2;
  });
  document.addEventListener("pointerleave", () => (pointer.target = 0));
  // A click on open sky (not the end of a drag-select) names the constellation it landed on.
  let downAt = null;
  desktop.addEventListener("pointerdown", (e) => (downAt = e.target === desktop ? [e.clientX, e.clientY] : null));
  desktop.addEventListener("click", (e) => {
    if (e.target !== desktop || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    nameAt(e.clientX, e.clientY);
    if (reduceMotion) { frame(0, 0); setTimeout(() => frame(0, 2600), 2600); }
  });
  if (reduceMotion) frame(0, 0);
  else requestAnimationFrame(loop);
  hush();
  setInterval(hush, 150);
  // Light a figure and hand back its name, for the desk's right-click menu. Anywhere inside an asterism counts as it.
  function touch(x, y) {
    const f = figures.find((g) => g.asterism && inside(g.members.map(screen), x, y)) ?? figureAt(x, y);
    if (f) f.flash = 1;
    if (f && reduceMotion) { frame(0, 0); setTimeout(() => frame(0, 2600), 2600); }
    return f?.shape.name;
  }

  // While stargazing every figure shows faintly, so a touch screen, which has no hover, can see what to tap.
  function reveal(on) {
    revealed = on;
    if (reduceMotion) frame(0, 0);
  }

  return { launch, touch, reveal };
})();

/* ---------- comet cursor: the welcome comet in small, flying a little behind the pointer so it never covers what you aim at ---------- */
(() => {
  const TAIL_MS = 300; // how long a point of the tail lingers
  const GAP = 15; // px between the pointer and the star
  const [CORE, GLOW, TAIL] = ["--comet-core", "--comet-glow", "--comet-tail"].map((n) => rgbOf(n).join());
  const COLORS = ["--comet-core", "--comet-glow", "--comet-glow", "--comet-spark"].map(ink);
  // Full light on the open sky, soft over anything you might be reading, and blue rather than white on a light window.
  const GROUNDS = {
    sky: { strength: 1, core: CORE, glow: GLOW },
    dark: { strength: 0.27, core: CORE, glow: GLOW },
    light: { strength: 0.2, core: TAIL, glow: TAIL },
  };
  const STAR = new Path2D("M0-1Q.12-.12 1 0Q.12 .12 0 1Q-.12 .12-1 0Q-.12-.12 0-1Z");
  const canvas = Object.assign(document.createElement("canvas"), { className: "comet-cursor" });
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const g = canvas.getContext("2d");
  const path = []; // { x, y, t }, oldest first
  const sparks = []; // { x, y, vx, vy, r, spin, color, life }
  let ground = GROUNDS.sky;
  let dpr = 1;
  let running = false;

  const fit = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
  };
  fit();
  addEventListener("resize", fit);

  function groundUnder(el) {
    if (el.matches?.("#sky, .desktop, .home, .desk-icons, body, html")) return GROUNDS.sky;
    const win = el.closest?.(".win");
    return win && getComputedStyle(win).colorScheme === "light" ? GROUNDS.light : GROUNDS.dark;
  }

  function star(x, y, r, spin = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(spin);
    g.scale(r, r);
    g.fill(STAR);
    g.restore();
  }

  // The place this many pixels back along the path, and the index of the point just after it.
  function back(px) {
    for (let i = path.length - 1; i > 0; i--) {
      const a = path[i], b = path[i - 1], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d >= px) return { x: a.x + ((b.x - a.x) * px) / d, y: a.y + ((b.y - a.y) * px) / d, t: a.t, i };
      px -= d;
    }
    return { ...path[0], i: 0 };
  }

  // One tapering shape along the path: widest behind the star, nothing at the end.
  function ribbon(points, now, width, fill) {
    const left = [], right = [];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 2)], b = points[Math.min(points.length - 1, i + 2)];
      const w = (width / 2) * Math.max(0, 1 - (now - p.t) / TAIL_MS) ** 0.9 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      left.push([p.x - (b.y - a.y) * w, p.y + (b.x - a.x) * w]);
      right.unshift([p.x + (b.y - a.y) * w, p.y - (b.x - a.x) * w]);
    });
    g.beginPath();
    for (const [x, y] of left.concat(right)) g.lineTo(x, y);
    g.fillStyle = fill;
    g.fill();
  }

  function comet(now) {
    const head = back(GAP), from = back(GAP + 4), end = path[0];
    const k = ground.strength * (1 - (now - path.at(-1).t) / TAIL_MS);
    const points = [...path.slice(0, from.i), from];
    const fade = (...stops) => {
      const f = g.createLinearGradient(head.x, head.y, end.x, end.y);
      for (const [at, color, alpha] of stops) f.addColorStop(at, `rgba(${color},${(alpha * k).toFixed(3)})`);
      return f;
    };
    ribbon(points, now, 8, fade([0, ground.glow, 0.22], [0.45, TAIL, 0.2], [1, TAIL, 0]));
    ribbon(points, now, 2.2, fade([0, ground.core, 0.4], [0.5, ground.glow, 0.16], [1, ground.glow, 0]));
    g.fillStyle = `rgba(${ground.core},${(0.46 * k).toFixed(3)})`;
    star(head.x, head.y, 7);
  }

  function draw(now) {
    while (path.length && now - path[0].t > TAIL_MS) path.shift();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of sparks) {
      p.life -= 1 / 50;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.02;
      p.spin += 0.08;
      g.globalAlpha = Math.max(0, p.life) * 0.3 * ground.strength;
      g.fillStyle = p.color;
      star(p.x, p.y, p.r * (0.6 + p.life * 0.4), p.spin);
    }
    g.globalAlpha = 1;
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
    if (path.length > 2) comet(now);
    if (path.length || sparks.length) requestAnimationFrame(draw);
    else running = false;
  }

  addEventListener("pointermove", (e) => {
    if (!settings.trail || reduceMotion || e.pointerType !== "mouse") return;
    const prev = path.at(-1);
    ground = groundUnder(e.target);
    path.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    const speed = prev ? Math.hypot(e.clientX - prev.x, e.clientY - prev.y) : 0;
    if (ground === GROUNDS.sky && Math.random() < Math.min(0.1, speed / 70)) {
      sparks.push({
        x: e.clientX + (Math.random() - 0.5) * 8,
        y: e.clientY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 0.8,
        vy: Math.random() * 0.4,
        r: 2 + Math.random() * 2.5,
        spin: Math.random() * Math.PI,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        life: 1,
      });
    }
    if (!running) (running = true), requestAnimationFrame(draw);
  });
})();

/* ---------- phone: the welcome window is the home screen, and apps open full screen over it ---------- */
function stargaze(on) {
  document.body.classList.toggle("is-stargazing", on);
  sky.reveal(on);
}
function goHome() {
  stargaze(false);
  for (const id of [...openWindows.keys()]) closeWin(id);
  $("#home").scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}
function syncHome() {
  const hero = $(".home-hero");
  if (isNarrow() && !hero) {
    closeWin("welcome");
    const welcome = registry.get("welcome").template.content.cloneNode(true);
    $(".hint", welcome).remove();
    const card = document.createElement("section");
    card.className = "home-hero";
    card.append($(".welcome-art", welcome), $(".welcome-text", welcome));
    const status = document.createElement("section");
    status.className = "home-status";
    status.append($(".status-card", card));
    const gaze = document.createElement("button");
    gaze.className = "stargaze-btn";
    gaze.type = "button";
    gaze.innerHTML = `<svg><use href="#i-wish"/></svg>look at the stars`;
    gaze.addEventListener("click", () => stargaze(true));
    const bar = document.createElement("div");
    bar.className = "sky-bar";
    bar.innerHTML = `<span>tap a star pattern to name it</span><button type="button">back</button>`;
    $("button", bar).addEventListener("click", () => stargaze(false));
    $("#home").prepend(card);
    $("#home").append(gaze, status);
    desktop.append(bar);
  } else if (!isNarrow() && hero) {
    stargaze(false);
    for (const el of [hero, $(".home-status"), $(".stargaze-btn"), $(".sky-bar")]) el.remove();
  }
}
addEventListener("resize", syncHome);

/* ---------- boot ---------- */
addEventListener("DOMContentLoaded", () => {
  syncHome();
  const initial = location.hash.slice(1);
  openWin("welcome");
  if (registry.has(initial) && initial !== "welcome") openWin(initial);
});
