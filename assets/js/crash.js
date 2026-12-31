// Easter egg: tap five times on blank space and a plane dives in from the
// top-right corner, trailing smoke, and detonates in the middle of the screen.
//
// Self-contained on purpose, exactly like rain.js: it builds its own canvas on
// first use, installs its own tap listener, and deleting this file plus its
// <script> tag removes the feature completely. Nothing else in the site knows
// it exists.
//
// Everything soft (smoke, fire, flash) is drawn as pre-rendered radial-gradient
// sprites blitted with drawImage, not as a fresh createRadialGradient per
// particle per frame -- same trick rain.js uses for its symbols, and the reason
// a few hundred puffs stay cheap. Only the plane itself is a real path.
(function () {
    "use strict";

    var CRASH = {
        taps: 5,            // taps on blank space needed to arm it
        tapWindow: 1400,    // ms allowed between taps before the count resets
        huntMs: 1600,       // crosshair sweeping the screen, before the plane
        flightMs: 3400,     // the plane's whole run, entry to impact
        rollTurns: 2.4,     // barrel rolls between the lock and the ground
        lockAt: 0.42,       // how far into the run the crosshair locks on
        maxMs: 14000,       // hard stop, canvas is torn down by then

        // the line that comes up out of the smoke afterwards
        caption: ["the first plane I ever helped build",
                  "Technoxian 2022, from Domino's pizza boxes, in under five hours"],
        captionDelay: 900,  // ms after impact, once the fireball is past
        links: [
            { text: "PEC's write-up",
              href: "https://pec.ac.in/events/pec-secured-1st-position-in-sixth-edition-of-the-technoxians-world-robotics-championship" },
            { text: "a photo from the day",
              href: "https://pec.ac.in/sites/default/files/styles/event/public/headline/images/Robotics_Championship_PEC22-2_0.JPG?itok=Tl4psXP_" }
        ],
        shakeMs: 420,
        shakePx: 14,
        timeScale: 1,       // drop to ~0.15 to watch it frame by frame
        colour: "#96beff",  // overwritten from --accent when available
        debug: false
    };

    var canvas = null, ctx = null, dpr = 1, W = 0, H = 0;
    var running = false, lastFrame = 0;
    // clock is scaled ms since the trigger, so timeScale slows the whole
    // sequence -- dive, fireball and smoke -- by one number
    var clock = 0, impactClock = 0, hit = false, shot = false, noteUp = false;
    var smoke = [], fire = [], debris = [], rings = [], flash = 0;
    var path = null, plane = null;
    var sprites = {};

    // ---------------------------------------------------------------- sprites

    // One soft blob per colour, stroked once into an offscreen bitmap.
    function blob(stops, size) {
        var c = document.createElement("canvas");
        c.width = c.height = size;
        var g = c.getContext("2d");
        var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
        return c;
    }

    function buildSprites() {
        if (sprites.smoke) return;
        sprites.smoke = blob([
            [0.00, "rgba(214, 222, 234, 0.85)"],
            [0.45, "rgba(176, 186, 201, 0.38)"],
            [1.00, "rgba(150, 160, 176, 0)"]
        ], 96);
        sprites.soot = blob([
            [0.00, "rgba(78, 84, 96, 0.90)"],
            [0.45, "rgba(58, 64, 76, 0.40)"],
            [1.00, "rgba(40, 46, 56, 0)"]
        ], 96);
        sprites.fire = blob([
            [0.00, "rgba(255, 246, 214, 1)"],
            [0.30, "rgba(255, 186, 76, 0.85)"],
            [0.70, "rgba(238, 96, 32, 0.35)"],
            [1.00, "rgba(180, 40, 10, 0)"]
        ], 96);
        sprites.spark = blob([
            [0.00, "rgba(255, 252, 236, 1)"],
            [0.40, "rgba(255, 214, 140, 0.7)"],
            [1.00, "rgba(255, 170, 60, 0)"]
        ], 48);
        sprites.flash = blob([
            [0.00, "rgba(255, 255, 255, 1)"],
            [0.25, "rgba(255, 236, 190, 0.85)"],
            [0.60, "rgba(255, 170, 70, 0.30)"],
            [1.00, "rgba(255, 120, 40, 0)"]
        ], 256);
    }

    function puff(sprite, x, y, r, a) {
        if (a <= 0 || r <= 0) return;
        ctx.globalAlpha = a;
        ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    }

    // ------------------------------------------------------------------ setup

    function mount() {
        if (canvas) return;
        canvas = document.createElement("canvas");
        canvas.id = "crash";
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText =
            "position:fixed;top:0;left:0;width:100%;height:100%;" +
            "z-index:9999;pointer-events:none";
        document.body.appendChild(canvas);
        ctx = canvas.getContext("2d");
        resize();
        window.addEventListener("resize", resize);
    }

    function unmount() {
        window.removeEventListener("resize", resize);
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
        canvas = null; ctx = null;
        smoke = []; fire = []; debris = []; rings = [];
    }

    function resize() {
        if (!canvas) return;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ------------------------------------------------------------- trajectory

    // A cubic bezier in from the top-right corner: nearly flat at first, so
    // the plane reads as cruising past, then steepening into the dive.
    //
    // Every leg of it runs leftwards on purpose. The aircraft is a side view
    // rotated to its heading, so a heading that crossed over to the right
    // would draw it upside down, and the only fix is to mirror it, which pops
    // on the frame it happens. Keeping the whole approach on one side of the
    // screen avoids needing that at all.
    function makePath() {
        return {
            p0: { x: W + Math.max(W * 0.16, 130), y: H * 0.10 },
            p1: { x: W * 0.72, y: H * 0.11 },
            p2: { x: W * 0.56, y: H * 0.22 },
            p3: { x: W * 0.50, y: H * 0.50 }
        };
    }

    function at(p, t) {
        var u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        return {
            x: a * p.p0.x + b * p.p1.x + c * p.p2.x + d * p.p3.x,
            y: a * p.p0.y + b * p.p1.y + c * p.p2.y + d * p.p3.y
        };
    }

    function tangent(p, t) {
        var u = 1 - t, a = 3 * u * u, b = 6 * u * t, c = 3 * t * t;
        return {
            x: a * (p.p1.x - p.p0.x) + b * (p.p2.x - p.p1.x) + c * (p.p3.x - p.p2.x),
            y: a * (p.p1.y - p.p0.y) + b * (p.p2.y - p.p1.y) + c * (p.p3.y - p.p2.y)
        };
    }

    // ------------------------------------------------------------------ plane

    // An FT Cub: yellow, high wing on struts, black cowl, lightning bolt down
    // the flank, taildragger gear. Body axes are x along the fuselage (nose at
    // +x), y down, z out of the screen along the span, and the aircraft rolls
    // about its own x axis.
    //
    // Everything is drawn through one projection, screen_y = y*cos + z*sin, so
    // the roll is a real rotation rather than a squash: the wing goes from a
    // thin slab side-on to its full planform at knife edge, the fin does the
    // opposite, and the gear swings over the top when it comes round inverted.
    // Flat plates (wing, tailplane, fin) project to a degenerate quad when you
    // look along them, so their thickness comes from the stroke width instead:
    // ink underneath, yellow on top, both widened by how edge-on they are.
    var YELLOW = "#f2c316", YELLOW_DARK = "#c89407", INK = "#1a1713";

    function drawPlane(roll) {
        var cr = Math.cos(roll), sr = Math.sin(roll);
        var edge = Math.abs(sr);    // 1 when we are looking along the wing
        var face = Math.abs(cr);    // 1 when we are looking at the flank

        function trace(pts, closed) {
            ctx.beginPath();
            for (var i = 0; i < pts.length; i++) {
                var q = pts[i], y = q[1] * cr + (q[2] || 0) * sr;
                if (i) ctx.lineTo(q[0], y); else ctx.moveTo(q[0], y);
            }
            if (closed !== false) ctx.closePath();
        }

        // a plate: dark edge, yellow skin, thickness from the stroke
        function plate(pts, thick, fill) {
            ctx.strokeStyle = INK;
            ctx.lineWidth = thick + 1.8;
            trace(pts); ctx.stroke();
            ctx.strokeStyle = fill; ctx.fillStyle = fill;
            ctx.lineWidth = thick;
            ctx.stroke(); ctx.fill();
        }

        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Tailplane and wing, under the fuselage in paint order so the hull
        // sits across them when the roll turns their planform towards us.
        // Which face we are looking at falls out of the roll, and the skin
        // darkens for the underside: without that the wing is a yellow slab
        // with no information in it at the one moment it is largest.
        var skin = sr >= 0 ? YELLOW : YELLOW_DARK;
        plate([[-28, -3, 26], [-31, -4, 30], [-44, -5, 32], [-48, -5, 26],
               [-48, -5, -26], [-44, -5, -32], [-31, -4, -30], [-28, -3, -26]],
              0.8 + 1.6 * face, skin);
        plate([[18, -16, 50], [16, -16, 57], [10, -16, 60], [-2, -16, 60],
               [-7, -16, 57], [-8, -16, 50], [-8, -16, -50], [-7, -16, -57],
               [-2, -16, -60], [10, -16, -60], [16, -16, -57], [18, -16, -50]],
              1.0 + 2.2 * face, skin);

        // ribs and the aileron hinge, worth drawing only once the planform
        // has turned far enough to show them
        if (edge > 0.15) {
            ctx.globalAlpha = edge * 0.5;
            ctx.strokeStyle = INK;
            ctx.lineWidth = 1;
            [-52, -30, 30, 52].forEach(function (z) {
                trace([[18, -16, z], [-8, -16, z]], false); ctx.stroke();
            });
            trace([[-5, -16, -59], [-5, -16, 59]], false); ctx.stroke();
            trace([[-45, -5, -31], [-45, -5, 31]], false); ctx.stroke();
            ctx.globalAlpha = 1;
        }

        // fin and rudder, which is a plate in the other plane
        plate([[-28, -9], [-38, -25], [-45, -24], [-45, -7]],
              0.8 + 1.8 * edge, YELLOW);

        // fuselage. Same idea: the side profile flattens as it rolls, and the
        // stroke puts the width of the body back so it never becomes a line.
        var fat = 2 + 11 * edge;
        var hull = [[45, -4], [45, 4], [38, 7], [10, 7], [-24, 5], [-45, 2],
                    [-45, -7], [-26, -9], [-8, -12], [10, -14], [22, -12], [34, -10]];
        ctx.strokeStyle = INK; ctx.lineWidth = fat + 2.4;
        trace(hull); ctx.stroke();
        ctx.strokeStyle = YELLOW; ctx.fillStyle = YELLOW; ctx.lineWidth = fat;
        ctx.stroke(); ctx.fill();

        // black cowl over the nose
        ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = fat;
        trace([[45, -4], [45, 4], [38, 7], [34, 6], [33, -10], [34, -10]]);
        ctx.stroke(); ctx.fill();

        // glass and the bolt live on the flank, so they fade out edge-on
        ctx.globalAlpha = face;
        ctx.fillStyle = "#101820";
        ctx.strokeStyle = "#101820";
        ctx.lineWidth = 1;
        trace([[28, -8], [21, -11], [14, -12], [13, -7]]);
        ctx.fill(); ctx.stroke();
        trace([[10, -12], [-4, -10], [-5, -7], [10, -7]]);
        ctx.fill(); ctx.stroke();

        ctx.strokeStyle = INK;
        ctx.lineWidth = 1 + 2.4 * face;
        trace([[21, -1], [8, -1], [14, 2], [-4, 2], [-26, 4]], false);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // wing struts, one V per side
        ctx.strokeStyle = YELLOW_DARK;
        ctx.lineWidth = 1.1;
        [22, -22].forEach(function (z) {
            trace([[13, -15, z], [5, 7, 0]], false); ctx.stroke();
            trace([[2, -15, z], [5, 7, 0]], false); ctx.stroke();
        });

        // gear legs and wheels, which swing overhead when it rolls inverted
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        [11, -11].forEach(function (z) {
            trace([[13, 6, 0], [6, 19, z]], false); ctx.stroke();
            trace([[0, 6, 0], [6, 19, z]], false); ctx.stroke();
            ctx.fillStyle = "#17171a";
            ctx.beginPath();
            ctx.arc(6, 19 * cr + z * sr, 4.6, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.fillStyle = "#17171a";
        ctx.beginPath();
        ctx.arc(-44, 4 * cr, 2.1, 0, Math.PI * 2);
        ctx.fill();

        // the propeller disc is symmetric about the roll axis, so it never
        // changes: side-on it is just a blurred bar in front of the cowl
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#0d0d0f";
        ctx.beginPath();
        ctx.ellipse(46, 0, 2.6, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#0d0d0f";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(46, -17); ctx.lineTo(46, 17);
        ctx.stroke();
    }

    // ---------------------------------------------------------------- aim

    // The crosshair is up before the plane is. It sweeps the screen at random
    // while it has nothing to track, swings onto the aircraft when one turns
    // up, lags behind it for a moment, and then locks: that lock is the shot,
    // and it is what starts the smoke and the roll.
    //
    // It is a spring rather than a lerp, so it overshoots a target and settles
    // instead of sliding to a stop. Stiffening the spring is the whole of the
    // lock: 46 wanders, 240 is welded on.
    var aim = null;

    function startAim() {
        aim = { x: W * 0.5, y: H * 0.42, vx: 0, vy: 0,
                tx: 0, ty: 0, next: 0, lock: 0, pulse: 0, alpha: 0, gone: 0 };
        wander();
    }

    function wander() {
        aim.tx = W * (0.12 + Math.random() * 0.76);
        aim.ty = H * (0.14 + Math.random() * 0.70);
        aim.next = 240 + Math.random() * 340;
    }

    function stepAim(dt, target, locked) {
        if (!aim) return;
        aim.alpha = Math.min(1, aim.alpha + dt * 4);
        if (target) {
            aim.tx = target.x;
            aim.ty = target.y;
        } else {
            aim.next -= dt * 1000;
            if (aim.next <= 0) wander();
        }
        var k = locked ? 240 : 46, d = locked ? 24 : 9;
        aim.vx += ((aim.tx - aim.x) * k - aim.vx * d) * dt;
        aim.vy += ((aim.ty - aim.y) * k - aim.vy * d) * dt;
        aim.x += aim.vx * dt;
        aim.y += aim.vy * dt;
        if (locked && aim.lock === 0) aim.pulse = 1;
        aim.lock = Math.max(0, Math.min(1, aim.lock + (locked ? dt * 7 : -dt * 3)));
        aim.pulse = Math.max(0, aim.pulse - dt * 2.2);
        if (hit) aim.gone = Math.min(1, aim.gone + dt * 5);
    }

    function paintAim() {
        if (!aim) return;
        var a = aim.alpha * (1 - aim.gone);
        if (a <= 0.01) return;

        var L = aim.lock;
        var r = 46 - 15 * L;
        var jitter = (1 - L) * 1.5;
        var x = aim.x + (Math.random() - 0.5) * jitter;
        var y = aim.y + (Math.random() - 0.5) * jitter;

        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.lineCap = "butt";
        ctx.lineJoin = "miter";
        ctx.strokeStyle = L > 0.45 ? "#ff8a4c" : CRASH.colour;
        ctx.globalAlpha = a * (0.55 + 0.45 * L);

        // ring, in four arcs so the axes stay open
        ctx.lineWidth = 1.4 + L;
        for (var q = 0; q < 4; q++) {
            var mid = q * Math.PI / 2 + Math.PI / 4;
            ctx.beginPath();
            ctx.arc(x, y, r, mid - 0.5, mid + 0.5);
            ctx.stroke();
        }

        // ticks into the middle, and a dot once it has something
        ctx.beginPath();
        var inner = r * (0.42 + 0.2 * L), outer = r * 1.32;
        ctx.moveTo(x - outer, y); ctx.lineTo(x - inner, y);
        ctx.moveTo(x + inner, y); ctx.lineTo(x + outer, y);
        ctx.moveTo(x, y - outer); ctx.lineTo(x, y - inner);
        ctx.moveTo(x, y + inner); ctx.lineTo(x, y + outer);
        ctx.stroke();
        if (L > 0.2) {
            ctx.globalAlpha = a * L;
            ctx.fillStyle = "#ff8a4c";
            ctx.beginPath();
            ctx.arc(x, y, 2.1, 0, Math.PI * 2);
            ctx.fill();
        }

        // corner brackets, which close in as it settles on the target
        var b = r * (1.5 - 0.5 * L), arm = 8 + 3 * L;
        ctx.globalAlpha = a * (0.4 + 0.6 * L);
        ctx.lineWidth = 1.6 + L;
        ctx.beginPath();
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s2) {
            var bx = x + b * s2[0], by = y + b * s2[1];
            ctx.moveTo(bx, by - arm * s2[1]); ctx.lineTo(bx, by);
            ctx.lineTo(bx - arm * s2[0], by);
        });
        ctx.stroke();

        // the snap, once
        if (aim.pulse > 0) {
            ctx.globalAlpha = a * aim.pulse * 0.6;
            ctx.lineWidth = 2 * aim.pulse;
            ctx.beginPath();
            ctx.arc(x, y, r + (1 - aim.pulse) * 64, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }

    // -------------------------------------------------------------- particles

    function addSmoke(x, y, vx, vy, r, life, sprite) {
        smoke.push({ x: x, y: y, vx: vx, vy: vy, r: r, grow: r * 1.6,
                     age: 0, life: life, sprite: sprite || sprites.smoke });
    }

    function addFire(x, y, speed, life, size) {
        var a = Math.random() * Math.PI * 2;
        var s = speed * (0.35 + Math.random() * 0.65);
        fire.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
                    r: size, age: 0, life: life,
                    sprite: Math.random() < 0.25 ? sprites.spark : sprites.fire });
    }

    function addDebris(x, y) {
        var a = -Math.PI * (0.1 + Math.random() * 0.8);
        var s = 160 + Math.random() * 420;
        debris.push({
            x: x, y: y,
            vx: Math.cos(a) * s * (Math.random() < 0.5 ? -1 : 1),
            vy: Math.sin(a) * s,
            rot: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 14,
            size: 3 + Math.random() * 7, age: 0, life: 1.4 + Math.random() * 1.1
        });
    }

    function detonate(x, y) {
        var i;
        flash = 1;
        rings.push({ x: x, y: y, r: 8, life: 0.5, age: 0 });
        for (i = 0; i < 120; i++) addFire(x, y, 700, 0.5 + Math.random() * 0.7, 16 + Math.random() * 30);
        for (i = 0; i < 24; i++) addDebris(x, y);
        for (i = 0; i < 60; i++) {
            var a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 160;
            addSmoke(x + Math.cos(a) * 12, y + Math.sin(a) * 12,
                     Math.cos(a) * s, Math.sin(a) * s - 70,
                     18 + Math.random() * 34, 1.6 + Math.random() * 1.6,
                     Math.random() < 0.45 ? sprites.soot : sprites.smoke);
        }
    }

    // ------------------------------------------------------------------ note

    // The line that comes up after the dust settles is a real element, not
    // canvas text, so the links in it are links: focusable, right-clickable,
    // and readable by anything that reads the page. It is attached to <body>
    // for the same reason the lightbox is -- #wrapper has a backdrop-filter,
    // which makes it the containing block for anything fixed inside it.
    //
    // It stays until it is dismissed, by the close button or Escape. An
    // auto-hiding panel whose links disappear under the pointer is worse than
    // one more click, and while it is open the tap counter ignores the page,
    // so the egg cannot go off again behind it.
    var note = null, noteStyle = null;

    var NOTE_CSS =
        ".crash-note{position:fixed;left:50%;top:58%;transform:translate(-50%,12px);" +
        "z-index:10000;width:min(540px,92vw);box-sizing:border-box;" +
        "padding:18px 44px 16px 22px;border-radius:16px;text-align:center;" +
        "border:1px solid var(--main-border-color,rgba(255,255,255,0.35));" +
        "background:rgba(8,11,18,0.86);backdrop-filter:blur(8px);" +
        "color:var(--text-color,#f4f8ff);line-height:1.5;" +
        "font-family:\"Inter\",\"Segoe UI\",Roboto,Arial,sans-serif;" +
        "box-shadow:0 18px 50px rgba(0,0,0,0.55);opacity:0;" +
        "transition:opacity .45s ease,transform .45s ease}" +
        ".crash-note.is-open{opacity:1;transform:translate(-50%,0)}" +
        ".crash-note b{display:block;font-size:1.05rem;font-weight:600;margin-bottom:5px}" +
        ".crash-note span{display:block;font-size:.9rem;opacity:.82}" +
        ".crash-note nav{margin-top:12px;display:flex;gap:18px;" +
        "justify-content:center;flex-wrap:wrap}" +
        ".crash-note a{color:var(--accent,#96beff);font-size:.85rem;" +
        "text-decoration:none;border-bottom:1px solid transparent}" +
        ".crash-note a:hover,.crash-note a:focus{border-bottom-color:currentColor}" +
        ".crash-note button{position:absolute;top:8px;right:9px;width:28px;height:28px;" +
        "padding:0;border:0;border-radius:50%;background:transparent;color:inherit;" +
        "font:400 19px/1 inherit;opacity:.55;cursor:pointer}" +
        ".crash-note button:hover,.crash-note button:focus{opacity:1;" +
        "background:rgba(255,255,255,0.12)}";

    function showNote() {
        hideNote(true);
        if (!noteStyle) {
            noteStyle = document.createElement("style");
            noteStyle.textContent = NOTE_CSS;
            document.head.appendChild(noteStyle);
        }

        note = document.createElement("div");
        note.className = "crash-note";

        var head = document.createElement("b");
        head.textContent = CRASH.caption[0] || "";
        note.appendChild(head);
        if (CRASH.caption[1]) {
            var sub = document.createElement("span");
            sub.textContent = CRASH.caption[1];
            note.appendChild(sub);
        }
        if (CRASH.links && CRASH.links.length) {
            var nav = document.createElement("nav");
            CRASH.links.forEach(function (link) {
                var a = document.createElement("a");
                a.href = link.href;
                a.textContent = link.text;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                nav.appendChild(a);
            });
            note.appendChild(nav);
        }

        var close = document.createElement("button");
        close.type = "button";
        close.setAttribute("aria-label", "close");
        close.textContent = "\u00d7";
        close.addEventListener("click", function () { hideNote(); });
        note.appendChild(close);

        document.body.appendChild(note);
        requestAnimationFrame(function () {
            if (note) note.classList.add("is-open");
        });
        document.addEventListener("keydown", noteKey);
    }

    function noteKey(e) {
        if (e.key === "Escape" || e.key === "Esc") hideNote();
    }

    function hideNote(now) {
        if (!note) return;
        var old = note;
        note = null;
        document.removeEventListener("keydown", noteKey);
        if (now) {
            if (old.parentNode) old.parentNode.removeChild(old);
            return;
        }
        old.classList.remove("is-open");
        setTimeout(function () {
            if (old.parentNode) old.parentNode.removeChild(old);
        }, 500);
    }

    // ------------------------------------------------------------------- loop

    function frame(now) {
        if (!running) return;
        var dt = Math.min((now - lastFrame) / 1000, 0.05) * CRASH.timeScale;
        lastFrame = now;
        clock += dt * 1000;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        // screen shake, applied to the canvas contents only
        if (hit) {
            var k = 1 - Math.min((clock - impactClock) / CRASH.shakeMs, 1);
            if (k > 0) {
                ctx.translate((Math.random() - 0.5) * CRASH.shakePx * k,
                              (Math.random() - 0.5) * CRASH.shakePx * k);
            }
        }

        if (!hit) {
            // Before the plane: the crosshair alone, sweeping the screen.
            var flight = clock - CRASH.huntMs;
            if (flight < 0) {
                plane = null;
                stepAim(dt, null, false);
            } else {
            var t = Math.min(flight / CRASH.flightMs, 1);
            // mild acceleration, so the approach cruises and the dive doesn't
            var e = t * (0.55 + 0.45 * t);
            var pos = at(path, e);
            var tan = tangent(path, e);
            var heading = Math.atan2(tan.y, tan.x);
            var locked = e >= CRASH.lockAt;

            // the airframe only starts to tumble once it has been hit
            var r = Math.max(0, (e - CRASH.lockAt) / (1 - CRASH.lockAt));
            var wobble = Math.sin(e * 34) * 0.22 * r * r;

            // rollTurns is deliberately not a whole number, so the ground
            // arrives part way round rather than wings level
            var roll = Math.pow(r, 1.25) * Math.PI * 2 * CRASH.rollTurns;
            plane = { x: pos.x, y: pos.y, a: heading + wobble,
                      s: 0.9 + e * 0.55, roll: roll };

            // the crosshair chases the aircraft, and welds on at the lock
            stepAim(dt, pos, locked);

            if (locked) {
                // the hit itself: one burst, the first frame past the lock
                if (!shot) {
                    shot = true;
                    for (var h = 0; h < 16; h++) {
                        addFire(pos.x, pos.y, 220, 0.3 + Math.random() * 0.25,
                                10 + Math.random() * 16);
                    }
                }

                // smoke pours from the tail, more of it the closer it gets,
                // and the spawn point swings with the roll so it corkscrews
                var tailX = pos.x - Math.cos(plane.a) * 36 * plane.s;
                var tailY = pos.y - Math.sin(plane.a) * 36 * plane.s;
                var swirl = Math.sin(roll) * 9 * plane.s;
                tailX += -Math.sin(plane.a) * swirl;
                tailY += Math.cos(plane.a) * swirl;
                var n = 1 + Math.round(r * 3);
                for (var i = 0; i < n; i++) {
                    addSmoke(tailX + (Math.random() - 0.5) * 10,
                             tailY + (Math.random() - 0.5) * 10,
                             -Math.cos(plane.a) * 40 + (Math.random() - 0.5) * 50,
                             -Math.sin(plane.a) * 40 - 20 - Math.random() * 40,
                             7 + Math.random() * 10 + r * 12,
                             0.9 + Math.random() * 1.1,
                             r > 0.4 && Math.random() < 0.4 ? sprites.soot : sprites.smoke);
                }
                if (Math.random() < 0.5) {
                    addFire(tailX, tailY, 90, 0.22, 10 + Math.random() * 10);
                }
            }

            if (t >= 1) {
                hit = true;
                impactClock = clock;
                detonate(pos.x, pos.y);
                plane = null;
            }
            }
        } else {
            stepAim(dt, null, false);
        }

        step(dt);
        paint();

        if (hit && !noteUp && clock - impactClock > CRASH.captionDelay) {
            noteUp = true;
            if (CRASH.caption && CRASH.caption.length) showNote();
        }

        if (clock > CRASH.maxMs ||
            (hit && noteUp &&
             !smoke.length && !fire.length && !debris.length && !rings.length)) {
            running = false;
            unmount();
            return;
        }
        requestAnimationFrame(frame);
    }

    function step(dt) {
        var i, p;
        for (i = smoke.length - 1; i >= 0; i--) {
            p = smoke[i];
            p.age += dt;
            if (p.age >= p.life) { smoke.splice(i, 1); continue; }
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.vx *= 0.94; p.vy = p.vy * 0.94 - 22 * dt;   // drag, then it rises
            p.r += p.grow * dt;
        }
        for (i = fire.length - 1; i >= 0; i--) {
            p = fire[i];
            p.age += dt;
            if (p.age >= p.life) { fire.splice(i, 1); continue; }
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.vx *= 0.90; p.vy = p.vy * 0.90 + 160 * dt;
        }
        for (i = debris.length - 1; i >= 0; i--) {
            p = debris[i];
            p.age += dt;
            if (p.age >= p.life) { debris.splice(i, 1); continue; }
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.vy += 900 * dt; p.vx *= 0.995;
            p.rot += p.spin * dt;
            if (Math.random() < 0.35) {
                addSmoke(p.x, p.y, 0, -10, 3 + Math.random() * 4, 0.5, sprites.soot);
            }
        }
        for (i = rings.length - 1; i >= 0; i--) {
            p = rings[i];
            p.age += dt;
            if (p.age >= p.life) { rings.splice(i, 1); continue; }
        }
        flash = Math.max(0, flash - dt * 8);
    }

    function paint() {
        var i, p, k;

        // smoke sits under everything
        ctx.globalCompositeOperation = "source-over";
        for (i = 0; i < smoke.length; i++) {
            p = smoke[i];
            k = p.age / p.life;
            puff(p.sprite, p.x, p.y, p.r, (1 - k) * (k < 0.12 ? k / 0.12 : 1) * 0.42);
        }

        // debris
        ctx.globalAlpha = 1;
        for (i = 0; i < debris.length; i++) {
            p = debris[i];
            k = 1 - p.age / p.life;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = Math.min(1, k * 1.6);
            ctx.fillStyle = "rgba(38, 46, 62, 0.95)";
            ctx.strokeStyle = CRASH.colour;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-p.size, -p.size * 0.5);
            ctx.lineTo(p.size, -p.size * 0.7);
            ctx.lineTo(p.size * 0.6, p.size * 0.6);
            ctx.lineTo(-p.size * 0.8, p.size * 0.4);
            ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.restore();
        }

        // the plane, while there still is one
        if (plane) {
            ctx.save();
            ctx.translate(plane.x, plane.y);
            ctx.rotate(plane.a);
            ctx.scale(plane.s, plane.s);
            ctx.globalAlpha = 1;
            drawPlane(plane.roll);
            ctx.restore();
        }

        paintAim();

        // fire, flash and shockwave are additive
        ctx.globalCompositeOperation = "lighter";
        for (i = 0; i < fire.length; i++) {
            p = fire[i];
            k = p.age / p.life;
            puff(p.sprite, p.x, p.y, p.r * (1 - k * 0.55), (1 - k) * 0.9);
        }
        for (i = 0; i < rings.length; i++) {
            p = rings[i];
            if (p.age < 0) continue;
            k = p.age / p.life;
            ctx.globalAlpha = (1 - k) * (1 - k) * 0.38;
            ctx.strokeStyle = "rgba(255, 226, 180, 1)";
            ctx.lineWidth = Math.max(0.5, 5 * (1 - k));
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r + Math.sqrt(k) * Math.max(W, H) * 0.3, 0, Math.PI * 2);
            ctx.stroke();
        }
        if (flash > 0 && hit) {
            puff(sprites.flash, path.p3.x, path.p3.y, 110 + (1 - flash) * 300, flash * 0.7);
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
    }

    // ------------------------------------------------------------------ entry

    function fire_() {
        if (running) return;
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        var accent = getComputedStyle(document.body)
            .getPropertyValue("--accent").trim();
        if (accent) CRASH.colour = accent;
        mount();
        buildSprites();
        path = makePath();
        smoke = []; fire = []; debris = []; rings = [];
        flash = 0; plane = null;
        clock = 0; impactClock = 0; hit = false; shot = false; noteUp = false;
        hideNote(true);
        startAim();
        running = true;
        lastFrame = performance.now();
        requestAnimationFrame(frame);
    }

    // ---------------------------------------------------------------- trigger

    // "Blank space" means the same thing main.js already means by it: inside
    // the page body but outside the card, and not on anything clickable. The
    // listener is on capture so it still counts the tap that main.js uses to
    // close an open section.
    function isBlank(el) {
        if (!el || el.nodeType !== 1) return true;
        // an open gallery or note owns the screen, taps there are not blank
        if (document.body.classList.contains("lightbox-open")) return false;
        if (note) return false;
        if (el.closest("a, button, input, textarea, select, label, .model, .video, #crash")) return false;
        var wrapper = document.getElementById("wrapper");
        if (wrapper && wrapper.contains(el) && wrapper.style.display !== "none") return false;
        return true;
    }

    var taps = 0, lastTap = 0;
    document.addEventListener("click", function (e) {
        if (!isBlank(e.target)) { taps = 0; return; }
        var now = Date.now();
        taps = (now - lastTap > CRASH.tapWindow) ? 1 : taps + 1;
        lastTap = now;
        if (CRASH.debug) console.log("crash taps", taps);
        document.dispatchEvent(new CustomEvent("crash:tap", { detail: { taps: taps, need: CRASH.taps } }));
        if (taps >= CRASH.taps) { taps = 0; fire_(); }
    }, true);

    // Clicking the same spot five times fast makes the browser do what a
    // double and triple click normally mean, and select the paragraph under
    // the cursor. Nobody is reading during a tap burst, so from the second
    // tap on, blank space stops starting a selection and drops any the first
    // taps already made. A single click still behaves normally, so text
    // anywhere on the page can be selected as before.
    function bursting() {
        return taps > 0 && Date.now() - lastTap < CRASH.tapWindow;
    }

    document.addEventListener("mousedown", function (e) {
        if (!bursting() || !isBlank(e.target)) return;
        e.preventDefault();
        var sel = window.getSelection && window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
    }, true);

    window.PlaneCrash = { fire: fire_, config: CRASH };
})();
