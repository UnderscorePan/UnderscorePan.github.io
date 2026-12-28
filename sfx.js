/* sfx: small glass notes, synthesized on the fly so there are no audio files to load.
   Each note is a struck glass: a soft start, then three pure tones that ring out, the higher ones fading first. */
const sfx = (() => {
  let ctx;

  // name → one or more notes: f = pitch (Hz), ring = how long it lasts (s), gain, at = delay (s)
  const PRESETS = {
    press: [{ f: 1175, ring: 0.11, gain: 0.2 }],
    release: [{ f: 1568, ring: 0.07, gain: 0.08 }],
    pick: [{ f: 1319, ring: 0.1, gain: 0.14 }],
    drop: [{ f: 784, ring: 0.2, gain: 0.24 }, { f: 1175, ring: 0.12, gain: 0.07, at: 0.02 }],
    open: [{ f: 988, ring: 0.18, gain: 0.14 }, { f: 1480, ring: 0.32, gain: 0.13, at: 0.07 }],
    close: [{ f: 1480, ring: 0.14, gain: 0.12 }, { f: 988, ring: 0.28, gain: 0.13, at: 0.06 }],
    menu: [{ f: 1319, ring: 0.12, gain: 0.13 }],
    tick: [{ f: 1760, ring: 0.045, gain: 0.07 }],
    chime: [784, 988, 1175, 1568].map((f, i) => ({ f, ring: 0.9, gain: 0.15, at: i * 0.13 })),
  };
  // A glass's overtones, as [times the pitch, loudness, share of the ring].
  const PARTIALS = [[1, 1, 1], [2.76, 0.28, 0.55], [5.4, 0.09, 0.3]];

  function boot() {
    if (!ctx) ctx = new AudioContext();
    else if (ctx.state === "suspended") ctx.resume();
  }

  function strike({ f, ring, gain, at = 0 }, pitch, volume) {
    const t = ctx.currentTime + at;
    for (const [ratio, loud, share] of PARTIALS) {
      const tone = ctx.createOscillator();
      const level = ctx.createGain();
      tone.frequency.value = f * pitch * ratio;
      level.gain.setValueAtTime(0, t);
      level.gain.linearRampToValueAtTime(gain * volume * loud, t + 0.004);
      level.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + ring * share);
      tone.connect(level).connect(ctx.destination);
      tone.start(t);
      tone.stop(t + ring + 0.05);
    }
  }

  function play(name, { pitch = 1 } = {}) {
    if (!settings.sfx || !ctx || ctx.state !== "running") return;
    const wobble = 1 + (Math.random() - 0.5) * 0.02; // one per sound, so its notes stay in tune with each other
    for (const note of PRESETS[name]) strike(note, pitch * wobble, settings.sfxVolume);
  }

  // Browsers only allow audio after a gesture, so the first press wakes the engine up.
  addEventListener("pointerdown", boot, { capture: true });
  addEventListener("keydown", boot, { capture: true });

  // Every control rings when pressed, and answers with a higher, quieter note when let go.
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
