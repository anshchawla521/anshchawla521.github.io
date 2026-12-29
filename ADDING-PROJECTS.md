# How to add a project to this site

Written for future-you, who has forgotten everything about this website.

**You only ever edit `index.html`.** The CSS and JavaScript are generic — they do not know or care
how many projects exist. Copy an existing section, change the words and the file names, done. You
do not need to touch `assets/css/main.css` or `assets/js/main.js` to add a project. If you find
yourself wanting to, something has gone wrong; see [Troubleshooting](#troubleshooting).

To preview before pushing:

```bash
python -m http.server 8000     # then open http://localhost:8000
```

Videos play correctly on a local server. They will **not** play if you open `index.html` by
double-clicking it (a `file://` address) — YouTube needs a real http address. Always use the
command above, or VS Code's Live Server.

---

## The two steps

### Step 1 — add a link to the project list

Find `<article id="projects"` and add one line to the `<ul>` inside it. The list is roughly ordered
by how much you care about the project, so put new favourites near the top:

```html
<li><a href="#myproject">My Project Name</a></li>
```

The `#myproject` part is the **id**. You will reuse it in step 2 and it must match exactly,
including capitalisation.

> If you add the link but not the article, clicking it pops up *"invalid section or under
> development"* and goes back. That is intentional — it is a legitimate way to list something you
> have not written up yet.

### Step 2 — add the article

Paste this anywhere among the other `<article>` blocks, i.e. before the `</div>` that closes
`<div id="wrapper">`. This template has one of everything; delete the parts you do not need.

```html
<article id="myproject" class="sections" data-title="My Project">
    <h2><i class="fas fa-rocket"></i> My Project Name</h2>

    <div class="split">
    <div class="split-media">
        <section class="imagemain"><img data-src="../images/myproject/main.jpg" alt="The finished thing"></section>
    </div>
    <div class="split-body">
        <p>First paragraph. This is what the project is and why I built it.</p>
        <p>Second paragraph. How it works, what I learnt, what went wrong.</p>
    </div>
    </div>

    <h2>Image Gallery</h2>
    <section class="imagegallery">
    <div class="column">
        <img data-src="../images/myproject/one.jpg" alt="Short caption for one">
        <img data-src="../images/myproject/two.jpg" alt="Short caption for two">
    </div>
    <div class="column">
        <img data-src="../images/myproject/three.jpg" alt="Short caption for three">
    </div>
    </section>

    <h2>Video</h2>
    <section class="imagemain">
        <div class="video-frame"><div class="video" data-videoid="PUT_YOUTUBE_ID_HERE"></div></div>
    </section>

    <a href="https://github.com/anshchawla521/my-repo"><p class="github-buttons"><i class="fab fa-github"></i>View on Github</p></a>
</article>
```

That is the whole job. Everything below is reference for the individual pieces.

---

## The `<article>` tag itself

```html
<article id="myproject" class="sections" data-title="My Project">
```

| Part | What it does |
| --- | --- |
| `id="myproject"` | Must match the `#myproject` in your list link. It becomes the URL (`...github.io/#myproject`), so once you have shared a link, don't rename it. |
| `class="sections"` | **Required.** This is how the JavaScript finds the page. Without it the link will say "invalid section". |
| `data-title="My Project"` | The browser tab title when the page is open. Optional — without it the tab says "Ansh Chawla". |

---

## The `.split` block (photo left, text right)

On a monitor, `.split` puts the media on the left and the writing on the right. On a phone it
stacks them, photo first. It is a plain `<div>` — the layout needs it because the JavaScript sets
`display: block` directly on the article, which would override a grid applied to the article itself.

```html
<div class="split">
<div class="split-media">   ...one or more images, or a video...  </div>
<div class="split-body">    ...one or more <p> paragraphs...      </div>
</div>
```

Rules:

- **Only the lead media and the opening text go inside.** Image galleries, extra videos and the
  GitHub button go *after* the closing `</div></div>` and run full width underneath, which is
  exactly where you want to scroll to find them.
- One `.split` per article. A second one will work but looks confused.
- No image? Skip the `.split` entirely and just write `<p>` paragraphs straight into the article —
  they will run full width with a sane reading width. `#AAS` and `#AWPS` are examples.

---

## Text

Every paragraph is its own `<p>` tag:

```html
<p>Plain text goes here.</p>
```

Links inside text:

```html
<a href="#hover">another project on this site</a>
<a href="https://example.com" target="_blank">an external site</a>
```

---

## Icons and symbols

Font Awesome Free **5.14** is bundled in `assets/webfonts`, so it works offline and needs no
internet. Put an `<i>` tag anywhere — usually at the start of the heading:

```html
<h2><i class="fas fa-plane"></i> RC Plane Repair</h2>
```

Three prefixes:

| Prefix | Meaning | Example |
| --- | --- | --- |
| `fas` | solid (most icons) | `<i class="fas fa-rocket"></i>` |
| `far` | regular / outline | `<i class="far fa-id-card"></i>` |
| `fab` | brands and logos | `<i class="fab fa-github"></i>` |

Find icon names at **fontawesome.com/v5/search** with the *Free* filter on. Pick one from version 5
— newer names will silently render nothing. Ones already used here: `fa-plane`, `fa-bell`,
`fa-biking`, `fa-android`, `fa-github`, `fa-reddit-alien`, `fa-id-card`,
`fa-arrow-alt-circle-right`.

---

## Bullet points

```html
<ul>
    <li>First point</li>
    <li>Second point, which can <a href="https://example.com">contain a link</a></li>
</ul>
```

Works anywhere in an article. See `#swayamsevika` for a real one (its news-article list).

> Do not add a second `<ul>` directly inside `<article id="projects">` — that one `<ul>` is styled
> as the clickable card grid, and another would inherit the card styling.

---

## Images

**Where the files go:** make a folder `images/myproject/` and put them there. Use lowercase names
with hyphens — **no spaces, no brackets**, because these become URLs. Rename
`WhatsApp Image 2026-11-13 at 23.20.30 (1).jpeg` to something like `nose-repair.jpg`.

**Always `data-src`, never `src`:**

```html
<img data-src="../images/myproject/main.jpg" alt="Describe the picture">
```

`data-src` is what makes images load only when someone actually opens your project, instead of
every visitor downloading all 40 photos on the homepage. Writing `src=` by mistake will look
identical to you and make the site slower for everyone else.

The leading `../` looks wrong but is correct — browsers clamp it at the site root. Every existing
image uses it; just copy the pattern.

Always write `alt` text. It shows as the caption in the fullscreen gallery viewer.

### One main photo

```html
<section class="imagemain"><img data-src="../images/myproject/main.jpg" alt="The finished thing"></section>
```

### Several stacked photos

Put more `<img>` tags inside the same `<section>`:

```html
<section class="imagemain">
    <img data-src="../images/myproject/front.jpg" alt="Front view">
    <img data-src="../images/myproject/back.jpg" alt="Back view">
</section>
```

### A caption under a photo

```html
<section class="imagemain">
    <img data-src="../images/myproject/bench.jpg" alt="My bench">
    <p style="text-align:center; padding-bottom: 4px;">My Personal Lab Setup</p>
</section>
```

### A photo that links to another project

Wrap the `<img>` in an anchor pointing at the other section's id. The `display:block` keeps the
anchor from adding a stray baseline gap under the picture. Put the same link in the caption too,
so it is obvious the photo is clickable:

```html
<section class="imagemain">
    <a href="#planerepair" style="display:block;"><img data-src="../images/myproject/main.jpg" alt="The finished thing"></a>
    <p style="text-align:center; padding-bottom: 4px;">Built it twice — <a href="#planerepair">read the story</a></p>
</section>
```

Only do this on a `.imagemain` photo. Gallery images already have a click handler that opens the
fullscreen viewer, so wrapping one in a link fights that.

### An image gallery

Clicking any of these opens the fullscreen viewer: arrow buttons and left/right keys on a desktop,
swipe sideways on a phone (swipe down to close), Escape to close, and a "2 / 5" counter. Each `<div class="column">` is one column of the grid, so spread your
photos across the columns by hand:

```html
<h2>Image Gallery</h2>
<section class="imagegallery">
<div class="column">
    <img data-src="../images/myproject/one.jpg" alt="Short caption for one">
    <img data-src="../images/myproject/two.jpg" alt="Short caption for two">
</div>
<div class="column">
    <img data-src="../images/myproject/three.jpg" alt="Short caption for three">
    <img data-src="../images/myproject/four.jpg" alt="Short caption for four">
</div>
</section>
```

Keep the gallery **outside** the `.split` block so it gets the full width.

---

## Video

Videos are YouTube only. Upload the clip, then take the id out of the URL:

| URL | id |
| --- | --- |
| `youtube.com/watch?v=`**`4IaC4JzNY4I`** | `4IaC4JzNY4I` |
| `youtu.be/`**`4IaC4JzNY4I`** | `4IaC4JzNY4I` |
| `youtube.com/shorts/`**`DBEbdwKEkik`** | `DBEbdwKEkik` |

### Normal (landscape) video

```html
<section class="imagemain">
    <div class="video-frame"><div class="video" data-videoid="4IaC4JzNY4I"></div></div>
</section>
```

### A Short, or any portrait video

Exactly the same markup — there is no special case. YouTube will show it with black bars down
either side, which is the normal way a Short looks when embedded.

> A tall 9:16 frame was tried for Shorts and deliberately removed. YouTube's poster image for a
> Short does not fill a 9:16 player, so before you pressed play you got a small thumbnail floating
> in a big black box, which looked worse than the bars. Don't re-add it.

### Playing only part of a video

Times are in seconds:

```html
<div class="video-frame"><div class="video" data-videoid="KtBUBxPBDtw" data-starttime=6 data-endtime=63></div></div>
```

**Do not** add `width`, `height` or any inline style to these. The `video-frame` wrapper exists
specifically to own the size — YouTube stamps its own `width="640" height="390"` onto the player,
and the wrapper is what stops that from deciding your layout. Some older sections in the file have
a leftover `id= ""` on the video div; it does nothing and you can leave it out of new ones.

---

## A 3D model

A model from Fusion can be dropped into a project the same way a video is — one placeholder div,
no CSS or JS per project:

```html
<section class="imagemain">
    <div class="model" data-model="../models/hovercraft.glb" data-label="Spin it in 3D">
        <img data-src="../images/hovercraft/cad-poster.webp" alt="Describe the model, as you would a photo">
    </div>
</section>
```

| attribute | what it does |
| --- | --- |
| `data-model` | the `.glb` file, relative like every other path here |
| `data-label` | button text; defaults to "View in 3D" |

**Nothing 3D is downloaded until the button is pressed.** Opening the section costs only the poster
image. The press then pulls three.js (`assets/js/vendor/three/`) and the `.glb` — about 340 kB the
first time, and nothing at all on later presses or other projects, because three.js is then cached.
That is the whole reason for the poster-and-button arrangement, so don't "simplify" it into loading
the viewer when the section opens.

The `<img>` inside is an ordinary deferred image — plain `data-src`, loaded by the same pass as
every other picture. It is what visitors on a slow connection actually see, so it should be a good
picture of the model in its own right, not a placeholder.

### Making the .glb and its poster

1. In Fusion, walk `rootComponent.allOccurrences` — **not** `rootComponent.occurrences`, which is
   only the top level and silently drops everything nested. Take each body's mesh from
   `body.meshManager.createMeshCalculator()`; on an `allOccurrences` proxy those vertices are
   already in world space, so there are no occurrence transforms to apply and nothing can land in
   the wrong place. Skip bodies with near-zero volume — decorative sub-millimetre detail costs
   thousands of triangles and is invisible on a web page.
2. Check each body against the bounding box Fusion reports for it, as *containment*, not equality:
   for a rotated body Fusion inflates that box by transforming the corners of the local one, so it
   is legitimately larger than the mesh. A body in the wrong space falls outside it, which is what
   makes this check worth running.
3. Merge them into one `.glb`, grouped by colour, one material per group. Match the colours to the
   **photos of the real thing**, not to Fusion's default grey.
4. Compress it:
   ```
   npx gltfpack -i raw.glb -o models/<name>.glb -cc -vp 11 -vn 8
   ```
   `-cc` is meshopt compression and is required — the viewer registers the meshopt decoder and
   expects it. Add `-si <ratio>` to decimate only if the model is actually too big: the mesh
   calculator's Normal quality is already far lighter than an STL export, and this model needed no
   decimation at all. GitHub Pages does **not** gzip `.glb`, so the file size on disk is the real
   download, unlike the JS next to it.
5. If part of the real thing is hand-made and so in no CAD file — a foam hull, a skirt, a
   cardboard mock-up — it is worth generating and shipping in the same `.glb`, coloured like the
   real material and given an alpha below 1 with `alphaMode: BLEND`. It shows what the printed
   parts sit inside without ever being mistaken for one of them. The viewer turns off depth
   writing for any transparent material, so a translucent shell reads as a volume.
6. For the poster, open the section locally, press the button, and screenshot the canvas once it
   has framed itself. Save as WebP, around 1200 px wide. Keep the transparency — the frame's own
   gradient shows through behind it and makes the swap to live 3D invisible.

The viewer picks its own camera: it finds the model's long axis, stands off it, aims at the centre
of the silhouette rather than of the bounding box (a lopsided model otherwise fits to its furthest
edge and strands the other side in empty frame), and solves for the closest distance that still
never clips. It opens still and close; pressing **Auto-rotate** eases the camera back to a wider
distance first, because a long assembly sweeps a much bigger circle than it ever looks from one
side. Wheel zoom is handled by the viewer rather than OrbitControls, whose step scales with
`deltaY` and so behaves completely differently on a trackpad than on a notched mouse.

---

## GitHub button

```html
<a href="https://github.com/anshchawla521/my-repo"><p class="github-buttons"><i class="fab fa-github"></i>View on Github</p></a>
```

Put it at the end of the article, outside the `.split`. Add as many as you like with different
labels — `#hover` has two ("View V1 on Github", "View V2 on Github").

---

## The falling background

Not something you touch when adding a project, but worth knowing it exists. `assets/js/rain.js`
drops schematic symbols (resistors, gates, a relay, a transformer and 22 others) down the page on a
`<canvas id="rain">`. It is completely self-contained — delete the canvas tag, the `<script>` tag
and the file and the site carries on as if it was never there.

Two things you might want to change:

- **The effect itself** — the `RAIN` object at the top of `assets/js/rain.js` holds density, speed,
  size, opacity, drift, colour and the rotation/glow switches. To add another symbol, copy an entry
  in the `SYMBOLS` list and draw it with canvas commands in its own little coordinate box.
- **How much of it shows through the card** — `--card-tint` and `--card-blur` on `#wrapper` in
  `main.css`. If text ever gets hard to read over the symbols, raise `--card-blur` first; that
  softens the background without making the card look solid.

It costs about 3.6 kB gzipped, loads nothing from the network, pauses when the tab is hidden, and
shows a single still frame instead of animating for visitors whose system asks for reduced motion.

---

## Checklist before pushing

- [ ] The `id` on the `<article>` exactly matches the `#link` in the projects list
- [ ] The article has `class="sections"`
- [ ] Every project `<img>` uses `data-src`, not `src`
- [ ] Every image file is in `images/<project>/` with no spaces in the name
- [ ] Every `<img>` has `alt` text
- [ ] Each `<div>` and `<section>` you opened is closed
- [ ] Opened it at `http://localhost:8000`, clicked into the project, clicked a gallery image, and
      pressed Escape
- [ ] Narrowed the browser to phone width and checked it still stacks properly
- [ ] If the project has a 3D model: opened the section and confirmed only the poster loads, then
      pressed the button and confirmed the model appears, rotates and resets

---

## Troubleshooting

**"invalid section or under development" popup.** The `id` on the article does not match the link,
or the article is missing `class="sections"`, or you pasted it outside `<div id="wrapper">`.

**An image does not appear.** Check the path and the spelling of the folder, and that you wrote
`data-src`. Case matters on GitHub Pages even though it does not on Windows — `Main.JPG` and
`main.jpg` are different files once deployed.

**The video is a tiny picture in a huge box.** The `<div class="video-frame">` wrapper is missing.
If the wrapper is there and the box is the right shape, the empty space is inside YouTube's player
and is not something this site can style — check whether it fills once you press play.

**Everything after your project disappeared.** An unclosed `<div>` or `<section>` swallowed the
rest of the page. Count your closing tags.

**The whole layout looks wrong after an edit.** Undo with `git diff` / `git checkout index.html`
and redo the paste. Nothing in this site needs the CSS or JS to be edited for new content.
