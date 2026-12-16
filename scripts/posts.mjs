// Turns posts/*.md into data/posts.json for the hyperfixations window.
// Files starting with "_" are drafts and are skipped.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { parsePost } from "./markdown.mjs";

const files = (await readdir("posts").catch(() => [])).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
const posts = await Promise.all(files.map(async (f) => parsePost(f, await readFile(`posts/${f}`, "utf8"))));
posts.sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug));
await mkdir("data", { recursive: true });
await writeFile("data/posts.json", JSON.stringify(posts));
console.log(`built ${posts.length} post(s)`);
