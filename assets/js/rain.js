// Falling schematic components behind the page.
//
// Every symbol is stroked into a small offscreen bitmap once at startup,
// glow included, so each frame is a single drawImage per component: no path
// building, no per-frame shadowBlur, and nothing fetched over the network.
// The loop stops while the tab is hidden and never starts at all for anyone
// whose system asks for reduced motion.
(function () {
    "use strict";

    var RAIN = {
        density: 88,          // components at a desktop-sized window
        speed: 0.27,
        size: 1.47,
        opacity: 0.45,
        drift: 0.50,
        colour: "#3ddc84",    // PCB green
        rotate: true,
        glow: true,
        // Density is per screen, not per device. Without this a phone gets the
        // same 88 symbols in a fifth of the area and looks like soup.
        scaleWithViewport: true
    };

    var canvas = document.getElementById("rain");
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");

    // Coordinates are in each symbol's own box; the sprite scales from there.
    var SYMBOLS = [
        { name: "resistor", w: 100, h: 24, draw: function (g) {
            g.beginPath();
            g.moveTo(0, 12); g.lineTo(24, 12);
            g.lineTo(28, 4); g.lineTo(34, 20); g.lineTo(40, 4); g.lineTo(46, 20);
            g.lineTo(52, 4); g.lineTo(58, 20); g.lineTo(64, 4); g.lineTo(70, 12);
            g.lineTo(100, 12);
            g.stroke();
        } },
        { name: "potentiometer", w: 100, h: 42, draw: function (g) {
            g.beginPath();
            g.moveTo(0, 28); g.lineTo(24, 28);
            g.lineTo(28, 20); g.lineTo(34, 36); g.lineTo(40, 20); g.lineTo(46, 36);
            g.lineTo(52, 20); g.lineTo(58, 36); g.lineTo(64, 20); g.lineTo(70, 28);
            g.lineTo(100, 28);
            g.stroke();
            g.beginPath(); g.moveTo(50, 0); g.lineTo(50, 13); g.stroke();
            g.beginPath(); g.moveTo(45, 9); g.lineTo(55, 9); g.lineTo(50, 18); g.closePath(); g.fill();
        } },
        { name: "capacitor", w: 62, h: 40, draw: function (g) {
            g.beginPath(); g.moveTo(0, 20); g.lineTo(26, 20); g.stroke();
            g.beginPath(); g.moveTo(26, 5); g.lineTo(26, 35); g.stroke();
            g.beginPath(); g.moveTo(36, 5); g.lineTo(36, 35); g.stroke();
            g.beginPath(); g.moveTo(36, 20); g.lineTo(62, 20); g.stroke();
        } },
        { name: "electrolytic", w: 66, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 24); g.lineTo(24, 24); g.stroke();
            g.beginPath(); g.moveTo(24, 9); g.lineTo(24, 39); g.stroke();
            // the curved plate cups towards the straight one
            g.beginPath(); g.moveTo(44, 9); g.quadraticCurveTo(34, 24, 44, 39); g.stroke();
            g.beginPath(); g.moveTo(44, 24); g.lineTo(66, 24); g.stroke();
            g.beginPath(); g.moveTo(8, 6); g.lineTo(18, 6); g.moveTo(13, 1); g.lineTo(13, 11); g.stroke();
        } },
        { name: "inductor", w: 100, h: 26, draw: function (g) {
            g.beginPath(); g.moveTo(0, 20); g.lineTo(24, 20); g.stroke();
            for (var i = 0; i < 4; i++) {
                g.beginPath(); g.arc(31 + i * 14, 20, 7, Math.PI, 0); g.stroke();
            }
            g.beginPath(); g.moveTo(80, 20); g.lineTo(100, 20); g.stroke();
        } },
        { name: "transformer", w: 72, h: 48, draw: function (g) {
            var i;
            g.beginPath(); g.moveTo(2, 6); g.lineTo(24, 6); g.stroke();
            g.beginPath(); g.moveTo(2, 42); g.lineTo(24, 42); g.stroke();
            for (i = 0; i < 3; i++) {
                g.beginPath(); g.arc(24, 12 + i * 12, 6, Math.PI / 2, Math.PI * 1.5); g.stroke();
            }
            g.beginPath(); g.moveTo(32, 3); g.lineTo(32, 45); g.stroke();
            g.beginPath(); g.moveTo(37, 3); g.lineTo(37, 45); g.stroke();
            for (i = 0; i < 3; i++) {
                g.beginPath(); g.arc(45, 12 + i * 12, 6, -Math.PI / 2, Math.PI / 2); g.stroke();
            }
            g.beginPath(); g.moveTo(45, 6); g.lineTo(70, 6); g.stroke();
            g.beginPath(); g.moveTo(45, 42); g.lineTo(70, 42); g.stroke();
        } },
        { name: "diode", w: 62, h: 30, draw: function (g) {
            g.beginPath(); g.moveTo(0, 15); g.lineTo(24, 15); g.stroke();
            g.beginPath(); g.moveTo(24, 4); g.lineTo(24, 26); g.lineTo(42, 15); g.closePath(); g.stroke();
            g.beginPath(); g.moveTo(42, 4); g.lineTo(42, 26); g.stroke();
            g.beginPath(); g.moveTo(42, 15); g.lineTo(62, 15); g.stroke();
        } },
        { name: "LED", w: 66, h: 46, draw: function (g) {
            g.beginPath(); g.moveTo(0, 31); g.lineTo(24, 31); g.stroke();
            g.beginPath(); g.moveTo(24, 20); g.lineTo(24, 42); g.lineTo(42, 31); g.closePath(); g.stroke();
            g.beginPath(); g.moveTo(42, 20); g.lineTo(42, 42); g.stroke();
            g.beginPath(); g.moveTo(42, 31); g.lineTo(66, 31); g.stroke();
            g.beginPath(); g.moveTo(26, 17); g.lineTo(36, 7); g.stroke();
            g.beginPath(); g.moveTo(37, 6); g.lineTo(30, 8); g.lineTo(35, 13); g.closePath(); g.fill();
            g.beginPath(); g.moveTo(35, 19); g.lineTo(45, 9); g.stroke();
            g.beginPath(); g.moveTo(46, 8); g.lineTo(39, 10); g.lineTo(44, 15); g.closePath(); g.fill();
        } },
        { name: "bjt", w: 62, h: 58, draw: function (g) {
            g.beginPath(); g.arc(30, 29, 20, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(22, 17); g.lineTo(22, 41); g.stroke();
            g.beginPath(); g.moveTo(0, 29); g.lineTo(22, 29); g.stroke();
            g.beginPath(); g.moveTo(22, 23); g.lineTo(42, 11); g.lineTo(42, 1); g.stroke();
            g.beginPath(); g.moveTo(22, 35); g.lineTo(42, 47); g.lineTo(42, 57); g.stroke();
            g.beginPath(); g.moveTo(36, 39); g.lineTo(42, 47); g.lineTo(33, 46); g.closePath(); g.fill();
        } },
        { name: "mosfet", w: 58, h: 58, draw: function (g) {
            g.beginPath(); g.moveTo(0, 29); g.lineTo(16, 29); g.stroke();
            g.beginPath(); g.moveTo(16, 11); g.lineTo(16, 47); g.stroke();
            g.beginPath(); g.moveTo(26, 11); g.lineTo(26, 21); g.stroke();
            g.beginPath(); g.moveTo(26, 24); g.lineTo(26, 34); g.stroke();
            g.beginPath(); g.moveTo(26, 37); g.lineTo(26, 47); g.stroke();
            g.beginPath(); g.moveTo(26, 16); g.lineTo(44, 16); g.lineTo(44, 1); g.stroke();
            g.beginPath(); g.moveTo(26, 42); g.lineTo(44, 42); g.lineTo(44, 57); g.stroke();
            g.beginPath(); g.moveTo(26, 29); g.lineTo(44, 29); g.lineTo(44, 42); g.stroke();
            g.beginPath(); g.moveTo(33, 25); g.lineTo(33, 33); g.lineTo(40, 29); g.closePath(); g.fill();
        } },
        { name: "op-amp", w: 62, h: 50, draw: function (g) {
            g.beginPath(); g.moveTo(12, 3); g.lineTo(12, 47); g.lineTo(52, 25); g.closePath(); g.stroke();
            g.beginPath(); g.moveTo(0, 14); g.lineTo(12, 14); g.moveTo(0, 36); g.lineTo(12, 36); g.stroke();
            g.beginPath(); g.moveTo(52, 25); g.lineTo(62, 25); g.stroke();
            g.beginPath(); g.moveTo(17, 14); g.lineTo(25, 14); g.stroke();
            g.beginPath(); g.moveTo(17, 36); g.lineTo(25, 36); g.moveTo(21, 32); g.lineTo(21, 40); g.stroke();
        } },
        { name: "buffer", w: 66, h: 40, draw: function (g) {
            g.beginPath(); g.moveTo(0, 20); g.lineTo(16, 20); g.stroke();
            g.beginPath(); g.moveTo(16, 2); g.lineTo(16, 38); g.lineTo(50, 20); g.closePath(); g.stroke();
            g.beginPath(); g.moveTo(50, 20); g.lineTo(66, 20); g.stroke();
        } },
        { name: "NOT", w: 72, h: 40, draw: function (g) {
            g.beginPath(); g.moveTo(0, 20); g.lineTo(16, 20); g.stroke();
            g.beginPath(); g.moveTo(16, 2); g.lineTo(16, 38); g.lineTo(48, 20); g.closePath(); g.stroke();
            g.beginPath(); g.arc(51.5, 20, 3.5, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(55, 20); g.lineTo(72, 20); g.stroke();
        } },
        { name: "AND", w: 72, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(18, 12); g.moveTo(0, 30); g.lineTo(18, 30); g.stroke();
            g.beginPath();
            g.moveTo(18, 3); g.lineTo(38, 3);
            g.arc(38, 21, 18, -Math.PI / 2, Math.PI / 2);
            g.lineTo(18, 39); g.closePath(); g.stroke();
            g.beginPath(); g.moveTo(56, 21); g.lineTo(72, 21); g.stroke();
        } },
        { name: "NAND", w: 78, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(18, 12); g.moveTo(0, 30); g.lineTo(18, 30); g.stroke();
            g.beginPath();
            g.moveTo(18, 3); g.lineTo(38, 3);
            g.arc(38, 21, 18, -Math.PI / 2, Math.PI / 2);
            g.lineTo(18, 39); g.closePath(); g.stroke();
            g.beginPath(); g.arc(59.5, 21, 3.5, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(63, 21); g.lineTo(78, 21); g.stroke();
        } },
        { name: "OR", w: 74, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(21, 12); g.moveTo(0, 30); g.lineTo(21, 30); g.stroke();
            g.beginPath();
            g.moveTo(16, 3);
            g.quadraticCurveTo(44, 3, 58, 21);
            g.quadraticCurveTo(44, 39, 16, 39);
            g.quadraticCurveTo(26, 21, 16, 3);
            g.stroke();
            g.beginPath(); g.moveTo(58, 21); g.lineTo(74, 21); g.stroke();
        } },
        { name: "NOR", w: 80, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(21, 12); g.moveTo(0, 30); g.lineTo(21, 30); g.stroke();
            g.beginPath();
            g.moveTo(16, 3);
            g.quadraticCurveTo(44, 3, 58, 21);
            g.quadraticCurveTo(44, 39, 16, 39);
            g.quadraticCurveTo(26, 21, 16, 3);
            g.stroke();
            g.beginPath(); g.arc(61.5, 21, 3.5, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(65, 21); g.lineTo(80, 21); g.stroke();
        } },
        { name: "XOR", w: 78, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(24, 12); g.moveTo(0, 30); g.lineTo(24, 30); g.stroke();
            g.beginPath(); g.moveTo(12, 3); g.quadraticCurveTo(22, 21, 12, 39); g.stroke();
            g.beginPath();
            g.moveTo(20, 3);
            g.quadraticCurveTo(48, 3, 62, 21);
            g.quadraticCurveTo(48, 39, 20, 39);
            g.quadraticCurveTo(30, 21, 20, 3);
            g.stroke();
            g.beginPath(); g.moveTo(62, 21); g.lineTo(78, 21); g.stroke();
        } },
        { name: "XNOR", w: 84, h: 42, draw: function (g) {
            g.beginPath(); g.moveTo(0, 12); g.lineTo(24, 12); g.moveTo(0, 30); g.lineTo(24, 30); g.stroke();
            g.beginPath(); g.moveTo(12, 3); g.quadraticCurveTo(22, 21, 12, 39); g.stroke();
            g.beginPath();
            g.moveTo(20, 3);
            g.quadraticCurveTo(48, 3, 62, 21);
            g.quadraticCurveTo(48, 39, 20, 39);
            g.quadraticCurveTo(30, 21, 20, 3);
            g.stroke();
            g.beginPath(); g.arc(65.5, 21, 3.5, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(69, 21); g.lineTo(84, 21); g.stroke();
        } },
        { name: "switch", w: 66, h: 32, draw: function (g) {
            g.beginPath(); g.moveTo(0, 24); g.lineTo(16, 24); g.stroke();
            g.beginPath(); g.arc(16, 24, 2.6, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(16, 24); g.lineTo(47, 7); g.stroke();
            g.beginPath(); g.arc(50, 24, 2.6, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(50, 24); g.lineTo(66, 24); g.stroke();
        } },
        { name: "relay", w: 72, h: 56, draw: function (g) {
            g.beginPath(); g.rect(14, 2, 32, 18); g.stroke();
            g.beginPath(); g.moveTo(0, 6); g.lineTo(14, 6); g.moveTo(0, 16); g.lineTo(14, 16); g.stroke();
            g.save();
            g.setLineDash([3, 3]);
            g.beginPath(); g.moveTo(30, 20); g.lineTo(30, 33); g.stroke();
            g.restore();
            g.beginPath(); g.moveTo(0, 44); g.lineTo(16, 44); g.stroke();
            g.beginPath(); g.arc(16, 44, 2.6, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(16, 44); g.lineTo(44, 30); g.stroke();
            g.beginPath(); g.arc(48, 44, 2.6, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(48, 44); g.lineTo(72, 44); g.stroke();
        } },
        { name: "fuse", w: 72, h: 26, draw: function (g) {
            g.beginPath(); g.moveTo(0, 13); g.lineTo(14, 13); g.stroke();
            g.beginPath(); g.rect(14, 4, 44, 18); g.stroke();
            g.beginPath(); g.moveTo(14, 13); g.lineTo(58, 13); g.stroke();
            g.beginPath(); g.moveTo(58, 13); g.lineTo(72, 13); g.stroke();
        } },
        { name: "motor", w: 56, h: 48, draw: function (g) {
            g.beginPath(); g.arc(28, 24, 19, 0, Math.PI * 2); g.stroke();
            g.beginPath(); g.moveTo(0, 24); g.lineTo(9, 24); g.stroke();
            g.beginPath(); g.moveTo(47, 24); g.lineTo(56, 24); g.stroke();
            g.beginPath();
            g.moveTo(19, 33); g.lineTo(19, 15); g.lineTo(28, 26); g.lineTo(37, 15); g.lineTo(37, 33);
            g.stroke();
        } },
        { name: "battery", w: 62, h: 30, draw: function (g) {
            g.beginPath(); g.moveTo(0, 15); g.lineTo(20, 15); g.stroke();
            g.beginPath(); g.moveTo(20, 2); g.lineTo(20, 28); g.stroke();
            g.beginPath(); g.moveTo(27, 8); g.lineTo(27, 22); g.stroke();
            g.beginPath(); g.moveTo(34, 2); g.lineTo(34, 28); g.stroke();
            g.beginPath(); g.moveTo(41, 8); g.lineTo(41, 22); g.stroke();
            g.beginPath(); g.moveTo(41, 15); g.lineTo(62, 15); g.stroke();
        } },
        { name: "ground", w: 40, h: 28, draw: function (g) {
            g.beginPath(); g.moveTo(20, 0); g.lineTo(20, 10); g.stroke();
            g.beginPath(); g.moveTo(4, 10); g.lineTo(36, 10); g.stroke();
            g.beginPath(); g.moveTo(10, 18); g.lineTo(30, 18); g.stroke();
            g.beginPath(); g.moveTo(16, 26); g.lineTo(24, 26); g.stroke();
        } },
        { name: "IC", w: 58, h: 46, draw: function (g) {
            g.beginPath(); g.rect(13, 5, 32, 36); g.stroke();
            g.beginPath(); g.arc(29, 5, 5, 0, Math.PI); g.stroke();
            for (var i = 0; i < 3; i++) {
                var y = 13 + i * 11;
                g.beginPath(); g.moveTo(13, y); g.lineTo(2, y); g.stroke();
                g.beginPath(); g.moveTo(45, y); g.lineTo(56, y); g.stroke();
            }
        } }
    ];

    var REFERENCE_AREA = 1366 * 768;
    var dpr = 1, W = 0, H = 0;
    var sprites = [], parts = [], raf = 0, last = 0;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    function buildSprites() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        var pad = RAIN.glow ? 9 : 4;
        var sc = dpr * 1.5;
        sprites = SYMBOLS.map(function (sym) {
            var c = document.createElement("canvas");
            c.width = Math.ceil((sym.w + pad * 2) * sc);
            c.height = Math.ceil((sym.h + pad * 2) * sc);
            var g = c.getContext("2d");
            g.scale(sc, sc);
            g.translate(pad, pad);
            g.strokeStyle = RAIN.colour;
            g.fillStyle = RAIN.colour;
            g.lineWidth = 2.1;
            g.lineCap = "round";
            g.lineJoin = "round";
            if (RAIN.glow) { g.shadowColor = RAIN.colour; g.shadowBlur = 7; }
            sym.draw(g);
            c._w = sym.w + pad * 2;   // on-screen box at scale 1
            c._h = sym.h + pad * 2;
            return c;
        });
    }

    function wanted() {
        if (!RAIN.scaleWithViewport) return RAIN.density;
        var f = (W * H) / REFERENCE_AREA;
        if (f > 1.15) f = 1.15;
        if (f < 0.3) f = 0.3;
        return Math.max(6, Math.round(RAIN.density * f));
    }

    function spawn(p, seeded) {
        var i = (Math.random() * sprites.length) | 0;
        p.s = i;
        p.scale = (0.34 + Math.random() * 0.4) * RAIN.size;
        p.x = Math.random() * W;
        p.y = seeded ? Math.random() * H : -sprites[i]._h * p.scale - 20;
        p.vy = (16 + Math.random() * 30) * RAIN.speed;
        p.rot = Math.random() * Math.PI * 2;
        p.vr = (Math.random() - 0.5) * 0.22;
        p.phase = Math.random() * Math.PI * 2;
        p.amp = (6 + Math.random() * 16) * RAIN.drift;
        p.a = 0.45 + Math.random() * 0.55;
        return p;
    }

    function stock() {
        var want = wanted();
        while (parts.length > want) parts.pop();
        while (parts.length < want) parts.push(spawn({}, true));
    }

    function resize() {
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.floor(W * dpr);
        canvas.height = Math.floor(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        stock();
    }

    function draw(t) {
        ctx.clearRect(0, 0, W, H);
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i], sp = sprites[p.s];
            var w = sp._w * p.scale, h = sp._h * p.scale;
            ctx.save();
            ctx.globalAlpha = RAIN.opacity * p.a;
            ctx.translate(p.x + Math.sin(t * 0.0005 + p.phase) * p.amp, p.y);
            if (RAIN.rotate) ctx.rotate(p.rot);
            ctx.drawImage(sp, -w / 2, -h / 2, w, h);
            ctx.restore();
        }
    }

    function step(now) {
        raf = requestAnimationFrame(step);
        var dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            p.y += p.vy * dt * 13.2;
            if (RAIN.rotate) p.rot += p.vr * dt;
            if (p.y - sprites[p.s]._h > H) spawn(p, false);
        }
        draw(now);
    }

    function start() {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(step);
    }
    function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
    }

    buildSprites();
    resize();

    if (reduce.matches) {
        draw(performance.now());   // one still frame, no loop
    } else {
        start();
        document.addEventListener("visibilitychange", function () {
            if (document.hidden) stop(); else start();
        });
    }

    var rt;
    window.addEventListener("resize", function () {
        clearTimeout(rt);
        rt = setTimeout(function () {
            resize();
            if (!raf) draw(performance.now());
        }, 120);
    });
})();
