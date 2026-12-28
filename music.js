/* music: ListenBrainz listens → covers, listening patterns and charts for the music windows */
(() => {
  const USER = "NotaPan";
  const RECENT = 300;
  const TTL = 60_000;
  const API = "https://api.listenbrainz.org/1";
  const PROFILE = `https://listenbrainz.org/user/${USER}/`;
  const DAY = 864e5;

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmt = (n) => Math.round(n).toLocaleString("en-US");

  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return `${m}m ago`;
    if (m < 1440) return `${Math.round(m / 60)}h ago`;
    return `${Math.round(m / 1440)}d ago`;
  }

  /* ---------- boundary: fetch, then normalize every listen into one shape ---------- */
  // ListenBrainz sometimes answers browsers with a bot-check page that has no CORS header, so a
  // live fetch can fail. Then use the copy the deploy workflow saves every 15 minutes (scripts/snapshot.mjs).
  let snapshot;
  const SNAPSHOT_FRESH = 10 * 60_000;
  function fromSnapshot(path) {
    snapshot ||= fetch("data/listenbrainz.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
    return snapshot.then(({ fetchedAt, responses }) => {
      const body = responses[path];
      if (!body) throw new Error(`no snapshot for ${path}`);
      // An old "playing now" would claim a song that has finished; leave it to the latest listen instead.
      if (path.endsWith("/playing-now") && Date.now() - fetchedAt > SNAPSHOT_FRESH) return { payload: {} };
      return body;
    });
  }

  const requests = new Map();
  function lb(path) {
    const url = API + path.replace("{user}", USER);
    const hit = requests.get(url);
    if (hit && Date.now() - hit.at < TTL) return hit.req;
    const req = fetch(url)
      .then((r) => {
        if (r.status === 204) return { payload: {} };
        if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) throw new Error(`listenbrainz ${r.status}`);
        return r.json();
      })
      .catch(() => fromSnapshot(path));
    req.catch(() => requests.delete(url));
    requests.set(url, { at: Date.now(), req });
    return req;
  }

  const caaUrl = (mbid, id) => (mbid && id ? `https://coverartarchive.org/release/${mbid}/${id}-250.jpg` : "");

  // Listen = { track, artist, album, at, live, minutes, url, caa, spotifyId }
  function toListen(raw, live = false) {
    const t = raw.track_metadata;
    const info = t.additional_info || {};
    const m = t.mbid_mapping || {};
    return {
      track: t.track_name,
      artist: t.artist_name,
      album: t.release_name || "",
      at: live ? Date.now() : raw.listened_at * 1000,
      live,
      minutes: (info.duration_ms || (info.duration || 0) * 1000) / 60000,
      url: info.origin_url || (m.recording_mbid ? `https://musicbrainz.org/recording/${m.recording_mbid}` : PROFILE),
      caa: caaUrl(m.caa_release_mbid, m.caa_id),
      spotifyId: info.spotify_id || "",
    };
  }

  const data = {
    recent: () => lb(`/user/{user}/listens?count=${RECENT}`).then(({ payload }) => (payload.listens || []).map((l) => toListen(l))),
    total: () => lb("/user/{user}/listen-count").then(({ payload }) => payload.count || 0),
    latest: () =>
      lb("/user/{user}/playing-now").then(({ payload }) =>
        payload.listens?.length ? toListen(payload.listens[0], true) : data.recent().then((r) => r[0] || null)),
    // Genre = { name, share }: this month's listens per MusicBrainz genre, summed across the hours ListenBrainz splits them into.
    genres: () =>
      lb("/stats/user/{user}/genre-activity?range=this_month").then(({ payload }) => {
        const counts = new Map();
        for (const g of payload.genre_activity || []) counts.set(g.genre, (counts.get(g.genre) || 0) + g.listen_count);
        const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
        return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => ({ name, share: n / total }));
      }),
    // ListenBrainz's own daily-computed charts, mapped onto the same ChartItem shape as recentCharts.
    charts: (range) =>
      Promise.all([
        lb(`/stats/user/{user}/release-groups?range=${range}&count=5`),
        lb(`/stats/user/{user}/artists?range=${range}&count=6`),
        lb(`/stats/user/{user}/recordings?range=${range}&count=6`),
      ]).then(([g, a, r]) => ({
        albums: (g.payload.release_groups || []).map((x) => ({
          title: x.release_group_name, sub: x.artist_name, plays: x.listen_count,
          url: x.release_group_mbid ? `https://listenbrainz.org/album/${x.release_group_mbid}/` : PROFILE,
          art: { caa: caaUrl(x.caa_release_mbid, x.caa_id) },
        })),
        artists: (a.payload.artists || []).map((x) => ({
          title: x.artist_name, plays: x.listen_count,
          url: x.artist_mbid ? `https://listenbrainz.org/artist/${x.artist_mbid}/` : PROFILE,
          art: null,
        })),
        tracks: (r.payload.recordings || []).map((x) => ({
          title: x.track_name, sub: x.artist_name, plays: x.listen_count,
          url: x.recording_mbid ? `https://musicbrainz.org/recording/${x.recording_mbid}` : PROFILE,
          art: { caa: caaUrl(x.caa_release_mbid, x.caa_id) },
        })),
      })),
  };

  /* ---------- covers: Cover Art Archive first, Spotify's keyless oEmbed second, cached forever ---------- */
  const COVER_KEY = "comet.covers";
  const coverStore = JSON.parse(localStorage.getItem(COVER_KEY) || "{}");
  const coverReqs = new Map();

  // Look a cover up once per key; failures are not stored so they retry on the next visit.
  function remember(key, lookup) {
    if (key in coverStore) return Promise.resolve(coverStore[key]);
    if (!coverReqs.has(key)) {
      coverReqs.set(key, lookup().then((src) => {
        coverStore[key] = src;
        localStorage.setItem(COVER_KEY, JSON.stringify(coverStore));
        return src;
      }, () => ""));
    }
    return coverReqs.get(key);
  }

  const spotifyCover = (id) =>
    remember(id, () => fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => j.thumbnail_url || ""));

  const lucene = (s) => s.replace(/["\\]/g, " ");
  const musicbrainzCover = (album, artist) =>
    remember(`mb:${artist}\u0000${album}`, () =>
      fetch(`https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=1&query=${encodeURIComponent(`releasegroup:"${lucene(album)}" AND artist:"${lucene(artist)}"`)}`)
        .then((r) => (r.ok ? r.json() : {}))
        .then((j) => {
          const id = j["release-groups"]?.[0]?.id;
          return id ? `https://coverartarchive.org/release-group/${id}/front-250` : "";
        }));

  // art is a Listen or a stats item: { caa?, spotifyId?, album?, artist?, track? }
  function cover(art) {
    if (!art) return Promise.resolve("");
    if (art.caa) return Promise.resolve(art.caa);
    if (art.spotifyId) return spotifyCover(art.spotifyId);
    if (!art.artist) return Promise.resolve("");
    const album = art.album || art.track;
    return data.recent().then((listens) => {
      const twin = listens.find((l) => (l.caa || l.spotifyId) && l.artist === art.artist && (l.album === album || l.track === art.track));
      return twin ? cover(twin) : musicbrainzCover(album, art.artist);
    }, () => musicbrainzCover(album, art.artist));
  }

  const slots = [];
  const coverTag = (art, cls = "cover") => `<img class="${cls}" alt="" data-slot="${slots.push(art) - 1}">`;
  function hydrate(root) {
    for (const img of root.querySelectorAll("img[data-slot]")) {
      const art = slots[img.dataset.slot];
      img.removeAttribute("data-slot");
      cover(art).then((src) => {
        if (!src) return img.classList.add("no-art");
        img.onload = () => img.classList.add("is-loaded");
        img.onerror = () => { img.removeAttribute("src"); img.classList.add("no-art"); };
        img.src = src;
      });
    }
  }

  /* ---------- pure stats over Listen[] ---------- */
  const keys = {
    track: (l) => `${l.track}\u0000${l.artist}`,
    album: (l) => `${l.album || l.track}\u0000${l.artist}`,
    artist: (l) => l.artist,
  };

  function tally(listens, keyOf) {
    const groups = new Map();
    for (const l of listens) {
      const k = keyOf(l);
      const g = groups.get(k) || { first: l, count: 0, minutes: 0 };
      g.count++;
      g.minutes += l.minutes;
      groups.set(k, g);
    }
    return [...groups.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
  }

  const dayKey = (ms) => new Date(ms).toLocaleDateString("en-CA");
  const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

  const PERSONAS = [
    { from: 0, to: 5, name: "midnight comet", glyph: "☄", line: "the best listening happens while the city sleeps" },
    { from: 5, to: 11, name: "morning star", glyph: "✦", line: "first light, first song" },
    { from: 11, to: 17, name: "daylight drifter", glyph: "☀", line: "the soundtrack to slow afternoons" },
    { from: 17, to: 22, name: "twilight listener", glyph: "☾", line: "music for when the sky turns blue" },
    { from: 22, to: 24, name: "midnight comet", glyph: "☄", line: "the best listening happens while the city sleeps" },
  ];

  function patterns(listens) {
    const now = Date.now();
    const hours = Array(24).fill(0);
    for (const l of listens) hours[new Date(l.at).getHours()]++;
    const peak = hours.indexOf(Math.max(...hours));
    const night = listens.filter((l) => { const h = new Date(l.at).getHours(); return h >= 22 || h < 4; }).length;

    const days = new Set(listens.map((l) => dayKey(l.at)));
    let streak = 0;
    const d = new Date();
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }

    const week = listens.filter((l) => now - l.at < 7 * DAY);
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(now - (6 - i) * DAY);
      const ls = listens.filter((l) => dayKey(l.at) === dayKey(day));
      return { label: day.toLocaleDateString("en-US", { weekday: "short" }).toLowerCase(), count: ls.length, minutes: ls.reduce((s, l) => s + l.minutes, 0) };
    });

    return {
      hours, peak,
      persona: PERSONAS.find((p) => peak >= p.from && peak < p.to),
      nightShare: listens.length ? night / listens.length : 0,
      streak,
      today: listens.filter((l) => dayKey(l.at) === dayKey(now)).length,
      weekMinutes: week.reduce((s, l) => s + l.minutes, 0),
      onLoop: tally(week, keys.track).find((g) => g.count >= 2) || null,
      last7,
    };
  }

  // ChartItem = { title, sub?, plays, url, art }
  function recentCharts(listens) {
    const item = (g, title, sub) => ({ title, sub, plays: g.count, url: g.first.url, art: g.first });
    return {
      albums: tally(listens, keys.album).slice(0, 5).map((g) => item(g, g.first.album || g.first.track, g.first.artist)),
      artists: tally(listens, keys.artist).slice(0, 6).map((g) => item(g, g.first.artist)),
      tracks: tally(listens, keys.track).slice(0, 6).map((g) => item(g, g.first.track, g.first.artist)),
    };
  }

  /* ---------- renderers ---------- */
  // Listen data can carry any URL; only web links become clickable.
  const link = (url, inner, cls = "") => `<a class="${cls}" href="${/^https?:\/\//i.test(url) ? esc(url) : PROFILE}" target="_blank" rel="noopener">${inner}</a>`;
  const offline = `<p class="dim m-empty">the signal from listenbrainz got lost. try again in a bit ✦</p>`;
  const plural = (n, word) => `${fmt(n)} ${word}${Math.round(n) === 1 ? "" : "s"}`;
  const hoursText = (min) => (min >= 90 ? `${(min / 60).toFixed(1)} hrs` : plural(min, "min"));

  function songRows(items) {
    return items.map((it) => `
      <li>${link(it.url, `${coverTag(it.art, "cover song-art")}<span class="song-text"><b>${esc(it.title)}</b>${it.sub ? `<span>${esc(it.sub)}</span>` : ""}</span>`, "song")}
        <em>${it.plays ? `${fmt(it.plays)}×` : ago(it.at)}</em></li>`).join("");
  }

  // The song in the air is a comet over deep space: fixed little stars, and a tail that fades to the left of the head.
  const HERO_STARS = Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 137.5) % 760}" cy="${(i * 53.7) % 200}" r="${[0.5, 0.7, 1.1][i % 3]}" opacity="${0.25 + (i % 5) * 0.12}"/>`).join("");
  const HERO_SKY = `
    <svg class="hero-stars" viewBox="0 0 760 200" preserveAspectRatio="xMidYMid slice" fill="var(--paper)" aria-hidden="true">${HERO_STARS}</svg>
    <svg class="hero-comet" viewBox="0 0 340 120" aria-hidden="true"><defs>
      <linearGradient id="hc-tail" gradientUnits="userSpaceOnUse" x1="300" y1="34" x2="0" y2="100"><stop offset="0" stop-color="var(--comet-core)"/><stop offset=".3" stop-color="var(--comet-glow)" stop-opacity=".55"/><stop offset="1" stop-color="var(--comet-tail)" stop-opacity="0"/></linearGradient></defs>
      <path d="M302 29C200 44 90 72 0 116C100 82 210 56 304 39A5 5 0 0 0 302 29Z" fill="url(#hc-tail)"/><path d="M296 30L30 78M298 38L70 112" stroke="url(#hc-tail)" stroke-width="1"/>
      <circle cx="302" cy="34" r="4.5" fill="var(--comet-core)"/><path d="M302 12Q304 32 324 34Q304 36 302 56Q300 36 280 34Q300 32 302 12Z" fill="var(--comet-core)"/></svg>`;

  function renderTonight(box, now, listens, total) {
    const p = patterns(listens);
    const hero = now
      ? `<div class="m-hero ${now.live ? "is-live" : ""}">
          ${coverTag(now, "cover hero-bg")}${HERO_SKY}
          <div class="hero-row">
            ${link(now.url, coverTag(now, "cover hero-art"), "hero-art-link")}
            <div class="hero-text">
              <p class="hero-state">${now.live ? `<span class="eq"><i></i><i></i><i></i><i></i></span> now playing` : `last played · ${ago(now.at)}`}</p>
              <h3>${link(now.url, esc(now.track))}</h3>
              <p class="hero-artist">${esc(now.artist)}${now.album && now.album !== now.track ? ` · <span class="dim">${esc(now.album)}</span>` : ""}</p>
            </div>
          </div>
        </div>`
      : `<div class="m-hero">${HERO_SKY}<p class="hero-state">the skies are quiet tonight ✦</p></div>`;

    const chips = [
      ["songs today", fmt(p.today)],
      ["listened this week", hoursText(p.weekMinutes)],
      ["day streak", `${p.streak} <svg aria-hidden="true"><use href="#${p.streak >= 3 ? "i-comet" : "i-star"}"/></svg>`],
      ["after dark", `${Math.round(p.nightShare * 100)}%`],
    ].map(([label, value]) => `<div class="m-chip"><b>${value}</b><span>${label}</span></div>`).join("");

    const loop = p.onLoop
      ? `<div class="m-loop">
          <span class="loop-disc">${coverTag(p.onLoop.first, "cover loop-art")}</span>
          <div><p class="kicker-sm">on loop this week</p>
            <b>${link(p.onLoop.first.url, esc(p.onLoop.first.track))}</b>
            <p class="dim">${esc(p.onLoop.first.artist)} · played ${p.onLoop.count}× · ${hoursText(p.onLoop.minutes)}</p></div>
          <span class="loop-badge">${p.onLoop.count}×</span>
        </div>`
      : "";

    const strip = listens.slice(0, 10).map((l) =>
      link(l.url, `${coverTag(l, "cover")}<span class="strip-tip"><b>${esc(l.track)}</b>${esc(l.artist)} · ${ago(l.at)}</span>`, "strip-item")).join("");

    box.innerHTML = `
      ${hero}
      <div class="m-chips">${chips}</div>
      ${loop}
      <h4 class="m-h">recently played</h4>
      <div class="strip">${strip}</div>
      <p class="m-foot">${fmt(total)} listens charted · ${link(PROFILE, "listenbrainz ↗")}</p>`;
    hydrate(box);
  }

  function renderCovers(box, listens) {
    const albums = tally(listens, keys.album).slice(0, 24);
    if (!albums.length) return (box.innerHTML = `<p class="dim m-empty">no covers yet. press play somewhere ✦</p>`);
    box.innerHTML = `
      <p class="m-sub">the last ${plural(listens.length, "listen")}, as a wall of album covers. the bigger the tile, the more it played.</p>
      <div class="wall">${albums.map((g, i) => link(g.first.url, `
        ${coverTag(g.first)}
        <span class="wall-tip"><b>${esc(g.first.album || g.first.track)}</b>${esc(g.first.artist)}<em>${g.count}×</em></span>`,
        `wall-tile ${i === 0 ? "is-top" : g.count >= 3 ? "is-wide" : ""}`)).join("")}</div>`;
    hydrate(box);
  }

  function clockSvg(hours, peak) {
    const max = Math.max(...hours, 1);
    const bars = hours.map((n, h) => {
      const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
      const r0 = 52, r1 = 52 + 3 + (n / max) * 34;
      const night = h >= 22 || h < 5;
      return `<line x1="${110 + Math.cos(a) * r0}" y1="${110 + Math.sin(a) * r0}" x2="${110 + Math.cos(a) * r1}" y2="${110 + Math.sin(a) * r1}"
        class="${h === peak ? "peak" : night ? "night" : "day"}"><title>${hourLabel(h)} · ${n} listens</title></line>`;
    }).join("");
    const labels = [[0, "12am"], [6, "6am"], [12, "12pm"], [18, "6pm"]].map(([h, t]) => {
      const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
      return `<text x="${110 + Math.cos(a) * 121}" y="${110 + Math.sin(a) * 115 + 4}">${t}</text>`;
    }).join("");
    const at = (peak / 24) * Math.PI * 2 - Math.PI / 2;
    const [cx, cy] = [110 + Math.cos(at) * 93, 110 + Math.sin(at) * 93];
    return `<svg class="clock" viewBox="-28 -14 276 248">
      <circle cx="110" cy="110" r="103" class="clock-face"/><circle cx="110" cy="110" r="103" class="clock-ring"/><circle cx="110" cy="110" r="48" class="clock-ring"/>${bars}
      <path class="clock-comet" transform="translate(${cx} ${cy})" d="M0-10Q1.200-1.200 10 0Q1.200 1.200 0 10Q-1.200 1.200-10 0Q-1.200-1.200 0-10Z"/>${labels}</svg>`;
  }

  function renderRhythm(box, listens) {
    if (!listens.length) return (box.innerHTML = `<p class="dim m-empty">no rhythm to read yet ✦</p>`);
    const p = patterns(listens);
    const maxDay = Math.max(...p.last7.map((d) => d.minutes), 1);
    box.innerHTML = `
      <div class="rhythm">
        <div class="clock-wrap">
          ${clockSvg(p.hours, p.peak)}
          <div class="clock-center"><span>${p.persona.glyph}</span><b>${hourLabel(p.peak)}</b><small>peak hour</small></div>
        </div>
        <div class="persona">
          <p class="kicker-sm">current listening sign</p>
          <h3>${p.persona.name}</h3>
          <p>${p.persona.line}.</p>
          <p class="dim">${Math.round(p.nightShare * 100)}% of my listens happen between 10pm and 4am.</p>
        </div>
      </div>
      <h4 class="m-h">the last seven days</h4>
      <div class="week">${p.last7.map((d) => `
        <div class="week-col" title="${d.count} listens · ${hoursText(d.minutes)}">
          <span class="week-bar" style="--h:${(d.minutes / maxDay) * 100}%"></span>
          <small>${d.label}</small></div>`).join("")}</div>
      <h4 class="m-h">into lately</h4>
      <div class="genres"><p class="dim is-tuning">tuning in…</p></div>`;
    const row = $(".genres", box);
    data.genres().then((gs) => {
      row.innerHTML = gs.length
        ? gs.map((g, i) => `<span class="genre${i === 0 ? " is-top" : ""}" style="--share:${(g.share / gs[0].share).toFixed(2)}">${esc(g.name)}<em>${Math.round(g.share * 100)}%</em></span>`).join("")
        : `<p class="dim">no genres tagged this month yet ✦</p>`;
    }, () => (row.innerHTML = `<p class="dim">genres are out of reach right now ✦</p>`));
  }

  function chartsBody(c, note) {
    if (!c.albums.length && !c.tracks.length) {
      return `<p class="dim m-empty">listenbrainz hasn't charted this stretch yet. it updates about once a day ✦</p>`;
    }
    const [top, ...rest] = c.albums;
    const maxArtist = Math.max(...c.artists.map((a) => a.plays), 1);
    return `
      ${note ? `<p class="m-sub">${note}</p>` : ""}
      <h4 class="m-h">top albums</h4>
      <div class="podium">
        ${top ? link(top.url, `${coverTag(top.art, "cover")}<span class="podium-tip"><em>#1</em><b>${esc(top.title)}</b>${esc(top.sub)} · ${fmt(top.plays)}×</span>`, "podium-top") : ""}
        <div class="podium-rest">${rest.map((a, i) => link(a.url, `${coverTag(a.art, "cover")}<span class="podium-tip"><em>#${i + 2}</em><b>${esc(a.title)}</b>${fmt(a.plays)}×</span>`, "podium-item")).join("")}</div>
      </div>
      <h4 class="m-h">top artists</h4>
      <ol class="artist-bars">${c.artists.map((a) => `
        <li>${link(a.url, esc(a.title))}<span class="meter"><i style="width:${(a.plays / maxArtist) * 100}%"></i></span><em>${fmt(a.plays)}</em></li>`).join("")}</ol>
      <h4 class="m-h">top tracks</h4>
      <ol class="songs">${songRows(c.tracks)}</ol>`;
  }

  function renderCharts(box, listens) {
    const ranges = [
      ["recent", "recent"],
      ["this_month", "this month"],
      ["all_time", "all time"],
    ];
    box.innerHTML = `
      <div class="range" role="tablist">${ranges.map(([id, label], i) => `<button type="button" role="tab" data-range="${id}" aria-selected="${i === 0}">${label}</button>`).join("")}</div>
      <div class="charts-body"></div>`;
    const body = $(".charts-body", box);
    const show = (range) => {
      for (const b of box.querySelectorAll("[data-range]")) b.setAttribute("aria-selected", b.dataset.range === range);
      if (range === "recent") {
        body.innerHTML = chartsBody(recentCharts(listens), `from my last ${plural(listens.length, "listen")}`);
        return hydrate(body);
      }
      body.innerHTML = `<p class="dim m-empty is-tuning">tuning in…</p>`;
      data.charts(range).then((c) => {
        body.innerHTML = chartsBody(c);
        hydrate(body);
      }, () => (body.innerHTML = offline));
    };
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-range]");
      if (b) show(b.dataset.range);
    });
    show("recent");
  }

  /* ---------- windows ---------- */
  Object.assign(onOpen, {
    tunes(el) {
      const boxes = {
        tonight: $("[data-music=tonight]", el),
        covers: $("[data-music=covers]", el),
        rhythm: $("[data-music=rhythm]", el),
        charts: $("[data-music=charts]", el),
      };
      Promise.all([data.latest(), data.recent(), data.total()]).then(([now, listens, total]) => {
        renderTonight(boxes.tonight, now, listens, total);
        renderCovers(boxes.covers, listens);
        renderRhythm(boxes.rhythm, listens);
        renderCharts(boxes.charts, listens);
      }, () => Object.values(boxes).forEach((b) => (b.innerHTML = offline)));
    },

    about(el) {
      const list = $("[data-music=on-repeat]", el);
      $(".music-more", el).href = PROFILE;
      data.recent().then((listens) => {
        const week = listens.filter((l) => Date.now() - l.at < 7 * DAY);
        const top = tally(week.length ? week : listens, keys.track).slice(0, 4);
        if (!top.length) return;
        list.className = "songs";
        list.innerHTML = songRows(top.map((g) => ({ title: g.first.track, sub: g.first.artist, plays: g.count, url: g.first.url, art: g.first })));
        hydrate(list);
      }, () => {});
    },
  });
})();
