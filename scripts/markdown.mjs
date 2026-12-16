// Post format shared by the build (scripts/posts.mjs) and the write window (write.js), so a preview matches the published post.
// A post is Markdown with a small header: ---\ntitle: …\ndate: YYYY-MM-DD\ntags: a, b\n---

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u) => (/^(https?:|mailto:|#|\/|\.?\.?\/|[\w-]+\/|[\w-]+\.\w+)/i.test(u) && !/^javascript:/i.test(u) ? u : "#");

function inline(text) {
  const code = [];
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`);
  s = s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${safeUrl(src)}" alt="${alt}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => `<a href="${safeUrl(href)}" target="_blank" rel="noopener">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[i]}</code>`);
}

// A YouTube link alone on its line becomes a thumbnail card that opens the video.
const YOUTUBE = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})\S*$/;

export function markdown(src) {
  const lines = src.replace(/\r/g, "").split("\n");
  const out = [];
  let para = [];
  const flush = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`), (para = []); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) {
      flush();
      const body = [];
      while (++i < lines.length && !lines[i].startsWith("```")) body.push(lines[i]);
      out.push(`<pre><code>${esc(body.join("\n"))}</code></pre>`);
    } else if (/^#{1,3}\s/.test(line)) {
      flush();
      const level = line.match(/^#+/)[0].length + 1;
      out.push(`<h${level}>${inline(line.replace(/^#+\s/, ""))}</h${level}>`);
    } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      flush();
      out.push("<hr>");
    } else if (/^>\s?/.test(line)) {
      flush();
      const body = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) body.push(lines[i].replace(/^>\s?/, ""));
      i--;
      out.push(`<blockquote>${inline(body.join(" "))}</blockquote>`);
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      flush();
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      for (; i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(/^\s*([-*]|\d+\.)\s/, ""))}</li>`);
      i--;
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (YOUTUBE.test(line.trim())) {
      flush();
      const id = line.trim().match(YOUTUBE)[1];
      out.push(`<a class="post-video" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener" aria-label="watch on YouTube"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy"><span aria-hidden="true">▶</span></a>`);
    } else if (/^\|.*\|\s*$/.test(line) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
      flush();
      const cells = (l, tag) => l.trim().slice(1, -1).split("|").map((c) => `<${tag}>${inline(c.trim())}</${tag}>`).join("");
      const rows = [];
      for (i += 2; i < lines.length && /^\|.*\|\s*$/.test(lines[i]); i++) rows.push(`<tr>${cells(lines[i], "td")}</tr>`);
      i--;
      out.push(`<div class="post-table"><table><thead><tr>${cells(line, "th")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
    } else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  flush();
  return out.join("\n");
}

export function parsePost(file, raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  for (const l of (m ? m[1] : "").split("\n")) {
    const k = l.indexOf(":");
    if (k > 0) meta[l.slice(0, k).trim()] = l.slice(k + 1).trim().replace(/^["']|["']$/g, "");
  }
  const body = m ? m[2] : raw;
  const slug = file.replace(/\.md$/, "");
  const date = meta.date || (slug.match(/^\d{4}-\d{2}-\d{2}/) || [""])[0];
  const text = body.replace(/```[\s\S]*?```/g, "").replace(/!\[[^\]]*\]\([^)]*\)|https?:\/\/\S+/g, "").replace(/[#>*_`~\[\]()!|-]/g, "").replace(/\s+/g, " ").trim();
  return {
    slug,
    title: meta.title || slug,
    date,
    tags: (meta.tags || "").split(",").map((t) => t.trim()).filter(Boolean),
    excerpt: text.length > 140 ? text.slice(0, 140).replace(/\s\S*$/, "") + "…" : text,
    html: markdown(body),
  };
}

export function serializePost({ title, date, tags, body }) {
  return `---\ntitle: ${title.replace(/\n/g, " ")}\ndate: ${date}\ntags: ${tags.join(", ")}\n---\n\n${body.trim()}\n`;
}
