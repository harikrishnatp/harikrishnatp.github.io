/**
 * The 3D mark: two slanted bars and a rising crossbar, extruded and lit by a small
 * blue "studio" environment. Scroll position drives where it sits, how it turns,
 * and whether its three pieces come apart (the "decoupled services" pose in Approach).
 *
 * This module is only downloaded when capability.js decides the device can run it.
 */
import {
  AdditiveBlending,
  ACESFilmicToneMapping,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  Scene,
  Shape,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';

const TAU = Math.PI * 2;

// Same coordinates as the SVG <symbol id="mark"> (y up, unit-ish scale).
const PIECES = [
  {
    name: 'left',
    pts: [[-1.15, -1.3], [-0.6, -1.3], [-0.2, 1.3], [-0.75, 1.3]],
    depth: 0.55,
    accent: false,
    dir: [-0.95, 0.35, 0.45],
    rot: [0.35, -0.7, 0.18],
  },
  {
    name: 'right',
    pts: [[0.2, -1.3], [0.75, -1.3], [1.15, 1.3], [0.6, 1.3]],
    depth: 0.55,
    accent: false,
    dir: [0.95, -0.35, -0.45],
    rot: [-0.3, 0.6, -0.22],
  },
  {
    name: 'cross',
    pts: [[-0.5, -0.32], [0.5, 0], [0.5, 0.42], [-0.5, 0.1]],
    depth: 0.38, // thinner than the bars, so it reads as passing through them
    accent: true,
    dir: [0.1, 0.2, 1.25],
    rot: [0.1, 0.9, 0.45],
  },
];

// Where the mark sits for each section. x/y are fractions of the half-viewport (-1..1),
// s is scale, r* are radians, ex is how far apart the pieces are (0..1), o is opacity.
// `slot` names a [data-mark-slot] element: when it is laid out (it has a size), the mark is
// placed and sized to fill it and scrolls with it, so the 3D mark lands exactly where the
// static SVG fallback sits. `slotScale` shrinks it inside the slot (the exploded pose is wider).
const KEYS_WIDE = {
  hero:          { x: 0.5,   y: -0.02, s: 0.95, rx: 0.1,   ry: -0.55,     rz: 0.04,  ex: 0,    o: 1, slot: 'hero' },
  intro:         { x: -0.48, y: 0.0,   s: 1.0,  rx: -0.12, ry: 0.85,      rz: -0.05, ex: 0.12, o: 1 },
  work:          { x: -0.8,  y: 0.55,  s: 0.45, rx: 0.3,   ry: 1.9,       rz: 0,     ex: 0.3,  o: 0 },
  'open-source': { x: -0.6,  y: -0.95, s: 0.5,  rx: 0.2,   ry: 2.4,       rz: 0,     ex: 0.45, o: 0 },
  approach:      { x: -0.5,  y: -0.46, s: 0.56, rx: 0.25,  ry: 3.35,      rz: -0.12, ex: 1,    o: 1 },
  recognition:   { x: 0.8,   y: 0.5,   s: 0.5,  rx: 0.1,   ry: 4.3,       rz: 0,     ex: 0.5,  o: 0 },
  contact:       { x: 0.55,  y: 0.1,   s: 0.82, rx: 0.06,  ry: TAU - 0.5, rz: 0.03,  ex: 0,    o: 1 },
};
const KEYS_NARROW = {
  hero:          { x: 0,     y: -0.56, s: 0.5,  rx: 0.1,   ry: -0.5,      rz: 0.03,  ex: 0,    o: 1, slot: 'hero' },
  intro:         { x: 0.2,   y: 0.46,  s: 0.5,  rx: -0.1,  ry: 0.85,      rz: -0.05, ex: 0.12, o: 1, slot: 'intro' },
  work:          { x: 0.6,   y: 0.8,   s: 0.3,  rx: 0.3,   ry: 1.9,       rz: 0,     ex: 0.3,  o: 0 },
  'open-source': { x: -0.6,  y: 0.7,   s: 0.35, rx: 0.2,   ry: 2.4,       rz: 0,     ex: 0.45, o: 0 },
  approach:      { x: 0,     y: 0.02,  s: 0.48, rx: 0.25,  ry: 3.35,      rz: -0.12, ex: 1,    o: 1, slot: 'approach', slotScale: 0.6 },
  recognition:   { x: 0.6,   y: 0.7,   s: 0.35, rx: 0.1,   ry: 4.3,       rz: 0,     ex: 0.5,  o: 0 },
  contact:       { x: 0.42,  y: 0.62,  s: 0.36, rx: 0.06,  ry: TAU - 0.5, rz: 0.03,  ex: 0,    o: 1, slot: 'contact', slotScale: 0.85 },
};
const STATE_KEYS = ['x', 'y', 's', 'rx', 'ry', 'rz', 'ex', 'o'];

const QUALITY = {
  high: { dprMax: 2, particles: true, idle: true, fpsCap: 0, physical: true, bevelSegments: 4 },
  low: { dprMax: 1.25, particles: false, idle: false, fpsCap: 30, physical: false, bevelSegments: 2 },
};

const smoothstep = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function makeEnvironment(renderer) {
  // A tiny "studio": dark room, cyan softbox, white key, deep-blue floor bounce, pale rim.
  const pmrem = new PMREMGenerator(renderer);
  const env = new Scene();
  env.background = new Color(0x02060c);
  const quad = new PlaneGeometry(1, 1);
  const panels = [
    // Every panel uses hue 205, muted, so reflections stay in the page's one blue.
    [0x67b0e4, 4.5, [-5, 2, 3], [4, 6]],
    [0xeaf4fb, 3.6, [4, 5, 3], [3, 2]],
    [0x205a83, 4.0, [0, -5, -2], [9, 3]],
    [0xa8d2f0, 2.6, [6, -1, -4], [2, 6]],
    [0x2c6a97, 1.8, [0, 1, -7], [10, 4]],
    // Soft front fill so faces turned toward the camera pick up a blue gradient instead of going black.
    [0x205a83, 1.3, [0, 3, 9], [24, 7]],
    [0x2c6a97, 1.0, [-9, 0, 6], [6, 12]],
    [0x2c6a97, 1.0, [9, 0, 6], [6, 12]],
    [0x0b2a40, 1.0, [0, -4, 9], [24, 5]],
  ];
  const mats = [];
  for (const [hex, intensity, pos, [w, h]] of panels) {
    const m = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(intensity), side: DoubleSide });
    mats.push(m);
    const mesh = new Mesh(quad, m);
    mesh.position.set(...pos);
    mesh.scale.set(w, h, 1);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  }
  const target = pmrem.fromScene(env, 0.035);
  quad.dispose();
  mats.forEach((m) => m.dispose());
  pmrem.dispose();
  return target;
}

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(160,220,255,0.6)');
  grad.addColorStop(1, 'rgba(160,220,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

function makeMaterials(physical) {
  const M = physical ? MeshPhysicalMaterial : MeshStandardMaterial;
  const extra = physical ? { clearcoat: 1, clearcoatRoughness: 0.08 } : {};
  return {
    barCap: new M({ color: 0x1d405d, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.5, ...extra }),
    barSide: new M({ color: 0x9cc6e6, metalness: 1, roughness: 0.22, envMapIntensity: 1.3, ...extra }),
    crossCap: new M({ color: 0x5a9ccc, metalness: 0.35, roughness: 0.24, emissive: 0x0b2a40, emissiveIntensity: 0.6, envMapIntensity: 1.2, ...extra }),
    crossSide: new M({ color: 0xa8d2f0, metalness: 0.8, roughness: 0.22, emissive: 0x0b2a40, emissiveIntensity: 0.3, envMapIntensity: 1.2, ...extra }),
  };
}

function disposeMaterials(mats) {
  Object.values(mats).forEach((m) => m.dispose());
}

/**
 * @param {{ canvas: HTMLCanvasElement, tier: 'high'|'low',
 *           onReady?: () => void, onTierChange?: (tier: string) => void,
 *           onFail?: (reason: string) => void }} options
 */
export function createScene({ canvas, tier: initialTier, onReady, onTierChange, onFail }) {
  let tier = initialTier;
  let q = QUALITY[tier];
  let disposed = false;

  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: tier === 'high',
    powerPreference: tier === 'high' ? 'high-performance' : 'low-power',
    stencil: false,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const envTarget = makeEnvironment(renderer);
  scene.environment = envTarget.texture;

  const camera = new PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.set(0, 0, 9);

  // ---- The mark ----
  const group = new Group();
  scene.add(group);

  let mats = makeMaterials(q.physical);
  const pieces = PIECES.map((p) => {
    const shape = new Shape();
    p.pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    shape.closePath();
    const geo = new ExtrudeGeometry(shape, {
      depth: p.depth,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.045,
      bevelSegments: q.bevelSegments,
      curveSegments: 1,
    });
    geo.computeBoundingBox();
    const centre = new Vector3();
    geo.boundingBox.getCenter(centre);
    geo.translate(-centre.x, -centre.y, -centre.z); // pivot each piece on its own centre
    const mesh = new Mesh(geo, p.accent ? [mats.crossCap, mats.crossSide] : [mats.barCap, mats.barSide]);
    mesh.position.copy(centre).setZ(0);
    group.add(mesh);
    return {
      mesh,
      accent: p.accent,
      home: centre.clone().setZ(0),
      dir: new Vector3(...p.dir),
      rot: new Vector3(...p.rot),
    };
  });

  // ---- Particle streams between the pieces (high tier only) ----
  const STREAMS = [[0, 2], [2, 1], [1, 0]];
  const PER_STREAM = 70;
  const particleCount = STREAMS.length * PER_STREAM;
  const pPos = new Float32Array(particleCount * 3);
  const pSeed = Array.from({ length: particleCount }, () => ({
    u: Math.random(),
    speed: 0.12 + Math.random() * 0.18,
    jx: (Math.random() - 0.5) * 0.25,
    jy: (Math.random() - 0.5) * 0.25,
    jz: (Math.random() - 0.5) * 0.25,
  }));
  const pGeo = new BufferGeometry();
  pGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  const dotTex = makeDotTexture();
  const pMat = new PointsMaterial({
    size: 0.09,
    map: dotTex,
    color: 0xa8d2f0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(pGeo, pMat);
  points.frustumCulled = false;
  points.visible = q.particles;
  group.add(points);

  const tmpA = new Vector3();
  const tmpB = new Vector3();
  function updateParticles(dt, ex) {
    pMat.opacity = clamp((ex - 0.15) / 0.6, 0, 1) * 0.9;
    if (pMat.opacity <= 0.001) return;
    let k = 0;
    for (let s = 0; s < STREAMS.length; s++) {
      const a = pieces[STREAMS[s][0]].mesh.position;
      const b = pieces[STREAMS[s][1]].mesh.position;
      for (let i = 0; i < PER_STREAM; i++, k++) {
        const p = pSeed[k];
        p.u = (p.u + p.speed * dt) % 1;
        const u = p.u;
        // Quadratic Bézier with the control point pushed toward the camera.
        tmpA.lerpVectors(a, b, 0.5);
        tmpA.z += 0.9;
        const iu = 1 - u;
        tmpB.set(
          iu * iu * a.x + 2 * iu * u * tmpA.x + u * u * b.x,
          iu * iu * a.y + 2 * iu * u * tmpA.y + u * u * b.y,
          iu * iu * a.z + 2 * iu * u * tmpA.z + u * u * b.z,
        );
        const wobble = Math.sin(u * Math.PI);
        pPos[k * 3] = tmpB.x + p.jx * wobble;
        pPos[k * 3 + 1] = tmpB.y + p.jy * wobble;
        pPos[k * 3 + 2] = tmpB.z + p.jz * wobble;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
  }

  // ---- Layout: viewport size and section anchors ----
  let width = 1;
  let height = 1;
  let visH = 1;
  let visW = 1;
  let narrow = false;
  let anchors = [];

  function resize() {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    // Cap the backing-store size on very large screens so 4K monitors don't cost 4× the fill rate.
    let dpr = Math.min(window.devicePixelRatio || 1, q.dprMax);
    const maxPixels = tier === 'high' ? 4.2e6 : 1.6e6;
    if (width * height * dpr * dpr > maxPixels) dpr = Math.max(1, Math.sqrt(maxPixels / (width * height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    visH = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    visW = visH * camera.aspect;
    narrow = window.innerWidth < 900;
    measure();
  }

  function measure() {
    const vh = window.innerHeight;
    const keys = narrow ? KEYS_NARROW : KEYS_WIDE;
    anchors = [...document.querySelectorAll('[data-scene]')]
      .filter((el) => keys[el.dataset.scene])
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const h = rect.height;
        const first = Math.min(h, vh);
        // a: the section's first screen is centred; b: its last screen is centred.
        const a = Math.max(0, top + first / 2 - vh / 2);
        const b = Math.max(a, top + h - vh / 2 - first / 2);
        const key = keys[el.dataset.scene];
        let slot = null;
        const slotEl = key.slot && document.querySelector(`[data-mark-slot="${key.slot}"]`);
        if (slotEl) {
          const r = slotEl.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) slot = { cx: r.left + r.width / 2, cyDoc: r.top + window.scrollY + r.height / 2, h: r.height };
        }
        return { a, b, key, slot, vh, vw: window.innerWidth };
      })
      .sort((m, n) => m.a - n.a);
    requestRender();
  }

  const fitFactor = () => (narrow ? 1 : clamp(camera.aspect / 1.55, 0.72, 1));
  const MARK_HEIGHT = 2.75; // world units of the assembled mark, bevel included

  function stateAt(anchor, scroll) {
    const s = { ...anchor.key };
    const slot = anchor.slot;
    if (slot) {
      // Fill the slot (scaled down a little: the SVG box includes its fake-extrusion layers).
      s.x = (2 * slot.cx) / anchor.vw - 1;
      s.y = 1 - (2 * (slot.cyDoc - scroll)) / anchor.vh;
      s.s = ((slot.h * 0.82) / anchor.vh) * visH / MARK_HEIGHT / fitFactor() * (anchor.key.slotScale ?? 1);
    }
    return s;
  }

  const target = {};
  function computeTarget(scroll) {
    if (!anchors.length) return;
    let out;
    if (scroll <= anchors[0].a) out = stateAt(anchors[0], anchors[0].a);
    for (let i = 0; !out && i < anchors.length; i++) {
      const A = anchors[i];
      if (scroll <= A.b) { out = stateAt(A, scroll); break; }
      const B = anchors[i + 1];
      if (!B) { out = stateAt(A, A.b); break; }
      if (scroll < B.a) {
        const t = smoothstep((scroll - A.b) / (B.a - A.b));
        const from = stateAt(A, A.b);
        const to = stateAt(B, B.a);
        out = {};
        for (const k of STATE_KEYS) out[k] = from[k] + (to[k] - from[k]) * t;
        // Fade in late and fade out early, so a half-visible mark never drifts across body text.
        const fade = to.o > from.o ? t ** 3 : 1 - (1 - t) ** 3;
        out.o = from.o + (to.o - from.o) * fade;
      }
    }
    Object.assign(target, out);
  }

  // ---- Input ----
  const pointer = { x: 0, y: 0, cx: 0, cy: 0 };
  const finePointer = matchMedia('(pointer: fine)').matches;
  function onPointerMove(e) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    requestRender();
  }
  const onScroll = () => requestRender();
  const onResize = () => resize();
  const onVisibility = () => { if (!document.hidden) requestRender(); };
  const onContextLost = (e) => { e.preventDefault(); fail('context-lost'); };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost);
  if (finePointer) window.addEventListener('pointermove', onPointerMove, { passive: true });
  // Layout shifts (web fonts, lazy images, accordion) move the anchors.
  const ro = new ResizeObserver(() => measure());
  ro.observe(document.body);

  // ---- Quality changes and failure ----
  function setTier(next) {
    if (next === tier || !QUALITY[next]) return;
    tier = next;
    q = QUALITY[tier];
    const old = mats;
    mats = makeMaterials(q.physical);
    for (const p of pieces) p.mesh.material = p.accent ? [mats.crossCap, mats.crossSide] : [mats.barCap, mats.barSide];
    disposeMaterials(old);
    points.visible = q.particles;
    resize();
    onTierChange?.(tier);
  }

  function fail(reason) {
    if (disposed) return;
    dispose();
    onFail?.(reason);
  }

  // Frame-time watchdog: if the device can't keep up, step down a tier, then give up on 3D.
  const watch = { samples: [], strikes: 0, frames: 0 };
  function watchdog(dt) {
    watch.frames++;
    if (watch.frames < 45 || dt > 250) return; // skip warm-up and pauses between bursts
    watch.samples.push(dt);
    if (watch.samples.length < 60) return;
    const avg = watch.samples.reduce((a, b) => a + b, 0) / watch.samples.length;
    watch.samples.length = 0;
    const budget = tier === 'high' ? 1000 / 40 : 1000 / 20;
    if (avg > budget) {
      watch.strikes++;
      if (watch.strikes >= 2) {
        watch.strikes = 0;
        watch.frames = 0;
        if (tier === 'high') setTier('low');
        else fail('slow');
      }
    } else {
      watch.strikes = 0;
    }
  }

  // ---- Render loop (on demand) ----
  const cur = {};
  let raf = 0;
  let last = 0;
  let lastRender = 0;
  let time = 0;
  let readySent = false;

  function requestRender() {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = 0;
    if (disposed) return;
    if (q.fpsCap && lastRender && now - lastRender < 1000 / q.fpsCap - 2) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const dtMs = last ? Math.min(now - last, 100) : 16;
    const gap = lastRender ? now - lastRender : 0;
    last = now;
    const dt = dtMs / 1000;
    time += dt;

    computeTarget(window.scrollY);
    const ease = 1 - Math.exp(-dt * 5.5);
    let moving = false;
    for (const k of STATE_KEYS) {
      const d = target[k] - cur[k];
      if (Math.abs(d) > 0.0005) moving = true;
      cur[k] += d * ease;
    }
    const pe = 1 - Math.exp(-dt * 4);
    pointer.cx += (pointer.x - pointer.cx) * pe;
    pointer.cy += (pointer.y - pointer.cy) * pe;
    if (Math.abs(pointer.x - pointer.cx) + Math.abs(pointer.y - pointer.cy) > 0.001) moving = true;

    const visible = cur.o > 0.01;
    const idle = q.idle && visible && !document.hidden;
    const floatY = idle ? Math.sin(time * 0.9) * 0.06 : 0;
    const floatR = idle ? Math.sin(time * 0.45) * 0.1 : 0;

    const fit = fitFactor();
    group.position.set((cur.x * visW) / 2, (cur.y * visH) / 2 + floatY, 0);
    group.scale.setScalar(cur.s * fit);
    group.rotation.set(cur.rx + pointer.cy * 0.14, cur.ry + floatR + pointer.cx * 0.22, cur.rz);
    for (const p of pieces) {
      p.mesh.position.copy(p.home).addScaledVector(p.dir, cur.ex);
      p.mesh.rotation.set(p.rot.x * cur.ex, p.rot.y * cur.ex, p.rot.z * cur.ex);
    }
    if (points.visible) updateParticles(dt, cur.ex);

    canvas.style.opacity = cur.o.toFixed(3);
    if (visible) {
      renderer.render(scene, camera);
      if (gap) watchdog(gap);
      lastRender = now;
      if (!readySent) {
        readySent = true;
        canvas.classList.add('is-ready');
        onReady?.();
      }
    } else {
      lastRender = 0;
    }

    if ((moving || idle) && !document.hidden) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    ro.disconnect();
    for (const p of pieces) p.mesh.geometry.dispose();
    disposeMaterials(mats);
    pGeo.dispose();
    pMat.dispose();
    dotTex.dispose();
    envTarget.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  // ---- Start: spin in from slightly smaller and turned away ----
  resize();
  computeTarget(window.scrollY);
  Object.assign(cur, target, { o: 0, s: target.s * 0.7, ry: target.ry - 1.4, ex: target.ex + 0.35 });
  requestRender();

  return { dispose, setTier, get tier() { return tier; } };
}
