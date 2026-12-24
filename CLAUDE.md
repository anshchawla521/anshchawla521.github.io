# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Ansh Chawla's personal portfolio, a static site served by GitHub Pages from `master` at
https://anshchawla521.github.io. No build step, no dependencies, no tests. Four files carry
everything: `index.html`, `assets/css/main.css`, `assets/js/main.js`, and `assets/js/rain.js`
(the background effect, independent of the rest).

The design intent matters: the site is set up so that **adding content means editing only
`index.html`**, by copy-pasting an existing section. CSS and JS handle all behaviour generically.
Preserve that. Prefer a change that keeps new projects copy-pasteable over one that needs a new
rule per project. `ADDING-PROJECTS.md` is the owner-facing guide to that workflow — if you change
any convention it documents, update it in the same commit.

## Running it

```bash
python -m http.server 8000   # then open http://localhost:8000
```

Serve it over HTTP rather than opening `index.html` as a `file://` URL: the YouTube player's
`origin` param is derived from `location.origin`, and is omitted entirely under `file://`, where
embeds will not play. It used to be hardcoded to the github.io domain, which silently killed every
video on any local server -- don't hardcode it again.

## Architecture

**Hash router.** Every page is an `<article class="sections" id="...">` inside `<div id="wrapper">`.
`checklink()` in `main.js` runs on `load` and `hashchange`: it shows the one article whose `id`
matches the hash and hides all others plus `#headermain`. No hash means the landing header only. A
hash with no matching article alerts "invalid section or under development" and goes back — so a
`<li>` link in `#projects` pointing at a nonexistent id is the standard way to mark something
as not written yet.

**Work is deferred until a section opens.** This is deliberate and load-bearing for performance:

- Images carry `data-src`, not `src`. `checklink()` copies it across when the section opens. Using
  `src` directly on a project image defeats this for every visitor.
- The YouTube iframe API script is only injected the first time a section containing a video is
  opened (`loadYoutubeApi()`), not on page load.
- The lightbox DOM is built on first use (`buildlightbox()`).

**Videos.** `<div class="video" data-videoid="...">` is a placeholder that the YouTube API
*replaces* with an iframe (optional `data-starttime` / `data-endtime`, in seconds). The replacement
iframe carries `width="640" height="390"` attributes, which are presentational hints that defeat
`aspect-ratio` — so the iframe must never own its own geometry. It is wrapped in
`<div class="video-frame">`, which owns the box, radius, shadow and aspect ratio, and the iframe is
absolutely stretched to fill it. Do not reintroduce width/height/max-width rules on
`.imagemain iframe`.

**Background canvas.** `assets/js/rain.js` draws falling schematic components onto
`<canvas id="rain">`, the first element in `<body>`, sitting at `z-index: -1` with
`pointer-events: none`. It is self-contained: it touches nothing else, and deleting the canvas,
the `<script>` tag and the file removes the feature completely. All 26 symbols are stroked into
offscreen bitmaps once at startup (glow baked in), so each frame is one `drawImage` per falling
component. Config lives in the `RAIN` object at the top of the file; `density` is calibrated for a
desktop-sized window and scaled by viewport area unless `scaleWithViewport` is false.

**Lightbox.** `#wrapper` has a `backdrop-filter`, which makes it a containing block for
`position: fixed` descendants. Anything fullscreen must be attached to `<body>`, not inside the
card — the old gallery modal lived inside `.imagegallery` and was silently clipped by the card.
The lightbox is also outside `#wrapper`, so the global body-click-to-close handler at the bottom of
`main.js` has an explicit guard for it.

## Layout conventions

`.sections` are shown by JS setting an **inline** `style.display = "block"`. Inline styles beat
stylesheet rules, so `display: grid` or `display: flex` on `.sections` will not work. Two-column
layouts are therefore built from a plain wrapper div the JS never touches:

```html
<div class="split">
  <div class="split-media"> ...lead image(s) or video... </div>
  <div class="split-body">  ...paragraphs...            </div>
</div>
```

`.split` is a normal block (stacked) below 1100px and a 45/55 grid at or above it. Only the lead
media plus its body text go inside; galleries, extra videos and GitHub buttons stay outside and
flow full width underneath.

`#wrapper` exposes `--card-tint` and `--card-blur`, which control how much of the falling
background reads through the card (thinner and much less blurred on phones, where the card covers
nearly the whole screen). `--card-tint` feeds a `color-mix` against `--wrapper-color`, so it tracks
whatever theme is active rather than hardcoding a colour. Raising `--card-blur` is the right lever
if the background ever makes text hard to read.

Breakpoints: `max-width: 795px` and `max-width: 380px` for phones, `min-width: 1100px` for the
two-column desktop layout, plus `min-width: 1100px and max-height: 800px` for short laptop panels.
Themes are `.colorN-theme` classes on `<body>` defining CSS custom properties; `color9-theme` is
live. Use `var(--accent)`, `var(--text-color)` etc. rather than literal colours.

## Gotchas

- Image `data-src` paths are written `../images/...` (and `../../images/...`). Browsers clamp the
  leading `..` at the site root so these resolve correctly; match the existing style rather than
  "fixing" them.
- Asset filenames must avoid spaces and parentheses.
- `#wrapper #projects ul` is styled as a card grid. A child combinator there is fragile — the
  `<ul>` moved inside `.split-body` once already and broke every one of those rules.
- `pausevideo()` assumes any `.video` element maps to a YouTube player it created. Never put
  `class="video"` on a plain HTML5 `<video>` tag.
- `onYouTubeIframeAPIReady()` calls `videoQueue.pop()` while iterating `videoQueue` with `forEach`,
  which skips entries. It happens to work because no section currently has two YouTube videos
  queued at once. Fix the queue if you add one.
