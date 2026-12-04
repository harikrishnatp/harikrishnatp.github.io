import '@fontsource-variable/archivo/wdth.css'; // one family; the width axis drives the headings
import './styles.css';

import { detectTier, writePref } from './capability.js';
import { initUI } from './ui.js';

const root = document.documentElement;
initUI();

// ---------------------------------------------------------------------------
// 3D: decide a tier, then lazy-load three.js only if the device gets 3D.
// ---------------------------------------------------------------------------
const detection = detectTier();
let sceneApi = null;
let starting = false;
let generation = 0; // bumps on every stop, so a start that was still downloading is dropped

function setTierAttr(tier) {
  root.dataset.tier = tier;
}

function freshCanvas() {
  // A canvas whose WebGL context was lost or released can't get a new one; swap it out.
  const old = document.getElementById('scene');
  const next = old.cloneNode(false);
  next.classList.remove('is-ready');
  next.style.opacity = '';
  old.replaceWith(next);
  return next;
}

function stop3D(reason) {
  generation++;
  starting = false;
  sceneApi?.dispose();
  sceneApi = null;
  root.classList.remove('has-webgl');
  setTierAttr('static');
  freshCanvas();
  updateToggle();
  if (reason && reason !== 'user-off') console.info(`[3D] switched to the static mark (${reason})`);
}

async function start3D(tier) {
  if (sceneApi || starting || tier === 'static') return;
  starting = true;
  const myGeneration = generation;
  try {
    const { createScene } = await import('./scene.js');
    if (myGeneration !== generation) return; // switched off while loading
    sceneApi = createScene({
      canvas: document.getElementById('scene'),
      tier,
      onReady: () => root.classList.add('has-webgl'),
      onTierChange: (t) => {
        setTierAttr(t);
        console.info(`[3D] lowered quality to "${t}" to keep scrolling smooth`);
      },
      onFail: (reason) => {
        sceneApi = null;
        stop3D(reason);
      },
    });
    setTierAttr(tier);
  } catch (err) {
    console.warn('[3D] could not start, using the static mark', err);
    stop3D('error');
  } finally {
    if (myGeneration === generation) starting = false;
    updateToggle();
  }
}

// Footer toggle: lets anyone switch the 3D off (or back on) and remembers it.
const toggle = document.querySelector('[data-motion-toggle]');
function updateToggle() {
  if (!toggle) return;
  const on = !!sceneApi || starting;
  toggle.hidden = !detection.canRun3D;
  toggle.textContent = on ? 'Turn off 3D' : 'Turn on 3D'; // says what pressing it will do
}
toggle?.addEventListener('click', () => {
  if (sceneApi || starting) {
    writePref('off');
    stop3D('user-off');
  } else {
    writePref('on');
    start3D(detection.tier === 'high' ? 'high' : 'low');
  }
});

setTierAttr(detection.tier);
updateToggle();

if (detection.tier !== 'static') {
  // Let the page paint and become interactive first; the SVG mark covers the gap.
  const go = () => start3D(detection.tier);
  const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
  if (document.readyState === 'complete') idle(go, { timeout: 1200 });
  else window.addEventListener('load', () => idle(go, { timeout: 1200 }), { once: true });
}

// Switching the OS "reduce motion" setting on mid-visit turns the 3D off.
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => {
  if (e.matches && sceneApi) stop3D('reduced-motion');
});
