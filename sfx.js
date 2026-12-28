/* sfx: card, paper and a record sleeve, synthesized on the fly so there are no audio files to load.
   A sound is made of touches. Each is a short burst of filtered noise, and the heavier ones add a low, dull knock. No touch holds a note. */
const sfx = (() => {
  const RATE = 44100;
  const TAKES = 6; // slightly different versions of each sound, so a row of clicks never sounds stamped out
  let ctx;

  const near = (v, by) => v * (1 + (Math.random() * 2 - 1) * by);

  // Noise between two pitches. It dies away over `len`, or follows `shape` (0 to 1) across it.
  function rub(out, at, { lo, hi, len, gain, soft = 0.0008, shape }) {
    const from = Math.round(at * RATE);
    const n = Math.min(out.length - from, Math.round((shape ? len : len * 7) * RATE));
    const high = 1 - Math.exp((-2 * Math.PI * near(hi, 0.12)) / RATE);
    const low = 1 - Math.exp((-2 * Math.PI * near(lo, 0.12)) / RATE);
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      a += high * (Math.random() * 2 - 1 - a);
      b += high * (a - b);
      c += low * (b - c);
      d += low * (b - c - d);
      out[from + i] += (b - c - d) * gain * Math.min(1, t / soft) * (shape ? shape(t / len) : Math.exp(-t / len));
    }
  }

  // The dull body of a stack of card, as [pitch, how long it lasts, loudness].
  const CARD = [[148, 0.008, 0.4], [236, 0.007, 0.45], [391, 0.005, 0.35], [620, 0.004, 0.25]];
  function knock(out, at, gain, soft = 0.002) {
    const from = Math.round(at * RATE);
    for (const [pitch, len, loud] of CARD) {
      const w = (2 * Math.PI * near(pitch, 0.02)) / RATE, l = near(len, 0.2), g = gain * near(loud, 0.35), phase = Math.random() * 6.28;
      const n = Math.min(out.length - from, Math.round(l * 7 * RATE));
      for (let i = 0; i < n; i++) out[from + i] += Math.sin(w * i + phase) * g * Math.min(1, i / RATE / soft) * Math.exp(-i / RATE / l);
    }
  }

  // name → secs: room to draw it in, energy: how loud every take is set, draw: its touches.
  const SOUNDS = {
    press: { secs: 0.09, energy: 8.74, draw(o) { rub(o, 0, { lo: 260, hi: 3200, len: 0.0045, gain: 1, soft: 0.0015 }); knock(o, 0, 0.35); } },
    release: { secs: 0.05, energy: 0.738, draw(o) { rub(o, 0, { lo: 900, hi: 5200, len: 0.0045, gain: 0.7, soft: 0.002 }); } },
    pick: { secs: 0.07, energy: 2.42, draw(o) { rub(o, 0, { lo: 900, hi: 6000, len: near(0.045, 0.2), gain: 0.5, shape: (x) => Math.sin(Math.PI * x) * (0.6 + 0.4 * Math.sin(19 * x)) }); } },
    drop: { secs: 0.13, energy: 19.7, draw(o) {
      rub(o, 0, { lo: 700, hi: 4200, len: 0.03, gain: 0.3, shape: (x) => x });
      rub(o, 0.03, { lo: 200, hi: 2600, len: 0.007, gain: 1, soft: 0.002 });
      knock(o, 0.03, 0.6);
    } },
    // a record drawn out of its sleeve
    open: { secs: 0.22, energy: 10.2, draw(o) {
      const turn = Math.random() * 6;
      rub(o, 0, { lo: 700, hi: 5600, len: near(0.17, 0.12), gain: 0.55, shape: (x) => Math.sin(Math.PI * x ** 1.5) ** 1.4 * (0.75 + 0.25 * Math.sin(26 * x + turn)) });
    } },
    // and slipped back in until it meets the spine
    close: { secs: 0.24, energy: 9.58, draw(o) {
      const len = near(0.13, 0.12), turn = Math.random() * 6;
      rub(o, 0, { lo: 600, hi: 4600, len, gain: 0.45, shape: (x) => Math.sin(Math.PI * x ** 0.8) ** 1.3 * (0.75 + 0.25 * Math.sin(22 * x + turn)) });
      rub(o, len * 0.93, { lo: 180, hi: 2200, len: 0.006, gain: 0.8, soft: 0.002 });
      knock(o, len * 0.93, 0.5);
    } },
    menu: { secs: 0.05, energy: 2.58, draw(o) { rub(o, 0, { lo: 700, hi: 4800, len: near(0.035, 0.2), gain: 0.5, shape: (x) => (1 - x) * Math.min(1, x * 9) }); } },
    tick: { secs: 0.03, energy: 0.437, draw(o) { rub(o, 0, { lo: 1300, hi: 6000, len: 0.0022, gain: 0.8 }); } },
    // the easter egg: a whole booklet let go under a thumb, then its cover
    chime: { secs: 1.7, energy: 34.6, draw(o) {
      let t = 0;
      for (let i = 0; i < 26; i++) {
        const x = i / 25;
        rub(o, t, { lo: 900 - 300 * x, hi: 6500 - 2500 * x, len: 0.01 + 0.012 * Math.random(), gain: 0.16 + 0.32 * Math.sin(Math.PI * x), soft: 0.002 });
        t += 0.024 + 0.05 * (2 * x - 1) ** 2 + 0.01 * Math.random();
      }
      rub(o, t + 0.05, { lo: 160, hi: 1900, len: 0.011, gain: 0.9, soft: 0.003 });
      knock(o, t + 0.05, 0.7, 0.003);
    } },
  };

  const drawn = {}; // name → the takes drawn so far
  function drawTake(name) {
    const { secs, energy, draw } = SOUNDS[name];
    const buffer = new AudioBuffer({ length: Math.ceil(secs * RATE), sampleRate: RATE });
    const wave = buffer.getChannelData(0);
    draw(wave);
    const level = Math.sqrt(energy / wave.reduce((sum, v) => sum + v * v, 0));
    for (let i = 0; i < wave.length; i++) wave[i] *= level;
    return buffer;
  }

  // The first few plays each draw a new take, so no single click has to wait for all of them.
  function take(name) {
    const all = (drawn[name] ??= []);
    if (all.length < TAKES) return all[all.push(drawTake(name)) - 1];
    return all[Math.floor(Math.random() * TAKES)];
  }

  function boot() {
    if (!ctx) ctx = new AudioContext();
    else if (ctx.state === "suspended") ctx.resume();
  }

  function play(name, { pitch = 1 } = {}) {
    if (!settings.sfx || !ctx || ctx.state !== "running") return;
    const touch = ctx.createBufferSource();
    const level = ctx.createGain();
    touch.buffer = take(name);
    touch.playbackRate.value = 1 + (pitch - 1) * 0.3; // paper has no note to move, so a pitch only leans on it
    level.gain.value = settings.sfxVolume * near(1, 0.12);
    touch.connect(level).connect(ctx.destination);
    touch.start();
  }

  // Browsers only allow audio after a gesture, so the first press wakes the engine up.
  addEventListener("pointerdown", boot, { capture: true });
  addEventListener("keydown", boot, { capture: true });

  // Every control answers when pressed, and again, more quietly, when let go.
  const PRESSABLE = "button, a[href], summary, select, label, .sheet-tab, [role=menuitem]";
  let pressed = null;
  addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pressed = e.target.closest(PRESSABLE);
    if (pressed) queueMicrotask(() => play("press"));
  });
  addEventListener("pointerup", () => {
    if (pressed) play("release");
    pressed = null;
  });

  return { play };
})();
