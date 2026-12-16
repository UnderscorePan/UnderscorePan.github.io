/* write: a private editor for hyperfixation posts. Open it at #write.
   It saves straight to the repo through GitHub's contents API with a fine-grained token that only
   this browser holds, so GitHub itself decides who may write. The deploy workflow then publishes. */
import { markdown, parsePost, serializePost } from "./scripts/markdown.mjs";

const REPO = "UnderscorePan/UnderscorePan.github.io";
const API = `https://api.github.com/repos/${REPO}/contents`;
const TOKEN_KEY = "comet.writeToken";
const DRAFT_KEY = "comet.writeDraft";

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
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
    });
    if (!r.ok) {
      const msg = (await r.json().catch(() => ({}))).message || r.statusText;
      throw new Error(r.status === 401 ? "that key doesn't work (wrong or expired)" : r.status === 403 || r.status === 404 ? `the key can't write to this repo (${msg})` : msg);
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
  let post = { ...blank(), ...JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") };
  let files = [];
  const localImages = new Map(); // images uploaded this session, shown from memory until the site redeploys

  box.innerHTML = `
    <div class="write">
      <div class="write-bar">
        <select class="write-pick" aria-label="post to edit"><option value="">✎ new post</option></select>
        <span class="write-status meta" aria-live="polite"></span>
        <button type="button" class="mono inline" data-act="lock">lock</button>
      </div>
      <div class="write-fields">
        <input class="write-title" placeholder="title" aria-label="title">
        <input class="write-date" type="date" aria-label="date">
        <input class="write-tags" placeholder="tags, comma separated" aria-label="tags">
      </div>
      <div class="write-panes">
        <textarea class="write-body" placeholder="write anything… a blank line starts a new paragraph. **bold**, *italic*, [link](https://…), - lists, > quotes" aria-label="post body"></textarea>
        <article class="post write-preview" aria-label="preview"></article>
      </div>
      <div class="write-actions">
        <label class="pill write-image">＋ image<input type="file" accept="image/*" hidden></label>
        <label class="write-draft"><input type="checkbox"> keep as draft</label>
        <span class="spacer"></span>
        <button type="button" class="pill write-delete" data-act="delete" hidden>delete</button>
        <button type="button" class="pill write-publish" data-act="publish">publish ☄</button>
      </div>
    </div>`;

  const $ = (s) => box.querySelector(s);
  const status = (t) => ($(".write-status").textContent = t);
  const fields = { title: $(".write-title"), date: $(".write-date"), tags: $(".write-tags"), body: $(".write-body"), draft: $(".write-draft input") };

  const show = () => {
    fields.title.value = post.title;
    fields.date.value = post.date;
    fields.tags.value = post.tags;
    fields.body.value = post.body;
    fields.draft.checked = post.draft;
    $(".write-delete").hidden = !post.path;
    $(".write-pick").value = post.path;
    preview();
  };
  const preview = () => {
    $(".write-preview").innerHTML = `<p class="meta">${esc(post.date)}${post.tags ? " · " + esc(post.tags) : ""}</p><h2>${esc(post.title || "untitled")}</h2>${markdown(post.body)}`;
    for (const img of $(".write-preview").querySelectorAll("img")) {
      const local = localImages.get(img.getAttribute("src"));
      if (local) img.src = local;
    }
  };
  const remember = () => localStorage.setItem(DRAFT_KEY, JSON.stringify(post));
  for (const [k, el] of Object.entries(fields))
    el.addEventListener("input", () => {
      post[k] = k === "draft" ? el.checked : el.value;
      remember();
      preview();
    });

  async function refreshList() {
    files = await gh.list();
    $(".write-pick").innerHTML = `<option value="">✎ new post</option>` +
      files.map((f) => `<option value="${esc(f.path)}">${f.name.startsWith("_") ? "draft · " : ""}${esc(f.name.replace(/^_/, "").replace(/\.md$/, ""))}</option>`).join("");
    $(".write-pick").value = post.path;
  }

  $(".write-pick").addEventListener("change", async (e) => {
    const path = e.target.value;
    if (!path) {
      post = blank();
      remember();
      return show();
    }
    status("opening…");
    try {
      const f = await gh.read(path);
      const name = f.path.split("/").pop();
      const p = parsePost(name, f.text);
      const body = f.text.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
      post = { path: f.path, sha: f.sha, title: p.title, date: p.date, tags: p.tags.join(", "), body, draft: name.startsWith("_") };
      remember();
      show();
      status("");
    } catch (err) {
      status(err.message);
    }
  });

  $(".write-image input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const name = `${Date.now().toString(36)}-${slugify(file.name.replace(/\.\w+$/, ""))}.${(file.name.split(".").pop() || "png").toLowerCase()}`;
    status("uploading image…");
    try {
      await gh.upload(`assets/posts/${name}`, file);
      localImages.set(`assets/posts/${name}`, URL.createObjectURL(file));
      const at = fields.body.selectionStart ?? post.body.length;
      post.body = `${post.body.slice(0, at)}\n\n![${file.name.replace(/\.\w+$/, "")}](assets/posts/${name})\n\n${post.body.slice(at)}`;
      remember();
      show();
      status("image added ✓");
    } catch (err) {
      status(err.message);
    }
    e.target.value = "";
  });

  box.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "lock") {
      localStorage.removeItem(TOKEN_KEY);
      return relock();
    }
    if (act === "publish") {
      if (!post.title.trim() || !post.body.trim()) return status("needs a title and some words first");
      const stem = post.path ? post.path.split("/").pop().replace(/^_/, "").replace(/\.md$/, "") : `${post.date}-${slugify(post.title)}`;
      const path = `posts/${post.draft ? "_" : ""}${stem}.md`;
      const text = serializePost({ title: post.title.trim(), date: post.date, tags: post.tags.split(",").map((t) => t.trim()).filter(Boolean), body: post.body });
      status(post.draft ? "saving draft…" : "publishing…");
      try {
        const moved = post.path && post.path !== path;
        const res = await gh.save(path, text, `${post.draft ? "Draft" : post.path ? "Edit" : "Post"}: ${post.title.trim()}`, moved ? undefined : post.sha || undefined);
        if (moved) await gh.remove(post.path, post.sha, `Move ${post.path} to ${path}`);
        post = { ...post, path, sha: res.content.sha };
        remember();
        await refreshList();
        show();
        status(post.draft ? "draft saved ✓ (not public)" : "published ✓ live in about a minute");
      } catch (err) {
        status(err.message);
      }
    }
    if (act === "delete" && post.path && confirm(`delete “${post.title}”? it disappears from the site on the next deploy.`)) {
      status("deleting…");
      try {
        await gh.remove(post.path, post.sha, `Delete ${post.path}`);
        post = blank();
        remember();
        await refreshList();
        show();
        status("deleted");
      } catch (err) {
        status(err.message);
      }
    }
  });

  show();
  refreshList().catch((err) => status(err.message));
}

function mount(box) {
  const token = localStorage.getItem(TOKEN_KEY);
  const relock = () => locked(box, (t) => desk(box, t, relock));
  token ? desk(box, token, relock) : relock();
}

onOpen.write = (el) => mount(el.querySelector("[data-write]"));
