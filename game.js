/* drill drop: a modern falling-block puzzle, with a little tribute to 重音テト and her song 「テトリス」.
   Rules follow today's conventions: a 7-piece bag, SRS rotation with wall kicks, hold, hard drop, ghost piece,
   lock delay, T-spins, combos and back-to-back bonuses. The board is drawn on a canvas; the panels are plain DOM. */
(() => {
  const COLS = 10;
  const ROWS = 20;
  const HIDDEN = 2; // spawn rows above the visible field
  const CELL = 24;
  const BEAT = 60 / 170; // the song runs at about 170 BPM
  const DAS = 0.16;
  const ARR = 0.033;
  const LOCK_DELAY = 0.5;
  const LOCK_RESETS = 15;
  const CLEAR_TIME = 0.32;

  const COLORS = Object.fromEntries([..."IOTSZJL"].map((type) => [type, ink("--block-" + type)]));
  // Each piece's cells at rotation 0 inside an n×n box (y grows downward).
  const SHAPES = {
    I: { n: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    J: { n: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { n: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
    O: { n: 4, cells: [[1, 0], [2, 0], [1, 1], [2, 1]] },
    S: { n: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    T: { n: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    Z: { n: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  };
  const rotated = {}; // type → [cells at rotation 0..3]
  for (const [type, { n, cells }] of Object.entries(SHAPES)) {
    rotated[type] = [cells];
    for (let r = 1; r < 4; r++) rotated[type].push(type === "O" ? cells : rotated[type][r - 1].map(([x, y]) => [n - 1 - y, x]));
  }
  // SRS wall kicks, written y-up as in the spec and flipped to y-down when used. Key: "from>to".
  const KICKS = {
    "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  const KICKS_I = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]], "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]], "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]], "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]], "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };
  const KICKS_180 = [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1]];
  const LINE_SCORE = [0, 100, 300, 500, 800];
  const TSPIN_SCORE = { mini: [100, 200, 400], full: [400, 800, 1200, 1600] };
  const ALL_CLEAR = [0, 800, 1200, 1800, 2000];
  const NAMES = ["", "single", "double", "triple", "quad"];
  // Seconds per row at each level (the usual modern curve).
  const gravity = (level) => Math.pow(0.8 - (level - 1) * 0.007, level - 1);

  // key → action. Arrow moves repeat on their own timer, so the browser's key repeat is ignored.
  const KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "soft", " ": "hard",
    ArrowUp: "cw", x: "cw", X: "cw", z: "ccw", Z: "ccw", Control: "ccw", a: "flip", A: "flip",
    c: "hold", C: "hold", Shift: "hold", Escape: "pause", p: "pause", P: "pause",
    Enter: "start", r: "restart", R: "restart", m: "music", M: "music",
  };

  // volume 0.15 matches the site music: this master is about 7.6 LU louder (measured with ffmpeg ebur128).
  const pref = { music: true, volume: 0.15, best: 0, ...store.get("game", {}) };
  const savePref = () => store.set("game", pref);

  // Blocks are flat foil plates with one engraved line, drawn at the screen's own resolution so edges stay sharp.
  // The ghost is the same plate in outline.
  const DPR = Math.min(2, devicePixelRatio || 1);
  const WELL = ink("--night");
  const mix = (a, b, t) =>
    "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
  function tile(color, ghost) {
    const px = CELL * DPR;
    const c = Object.assign(document.createElement("canvas"), { width: px, height: px });
    const g = c.getContext("2d");
    const line = Math.round(DPR);
    const frame = (inset) => g.strokeRect(inset + line / 2, inset + line / 2, px - 2 * inset - line, px - 2 * inset - line);
    g.lineWidth = line;
    if (ghost) {
      g.fillStyle = color + "1f";
      g.fillRect(line, line, px - 2 * line, px - 2 * line);
      g.strokeStyle = color;
      frame(line);
      return c;
    }
    g.fillStyle = color;
    g.fillRect(0, 0, px, px);
    g.strokeStyle = mix(color, WELL, 0.72); // the gap between neighbours
    frame(0);
    g.strokeStyle = mix(color, WELL, 0.45); // the engraved line
    frame(Math.round(4 * DPR));
    return c;
  }
  const sprites = {};
  const sprite = (type, ghost = false) => (sprites[type + ghost] ||= tile(COLORS[type], ghost));

  // A line for every clear, from 重音テト lore: an April Fools' prank on 2ch in 2008, a chimera, "31", 159.5 cm,
  // French bread, Teto Territory and the "Pearto" pear meme.
  const QUIPS = {
    1: ["+1 baguette", "drills, not twintails", "still 31", "pearto approves", "april fools since 2008"],
    2: ["teto territory: expanding", "double baguette", "chimera certified", "the drills are spinning"],
    3: ["triple-baked", "the prank that never ended", "159.5 cm of pure skill", "chimera mode"],
    4: ["april fools? no, a quad", "full drill, full bread"],
    spin: ["drill spin!", "spun like a drill"],
  };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  onOpen.game = (el) => {
    const root = $(".dd", el);
    const $$ = (s) => $(s, root);
    const board = $$(".dd-board");
    const ctx = board.getContext("2d");
    const dpr = DPR;
    const [GOLD, FLASH] = [rgbOf("--block-O").join(), rgbOf("--comet-core").join()];
    board.width = COLS * CELL * dpr;
    board.height = ROWS * CELL * dpr;
    ctx.scale(dpr, dpr);

    const music = new Audio("audio/tetoris.mp3");
    music.loop = true;
    music.volume = pref.volume;
    music.preservesPitch = true;

    /* ---------- state ---------- */
    let g; // the current game
    const fx = { particles: [], trails: [], shake: 0, flash: 0 };
    const held = new Set(); // actions whose keys are down
    let das = { dir: 0, t: 0, arr: 0 };

    function fresh() {
      return {
        phase: "ready", // ready → play ⇄ pause, play → clear → play, play → over
        board: Array.from({ length: ROWS + HIDDEN }, () => Array(COLS).fill(null)),
        piece: null, hold: null, holdUsed: false, bag: [], queue: [],
        score: 0, lines: 0, level: 1, combo: -1, b2b: false, time: 0,
        fall: 0, lock: 0, resets: 0, lowest: 0, lastKick: -1, rotatedLast: false,
        clearing: [], clearT: 0,
      };
    }
    function refill() {
      while (g.queue.length < 6) {
        if (!g.bag.length) {
          g.bag = Object.keys(SHAPES);
          for (let i = g.bag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]];
          }
        }
        g.queue.push(g.bag.pop());
      }
    }

    /* ---------- rules ---------- */
    const cellsOf = (p) => rotated[p.type][p.rot].map(([x, y]) => [x + p.x, y + p.y]);
    const fits = (p) => cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS + HIDDEN && (y < 0 || !g.board[y][x]));
    const grounded = () => !fits({ ...g.piece, y: g.piece.y + 1 });

    function spawn(type = (refill(), g.queue.shift())) {
      refill();
      g.piece = { type, rot: 0, x: 3, y: 0 };
      g.fall = 0;
      g.lock = 0;
      g.resets = 0;
      g.lowest = 0;
      g.rotatedLast = false;
      if (!fits(g.piece)) return gameOver();
      if (fits({ ...g.piece, y: 1 })) g.piece.y = 1;
      g.lowest = g.piece.y;
    }
    // Moving or turning on the ground restarts the lock timer, but only so many times per piece.
    function touched() {
      if (g.piece.y > g.lowest) (g.lowest = g.piece.y), (g.resets = 0);
      if (grounded() && g.resets < LOCK_RESETS) (g.lock = 0), g.resets++;
    }
    function shift(dx) {
      const next = { ...g.piece, x: g.piece.x + dx };
      if (!fits(next)) return false;
      g.piece = next;
      g.rotatedLast = false;
      touched();
      sfx.play("tick", { pitch: 0.9 });
      return true;
    }
    function rotate(turn) {
      const from = g.piece.rot;
      const to = (from + turn + 4) % 4;
      const tests = turn === 2 ? KICKS_180 : (g.piece.type === "I" ? KICKS_I : KICKS)[`${from}>${to}`];
      for (let i = 0; i < tests.length; i++) {
        const [kx, ky] = tests[i];
        const next = { ...g.piece, rot: to, x: g.piece.x + kx, y: g.piece.y - ky };
        if (fits(next)) {
          g.piece = next;
          g.rotatedLast = true;
          g.lastKick = i;
          touched();
          sfx.play("menu", { pitch: 1.15 });
          return true;
        }
      }
      return false;
    }
    function hardDrop() {
      const startY = g.piece.y;
      while (fits({ ...g.piece, y: g.piece.y + 1 })) g.piece.y++;
      const dist = g.piece.y - startY;
      if (dist) g.rotatedLast = false;
      g.score += dist * 2;
      for (const [x, y] of cellsOf(g.piece)) fx.trails.push({ x, y0: y - dist, y1: y, color: COLORS[g.piece.type], life: 1 });
      fx.shake = Math.min(6, 2 + dist * 0.25);
      sfx.play("drop");
      lock();
    }
    function hold() {
      if (g.holdUsed) return;
      const type = g.piece.type;
      g.holdUsed = true;
      sfx.play("pick");
      g.hold ? spawn(g.hold) : spawn();
      g.hold = type;
    }
    // T-spin: the last move was a turn and three of the T's four corners are blocked.
    function tspin() {
      const p = g.piece;
      if (p.type !== "T" || !g.rotatedLast) return null;
      const solid = ([x, y]) => x < 0 || x >= COLS || y >= ROWS + HIDDEN || (y >= 0 && g.board[y][x]);
      const corners = [[0, 0], [2, 0], [2, 2], [0, 2]].map(([x, y]) => solid([p.x + x, p.y + y]));
      if (corners.filter(Boolean).length < 3) return null;
      const front = [corners[p.rot], corners[(p.rot + 1) % 4]];
      return front.every(Boolean) || g.lastKick === 4 ? "full" : "mini";
    }

    function lock() {
      const spin = tspin();
      const cells = cellsOf(g.piece);
      for (const [x, y] of cells) g.board[y][x] = g.piece.type;
      if (cells.every(([, y]) => y < HIDDEN)) return gameOver();
      const full = [];
      g.board.forEach((row, y) => row.every(Boolean) && full.push(y));
      g.clearing = full;
      award(full.length, spin);
      g.piece = null;
      g.holdUsed = false;
      if (full.length) {
        g.phase = "clear";
        g.clearT = 0;
        for (const y of full) burst(y);
      } else spawn();
    }
    function collapse() {
      for (const y of g.clearing) {
        g.board.splice(y, 1);
        g.board.unshift(Array(COLS).fill(null));
      }
      g.clearing = [];
      g.phase = "play";
      spawn();
    }

    function award(n, spin) {
      const labels = [];
      let points = 0;
      const hard = n === 4 || (spin && n > 0);
      if (spin) points = TSPIN_SCORE[spin][n] ?? 0;
      else points = LINE_SCORE[n];
      if (spin) labels.push(spin === "mini" ? "t-spin mini" : "t-spin");
      if (n) labels.push(NAMES[n]);
      if (n) {
        if (hard && g.b2b) (points *= 1.5), labels.unshift("back-to-back");
        g.b2b = hard;
        g.combo++;
        if (g.combo > 0) (points += 50 * g.combo), labels.push(`combo ×${g.combo}`);
      } else g.combo = -1;
      const before = g.level;
      g.lines += n;
      g.level = 1 + Math.floor(g.lines / 10);
      let total = Math.round(points * before);
      // All clear: once the full rows vanish, nothing is left.
      if (n && g.board.every((row) => row.every(Boolean) || !row.some(Boolean))) {
        total += ALL_CLEAR[n] * before;
        labels.push("all clear!");
      }
      g.score += total;
      if (n) sfx.play(n === 4 ? "open" : "close", { pitch: 1 + n * 0.1 });
      if (labels.length) pop(labels, total, n === 4 || spin === "full", n ? pick(spin === "full" ? QUIPS.spin : QUIPS[n]) : "");
      if (n) cheer(n);
      if (n === 4) flyby();
      if (g.level > before) levelUp();
      if (n && g.lines >= 31 && g.lines - n < 31) toast("31 lines! just like teto's age ✦");
      music.playbackRate = 1 + Math.min(g.level - 1, 10) * 0.015;
    }
    function gameOver() {
      g.phase = "over";
      g.piece = null;
      const best = g.score > pref.best;
      if (best) (pref.best = g.score), savePref();
      music.pause();
      sfx.play("close", { pitch: 0.7 });
      overlay("over", best);
    }

    /* ---------- flow ---------- */
    function start() {
      g = fresh();
      g.phase = "play";
      refill();
      spawn();
      overlay(null);
      music.currentTime = 0;
      music.playbackRate = 1;
      playMusic();
      root.focus({ preventScroll: true });
    }
    const live = () => g.phase === "play" || g.phase === "clear";
    // Pausing remembers whether a line clear was mid-animation, so resuming finishes it.
    function pause(on) {
      if (on && live()) (g.resume = g.phase), (g.phase = "pause"), overlay("pause"), music.pause();
      else if (!on && g.phase === "pause") (g.phase = g.resume), overlay(null), playMusic();
    }
    function playMusic() {
      if (!pref.music || !live()) return;
      music.play().catch(() => {});
    }
    music.addEventListener("play", () => {
      bgm.hold(true);
      root.classList.add("is-singing");
    });
    music.addEventListener("pause", () => {
      bgm.hold(false);
      root.classList.remove("is-singing");
    });

    function act(action) {
      if (action === "music") {
        pref.music = !pref.music;
        savePref();
        pref.music ? playMusic() : music.pause();
        return renderPanels();
      }
      if (action === "start" && (g.phase === "ready" || g.phase === "over")) return start();
      if (action === "restart" && g.phase !== "ready") return start();
      if (action === "pause") return pause(live());
      if (g.phase !== "play" || !g.piece) return;
      if (action === "left" || action === "right") {
        const dir = action === "left" ? -1 : 1;
        das = { dir, t: 0, arr: 0 };
        shift(dir);
      }
      if (action === "hard") hardDrop();
      if (action === "cw") rotate(1);
      if (action === "ccw") rotate(-1);
      if (action === "flip") rotate(2);
      if (action === "hold") hold();
    }
    function release(action) {
      if ((action === "left" && das.dir === -1) || (action === "right" && das.dir === 1)) {
        const other = action === "left" ? "right" : "left";
        das = held.has(other) ? { dir: -das.dir, t: 0, arr: 0 } : { dir: 0, t: 0, arr: 0 };
      }
    }

    /* ---------- input ---------- */
    root.addEventListener("keydown", (e) => {
      const action = KEYS[e.key];
      if (!action || e.target.matches("input") || e.altKey || e.metaKey || (e.ctrlKey && e.key !== "Control")) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      held.add(action);
      act(action);
    });
    root.addEventListener("keyup", (e) => {
      const action = KEYS[e.key];
      if (!action) return;
      held.delete(action);
      release(action);
    });
    // Leaving the window pauses, so a stray click never costs a run.
    root.addEventListener("focusout", (e) => {
      if (!root.contains(e.relatedTarget)) held.clear(), (das.dir = 0), pause(true);
    });
    root.addEventListener("pointerdown", (e) => {
      if (!e.target.closest("button, summary, a")) root.focus({ preventScroll: true });
    });
    root.addEventListener("input", (e) => {
      if (!e.target.matches("[data-dd=volume]")) return;
      music.volume = pref.volume = e.target.valueAsNumber;
      savePref();
    });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-dd]");
      if (b) act(b.dataset.dd);
      else if (e.target.closest(".dd-overlay")) act(g.phase === "pause" ? "pause" : "start");
    });
    // Touch pad: press and hold works like holding a key.
    root.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-pad]");
      if (!b) return;
      e.preventDefault();
      const action = b.dataset.pad;
      held.add(action);
      act(action);
      const up = () => (held.delete(action), release(action));
      b.addEventListener("pointerup", up, { once: true });
      b.addEventListener("pointerleave", up, { once: true });
    });

    /* ---------- effects ---------- */
    function burst(y) {
      const vy = y - HIDDEN;
      for (let x = 0; x < COLS; x++) {
        const color = COLORS[g.board[y][x]];
        for (let k = 0; k < 3; k++)
          fx.particles.push({ x: (x + 0.5) * CELL, y: (vy + 0.5) * CELL, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 220 - 40, spin: Math.random() * 6, size: 3 + Math.random() * 4, color, life: 1 });
      }
      fx.flash = 1;
    }
    function pop(labels, points, big, quip = "") {
      const p = document.createElement("div");
      p.className = "dd-popup" + (big ? " is-big" : "");
      p.innerHTML = labels.map((l) => `<b>${l}</b>`).join("") + (points ? `<span>+${points.toLocaleString()}</span>` : "") + (quip ? `<i class="dd-quip">${quip}</i>` : "");
      p.addEventListener("animationend", () => p.remove(), { once: true });
      $$(".dd-pops").append(p);
    }
    function toast(text) {
      pop([text], 0, false);
    }
    function levelUp() {
      pop([`level ${g.level}`], 0, false, "teto territory grows");
      root.classList.remove("is-levelup");
      void root.offsetWidth;
      root.classList.add("is-levelup");
    }
    // Every clear spins the drills up, harder for more lines, and pops a little baguette out of each cleared row.
    function cheer(n) {
      const fig = $$(".dd-teto");
      fig.style.setProperty("--spins", n * 2);
      fig.classList.remove("is-cheer");
      void fig.offsetWidth;
      fig.classList.add("is-cheer");
      for (const y of g.clearing) {
        const crumb = document.createElement("div");
        crumb.className = "dd-crumb";
        crumb.style.top = `${(y - HIDDEN) * CELL - 6}px`;
        crumb.style.left = `${15 + Math.random() * 55}%`;
        crumb.innerHTML = `<svg viewBox="0 0 120 40" aria-hidden="true"><use href="#dd-bread"/></svg>`;
        crumb.addEventListener("animationend", () => crumb.remove(), { once: true });
        $$(".dd-pops").append(crumb);
      }
    }
    // Four lines at once: a big baguette flies across the board.
    function flyby() {
      const bread = document.createElement("div");
      bread.className = "dd-bread";
      bread.innerHTML = `<svg viewBox="0 0 120 40" aria-hidden="true"><use href="#dd-bread"/></svg><b lang="ja">テト!</b>`;
      bread.addEventListener("animationend", () => bread.remove(), { once: true });
      $$(".dd-pops").append(bread);
    }
    function overlay(kind, best) {
      const o = $$(".dd-overlay");
      o.hidden = !kind;
      if (!kind) return;
      o.dataset.kind = kind;
      o.innerHTML =
        kind === "ready"
          ? `<p class="dd-logo">drill drop</p><p class="meta">a falling-block puzzle · with <span lang="ja">「テトリス」</span> on the speakers</p><button type="button" class="pill" data-dd="start">play ▸</button><p class="meta dim">or press Enter · best ${pref.best.toLocaleString()}</p>`
          : kind === "pause"
          ? `<p class="dd-logo">paused</p><button type="button" class="pill" data-dd="pause">resume ▸</button><p class="meta dim">Esc to resume · R to restart</p>`
          : `<p class="dd-logo">game over</p><p class="dd-final">${g.score.toLocaleString()}</p><p class="meta">${best ? "new best! ✦" : `best ${pref.best.toLocaleString()}`} · ${g.lines} lines · level ${g.level}</p><button type="button" class="pill" data-dd="start">again ▸</button><p class="meta dim">chimeras don't quit · press Enter</p>`;
    }

    /* ---------- drawing ---------- */
    function drawPiece(c, type, x0, y0, size) {
      for (const [x, y] of rotated[type][0]) c.drawImage(sprite(type), x0 + x * size, y0 + y * size, size, size);
    }
    function preview(canvas, types, dim) {
      const size = 16;
      const c = canvas.getContext("2d");
      const w = 5 * size;
      const h = 3 * size;
      if (canvas.width !== w * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * types.length * dpr;
        canvas.style.width = w + "px";
        canvas.style.height = h * types.length + "px";
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h * types.length);
      c.globalAlpha = dim ? 0.35 : 1;
      types.forEach((type, i) => {
        if (!type) return;
        const cells = rotated[type][0];
        const xs = cells.map(([x]) => x);
        const ys = cells.map(([, y]) => y);
        const bw = (Math.max(...xs) - Math.min(...xs) + 1) * size;
        const bh = (Math.max(...ys) - Math.min(...ys) + 1) * size;
        drawPiece(c, type, (w - bw) / 2 - Math.min(...xs) * size, i * h + (h - bh) / 2 - Math.min(...ys) * size, size);
      });
      c.globalAlpha = 1;
    }

    function draw() {
      const W = COLS * CELL;
      const H = ROWS * CELL;
      ctx.save();
      ctx.clearRect(0, 0, W, H);
      if (fx.shake > 0.1) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
      ctx.strokeStyle = `rgba(${GOLD},.09)`;
      ctx.lineWidth = 1;
      for (let x = 1; x < COLS; x++) ctx.strokeRect(x * CELL + 0.5, 0, 0, H);
      for (let y = 1; y < ROWS; y++) ctx.strokeRect(0, y * CELL + 0.5, W, 0);

      const t = g.phase === "clear" ? g.clearT / CLEAR_TIME : 0;
      for (let y = HIDDEN; y < ROWS + HIDDEN; y++) {
        const clearing = g.clearing.includes(y);
        for (let x = 0; x < COLS; x++) {
          const type = g.board[y][x];
          if (!type) continue;
          const px = x * CELL;
          const py = (y - HIDDEN) * CELL;
          if (clearing) {
            // rows flash white, then pinch toward the middle
            const squeeze = Math.max(0, 1 - Math.max(0, t - 0.35) / 0.65);
            const cx = W / 2 + (px + CELL / 2 - W / 2) * squeeze;
            ctx.globalAlpha = squeeze;
            ctx.drawImage(sprite(type), cx - (CELL * squeeze) / 2, py + (CELL * (1 - squeeze)) / 2, CELL * squeeze, CELL * squeeze);
            ctx.fillStyle = `rgba(${FLASH},${Math.max(0, 0.9 - t * 1.6)})`;
            ctx.fillRect(cx - (CELL * squeeze) / 2, py, CELL * squeeze, CELL);
            ctx.globalAlpha = 1;
          } else ctx.drawImage(sprite(type), px, py, CELL, CELL);
        }
      }

      for (const tr of fx.trails) {
        const top = (tr.y0 - HIDDEN) * CELL;
        const bottom = (tr.y1 - HIDDEN) * CELL;
        const grad = ctx.createLinearGradient(0, top, 0, bottom + CELL);
        grad.addColorStop(0, tr.color + "00");
        grad.addColorStop(1, tr.color);
        ctx.globalAlpha = tr.life * 0.45;
        ctx.fillStyle = grad;
        ctx.fillRect(tr.x * CELL + 3, top, CELL - 6, bottom - top + CELL);
      }
      ctx.globalAlpha = 1;

      if (g.piece) {
        const ghost = { ...g.piece };
        while (fits({ ...ghost, y: ghost.y + 1 })) ghost.y++;
        for (const [x, y] of cellsOf(ghost)) if (y >= HIDDEN) ctx.drawImage(sprite(g.piece.type, true), x * CELL, (y - HIDDEN) * CELL, CELL, CELL);
        // a piece sitting on the ground fades a touch as its lock timer runs out
        ctx.globalAlpha = grounded() ? 1 - (g.lock / LOCK_DELAY) * 0.35 : 1;
        for (const [x, y] of cellsOf(g.piece)) if (y >= HIDDEN) ctx.drawImage(sprite(g.piece.type), x * CELL, (y - HIDDEN) * CELL, CELL, CELL);
        ctx.globalAlpha = 1;
      }

      for (const p of fx.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.fillStyle = p.color;
        // a four-point spark in the piece's colour
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.quadraticCurveTo(p.size * 0.18, p.size * 0.18, 0, p.size * 1.3);
        }
        ctx.fill();
        ctx.restore();
      }
      if (fx.flash > 0) {
        ctx.fillStyle = `rgba(${GOLD},${fx.flash * 0.18})`;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    let shown = "";
    function renderPanels() {
      const key = [g.hold, g.holdUsed, g.queue.slice(0, 5).join(""), g.score, g.lines, g.level, Math.floor(g.time), pref.music, pref.best].join("|");
      if (key === shown) return;
      shown = key;
      preview($$(".dd-hold"), [g.hold], g.holdUsed);
      preview($$(".dd-next"), g.queue.slice(0, 5));
      const set = (k, v) => ($$(`[data-stat=${k}]`).textContent = v);
      set("score", g.score.toLocaleString());
      set("best", Math.max(pref.best, g.score).toLocaleString());
      set("level", g.level);
      set("lines", g.lines);
      set("time", `${Math.floor(g.time / 60)}:${String(Math.floor(g.time % 60)).padStart(2, "0")}`);
      const m = $$("[data-dd=music]");
      m.setAttribute("aria-pressed", pref.music);
      m.textContent = pref.music ? "♪ music on" : "♪ music off";
    }

    /* ---------- loop ---------- */
    function step(dt) {
      for (const p of fx.particles) (p.x += p.vx * dt), (p.y += p.vy * dt), (p.vy += 620 * dt), (p.spin += 8 * dt), (p.life -= dt * 1.3);
      fx.particles = fx.particles.filter((p) => p.life > 0);
      for (const tr of fx.trails) tr.life -= dt * 4;
      fx.trails = fx.trails.filter((tr) => tr.life > 0);
      fx.shake *= Math.pow(0.002, dt);
      fx.flash = Math.max(0, fx.flash - dt * 3);

      if (g.phase === "clear") {
        g.time += dt;
        g.clearT += dt;
        if (g.clearT >= CLEAR_TIME) collapse();
        return;
      }
      if (g.phase !== "play" || !g.piece) return;
      g.time += dt;

      if (das.dir && held.has(das.dir < 0 ? "left" : "right")) {
        das.t += dt;
        if (das.t > DAS) {
          das.arr += dt;
          while (das.arr >= ARR && shift(das.dir)) das.arr -= ARR;
          if (das.arr >= ARR) das.arr = 0;
        }
      }

      const soft = held.has("soft");
      const interval = soft ? Math.min(gravity(g.level), 0.03) : gravity(g.level);
      g.fall += dt;
      while (g.fall >= interval) {
        g.fall -= interval;
        if (!fits({ ...g.piece, y: g.piece.y + 1 })) {
          g.fall = 0;
          break;
        }
        g.piece.y++;
        g.rotatedLast = false;
        if (soft) g.score += 1;
        if (g.piece.y > g.lowest) (g.lowest = g.piece.y), (g.resets = 0);
      }
      if (grounded()) {
        g.lock += dt;
        if (g.lock >= LOCK_DELAY || g.resets >= LOCK_RESETS) {
          sfx.play("press", { pitch: 0.85 });
          lock();
        }
      } else g.lock = 0;
    }

    let last = performance.now();
    function loop(now) {
      if (!el.isConnected) {
        music.pause();
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
      renderPanels();
      requestAnimationFrame(loop);
    }

    $$("[data-dd=volume]").value = pref.volume;
    root.style.setProperty("--beat", `${BEAT}s`);
    g = fresh();
    refill();
    overlay("ready");
    renderPanels();
    requestAnimationFrame(loop);
    root.focus({ preventScroll: true });
  };
})();
