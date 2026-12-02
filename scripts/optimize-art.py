#!/usr/bin/env python3
"""Dev tool: make the web copies of Paper Ski's printed art. Usage: python3 -I scripts/optimize-art.py

Reads the full-size originals in public/assets/art/ (Ashe's art batch: kept out of git and out of dist/) and writes
small WebP copies into public/art/, which Vite ships with the game. Needs Pillow and numpy.

  sky-alpine-range.webp     the origami mountain range cut out of the skybox (alpha), the far ridge of every run
  poster-paper-ski.webp     the key-art poster for the title card (768x1152)
  banner-finish-arch.webp   the FINISH cloth, cropped to the cloth (printed on the finish arch card)
  tex-paper-kraft.webp      tileable kraft card, 512 (ramp flaps, the arch posts, the pennant and bunting poles)
  tex-paper-linen.webp      tileable linen-weave paper, 512 (a faint tooth in the snow sheet)
  tex-paper-watercolor-pine.webp  tileable watercolour wash, 512 (printed on the pine tiers)

Tileable textures are resized as a 3x3 tiling and cropped back to the middle tile, so the filter wraps across the
edges and the copy still tiles without a seam (the script checks it). The trail signs are not used (see README).
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'public', 'assets', 'art')
OUT = os.path.join(ROOT, 'public', 'art')


def load(name):
    return Image.open(os.path.join(SRC, name)).convert('RGB')


def save(img, name, quality, **kw):
    path = os.path.join(OUT, name)
    img.save(path, 'WEBP', quality=quality, method=6, **kw)
    print(f'{name:34s} {img.size[0]}x{img.size[1]:<5d} {os.path.getsize(path) / 1024:7.1f} KB')
    return path


def tile_resize(img, size):
    """Resize a tileable texture without breaking the wrap: resize a 3x3 tiling, keep the middle tile."""
    w, h = img.size
    big = Image.new('RGB', (w * 3, h * 3))
    for i in range(3):
        for j in range(3):
            big.paste(img, (i * w, j * h))
    big = big.resize((size * 3, size * 3), Image.LANCZOS)
    return big.crop((size, size, size * 2, size * 2))


def seam(img):
    """Mean step across the wrap edges vs the mean step between neighbouring texels (about 1.0 = seamless)."""
    a = np.asarray(img).astype(float)
    inner = (np.abs(np.diff(a, axis=1)).mean() + np.abs(np.diff(a, axis=0)).mean()) / 2
    edge = (np.abs(a[:, -1] - a[:, 0]).mean() + np.abs(a[-1] - a[0]).mean()) / 2
    return edge / max(inner, 1e-6)


def mountain_range(img):
    """Cut the origami mountain band out of the equirectangular skybox: every texel from the top of the range down to
    its base line becomes card (opaque), the sky above it is cut away; the cut edge keeps a one-texel soft step so it
    is clean, not jagged, when the band is drawn at about one texel per pixel."""
    a = np.asarray(img).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # the sky paper is a cyan blue (G well above R, B above G); the range is lilac, white and violet blue
    sky = np.clip((g - r - 40) / 12, 0, 1) * np.clip((b - g - 14) / 10, 0, 1)
    y0, base = 486, 690                       # the range sits between these rows (clouds are above y0)
    H, W = a.shape[:2]
    alpha = np.zeros((H, W))
    solid = 1 - sky
    for x in range(W):
        col = solid[y0:base, x]
        # the top of the range in this column: the first texel with three solid texels under it
        hit = np.where((col[:-3] > 0.5) & (col[1:-2] > 0.5) & (col[2:-1] > 0.5) & (col[3:] > 0.5))[0]
        top = y0 + (hit[0] if len(hit) else base - y0)
        alpha[top:base, x] = 1
        if top > y0:
            alpha[top - 1, x] = solid[top - 1, x]      # the anti-aliased step of the cut edge
        # the cut-away sky keeps the colour of the card's top edge, so filtering never pulls sky blue into the edge
        # (the range is tinted for golden hour and snowfall: a blue fringe would show there)
        a[:top, x] = a[min(top + 1, base - 1), x]
    band = np.dstack([a, alpha * 255]).astype(np.uint8)[y0:base]
    out = Image.fromarray(band, 'RGBA')
    tops = [int(np.argmax(alpha[y0:base, x] > 0.5)) for x in range(0, W, 64)]
    print(f'  range: rows {y0}-{base}, top of the range at {min(tops)}-{max(tops)} texels into the band')
    return out


def main():
    if not os.path.isdir(SRC):
        sys.exit(f'no originals in {SRC}')
    os.makedirs(OUT, exist_ok=True)
    save(mountain_range(load('skybox-paper-alpine.png')), 'sky-alpine-range.webp', 86, exact=True)
    save(load('poster-paper-ski.png').resize((768, 1152), Image.LANCZOS), 'poster-paper-ski.webp', 84)
    cloth = load('banner-finish-arch.png').crop((0, 36, 1536, 462))           # the cloth only (rows ~35-462)
    save(cloth.resize((1024, round(1024 * cloth.size[1] / cloth.size[0])), Image.LANCZOS), 'banner-finish-arch.webp', 86)
    for name, q in (('tex-paper-kraft', 80), ('tex-paper-linen', 82), ('tex-paper-watercolor-pine', 80)):
        img = load(name + '.png')
        small = tile_resize(img, 512)
        save(small, name + '.webp', q)
        print(f'  seam {name}: original {seam(img):.2f}, copy {seam(small):.2f} (1.0 = seamless)')
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'total public/art: {total / 1024:.0f} KB')


if __name__ == '__main__':
    main()
