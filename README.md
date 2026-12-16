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

Posts are Markdown files in [`posts/`](posts/). To add one, no tools needed:

1. On GitHub, open the `posts` folder and choose **Add file → Create new file**.
2. Name it `YYYY-MM-DD-short-name.md`, for example `2026-12-20-bibbidiba-on-loop.md`.
3. Copy the header from [`posts/_template.md`](posts/_template.md), change the title, date and tags, and write below it.
4. Choose **Commit changes**. The site rebuilds itself and the post shows up in about a minute.

Files whose names start with `_` are drafts and are never published. Put post images in `assets/posts/`.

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
| `scripts/posts.mjs` | Builds the posts into the site on deploy |
| `scripts/snapshot.mjs` | Saves a copy of the stats for the deploy |
| `.github/workflows/deploy.yml` | Deploys the site and refreshes the stats every 15 minutes |

The art is original. The song belongs to its rights holders.
