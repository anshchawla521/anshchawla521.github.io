# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Ansh Chawla's personal portfolio, a static site served by GitHub Pages from `master` at
https://anshchawla521.github.io. No build step, no dependencies, no tests. Six files carry
everything: `index.html`, `assets/css/main.css`, `assets/js/main.js`, `assets/js/rain.js`
(the background effect, independent of the rest), `assets/js/model.js` (the 3D viewer, loaded
only on demand) and `assets/js/crash.js` (the easter egg, also independent). `assets/js/vendor/` holds three.js verbatim; treat it as read-only.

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

**3D models.** `<div class="model" data-model="...">` is a placeholder like `.video` is.
`setupmodels()` in `main.js` gives it a button over its poster image and nothing else; only a press
dynamically `import()`s `assets/js/model.js`, which pulls three.js and the `.glb`. Opening the
section costs just the poster, which is the point -- do not move the viewer onto section open.
three.js is vendored under `assets/js/vendor/three/` in the upstream directory layout (so the
addons' relative imports resolve) and named by the importmap in `<head>`; the `.glb` is
meshopt-compressed, so `MeshoptDecoder` must stay registered on the loader. The viewer handles
wheel zoom itself and stops the event before OrbitControls sees it: OrbitControls scales a zoom
step by `|deltaY|`, which differs by an order of magnitude between a notched mouse and a trackpad.
Pinch-to-zoom still goes through OrbitControls, so `enableZoom` must stay on.
The hovercraft's foam hull and skirt are hand-made and in no CAD file; they are generated from
the photos and shipped in the same `.glb`, with `alphaMode: BLEND`. Any transparent material gets
`depthWrite = false` on load, or the shell's own back faces reject each other and it reads as a
flat sheet instead of a volume. The canvas is appended
after the controls, so the controls need their `z-index` or the canvas silently eats their clicks.
GitHub Pages gzips the JS but not the `.glb`.

**Easter egg.** `assets/js/crash.js` is self-contained in the same way `rain.js` is: it builds its
own canvas on first use, installs its own capture-phase click listener, and deleting the file plus
its `<script>` tag removes the feature. Five taps on blank space (outside `#wrapper`, not on
anything clickable, not while a gallery or the note is open) run the sequence: a crosshair sweeps
the screen for `huntMs`, an FT Cub flies in from the top-right, the crosshair chases and then
locks on at `lockAt` — that lock is the shot, and it is what starts the smoke and the barrel roll —
and the aircraft rolls into the middle of the screen and explodes.

Smoke, fire and the flash are pre-rendered gradient sprites blitted with `drawImage`, like the
rain symbols. The roll is a real rotation: points are held in body axes and projected as
`y*cos(roll) + z*sin(roll)`, so flat plates (wing, tailplane, fin) go degenerate edge-on and take
their thickness from the stroke width instead. The approach is a cubic bezier whose every leg
runs leftwards on purpose: the aircraft is a side view rotated to its heading, so a heading that
crossed to the right would draw it upside down and would have to be mirrored, which pops on the
frame it happens.

The line that comes up afterwards is a real element on `<body>` (`.crash-note`), not canvas text,
so its links are links; it is dismissed by its close button or Escape, never on a timer, and the
tap counter ignores the page while it is open. From the second tap of a burst, blank space stops
starting a text selection, so five fast clicks don't select the paragraph under them. Everything
tunable lives in `CRASH` at the top — text, links, timings, `timeScale` — and the first tap
outside an open section still closes it, as `main.js` has always done.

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
- `onYouTubeIframeAPIReady()` drains `videoQueue` with one `splice` before iterating, and must keep
  doing so. It used to `pop()` mid-`forEach`, which skipped every second entry -- invisible until
  `#hover` became the first section with two videos, which silently got no second player.
- Player ids and the `player[]` array are a hand-rolled index: the id is `player<N>` where N is the
  position in `player[]`, and `pausevideo()` parses N back out of the id. So never take an id out
  of the sequence without a matching `player.push()` -- check `data-videoid` before assigning the
  id, not after.
