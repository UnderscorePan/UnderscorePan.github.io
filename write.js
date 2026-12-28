/* write: a private editor for hyperfixation posts. Open it at #write.
   It saves straight to the repo through GitHub's contents API with a fine-grained token that only
   this browser holds, so GitHub itself decides who may write. The deploy workflow then publishes. */
import { markdown, parsePost, serializePost } from "./scripts/markdown.mjs";

const REPO = "UnderscorePan/UnderscorePan.github.io";
const API = `https://api.github.com/repos/${REPO}/contents`;
const TOKEN_KEY = "comet.writeToken";
const DRAFT_KEY = "comet.writeWork";
const MAX_IMAGE_WIDTH = 1600;

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const today = () => new Date().toLocaleDateString("en-CA");
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 50) || "post";

// UTF-8 safe base64, chunked so long posts and images don't overflow the call stack.
function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

/* ---------- GitHub boundary ---------- */
function github(token) {
  async function call(path, init = {}) {
    const r = await fetch(`${API}/${path}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...init.headers },
    }).catch(() => {
      throw new Error("can't reach GitHub right now. your words are safe in this browser, try again in a bit");
    });
    if (!r.ok) {
      const msg = (await r.json().catch(() => ({}))).message || r.statusText;
      const err = new Error(r.status === 401 ? "that key doesn't work anymore (wrong or expired). lock, then unlock with a new one" : r.status === 403 || r.status === 404 ? `the key can't write to this repo (${msg})` : msg);
      err.status = r.status;
      throw err;
    }
    return r.status === 204 ? null : r.json();
  }
  const put = (path, base64, message, sha) => call(path, { method: "PUT", body: JSON.stringify({ message, content: base64, ...(sha ? { sha } : {}) }) });
  return {
    async check() {
      const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (r.status === 401) throw new Error("that key doesn't work (wrong or expired)");
      const repo = await r.json();
      if (!repo.permissions?.push) throw new Error("this key can read the repo but can't write to it. give it Contents: read and write");
    },
    list: () => call("posts").then((files) => files.filter((f) => f.name.endsWith(".md") && f.name !== "_template.md")),
    async read(path) {
      const f = await call(path);
      return { path: f.path, sha: f.sha, text: fromBase64(f.content) };
    },
    save: (path, text, message, sha) => put(path, toBase64(new TextEncoder().encode(text)), message, sha),
    upload: async (path, file) => put(path, toBase64(new Uint8Array(await file.arrayBuffer())), `Add image ${path.split("/").pop()}`),
    remove: (path, sha, message) => call(path, { method: "DELETE", body: JSON.stringify({ message, sha }) }),
  };
}

/* ---------- the window ---------- */
// Post being edited: where it lives on GitHub (path + sha, empty for a new post) and its fields.
const blank = () => ({ path: "", sha: "", title: "", date: today(), tags: "", body: "", draft: false });
const tagList = (s) => s.split(",").map((t) => t.trim()).filter(Boolean);
const fileText = (p) => serializePost({ title: p.title.trim(), date: p.date, tags: tagList(p.tags), body: p.body });
// What GitHub holds for a post: its file text plus whether it is a draft. Unsaved = this differs from the last load or save.
const snapshot = (p) => (p.draft ? "_" : "") + fileText(p);
const stemOf = (path) => path.split("/").pop().replace(/^_/, "").replace(/\.md$/, "");
const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/;

// Toolbar actions. wrap: surround the selection. line: prefix each selected line (pressing again removes it).
// block: insert on its own lines. ask: prompt first.
const TOOLS = [
  { label: "B", title: "bold (Ctrl+B)", key: "b", wrap: ["**", "**", "bold"] },
  { label: "I", title: "italic (Ctrl+I)", key: "i", wrap: ["*", "*", "italic"] },
  { label: "S", title: "strikethrough", wrap: ["~~", "~~", "crossed out"] },
  { label: "H", title: "heading", line: "## " },
  { icon: "bullets", title: "bullet list", line: "- " },
  { label: "1.", title: "numbered list", line: "1. " },
  { icon: "quote", title: "quote", line: "> " },
  { icon: "chain", title: "link (Ctrl+K)", key: "k", ask: "link" },
  { label: "</>", title: "code", wrap: ["`", "`", "code"] },
  { icon: "video", title: "YouTube video", ask: "video" },
  { icon: "table", title: "table", block: "| thing | why |\n| --- | --- |\n| one | because |" },
  { label: "—", title: "divider", block: "---" },
];

// Shrink photos so a phone picture doesn't land in the repo at 5 MB. GIFs and SVGs keep their bytes.
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|avif|bmp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/webp", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + "." + blob.type.split("/")[1], { type: blob.type });
  } catch {
    return file;
  }
}

let hasUnsaved = () => false;
addEventListener("beforeunload", (e) => {
  if (hasUnsaved()) e.preventDefault();
});

function locked(box, unlock) {
  box.innerHTML = `
    <div class="write-lock">
      <svg class="write-lock-icon" aria-hidden="true"><use href="#i-note"/></svg>
      <h2>the writing desk</h2>
      <p>this is where i write posts for the hyperfixations notebook. it only works with my GitHub key, so if you found this, hi! you can look, but the pen won't write for you ✦</p>
      <details>
        <summary>how to make the key (one time, per device)</summary>
        <ol>
          <li>open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → new fine-grained token</a></li>
          <li>name it <b>comet.desk writer</b> and pick an expiry (a year is fine)</li>
          <li>repository access: <b>only select repositories</b> → <b>UnderscorePan.github.io</b></li>
          <li>permissions → repository → <b>Contents: read and write</b>. nothing else</li>
          <li>generate, copy it, paste it below</li>
        </ol>
      </details>
      <form class="write-key">
        <input type="password" placeholder="github_pat_…" autocomplete="off" aria-label="GitHub token" required>
        <button type="submit" class="pill">unlock</button>
      </form>
      <p class="write-status meta" aria-live="polite"></p>
      <p class="meta dim">the key stays in this browser only. “lock” forgets it.</p>
    </div>`;
  box.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const token = e.target.querySelector("input").value.trim();
    const status = box.querySelector(".write-status");
    status.textContent = "checking the key…";
    try {
      await github(token).check();
      localStorage.setItem(TOKEN_KEY, token);
      unlock(token);
    } catch (err) {
      status.textContent = err.message;
    }
  });
}

function desk(box, token, relock) {
  const gh = github(token);
  const stored = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  let post = stored?.post ?? blank();
  let saved = stored?.saved ?? snapshot(post);
  let files = [];
  let busy = false;
  const localImages = new Map(); // images uploaded this session, shown from memory until the site redeploys

  box.innerHTML = `
    <div class="write">
      <div class="write-bar">
        <select class="write-pick" aria-label="post to edit"><option value="">✎ new post</option></select>
        <span class="write-status meta" aria-live="polite"></span>
        <button type="button" class="mono inline" data-act="lock" title="forget the key on this device">lock</button>
      </div>
      <div class="write-fields">
        <input class="write-title" placeholder="title" aria-label="title">
        <input class="write-date" type="date" aria-label="date">
        <input class="write-tags" placeholder="tags, comma separated" aria-label="tags">
      </div>
      <div class="write-tagchips" aria-label="tags you've used before"></div>
      <div class="write-tools" role="toolbar" aria-label="formatting">
        ${TOOLS.map((t, i) => `<button type="button" data-tool="${i}" title="${t.title}" aria-label="${t.title}">${t.icon ? svg(t.icon) : esc(t.label)}</button>`).join("")}
        <label class="write-image" title="add images (or paste / drop them in the text)">${svg("image")}<input type="file" accept="image/*" multiple hidden></label>
        <button type="button" class="write-toggle" data-act="preview">preview</button>
      </div>
      <div class="write-panes">
        <textarea class="write-body" placeholder="write anything… a blank line starts a new paragraph. paste or drop pictures straight in." aria-label="post body"></textarea>
        <article class="post write-preview" aria-label="preview"></article>
      </div>
      <div class="write-actions">
        <label class="write-draft"><input type="checkbox"> keep as draft</label>
        <span class="write-count meta"></span>
        <span class="spacer"></span>
        <span class="write-dirty meta" hidden>● unsaved</span>
        <button type="button" class="pill write-delete" data-act="delete" hidden>delete</button>
        <button type="button" class="pill write-publish" data-act="publish" title="Ctrl+S">publish ☄</button>
      </div>
    </div>`;

  const $ = (s) => box.querySelector(s);
  const status = (t) => ($(".write-status").textContent = t);
  const fields = { title: $(".write-title"), date: $(".write-date"), tags: $(".write-tags"), body: $(".write-body"), draft: $(".write-draft input") };
  const ta = fields.body;
  const dirty = () => snapshot(post) !== saved;
  hasUnsaved = dirty;
  let knownTags = [];

  const remember = () => localStorage.setItem(DRAFT_KEY, JSON.stringify({ post, saved }));
  // Everything that follows from the post's fields; runs after every change.
  const refresh = () => {
    remember();
    $(".write-preview").innerHTML = `<p class="meta">${esc(post.date)}${post.tags ? " · " + esc(post.tags) : ""}</p><h2>${esc(post.title || "untitled")}</h2>${markdown(post.body)}`;
    for (const img of $(".write-preview").querySelectorAll("img")) {
      const src = img.getAttribute("src");
      if (localImages.has(src)) img.src = localImages.get(src);
      // A fresh upload isn't on the site until the next deploy, but GitHub serves it straight away.
      else if (src.startsWith("assets/")) img.addEventListener("error", () => (img.src = `https://raw.githubusercontent.com/${REPO}/main/${src}`), { once: true });
    }
    const words = (post.body.match(/[\p{L}\p{N}'’]+/gu) || []).length;
    $(".write-count").textContent = `${words} word${words === 1 ? "" : "s"} · ${Math.max(1, Math.round(words / 200))} min read`;
    $(".write-dirty").hidden = !dirty();
    const live = post.path && !post.path.split("/").pop().startsWith("_");
    $(".write-publish").textContent = post.draft ? "save draft" : live ? "update ☄" : "publish ☄";
    $(".write-delete").hidden = !post.path;
    const mine = tagList(post.tags).map((t) => t.toLowerCase());
    $(".write-tagchips").innerHTML = knownTags
      .map((t) => `<button type="button" data-tag="${esc(t)}" class="${mine.includes(t.toLowerCase()) ? "is-on" : ""}">#${esc(t)}</button>`)
      .join("");
  };
  const show = () => {
    for (const [k, el] of Object.entries(fields)) el[k === "draft" ? "checked" : "value"] = post[k];
    $(".write-pick").value = post.path;
    refresh();
  };
  for (const [k, el] of Object.entries(fields))
    el.addEventListener("input", () => {
      post[k] = k === "draft" ? el.checked : el.value;
      refresh();
    });
  const load = (next) => {
    post = next;
    saved = snapshot(next);
    show();
  };
  const okToLeave = () => !dirty() || confirm(`“${post.title || "untitled"}” has unsaved changes. throw them away?`);

  fetch("data/posts.json", { cache: "no-store" })
    .then((r) => r.json())
    .then((posts) => {
      knownTags = [...new Set(posts.flatMap((p) => p.tags))].sort();
      refresh();
    })
    .catch(() => {});

  /* ----- typing helpers: go through insertText so Ctrl+Z still works ----- */
  function type(text, selectFrom, selectTo) {
    ta.focus();
    const start = ta.selectionStart;
    if (!document.execCommand("insertText", false, text)) {
      ta.setRangeText(text, start, ta.selectionEnd, "end");
      ta.dispatchEvent(new Event("input"));
    }
    if (selectFrom != null) ta.setSelectionRange(start + selectFrom, start + selectTo);
  }
  const spacer = (before) => (!before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n");
  function block(text) {
    const pre = spacer(ta.value.slice(0, ta.selectionStart));
    type(`${pre}${text}\n\n`, pre.length + text.length + 2, pre.length + text.length + 2);
  }
  function apply(tool) {
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const picked = value.slice(s, e);
    if (tool.wrap) {
      const [open, close, filler] = tool.wrap;
      const inner = picked || filler;
      return type(open + inner + close, open.length, open.length + inner.length);
    }
    if (tool.line) {
      const from = value.lastIndexOf("\n", s - 1) + 1;
      const to = value.indexOf("\n", e) === -1 ? value.length : value.indexOf("\n", e);
      const lines = value.slice(from, to).split("\n");
      const pattern = tool.line === "1. " ? /^\d+\.\s/ : new RegExp("^" + tool.line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      const off = lines.every((l) => pattern.test(l));
      const out = lines.map((l, i) => (off ? l.replace(pattern, "") : (tool.line === "1. " ? `${i + 1}. ` : tool.line) + l.replace(/^(#{1,3}\s|[-*]\s|\d+\.\s|>\s?)/, ""))).join("\n");
      ta.setSelectionRange(from, to);
      return type(out, 0, out.length);
    }
    if (tool.block) return block(tool.block);
    if (tool.ask === "link") {
      const url = prompt("link to:", /^https?:\/\//.test(picked) ? picked : "https://");
      if (!url || url === "https://") return ta.focus();
      const text = picked && picked !== url ? picked : "link text";
      return type(`[${text}](${url.trim()})`, 1, 1 + text.length);
    }
    if (tool.ask === "video") {
      const url = prompt("paste a YouTube link:");
      const id = url && url.match(YOUTUBE_ID)?.[1];
      if (!id) return url ? status("that doesn't look like a YouTube link") : ta.focus();
      return block(`https://youtu.be/${id}`);
    }
  }
  $(".write-tools").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tool]");
    if (b) apply(TOOLS[b.dataset.tool]);
  });
  $(".write-tagchips").addEventListener("click", (e) => {
    const tag = e.target.closest("[data-tag]")?.dataset.tag;
    if (!tag) return;
    const tags = tagList(post.tags);
    const at = tags.findIndex((t) => t.toLowerCase() === tag.toLowerCase());
    at === -1 ? tags.push(tag) : tags.splice(at, 1);
    fields.tags.value = post.tags = tags.join(", ");
    refresh();
  });

  /* ----- images: picker, paste and drop all land here ----- */
  async function addImages(list) {
    const images = [...list].filter((f) => f.type.startsWith("image/"));
    for (const original of images) {
      const marker = `![uploading ${original.name || "image"}…]()`;
      block(marker);
      status("shrinking and uploading image…");
      let replacement = "";
      try {
        const file = await shrink(original);
        const base = slugify((file.name || "image").replace(/\.\w+$/, ""));
        const ext = (file.name.split(".").pop() || file.type.split("/")[1] || "png").toLowerCase();
        const path = `assets/posts/${Date.now().toString(36)}-${base}.${ext}`;
        await gh.upload(path, file);
        localImages.set(path, URL.createObjectURL(file));
        replacement = `![${(original.name || "image").replace(/\.\w+$/, "")}](${path})`;
        status(`image added ✓ (${Math.round(file.size / 1024)} KB)`);
      } catch (err) {
        status(err.message);
      }
      const at = ta.value.indexOf(marker);
      if (at !== -1) {
        ta.setSelectionRange(at, at + marker.length);
        type(replacement);
      }
    }
  }
  $(".write-image input").addEventListener("change", (e) => {
    addImages(e.target.files);
    e.target.value = "";
  });
  ta.addEventListener("paste", (e) => {
    if ([...e.clipboardData.files].some((f) => f.type.startsWith("image/"))) {
      e.preventDefault();
      addImages(e.clipboardData.files);
    }
  });
  ta.addEventListener("dragover", (e) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault(), ta.classList.add("is-drop");
  });
  ta.addEventListener("dragleave", () => ta.classList.remove("is-drop"));
  ta.addEventListener("drop", (e) => {
    ta.classList.remove("is-drop");
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    addImages(e.dataTransfer.files);
  });

  /* ----- keyboard ----- */
  box.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "s") return e.preventDefault(), publish();
    const tool = e.target === ta && TOOLS.find((t) => t.key === key);
    if (tool) e.preventDefault(), apply(tool);
  });

  /* ----- GitHub ----- */
  async function refreshList() {
    files = await gh.list();
    $(".write-pick").innerHTML =
      `<option value="">✎ new post</option>` +
      files.map((f) => `<option value="${esc(f.path)}">${f.name.startsWith("_") ? "draft · " : ""}${esc(stemOf(f.path))}</option>`).join("");
    $(".write-pick").value = post.path;
  }
  const freeStem = (stem) => {
    const taken = new Set(files.map((f) => stemOf(f.path)));
    let s = stem;
    for (let n = 2; taken.has(s); n++) s = `${stem}-${n}`;
    return s;
  };

  $(".write-pick").addEventListener("change", async (e) => {
    const path = e.target.value;
    if (!okToLeave()) return (e.target.value = post.path);
    if (!path) return load(blank()), status("");
    status("opening…");
    try {
      const f = await gh.read(path);
      const name = f.path.split("/").pop();
      const p = parsePost(name, f.text);
      const body = f.text.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
      load({ path: f.path, sha: f.sha, title: p.title, date: p.date, tags: p.tags.join(", "), body, draft: name.startsWith("_") });
      status("");
    } catch (err) {
      e.target.value = post.path;
      status(err.message);
    }
  });

  async function publish() {
    if (busy) return;
    if (!post.title.trim() || !post.body.trim()) return status("needs a title and some words first");
    const stem = post.path ? stemOf(post.path) : freeStem(`${post.date}-${slugify(post.title)}`);
    const path = `posts/${post.draft ? "_" : ""}${stem}.md`;
    const moved = post.path && post.path !== path;
    const message = `${post.draft ? "Draft" : post.path ? "Edit" : "Post"}: ${post.title.trim()}`;
    const sent = { ...post };
    busy = true;
    status(post.draft ? "saving draft…" : "publishing…");
    try {
      let res;
      try {
        res = await gh.save(path, fileText(sent), message, moved ? undefined : sent.sha || undefined);
      } catch (err) {
        if (err.status !== 409 && err.status !== 422) throw err;
        if (!confirm("this post was changed somewhere else since you opened it (another device?). save your version over it?"))
          throw new Error("not saved. your text is still here. reopen the post from the menu to see the other version");
        const latest = await gh.read(path).catch(() => null);
        res = await gh.save(path, fileText(sent), message, latest?.sha);
      }
      if (moved) await gh.remove(sent.path, sent.sha, `Move ${sent.path} to ${path}`);
      post.path = path;
      post.sha = res.content.sha;
      saved = snapshot(sent);
      await refreshList().catch(() => {});
      refresh();
      status(sent.draft ? "draft saved ✓ (only you can see it)" : "published ✓ live on the site in about a minute");
    } catch (err) {
      status(err.message);
    } finally {
      busy = false;
    }
  }

  box.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "lock" && okToLeave()) {
      localStorage.removeItem(TOKEN_KEY);
      hasUnsaved = () => false;
      return relock();
    }
    if (act === "preview") {
      const on = $(".write").classList.toggle("is-previewing");
      e.target.textContent = on ? "edit" : "preview";
    }
    if (act === "publish") publish();
    if (act === "delete" && post.path && confirm(`delete “${post.title}”? it disappears from the site on the next deploy.`)) {
      status("deleting…");
      try {
        await gh.remove(post.path, post.sha, `Delete ${post.path}`);
        load(blank());
        await refreshList();
        status("deleted");
      } catch (err) {
        status(err.message);
      }
    }
  });

  show();
  if (stored && dirty()) status("picked up where you left off ✎");
  refreshList().catch((err) => status(err.message));
}

function mount(box) {
  const token = localStorage.getItem(TOKEN_KEY);
  const relock = () => locked(box, (t) => desk(box, t, relock));
  token ? desk(box, token, relock) : relock();
}

onOpen.write = (el) => mount(el.querySelector("[data-write]"));
