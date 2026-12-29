// 3D MODEL VIEWER
//
// Loaded by dynamic import() the first time a visitor actually presses "View in
// 3D", never on page load and never just because a section was opened. Nothing
// in this file -- three.js included -- costs a visitor anything until that
// press, which is the whole point: the poster image is what the section ships
// with, and this is the opt-in upgrade.
//
// three.js is vendored under assets/js/vendor/three/ rather than pulled from a
// CDN. Same origin means the browser reuses the connection it already has
// instead of paying DNS + TLS to a third party, which on a 2G link costs more
// than the bytes do.
//
// The .glb is meshopt-compressed (EXT_meshopt_compression), so it needs
// MeshoptDecoder registered on the loader or it will not parse.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const DPR_CAP = 1.75;      // retina past this buys nothing and costs a lot of fill
const AUTO_ROTATE_SPEED = 0.9;

// A small equirectangular sky/ground gradient, run through PMREM, so metal and
// satin plastic have something to reflect. Cheaper and smaller than shipping
// RoomEnvironment, and it keeps the model from reading as flat matte blobs.
function buildEnvironment(renderer){
    const W = 16, H = 64;
    const data = new Uint8Array(W * H * 4);
    // kept bright: a dim environment is what turns yellow PLA olive
    const sky    = [0xc4, 0xd6, 0xf0];
    const mid    = [0x96, 0x9f, 0xad];
    const ground = [0x4a, 0x50, 0x5a];
    for(let y = 0; y < H; y++){
        const t = y / (H - 1);
        let c;
        if(t < 0.5){
            const k = t / 0.5;
            c = sky.map((v, i) => v + (mid[i] - v) * k);
        }else{
            const k = (t - 0.5) / 0.5;
            c = mid.map((v, i) => v + (ground[i] - v) * k);
        }
        for(let x = 0; x < W; x++){
            const o = (y * W + x) * 4;
            data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
        }
    }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
}

export function mount(frame, options){
    options = options || {};
    const url = options.url;
    const canvas = document.createElement('canvas');
    canvas.className = 'model-canvas';
    frame.appendChild(canvas);

    const renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,          // the falling-component background reads through
        powerPreference: 'low-power'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    scene.environment = buildEnvironment(renderer);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 10000);

    // Direct light on top of the environment, so edges and fillets read.
    const key = new THREE.DirectionalLight(0xfff4e2, 1.9);
    key.position.set(1, 1.35, 0.9);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.9);
    fill.position.set(-1, 0.35, -0.85);
    scene.add(fill);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;       // panning a single part just loses it
    controls.rotateSpeed = 0.85;
    // enableZoom stays on so pinch-to-zoom still works on touch; the wheel is
    // intercepted below and never reaches OrbitControls.
    controls.zoomSpeed = 0.35;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;

    // Auto-rotate starts off. The still, close view is the better first
    // impression, it costs no frames while the visitor is reading, and the
    // button makes the spin one press away.
    controls.autoRotate = false;

    let home = null;          // camera position + target to reset to
    let hero = 0;             // distance that frames the model standing still
    let orbit = 0;            // distance that never clips it through a full turn
    let wantDist = 0;         // what the dolly is easing towards
    let running = false;
    let visible = true;
    let disposed = false;
    let rafId = 0;

    function size(){
        const w = frame.clientWidth || 1;
        const h = frame.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }

    function frameObject(object){
        const box = new THREE.Box3().setFromObject(object);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const r = sphere.radius || 1;
        const centre = sphere.center;

        // Fitting a bounding sphere, or even a bounding cylinder, is far too
        // generous for an assembly this elongated and L-shaped: the worst case
        // it guards against never actually occurs, and the model ends up a
        // small island in the middle of the frame. Instead, measure what the
        // thing really does.
        //
        // Auto-rotate only spins about Y, so reduce the mesh to its profile in
        // (radius, height) -- a few hundred extreme points, binned -- then
        // sweep that profile through a full turn and bisect for the closest
        // camera distance at which nothing leaves the frame. Tight fit, no
        // clipping at any angle, and it costs one pass over the vertices.
        const BINS = 48;
        const loY = new Float32Array(BINS).fill(Infinity);
        const hiY = new Float32Array(BINS).fill(-Infinity);
        const hiR = new Float32Array(BINS).fill(0);
        let rMax = 0;
        const v = new THREE.Vector3();
        const pts = [];

        const meshes = [];
        object.traverse(function(node){
            if(node.geometry && node.geometry.attributes && node.geometry.attributes.position){
                node.updateWorldMatrix(true, false);
                meshes.push(node);
            }
        });

        // While measuring the radius, also find which way round the model is
        // longest. A long assembly spinning about Y sweeps a wide circle, so
        // the no-clip distance below is set by its broadside -- which means at
        // most angles it would sit small in the frame. Opening on the broadside
        // instead makes the first view (and the poster rendered from it) the
        // fullest one, and rotation only ever makes the silhouette smaller.
        const AZ = 32;
        const azMin = new Float32Array(AZ).fill(Infinity);
        const azMax = new Float32Array(AZ).fill(-Infinity);
        const azC = [], azS = [];
        for(let a = 0; a < AZ; a++){
            const th = a / AZ * Math.PI;      // half turn is enough for an axis
            azC.push(Math.cos(th)); azS.push(Math.sin(th));
        }
        meshes.forEach(function(node){
            const pos = node.geometry.attributes.position;
            for(let i = 0; i < pos.count; i++){
                v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
                const dx = v.x - centre.x, dz = v.z - centre.z;
                const rad = Math.sqrt(dx * dx + dz * dz);
                if(rad > rMax) rMax = rad;
                for(let a = 0; a < AZ; a++){
                    const t = dx * azC[a] + dz * azS[a];
                    if(t < azMin[a]) azMin[a] = t;
                    if(t > azMax[a]) azMax[a] = t;
                }
            }
        });
        if(!rMax) rMax = r;

        let longAxis = 0, longest = -1;
        for(let a = 0; a < AZ; a++){
            const ext = azMax[a] - azMin[a];
            if(ext > longest){ longest = ext; longAxis = a; }
        }
        // Stand off perpendicular to the long axis, then swing round far enough
        // to see the ducts at an angle rather than edge-on: straight broadside
        // is the widest view but a dull one.
        const th = longAxis / AZ * Math.PI + Math.PI / 2 + THREE.MathUtils.degToRad(38);
        const halfH = Math.max((box.max.y - box.min.y) / 2, 1e-6);

        // Each sample is [radius, height, x, z]: the spin fit swings the
        // radius through every angle, the still fit uses the real x/z. Both
        // the binned extremes and a strided sample of actual vertices go in,
        // so neither fit can be fooled by a point the bins happen to miss.
        const lo3 = [], hi3 = [], hiR3 = [];
        let total = 0;
        meshes.forEach(function(node){ total += node.geometry.attributes.position.count; });
        const stride = Math.max(1, Math.ceil(total / 2500));
        let seen = 0;

        meshes.forEach(function(node){
            const pos = node.geometry.attributes.position;
            for(let i = 0; i < pos.count; i++){
                v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
                const dx = v.x - centre.x, dy = v.y - centre.y, dz = v.z - centre.z;
                const rad = Math.sqrt(dx * dx + dz * dz);
                // tallest and shortest point at each radius ...
                let b = Math.min(BINS - 1, Math.floor(rad / rMax * BINS));
                if(dy < loY[b]){ loY[b] = dy; lo3[b] = [rad, dy, dx, dz]; }
                if(dy > hiY[b]){ hiY[b] = dy; hi3[b] = [rad, dy, dx, dz]; }
                // ... and the widest reach at each height
                b = Math.min(BINS - 1, Math.floor((dy + halfH) / (2 * halfH) * BINS));
                if(rad > hiR[b]){ hiR[b] = rad; hiR3[b] = [rad, dy, dx, dz]; }

                if((seen++ % stride) === 0) pts.push([rad, dy, dx, dz]);
            }
        });
        for(let i = 0; i < BINS; i++){
            if(lo3[i]) pts.push(lo3[i]);
            if(hi3[i]) pts.push(hi3[i]);
            if(hiR3[i]) pts.push(hiR3[i]);
        }

        const vFov = THREE.MathUtils.degToRad(camera.fov);
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
        const tanV = Math.tan(vFov / 2);
        const tanH = Math.tan(hFov / 2);
        const ELEV = 0.42;                   // tan of the camera's lift angle
        const dir = new THREE.Vector3(Math.cos(th), ELEV, Math.sin(th)).normalize();

        const ANGLES = 32;
        const cosT = [], sinT = [];
        for(let a = 0; a < ANGLES; a++){
            const th = a / ANGLES * Math.PI * 2;
            cosT.push(Math.cos(th)); sinT.push(Math.sin(th));
        }

        // Normalised screen reach of every sample point (1.0 == exactly
        // touching an edge), measured from an aim point given as an offset
        // from the model's box centre. `spin` false measures only the angle we
        // actually open on; true measures every angle a full turn passes
        // through, swept about the vertical axis through the aim, which is
        // what OrbitControls pivots about. The signed extents are left in
        // `reach` so the caller can see which way the silhouette is lopsided.
        const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
        const WORLD_UP = new THREE.Vector3(0, 1, 0);
        const reach = { xmin: 0, xmax: 0, ymin: 0, ymax: 0 };
        function reachAt(d, spin, ax, ay, az){
            fwd.copy(dir).multiplyScalar(-1);                 // camera looks back at the aim
            right.crossVectors(fwd, WORLD_UP).normalize();
            up.crossVectors(right, fwd).normalize();
            const steps = spin ? ANGLES : 1;
            reach.xmin = reach.ymin = Infinity; reach.xmax = reach.ymax = -Infinity;
            let worst = 0;
            for(let i = 0; i < pts.length; i++){
                const ox = pts[i][2] - ax, oy = pts[i][1] - ay, oz = pts[i][3] - az;
                const rr = spin ? Math.sqrt(ox * ox + oz * oz) : 0;
                for(let a = 0; a < steps; a++){
                    // offset from the aim, then from the camera at aim + dir*d
                    const sx = spin ? rr * cosT[a] : ox;
                    const sz = spin ? rr * sinT[a] : oz;
                    const ex = sx - dir.x * d, ey = oy - dir.y * d, ez = sz - dir.z * d;
                    const cz = ex * fwd.x + ey * fwd.y + ez * fwd.z;
                    if(cz <= 1e-6) return Infinity;            // behind the camera
                    const nx = (ex * right.x + ey * right.y + ez * right.z) / cz / tanH;
                    const ny = (ex * up.x + ey * up.y + ez * up.z) / cz / tanV;
                    if(nx < reach.xmin) reach.xmin = nx;
                    if(nx > reach.xmax) reach.xmax = nx;
                    if(ny < reach.ymin) reach.ymin = ny;
                    if(ny > reach.ymax) reach.ymax = ny;
                    const m = Math.max(Math.abs(nx), Math.abs(ny));
                    if(m > worst) worst = m;
                }
            }
            return worst;
        }

        const TARGET = 0.94;                 // leave a little air around the model
        function fit(spin, ax, ay, az){
            let lo = r * 0.05, hi = r * 12, d = hi;
            for(let i = 0; i < 24; i++){
                const mid = (lo + hi) / 2;
                if(reachAt(mid, spin, ax, ay, az) > TARGET) lo = mid; else { hi = mid; d = mid; }
            }
            return d;
        }

        // Aim at the middle of what the camera actually sees, not at the box
        // centre. reachAt fits symmetrically about the view axis, so a model
        // that is lopsided from this angle -- this one has rudders out one
        // side -- fits to its furthest edge and strands the opposite side in
        // empty frame. Nudge the aim onto the silhouette's centre and refit.
        let ax = 0, ay = 0, az = 0;
        for(let pass = 0; pass < 3; pass++){
            const d = fit(false, ax, ay, az);
            if(!isFinite(reachAt(d, false, ax, ay, az))) break;
            const mx = (reach.xmin + reach.xmax) / 2, my = (reach.ymin + reach.ymax) / 2;
            if(Math.abs(mx) < 0.004 && Math.abs(my) < 0.004) break;
            // moving the aim moves the camera with it, so the whole view
            // translates: mx of a frame is mx * tanH * d of world at that depth
            ax += (right.x * mx * tanH + up.x * my * tanV) * d;
            ay += (right.y * mx * tanH + up.y * my * tanV) * d;
            az += (right.z * mx * tanH + up.z * my * tanV) * d;
        }

        // Two distances, because they are wildly different for an assembly
        // like this one. The parts sit either side of a gap, so the whole
        // thing sweeps a circle far wider than it ever looks from one side:
        // framing for the spin would leave the model marooned in the middle of
        // the frame for the entire time anyone is actually looking at it.
        // So open close and still, and only back off if the spin is asked for.
        hero = fit(false, ax, ay, az);
        orbit = Math.max(fit(true, ax, ay, az), hero);

        controls.target.set(centre.x + ax, centre.y + ay, centre.z + az);
        camera.position.copy(controls.target).addScaledVector(dir, hero);

        // Keep the band tight around the two framings the viewer actually
        // uses. It used to run from inside the model out to twice the spin
        // distance, so overshooting in either direction left you either
        // buried in a duct or looking at a speck.
        controls.minDistance = hero * 0.28;   // close enough to read a fillet
        // orbit is already the distance that fits a full turn, so only a
        // little headroom above it is useful -- any more and zooming out just
        // strands the model as a speck in the middle of the frame.
        controls.maxDistance = orbit * 1.12;

        // Derive the clip planes from the band, not from the opening distance,
        // or zooming closer than hero clips the near faces away. Kept as tight
        // as the band allows, since near:far is what depth precision costs.
        camera.near = Math.max(controls.minDistance - r, r * 0.002);
        camera.far = controls.maxDistance + r * 2;
        camera.updateProjectionMatrix();
        controls.update();

        home = { pos: camera.position.clone(), target: controls.target.clone() };
    }

    function render(){
        rafId = 0;
        if(disposed) return;
        // ease between the still framing and the wider one the spin needs
        if(wantDist){
            const off = tmp.subVectors(camera.position, controls.target);
            const now = off.length();
            if(Math.abs(now - wantDist) > now * 0.004){
                off.multiplyScalar((now + (wantDist - now) * 0.12) / now);
                camera.position.copy(controls.target).add(off);
            }else{
                off.multiplyScalar(wantDist / now);
                camera.position.copy(controls.target).add(off);
                wantDist = 0;
            }
        }
        controls.update();
        renderer.render(scene, camera);
        if(running && visible) rafId = requestAnimationFrame(render);
    }

    function start(){
        running = true;
        if(!rafId && visible && !disposed) rafId = requestAnimationFrame(render);
    }

    function stop(){
        running = false;
        if(rafId){ cancelAnimationFrame(rafId); rafId = 0; }
    }

    // The hash router hides a section with display:none, so an open viewer in
    // another section would otherwise keep a render loop and the GPU busy for
    // the rest of the visit.
    const tmp = new THREE.Vector3();

    // Dragging to rotate cancels any dolly still easing, so the auto-rotate
    // pull-back never fights a view the visitor is setting up. Wheel events
    // never get here: they are stopped below, so this fires on drags only.
    controls.addEventListener('start', function(){ wantDist = 0; });

    // Wheel zoom is ours rather than OrbitControls'. Its getZoomScale
    // multiplies the step by |deltaY|, which is not comparable across devices:
    // a notched mouse sends one event of ~100, a trackpad sends a stream of
    // events that can be several hundred each, so one flick either crept or
    // crossed the entire range depending on the hardware. Here a notch is a
    // notch. The listener is on the frame in the capture phase, so it runs
    // before OrbitControls' own listener on the canvas inside it and stops the
    // event there; touch pinch still goes through OrbitControls untouched.
    const ZOOM_PER_NOTCH = 1.09;   // ~21 steps across the whole range
    frame.addEventListener('wheel', function(e){
        if(!home) return;                      // not framed yet
        e.preventDefault();
        e.stopPropagation();
        // clamp how much one event may count for, so a coarse trackpad event
        // cannot jump further than a notch and a half
        const notches = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) / 100, 1.5);
        // carry on from the pending target, so held scrolls accumulate
        // smoothly instead of each one restarting from where the ease got to
        const from = wantDist || camera.position.distanceTo(controls.target);
        wantDist = THREE.MathUtils.clamp(from * Math.pow(ZOOM_PER_NOTCH, notches),
                                         controls.minDistance, controls.maxDistance);
    }, { capture: true, passive: false });

    let io = null;
    if(window.IntersectionObserver){
        io = new IntersectionObserver(function(entries){
            visible = entries[0].isIntersecting;
            if(visible) start(); else stop();
        }, { threshold: 0 });
        io.observe(frame);
    }

    let ro = null;
    if(window.ResizeObserver){
        ro = new ResizeObserver(function(){ size(); if(!running) render(); });
        ro.observe(frame);
    }else{
        window.addEventListener('resize', size);
    }

    size();

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    return new Promise(function(resolve, reject){
        loader.load(url, function(gltf){
            if(disposed) return;

            // A translucent shell writes depth like anything else, so its own
            // back faces get rejected and it reads as a flat sheet rather than
            // a volume. Turning depth writing off lets every surface behind it
            // blend through; three.js already draws transparent meshes last,
            // sorted back to front, so the ordering is handled.
            gltf.scene.traverse(function(node){
                if(node.isMesh && node.material && node.material.transparent){
                    node.material.depthWrite = false;
                    node.renderOrder = 1;
                }
            });

            scene.add(gltf.scene);
            size();
            frameObject(gltf.scene);
            start();
            resolve({
                resetView: function(){
                    if(!home) return;
                    controls.autoRotate = false;
                    camera.position.copy(home.pos);
                    controls.target.copy(home.target);
                    wantDist = 0;
                    controls.update();
                    if(!running) render();
                },
                setAutoRotate: function(on){
                    controls.autoRotate = on;
                    // pull back before spinning, so no part of the model
                    // swings out of frame, and come back in when it stops
                    wantDist = on ? orbit : hero;
                    if(on) start(); else if(!running) start();
                },
                isAutoRotating: function(){ return controls.autoRotate; },
                dispose: dispose
            });
        }, options.onProgress, function(err){
            dispose();
            reject(err);
        });
    });

    function dispose(){
        if(disposed) return;
        disposed = true;
        stop();
        if(io) io.disconnect();
        if(ro) ro.disconnect();
        scene.traverse(function(o){
            if(o.geometry) o.geometry.dispose();
            if(o.material){
                (Array.isArray(o.material) ? o.material : [o.material])
                    .forEach(function(m){ m.dispose(); });
            }
        });
        if(scene.environment) scene.environment.dispose();
        controls.dispose();
        renderer.dispose();
        if(canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
}
