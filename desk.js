/* desk: icons you can drag around, select with a box, and right-click.
   Icons sit on a grid of cells counted from the top-right corner, so a layout survives window resizes
   and two icons can never overlap. The visitor's arrangement is saved per browser. */
(() => {
  const box = $("#desk-icons");
  const icons = new Map([...box.querySelectorAll(".desk-icon")].map((el) => [el.dataset.open, el]));
  const ids = [...icons.keys()];
  const CELL = { w: 108, h: 106 };
  const EDGE = { x: 14, y: 16 };
  const ICON = { w: 92, h: 94, mid: 42 }; // mid: the glyph's centre, where selection lines meet

  let saved = store.get("desk", {}); // id → [col, row]: where the visitor put it
  let placed = {}; // id → [col, row]: where it is shown now (saved, fitted to this screen)
  const selected = new Set();
  const free = () => !isNarrow();

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const key = ([c, r]) => `${c},${r}`;
  const grid = () => ({
    cols: Math.max(1, Math.floor((desktop.clientWidth - 2 * EDGE.x - ICON.w) / CELL.w) + 1),
    rows: Math.max(1, Math.floor((desktop.clientHeight - 2 * EDGE.y - ICON.h) / CELL.h) + 1),
  });
  const toPx = ([c, r]) => ({ x: desktop.clientWidth - EDGE.x - ICON.w - c * CELL.w, y: EDGE.y + r * CELL.h });
  const toCell = ({ x, y }) => {
    const g = grid();
    return [clamp(Math.round((desktop.clientWidth - EDGE.x - ICON.w - x) / CELL.w), 0, g.cols - 1), clamp(Math.round((y - EDGE.y) / CELL.h), 0, g.rows - 1)];
  };
  const home = (id) => {
    const i = ids.indexOf(id);
    const { rows } = grid();
    return [Math.floor(i / rows), i % rows];
  };

  // Give every icon a cell. Icons earlier in `order` keep theirs; later ones move to the nearest free cell.
  function settle(wanted, order = ids) {
    const g = grid();
    const all = [];
    for (let c = 0; c < g.cols; c++) for (let r = 0; r < g.rows; r++) all.push([c, r]);
    const taken = new Set();
    const out = {};
    // Icons with a saved spot claim it first, so a newly added icon never bumps one the visitor placed.
    const ranked = [...order].sort((a, b) => (a in wanted ? 0 : 1) - (b in wanted ? 0 : 1));
    for (const id of ranked) {
      const [c, r] = wanted[id] ?? home(id);
      const want = [Math.min(c, g.cols - 1), Math.min(r, g.rows - 1)];
      const cell = taken.has(key(want)) ? all.filter((x) => !taken.has(key(x))).sort((a, b) => Math.hypot(a[0] - c, a[1] - r) - Math.hypot(b[0] - c, b[1] - r))[0] ?? want : want;
      taken.add(key(cell));
      out[id] = cell;
    }
    return out;
  }

  /* ---------- drawing ---------- */
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  lines.classList.add("desk-lines");
  lines.setAttribute("aria-hidden", "true");
  box.prepend(lines);
  const pos = new Map(); // id → {x, y} currently drawn

  function draw(id, p) {
    pos.set(id, p);
    icons.get(id).style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  function render() {
    box.classList.toggle("is-free", free());
    if (!free()) {
      for (const el of icons.values()) el.style.transform = "";
      pos.clear();
      return drawLines();
    }
    placed = settle(saved);
    for (const id of ids) draw(id, toPx(placed[id]));
    drawLines();
  }
  // Selected icons join up like a constellation, nearest neighbour to nearest neighbour.
  function drawLines() {
    const pts = [...selected].filter((id) => pos.has(id)).map((id) => ({ x: pos.get(id).x + ICON.w / 2, y: pos.get(id).y + ICON.mid }));
    const chain = pts.length ? [pts.sort((a, b) => b.x - a.x || a.y - b.y).shift()] : [];
    while (pts.length) {
      const last = chain.at(-1);
      pts.sort((a, b) => Math.hypot(a.x - last.x, a.y - last.y) - Math.hypot(b.x - last.x, b.y - last.y));
      chain.push(pts.shift());
    }
    lines.innerHTML = chain.slice(1).map((p, i) => `<line x1="${chain[i].x}" y1="${chain[i].y}" x2="${p.x}" y2="${p.y}"/>`).join("");
  }
  function select(next) {
    selected.clear();
    for (const id of next) selected.add(id);
    for (const [id, el] of icons) el.classList.toggle("is-selected", selected.has(id));
    drawLines();
  }
  function commit(order) {
    saved = settle(saved, order);
    store.set("desk", saved);
    render();
  }

  /* ---------- dragging icons ---------- */
  let suppressClick = false;
  box.addEventListener(
    "click",
    (e) => {
      const icon = e.target.closest(".desk-icon");
      if (!icon) return;
      if (suppressClick || e.ctrlKey || e.metaKey || e.shiftKey) e.stopPropagation();
      suppressClick = false;
    },
    true
  );

  box.addEventListener("pointerdown", (e) => {
    const icon = e.target.closest(".desk-icon");
    if (!icon || e.button !== 0) return;
    const id = icon.dataset.open;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = new Set(selected);
      next.has(id) ? next.delete(id) : next.add(id);
      return select(next);
    }
    if (!selected.has(id)) select([id]);
    if (!free()) return;

    const moving = [...selected];
    const from = new Map(moving.map((m) => [m, pos.get(m)]));
    const start = { x: e.clientX, y: e.clientY };
    const slots = new Map();
    let dragging = false;
    icon.setPointerCapture(e.pointerId);

    const move = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 5) return;
      if (!dragging) {
        dragging = true;
        sfx.play("pick");
        for (const m of moving) {
          icons.get(m).classList.add("is-dragging");
          const slot = Object.assign(document.createElement("div"), { className: "desk-slot" });
          box.append(slot);
          slots.set(m, slot);
        }
      }
      for (const m of moving) {
        const p = { x: from.get(m).x + dx, y: from.get(m).y + dy };
        draw(m, p);
        const s = toPx(toCell(p));
        slots.get(m).style.transform = `translate(${s.x}px, ${s.y}px)`;
      }
      drawLines();
    };
    icon.addEventListener("pointermove", move);
    icon.addEventListener(
      "lostpointercapture",
      () => {
        icon.removeEventListener("pointermove", move);
        if (!dragging) return;
        suppressClick = true;
        setTimeout(() => (suppressClick = false));
        for (const m of moving) {
          icons.get(m).classList.remove("is-dragging");
          slots.get(m).remove();
          saved[m] = toCell(pos.get(m));
        }
        sfx.play("drop");
        commit([...ids.filter((x) => !moving.includes(x)), ...moving]);
      },
      { once: true }
    );
  });

  /* ---------- drag-select on the empty desk ---------- */
  desktop.addEventListener("pointerdown", (e) => {
    if (e.target !== desktop || e.button !== 0) return;
    closeMenu();
    const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(selected) : new Set();
    select(base);
    if (!free()) return;
    const r0 = desktop.getBoundingClientRect();
    const start = { x: e.clientX - r0.left, y: e.clientY - r0.top };
    const band = Object.assign(document.createElement("div"), { className: "desk-marquee" });
    let shown = false;
    desktop.setPointerCapture(e.pointerId);

    const move = (ev) => {
      const x = clamp(ev.clientX - r0.left, 0, desktop.clientWidth);
      const y = clamp(ev.clientY - r0.top, 0, desktop.clientHeight);
      const rect = { l: Math.min(x, start.x), t: Math.min(y, start.y), r: Math.max(x, start.x), b: Math.max(y, start.y) };
      if (!shown && rect.r - rect.l + rect.b - rect.t < 6) return;
      if (!shown) desktop.append(band), (shown = true);
      band.classList.toggle("is-left", x < start.x); // which corner you started from
      band.classList.toggle("is-up", y < start.y);
      Object.assign(band.style, { left: rect.l + "px", top: rect.t + "px", width: rect.r - rect.l + "px", height: rect.b - rect.t + "px" });
      const caught = new Set(base);
      for (const [id, p] of pos) if (p.x < rect.r && p.x + ICON.w > rect.l && p.y < rect.b && p.y + ICON.h > rect.t) caught.add(id);
      const added = [...caught].filter((id) => !selected.has(id)).length;
      if (added || caught.size !== selected.size) {
        if (added) sfx.play("tick", { pitch: 1 + caught.size * 0.12 });
        select(caught);
      }
    };
    desktop.addEventListener("pointermove", move);
    desktop.addEventListener(
      "lostpointercapture",
      () => {
        desktop.removeEventListener("pointermove", move);
        band.remove();
      },
      { once: true }
    );
  });

  /* ---------- right-click menu ---------- */
  const menu = Object.assign(document.createElement("div"), { className: "ctx", hidden: true });
  menu.setAttribute("role", "menu");
  document.body.append(menu);
  let actions = [];

  function openMenu(title, items, x, y) {
    actions = items.filter((it) => it !== "-" && !it.note);
    let n = 0;
    menu.innerHTML =
      `<p class="ctx-title meta">${title}</p>` +
      items
        .map((it) =>
          it === "-"
            ? `<hr class="ctx-sep">`
            : it.note
            ? `<p class="ctx-note">${it.note}</p>`
            : `<button type="button" role="menuitem" data-i="${n++}"><svg class="ctx-glyph" aria-hidden="true"><use href="#i-${it.icon}"/></svg>${it.label}${it.hint ? `<span class="ctx-hint meta">${it.hint}</span>` : ""}</button>`
        )
        .join("");
    menu.hidden = false;
    menu.style.left = Math.min(x, innerWidth - menu.offsetWidth - 8) + "px";
    menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 8) + "px";
    menu.querySelector("button")?.focus({ preventScroll: true });
    sfx.play("menu");
  }
  function closeMenu() {
    menu.hidden = true;
  }
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    closeMenu();
    actions[b.dataset.i].run();
  });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      sfx.play("tick");
    }
    if (e.key === "Escape" || e.key === "Tab") e.preventDefault(), e.stopPropagation(), closeMenu();
  });
  addEventListener("pointerdown", (e) => !menu.contains(e.target) && closeMenu(), true);
  addEventListener("resize", closeMenu);
  addEventListener("blur", closeMenu);

  const resetTo = (list) => {
    for (const id of list) delete saved[id];
    sfx.play("drop");
    commit([...list, ...ids.filter((x) => !list.includes(x))]);
  };
  const deskItems = () => [
    ...(free() ? [{ icon: "tidy", label: "tidy up icons", run: () => ((saved = {}), sfx.play("drop"), commit()) }] : []),
    { icon: "all", label: "select all icons", hint: "Ctrl+A", run: () => select(ids) },
    "-",
    { icon: "comet", label: "summon a comet", run: () => sky.launch(true) },
    { icon: settings.sfx ? "sound" : "mute", label: settings.sfx ? "mute click sounds" : "turn on click sounds", run: () => ((settings.sfx = !settings.sfx), store.set("settings", settings), sfx.play("press")) },
    { icon: "gear", label: "settings…", run: () => openWin("settings") },
  ];
  const iconItems = (list) => [
    { icon: "open", label: list.length > 1 ? `open all ${list.length}` : "open", hint: "Enter", run: () => list.forEach(openWin) },
    ...(free() ? [{ icon: "reset", label: list.length > 1 ? "reset positions" : "reset position", run: () => resetTo(list) }] : []),
    "-",
    { icon: "all", label: "select all icons", hint: "Ctrl+A", run: () => select(ids) },
  ];

  // A secret: right-click inside the Summer Triangle for the story behind two of its stars.
  const TANABATA = [
    { note: "<b>Vega</b> is Orihime, a princess who wove cloth for the sky. <b>Altair</b> is Hikoboshi, a cowherd." },
    { note: "They fell in love and forgot their work, so her father set the river of heaven, the Milky Way, between them." },
    { note: "Once a year, on the 7th night of the 7th month, magpies make a bridge and they meet. Some say the bridge is <b>Deneb</b>." },
    "-",
    { icon: "pen", label: "write a wish", hint: "tanzaku", run: () => openWin("wish") },
  ];
  addEventListener("contextmenu", (e) => {
    const icon = e.target.closest?.(".desk-icon");
    if (!icon && e.target !== desktop) return;
    e.preventDefault();
    // The keyboard's menu key reports (0, 0): open beside the focused icon instead.
    const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : (() => { const r = (icon ?? desktop).getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; })();
    if (!icon && sky.touch(at.x, at.y) === "Summer Triangle") return select([]), openMenu("七夕 · tanabata", TANABATA, at.x, at.y);
    if (!icon) return select([]), openMenu("desktop", deskItems(), at.x, at.y);
    const id = icon.dataset.open;
    if (!selected.has(id)) select([id]);
    const list = [...selected];
    openMenu(list.length > 1 ? `${list.length} icons` : registry.get(id).title, iconItems(list), at.x, at.y);
  });

  // Icons move by pointer only: never let the browser start its own drag of a label or icon.
  box.addEventListener("dragstart", (e) => e.preventDefault());

  /* ---------- keyboard ---------- */
  addEventListener("keydown", (e) => {
    const t = document.activeElement;
    const onDesk = !t || t === document.body || box.contains(t);
    if (!onDesk || !menu.hidden) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") return e.preventDefault(), select(ids), sfx.play("tick");
    if (e.key === "Escape" && selected.size) return select([]);
    const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !selected.size || !free()) return;
    e.preventDefault();
    const moving = [...selected];
    const g = grid();
    for (const id of moving) saved[id] = [clamp(placed[id][0] + step[0], 0, g.cols - 1), clamp(placed[id][1] + step[1], 0, g.rows - 1)];
    sfx.play("pick");
    commit([...ids.filter((x) => !moving.includes(x)), ...moving]);
  });

  let raf = 0;
  addEventListener("resize", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  });
  render();
  requestAnimationFrame(() => box.classList.add("is-ready"));
})();
