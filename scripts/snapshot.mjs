// Saves the ListenBrainz responses music.js reads into data/listenbrainz.json.
// The site falls back to this copy when the API answers browsers with a bot check instead of JSON.
import { mkdir, writeFile } from "node:fs/promises";

const USER = "NotaPan";
const API = "https://api.listenbrainz.org/1";
// Keep in step with the lb(...) paths in music.js.
const PATHS = [
  "/user/{user}/listens?count=300",
  "/user/{user}/listen-count",
  "/user/{user}/playing-now",
  ...["this_month", "all_time"].flatMap((range) => [
    `/stats/user/{user}/release-groups?range=${range}&count=5`,
    `/stats/user/{user}/artists?range=${range}&count=6`,
    `/stats/user/{user}/recordings?range=${range}&count=6`,
  ]),
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(API + path.replace("{user}", USER), {
      headers: { "User-Agent": "comet.desk-snapshot/1.0 (+https://underscorepan.github.io)", Accept: "application/json" },
    });
    if (r.status === 204) return { payload: {} };
    if (r.ok && (r.headers.get("content-type") || "").includes("json")) return r.json();
    await sleep(attempt * 3000);
  }
  return undefined;
}

const responses = {};
for (const path of PATHS) {
  const body = await get(path);
  if (body) responses[path] = body;
  else console.warn(`no data for ${path}`);
}
await mkdir("data", { recursive: true });
await writeFile("data/listenbrainz.json", JSON.stringify({ fetchedAt: Date.now(), responses }));
console.log(`saved ${Object.keys(responses).length}/${PATHS.length} responses`);
if (!Object.keys(responses).length) process.exit(1);
