// Saves the ListenBrainz responses music.js reads into data/listenbrainz.json.
// The site falls back to this copy when the API answers browsers with a bot check instead of JSON.
// A deploy must not fail over music stats: when ListenBrainz cannot be reached, the copy the live site
// already serves fills the gaps, keeping its own fetchedAt so music.js still knows how old it is.
import { mkdir, writeFile } from "node:fs/promises";

const USER = "NotaPan";
const API = "https://api.listenbrainz.org/1";
const LIVE = "https://underscorepan.github.io/data/listenbrainz.json";
const UA = "comet.desk-snapshot/1.0 (+https://underscorepan.github.io)";
// Keep in step with the lb(...) paths in music.js.
const PATHS = [
  "/user/{user}/listens?count=300",
  "/user/{user}/listen-count",
  "/user/{user}/playing-now",
  "/stats/user/{user}/genre-activity?range=this_month",
  ...["this_month", "all_time"].flatMap((range) => [
    `/stats/user/{user}/release-groups?range=${range}&count=5`,
    `/stats/user/{user}/artists?range=${range}&count=6`,
    `/stats/user/{user}/recordings?range=${range}&count=6`,
  ]),
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A refused or dropped connection throws rather than returning a response, so both count as a failed attempt.
async function get(path) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(API + path.replace("{user}", USER), {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      if (r.status === 204) return { payload: {} };
      if (r.ok && (r.headers.get("content-type") || "").includes("json")) return r.json();
    } catch (e) {
      console.warn(`${path}: attempt ${attempt} failed (${e.cause?.code ?? e.name})`);
    }
    await sleep(attempt * 3000);
  }
  return undefined;
}

async function liveCopy() {
  try {
    const r = await fetch(LIVE, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    if (r.ok) return await r.json();
  } catch {}
  return { fetchedAt: 0, responses: {} };
}

const fresh = {};
for (const path of PATHS) {
  const body = await get(path);
  if (!body) {
    console.warn(`ListenBrainz unreachable at ${path}; using the live site's copy for the rest`);
    break;
  }
  fresh[path] = body;
}

let snapshot = { fetchedAt: Date.now(), responses: fresh };
if (Object.keys(fresh).length < PATHS.length) {
  const live = await liveCopy();
  snapshot = { fetchedAt: live.fetchedAt, responses: { ...live.responses, ...fresh } };
}
await mkdir("data", { recursive: true });
await writeFile("data/listenbrainz.json", JSON.stringify(snapshot));
console.log(`saved ${Object.keys(fresh).length}/${PATHS.length} fresh responses, ${Object.keys(snapshot.responses).length} in all`);
