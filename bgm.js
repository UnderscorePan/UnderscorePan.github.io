/* bgm: the site's background music. The <audio> element holds the playback state; every control redraws from its events. */
const bgm = (() => {
  const audio = $("#bgm");
  // { on, volume }: on follows the visitor's last play or pause, so a visitor who switched it off stays off on return.
  const pref = store.get("bgm", { on: true, volume: 0.35 });
  audio.volume = pref.volume;
  let blocked = false; // the browser refused to start sound before the visitor's first interaction
  let held = false; // another player (the game's song) has the speakers; pauses now don't change the visitor's choice

  const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
  const all = (name) => document.querySelectorAll(`[data-bgm=${name}]`);

  function play() {
    audio.play().then(() => (blocked = false), () => { blocked = true; render(); });
  }

  function renderTime() {
    for (const s of all("seek")) s.value = audio.duration ? (audio.currentTime / audio.duration) * 1000 : 0;
    for (const t of all("time")) t.textContent = clock(audio.currentTime);
    for (const d of all("duration")) d.textContent = clock(audio.duration);
  }

  function render() {
    const playing = !audio.paused;
    const waiting = blocked && pref.on && !playing;
    for (const b of all("toggle")) {
      b.setAttribute("aria-pressed", playing);
      b.setAttribute("aria-label", playing ? "Pause background music" : "Play background music");
    }
    $(".dock [data-bgm=toggle] use").setAttribute("href", playing ? "#i-sound" : "#i-mute");
    for (const p of all("player")) {
      p.classList.toggle("is-playing", playing);
      p.classList.toggle("is-waiting", waiting);
      $("[data-bgm=state]", p).textContent = playing ? "♪ now playing" : waiting ? "click anywhere to start the music" : "paused";
    }
    for (const v of all("volume")) v.value = audio.volume;
    renderTime();
  }

  const remember = (on) => () => {
    if (!held) pref.on = on, store.set("bgm", pref);
    render();
  };
  audio.addEventListener("play", remember(true));
  audio.addEventListener("pause", remember(false));
  audio.addEventListener("timeupdate", renderTime);
  audio.addEventListener("loadedmetadata", renderTime);
  audio.addEventListener("volumechange", () => { pref.volume = audio.volume; store.set("bgm", pref); render(); });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-bgm=toggle]")) audio.paused ? play() : audio.pause();
  });
  document.addEventListener("input", (e) => {
    const name = e.target.dataset?.bgm;
    if (name === "seek" && audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
    if (name === "volume") audio.volume = e.target.value;
  });
  // Browsers only allow sound after a gesture: the visitor's first click or key starts the music, unless it's on a music control.
  const unlock = (e) => {
    if (pref.on && !held && audio.paused && !e.target.closest?.("[data-bgm]")) play();
  };
  addEventListener("pointerdown", unlock, true);
  addEventListener("keydown", unlock, true);

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: "Stellar Stellar (Daybreak ver.)", artist: "Hoshimachi Suisei", album: "comet.desk" });
  }

  onOpen.music = render;
  if (pref.on) play();
  render();

  return {
    // Step aside while something else plays music, then pick up again if the visitor had it on.
    hold(on) {
      held = on;
      if (on) audio.pause();
      else if (pref.on) play();
    },
  };
})();
