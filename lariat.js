/* double lariat: a little figure from Samson's own video. Each click spins her once; the song plays while the window is open. */
(() => {
  const pref = { volume: 0.15, spins: 0, ...store.get("lariat", {}) };
  const save = () => store.set("lariat", pref);

  onOpen.lariat = (el) => {
    const girl = $(".dl-girl", el);
    const count = $("[data-dl=count]", el);
    const slider = $("[data-dl=volume]", el);
    let queued = 0; // clicks that arrived mid-spin, played back to back

    const song = new Audio("audio/double-lariat.m4a");
    song.loop = true;
    song.volume = slider.value = pref.volume;
    song.addEventListener("play", () => bgm.hold(true));
    song.addEventListener("pause", () => bgm.hold(false));
    song.play().catch(() => {});

    function spin() {
      girl.classList.remove("is-spinning");
      void girl.offsetWidth;
      girl.classList.add("is-spinning");
    }
    girl.addEventListener("animationend", () => {
      girl.classList.remove("is-spinning");
      if (queued) queued--, spin();
    });
    $(".dl-stage", el).addEventListener("click", () => {
      pref.spins++;
      count.textContent = pref.spins.toLocaleString();
      save();
      girl.classList.contains("is-spinning") ? queued++ : spin();
      if (song.paused) song.play().catch(() => {});
    });
    slider.addEventListener("input", () => {
      song.volume = pref.volume = slider.valueAsNumber;
      save();
    });
    count.textContent = pref.spins.toLocaleString();

    // Closing the window stops the song and hands the speakers back to the site music.
    new MutationObserver((_, obs) => {
      if (el.classList.contains("is-closing") || !el.isConnected) song.pause(), obs.disconnect();
    }).observe(el, { attributes: true, attributeFilter: ["class"] });
  };
})();
