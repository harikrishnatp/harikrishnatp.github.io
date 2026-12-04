/**
 * Decides how much 3D a device gets, before any three.js code is downloaded.
 *
 *   high   – full scene: physical materials, clearcoat, particle streams, idle float, DPR up to 2
 *   low    – same scene, cheaper: standard materials, no particles, DPR ≤ 1.25, 30 fps cap,
 *            renders only while something is moving
 *   static – no WebGL at all: an SVG mark with a CSS float (three.js is never fetched)
 *
 * The scene also watches its own frame times and steps down (high → low → static)
 * if a device turns out slower than these guesses.
 *
 * Overrides, for testing: ?tier=high|low|static, or the footer's "3D effects" toggle.
 */

export const PREF_KEY = 'hk-3d';

const WEAK_GPU = /(swiftshader|llvmpipe|softpipe|software|microsoft basic render|mali-[234]\d\d|mali-t[67]\d\d|adreno \(tm\) [234]\d\d|powervr sgx|videocore)/i;
const MID_GPU = /(adreno \(tm\) 5\d\d|adreno \(tm\) 6[01]\d|mali-g(3\d|5[12]|7[12])\b|powervr rogue|intel\(r\) (hd|uhd) graphics [2-6]\d\d\b)/i;

function readPref() {
  try { return localStorage.getItem(PREF_KEY); } catch { return null; }
}

export function writePref(value) {
  try {
    if (value) localStorage.setItem(PREF_KEY, value);
    else localStorage.removeItem(PREF_KEY);
  } catch { /* storage may be blocked; the toggle still works for this visit */ }
}

function probeWebGL() {
  // First ask for a context that refuses slow (software) rendering; if that fails, see whether
  // any context exists at all so a forced tier can still run.
  for (const strict of [true, false]) {
    try {
      const canvas = document.createElement('canvas');
      const opts = { failIfMajorPerformanceCaveat: strict };
      const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
      if (!gl) continue;
      let renderer = '';
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
      const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return { renderer, webgl2, software: !strict || WEAK_GPU.test(renderer) };
    } catch { /* try the next option */ }
  }
  return null;
}

/**
 * @returns {{ tier: 'high'|'low'|'static', reason: string, canRun3D: boolean }}
 *   canRun3D says whether WebGL works at all, so the footer toggle can force 3D on
 *   for a device we guessed was weak, but never for one that cannot draw it.
 */
export function detectTier() {
  const forced = new URLSearchParams(location.search).get('tier');
  const gl = probeWebGL();
  const canRun3D = !!gl;

  if (forced === 'static') return { tier: 'static', reason: 'forced', canRun3D };
  if ((forced === 'high' || forced === 'low') && canRun3D) return { tier: forced, reason: 'forced', canRun3D };

  const pref = readPref();
  if (pref === 'off') return { tier: 'static', reason: 'user-off', canRun3D };

  if (!canRun3D) return { tier: 'static', reason: 'no-webgl', canRun3D };

  // The user explicitly switched 3D on: honour it, but start conservatively.
  if (pref === 'on') return { tier: gl.software ? 'low' : 'high', reason: 'user-on', canRun3D };

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return { tier: 'static', reason: 'reduced-motion', canRun3D };

  const conn = navigator.connection;
  if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return { tier: 'static', reason: 'save-data', canRun3D };

  if (gl.software) return { tier: 'static', reason: 'weak-gpu', canRun3D };

  const memory = navigator.deviceMemory ?? 8; // Chrome-only; others report undefined
  const cores = navigator.hardwareConcurrency ?? 8;
  if (memory <= 2 || cores <= 2) return { tier: 'static', reason: 'low-memory', canRun3D };

  const coarse = matchMedia('(pointer: coarse)').matches;
  const smallScreen = Math.min(screen.width, screen.height) < 600;
  if (memory <= 4 || cores <= 4 || MID_GPU.test(gl.renderer) || !gl.webgl2 || (coarse && smallScreen)) {
    return { tier: 'low', reason: 'mid-device', canRun3D };
  }

  return { tier: 'high', reason: 'capable', canRun3D };
}
