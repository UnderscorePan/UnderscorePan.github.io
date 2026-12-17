# comet.desk ☄

My personal site: a little desktop floating under a night sky. Drag windows around by their tabs, open folders from the dock, make a wish on a passing comet, and see what I've been listening to.

Live at **https://underscorepan.github.io/**

## What's in it

- **A desktop**: draggable, resizable folder windows, a dock, and pull-up sheet tabs
- **A night sky**: a Milky Way, coloured twinkling stars, meteors, and a sleeping city. Hover over empty sky and the nearby bright stars join into a constellation.
- **Background music**: *Stellar Stellar (Daybreak ver.)*, with a small player window
- **Music stats**: live from my [ListenBrainz](https://listenbrainz.org/user/NotaPan/) listens: tonight's plays, a cover wall, listening rhythm, and charts
- **Inspiration**: a little ode to Hoshimachi Suisei, who this whole site is inspired by
- **Hyperfixations**: a notebook of short posts about whatever I can't stop thinking about
- **About, projects, links and contact** windows

## About this project

This is a vibe-coded project, a bit of an experiment. I built it by working with an AI coding agent, using pstack for most of the workflow, to see how far I could push a fun, polished site that way.

It's plain HTML, CSS and JavaScript, with no framework and no build step.

## Run it locally

```bash
python3 serve.py 8000
```

Then open http://localhost:8000. `serve.py` is a tiny static server that supports seeking in the background music (Python's built-in server doesn't).

## Writing a post

**From the site (easiest):** open https://underscorepan.github.io/#write. The writing desk has a formatting toolbar (Ctrl+B, Ctrl+I, Ctrl+K, Ctrl+S), a live preview, drafts, editing and deleting. Paste or drop pictures straight into the text: photos are shrunk to 1600px before upload. A YouTube link on its own line becomes a video card, and Markdown tables work. Unsaved work survives a reload, and the desk warns before you lose it. It saves posts straight into this repo through GitHub, so it only works with my own GitHub key:

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with access to **only this repository** and **Contents: read and write**, nothing else, and an expiry date.
2. Paste it into the writing desk once per device. It's stored only in that browser; **lock** forgets it.

Anyone else who finds the page can look, but GitHub refuses their saves.

**From GitHub:** add a Markdown file to [`posts/`](posts/) named `YYYY-MM-DD-short-name.md`, starting with the header from [`posts/_template.md`](posts/_template.md).

Either way the site rebuilds itself and the post is live in about a minute. Files whose names start with `_` are drafts and are never published. Post images live in `assets/posts/`.

## Music stats

The music stats come live from ListenBrainz. ListenBrainz sometimes answers browsers with a bot check instead of data, so a GitHub Action also saves my stats every 15 minutes (`scripts/snapshot.mjs`), and the site falls back to that copy.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Every window's content, plus the icon sprite |
| `style.css` | All styling |
| `app.js` | Windows, dock, sheets, settings, and the night sky |
| `bgm.js` | Background music player |
| `music.js` | ListenBrainz music stats |
| `posts/` | Hyperfixation posts, one Markdown file each |
| `desk.js` | Desk icons you can drag, box-select and right-click; the layout is saved per browser |
| `sfx.js` | Click sounds, synthesized with the Web Audio API |
| `game.js` | *drill drop*, a falling-block puzzle game |
| `lariat.js` | *double lariat*: click her to spin |
| `write.js` | The private writing desk at `#write` |
| `audio/` | Background songs for the site, the game and double lariat |
| `assets/` | The profile picture, post images and the double lariat frames |
| `scripts/markdown.mjs` | The post format, shared by the build and the writing desk |
| `scripts/posts.mjs` | Builds the posts into the site on deploy |
| `scripts/snapshot.mjs` | Saves a copy of the stats for the deploy |
| `.github/workflows/deploy.yml` | Deploys the site and refreshes the stats every 15 minutes |

The songs belong to their rights holders.
