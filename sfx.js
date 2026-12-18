/* sfx: small mechanical clicks, synthesized on the fly so there are no audio files to load.
   Each sound is a short noise transient (the "tick") over a pitched body that drops and decays (the "thock"),
   like a switch bottoming out. A little random detune keeps repeats from sounding robotic. */
const sfx = (() => {
  let ctx, out, noise;

  // name → one or more hits: f = body pitch (Hz), click = transient colour (Hz), decay (s), gain, at = delay (s)
  const PRESETS = {
    press: [{ f: 230, click: 4200, decay: 0.035, gain: 0.5 }],
    release: [{ f: 330, click: 5600, decay: 0.018, gain: 0.18 }],
    pick: [{ f: 300, click: 3600, decay: 0.03, gain: 0.32 }],
    drop: [{ f: 140, click: 2800, decay: 0.08, gain: 0.75 }, { f: 210, click: 5200, decay: 0.02, gain: 0.25, at: 0.022 }],
    open: [{ f: 260, click: 4400, decay: 0.03, gain: 0.3 }, { f: 390, click: 5200, decay: 0.05, gain: 0.32, at: 0.05 }],
    close: [{ f: 360, click: 5000, decay: 0.025, gain: 0.28 }, { f: 220, click: 3600, decay: 0.06, gain: 0.34, at: 0.045 }],
    menu: [{ f: 280, click: 4800, decay: 0.022, gain: 0.3 }],
    tick: [{ f: 520, click: 6000, decay: 0.015, gain: 0.16 }],
    chime: [784, 988, 1175, 1568].map((f, i) => ({ f, click: 7000, decay: 0.45, gain: 0.22, at: i * 0.11 })),
  };

  function boot() {
    if (ctx) return ctx.state === "suspended" ? ctx.resume() : null;
    ctx = new AudioContext();
    out = ctx.createBiquadFilter();
    out.type = "lowpass";
    out.frequency.value = 7500;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.02), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function hit({ f, click, decay, gain, at = 0 }, pitch, volume) {
    const t = ctx.currentTime + at;
    const detune = 1 + (Math.random() - 0.5) * 0.06;
    const level = gain * volume;

    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = click * detune;
    band.Q.value = 0.9;
    const snap = ctx.createGain();
    snap.gain.setValueAtTime(0, t);
    snap.gain.linearRampToValueAtTime(level, t + 0.0006);
    snap.gain.exponentialRampToValueAtTime(0.0001, t + 0.009);
    src.connect(band).connect(snap).connect(out);
    src.start(t);
    src.stop(t + 0.02);

    const body = ctx.createOscillator();
    body.type = "triangle";
    const base = f * pitch * detune;
    body.frequency.setValueAtTime(base * 1.7, t);
    body.frequency.exponentialRampToValueAtTime(base, t + 0.012);
    const thock = ctx.createGain();
    thock.gain.setValueAtTime(0, t);
    thock.gain.linearRampToValueAtTime(level * 0.9, t + 0.002);
    thock.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    body.connect(thock).connect(out);
    body.start(t);
    body.stop(t + decay + 0.02);
  }

  function play(name, { pitch = 1 } = {}) {
    if (!settings.sfx || !ctx || ctx.state !== "running") return;
    for (const h of PRESETS[name]) hit(h, pitch, settings.sfxVolume);
  }

  // Browsers only allow audio after a gesture, so the first press wakes the engine up.
  addEventListener("pointerdown", boot, { capture: true });
  addEventListener("keydown", boot, { capture: true });

  // Every control gets a key-switch feel: a firm click going down, a lighter one coming back up.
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
