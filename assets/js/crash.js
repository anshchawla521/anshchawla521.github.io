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
        diveMs: 2900,       // top-right corner to impact
        rollTurns: 2.4,     // barrel rolls between rollFrom and the ground
        rollFrom: 0.2,      // how far into the dive the roll starts
        maxMs: 12000,       // hard stop, canvas is torn down by then

        // the line that comes up out of the smoke afterwards
        caption: ["the first plane I ever helped build",
                  "Technoxian 2022, from Domino's pizza boxes, in under five hours"],
        captionDelay: 800,  // ms after impact, once the fireball is past
        captionHold: 5600,  // to the start of the fade out
        captionFade: 620,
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
    var clock = 0, impactClock = 0, hit = false;
    var smoke = [], fire = [], debris = [], rings = [], flash = 0;
    var path = null, plane = null;
    var sprites = {};
    var textColour = "#f4f8ff";
    var FONT = '"Inter", "Segoe UI", Roboto, Arial, sans-serif';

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

    // A quadratic bezier from off the top-right corner to the middle of the
    // screen. The control point sits low and right of the start, so the dive
    // comes in shallow, steepens, and arrives nose-down rather than on a
    // straight diagonal line.
    function makePath() {
        var tx = W * 0.5, ty = H * 0.5;
        var sx = W + Math.max(W * 0.18, 140), sy = -Math.max(H * 0.22, 120);
        return {
            p0: { x: sx, y: sy },
            p1: { x: sx - (sx - tx) * 0.52, y: sy + (ty - sy) * 0.88 },
            p2: { x: tx, y: ty }
        };
    }

    function at(p, t) {
        var u = 1 - t;
        return {
            x: u * u * p.p0.x + 2 * u * t * p.p1.x + t * t * p.p2.x,
            y: u * u * p.p0.y + 2 * u * t * p.p1.y + t * t * p.p2.y
        };
    }

    function tangent(p, t) {
        var u = 1 - t;
        return {
            x: 2 * u * (p.p1.x - p.p0.x) + 2 * t * (p.p2.x - p.p1.x),
            y: 2 * u * (p.p1.y - p.p0.y) + 2 * t * (p.p2.y - p.p1.y)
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

    // ---------------------------------------------------------------- caption

    function rowFont(head, size) {
        return (head ? "600 " : "") + (head ? size * 1.08 : size * 0.86) +
               "px " + FONT;
    }

    // Wrapped against the real viewport, because the second line is long and
    // a phone is not a laptop.
    function layout(size) {
        var rows = [], limit = W * 0.86, i, j;
        for (i = 0; i < CRASH.caption.length; i++) {
            // measure in the face the row is actually drawn in, or the first
            // line wraps eight percent too late and the second too early
            ctx.font = rowFont(i === 0, size);
            var words = String(CRASH.caption[i]).split(" "), line = "";
            for (j = 0; j < words.length; j++) {
                var next = line ? line + " " + words[j] : words[j];
                if (line && ctx.measureText(next).width > limit) {
                    rows.push({ text: line, lead: i });
                    line = words[j];
                } else {
                    line = next;
                }
            }
            if (line) rows.push({ text: line, lead: i });
        }
        return rows;
    }

    function paintCaption(t) {
        if (!CRASH.caption || !CRASH.caption.length || t < CRASH.captionDelay) return;
        var u = t - CRASH.captionDelay, a;
        if (u < CRASH.captionFade) a = u / CRASH.captionFade;
        else if (u < CRASH.captionHold) a = 1;
        else a = 1 - (u - CRASH.captionHold) / CRASH.captionFade;
        if (a <= 0) return;

        var size = Math.max(13, Math.min(21, W * 0.021));
        var rows = layout(size);
        var top = path.p2.y + Math.max(64, H * 0.11) + 7 * (1 - a);
        var y = top;
        var i, wide = 0, tall = 0;

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        // A scrim, because the egg can go off over anything: the dark header,
        // or a project photo with a bright sky in it.
        for (i = 0; i < rows.length; i++) {
            var lead = rows[i].lead === 0;
            ctx.font = rowFont(lead, size);
            wide = Math.max(wide, ctx.measureText(rows[i].text).width);
            tall += size * (lead ? 1.75 : 1.45);
        }
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = "rgba(8, 11, 18, 1)";
        ctx.beginPath();
        var bw = wide + size * 2.4, bh = tall + size * 0.9;
        if (ctx.roundRect) {
            ctx.roundRect(W / 2 - bw / 2, top - size * 1.1, bw, bh, size * 0.7);
        } else {
            ctx.rect(W / 2 - bw / 2, top - size * 1.1, bw, bh);
        }
        ctx.fill();

        ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
        ctx.shadowBlur = 10;
        for (i = 0; i < rows.length; i++) {
            var head = rows[i].lead === 0;
            ctx.font = rowFont(head, size);
            ctx.fillStyle = head ? textColour : CRASH.colour;
            ctx.globalAlpha = a * (head ? 1 : 0.85);
            ctx.fillText(rows[i].text, W / 2, y);
            y += size * (head ? 1.75 : 1.45);
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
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
            // dive: eased so it accelerates into the ground
            var t = Math.min(clock / CRASH.diveMs, 1);
            var e = t * t * (3 - 2 * t) * 0.35 + t * t * 0.65;
            var pos = at(path, e);
            var tan = tangent(path, e);
            var heading = Math.atan2(tan.y, tan.x);
            // the airframe starts to tumble as it loses it
            var wobble = Math.sin(e * 34) * 0.22 * e * e;

            // It goes into the roll once it is committed to the dive and never
            // comes out of it: rollTurns is deliberately not a whole number, so
            // the ground arrives part way round rather than wings level.
            var r = Math.max(0, (e - CRASH.rollFrom) / (1 - CRASH.rollFrom));
            var roll = Math.pow(r, 1.25) * Math.PI * 2 * CRASH.rollTurns;
            plane = { x: pos.x, y: pos.y, a: heading + wobble,
                      s: 0.9 + e * 0.55, roll: roll };

            // smoke pours from the tail, more of it the closer it gets, and
            // the spawn point swings with the roll so the trail corkscrews
            var tailX = pos.x - Math.cos(plane.a) * 36 * plane.s;
            var tailY = pos.y - Math.sin(plane.a) * 36 * plane.s;
            var swirl = Math.sin(roll) * 9 * plane.s;
            tailX += -Math.sin(plane.a) * swirl;
            tailY += Math.cos(plane.a) * swirl;
            var n = 1 + Math.round(e * 3);
            for (var i = 0; i < n; i++) {
                addSmoke(tailX + (Math.random() - 0.5) * 10,
                         tailY + (Math.random() - 0.5) * 10,
                         -Math.cos(plane.a) * 40 + (Math.random() - 0.5) * 50,
                         -Math.sin(plane.a) * 40 - 20 - Math.random() * 40,
                         7 + Math.random() * 10 + e * 12,
                         0.9 + Math.random() * 1.1,
                         e > 0.55 && Math.random() < 0.4 ? sprites.soot : sprites.smoke);
            }
            if (e > 0.4 && Math.random() < 0.5) {
                addFire(tailX, tailY, 90, 0.22, 10 + Math.random() * 10);
            }

            if (t >= 1) {
                hit = true;
                impactClock = clock;
                detonate(pos.x, pos.y);
                plane = null;
            }
        }

        step(dt);
        paint();

        var since = clock - impactClock;
        var captionOver = !CRASH.caption || !CRASH.caption.length ||
            since > CRASH.captionDelay + CRASH.captionHold + CRASH.captionFade;
        if (hit) paintCaption(since);

        if (clock > CRASH.maxMs ||
            (hit && captionOver &&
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
            puff(sprites.flash, path.p2.x, path.p2.y, 110 + (1 - flash) * 300, flash * 0.7);
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
    }

    // ------------------------------------------------------------------ entry

    function fire_() {
        if (running) return;
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        var css = getComputedStyle(document.body);
        var accent = css.getPropertyValue("--accent").trim();
        if (accent) CRASH.colour = accent;
        var text = css.getPropertyValue("--text-color").trim();
        if (text) textColour = text;
        mount();
        buildSprites();
        path = makePath();
        smoke = []; fire = []; debris = []; rings = [];
        flash = 0; plane = null;
        clock = 0; impactClock = 0; hit = false;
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
        // an open gallery owns the whole screen, taps in it are not blank space
        if (document.body.classList.contains("lightbox-open")) return false;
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

    window.PlaneCrash = { fire: fire_, config: CRASH };
})();
