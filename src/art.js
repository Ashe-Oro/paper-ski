// Paper Ski: the printed art. Ashe's papercraft prints (web copies in public/art/, made from the originals by
// scripts/optimize-art.py): the origami mountain range of the far sky, the FINISH cloth, kraft, linen and a
// watercolour wash. They are loaded BEFORE the world is folded, because the world prints them into its cards (ramp
// flaps, pine tiers, the finish arch, the snow sheet). Every file is optional: one that fails or takes too long is
// left out, and that card prints the way it always did. The poster is an <img> on the title card (hud.js).
import * as THREE from 'three';

export const ART_FILES = {
  range: 'art/sky-alpine-range.webp',             // the origami range cut out of the skybox (alpha): the far ridge
  banner: 'art/banner-finish-arch.webp',          // the FINISH cloth, printed on the finish arch
  kraft: 'art/tex-paper-kraft.webp',              // tileable kraft (ramp flaps, the arch posts, poles)
  linen: 'art/tex-paper-linen.webp',              // tileable linen-weave paper (a faint tooth in the snow sheet)
  pine: 'art/tex-paper-watercolor-pine.webp',     // tileable watercolour wash (printed on the pine tiers)
};
export const POSTER = 'art/poster-paper-ski.webp';
const TILEABLE = new Set(['kraft', 'linen', 'pine']);

/**
 * Load the art with THREE.TextureLoader (sRGB, mipmaps on, RepeatWrapping for the tileables). Resolves to
 * { range, banner, kraft, linen, pine }: a THREE.Texture for each file that arrived (its .image is the decoded
 * picture the world prints from), null for each that failed or missed the timeout. Never rejects.
 */
export function loadArt({ files = ART_FILES, timeout = 8000, loader = new THREE.TextureLoader() } = {}) {
  const one = (key, url) => new Promise((resolve) => {
    let done = false;
    const finish = (tex) => { if (!done) { done = true; resolve([key, tex]); } };
    const timer = setTimeout(() => finish(null), timeout);
    const ok = (tex) => {
      clearTimeout(timer);
      tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
      if (TILEABLE.has(key)) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      else tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      finish(tex);
    };
    try { loader.load(url, ok, undefined, () => { clearTimeout(timer); finish(null); }); } catch { clearTimeout(timer); finish(null); }
  });
  return Promise.all(Object.entries(files).map(([k, u]) => one(k, u))).then((pairs) => Object.fromEntries(pairs));
}

/** The picture of a loaded texture (or null), for printing into a card's canvas. */
export const imageOf = (tex) => (tex && tex.image && (tex.image.width || tex.image.videoWidth) ? tex.image : null);

const details = new WeakMap();
/**
 * The grain of a picture with its colour taken out: a grey canvas, mid grey (128) where the picture has its mean
 * brightness, lighter and darker by `gain` times its own variation. Printed in 'soft-light' it carries only the
 * texture (kraft fibre, linen weave, watercolour bloom) into a card in that card's own ink: mid grey changes nothing.
 * centre 255 (or just under) makes a MULTIPLY grain instead: white where the picture is at or above its mean, only
 * its pits darker (soft-light barely marks near-white paper such as the snow sheet).
 * size: the canvas size (a tileable picture is resized whole, so the result still tiles).
 */
export function detailOf(img, { gain = 2, size = 0, centre = 128 } = {}) {
  if (!img) return null;
  const key = `${gain}:${size}:${centre}`;
  let byKey = details.get(img);
  if (byKey && byKey.has(key)) return byKey.get(key);
  const w = size || img.width, h = size || img.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data, n = w * h, L = new Float32Array(n);
  let sum = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) { L[i] = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114; sum += L[i]; }
  const mean = sum / n;
  for (let i = 0, p = 0; i < n; i++, p += 4) { const v = Math.max(0, Math.min(255, centre + gain * (L[i] - mean))); d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255; }
  g.putImageData(im, 0, 0);
  if (!byKey) { byKey = new Map(); details.set(img, byKey); }
  byKey.set(key, c);
  return c;
}

/**
 * Fill everything drawn so far on a canvas (inside the current path / clip) with a tiled picture, in shape units:
 * `units` = how many shape units one tile spans. g carries the print's transform (y up): the pattern is laid in
 * those units. mode / alpha: how it is laid ('soft-light' for a detail canvas, 'source-over' for the picture itself).
 */
export function tilePrint(g, img, { units = 4, mode = 'source-over', alpha = 1, rect = null, offset = [0, 0] } = {}) {
  if (!img) return;
  const pat = g.createPattern(img, 'repeat');
  if (!pat) return;
  if (pat.setTransform) pat.setTransform(new DOMMatrix().translateSelf(offset[0], offset[1]).scaleSelf(units / img.width, units / img.height));
  g.save();
  g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = pat;
  if (rect) g.fillRect(rect[0], rect[1], rect[2], rect[3]); else g.fill();
  g.restore();
}
