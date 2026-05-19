"""Make the AI-generated SINFLUENCER logo deploy-ready.

What this does, in one pass:
  1. Open the raw 1024x1024 PNG.
  2. Use luminance as the alpha channel — black pixels become fully
     transparent, bright red pixels stay opaque. Anti-aliased edges keep
     their soft falloff so the logo doesn't fringe.
  3. Crop the icon-only top half away from the "SINFLUENCER" wordmark,
     trim transparent margins so the icon fills the box.
  4. Export at:
        sinfluencer-logo.png    (512×512, full mark — used in nav/footer)
        sinfluencer-icon.png    (192×192, icon only — for square favicons)
        sinfluencer-favicon.png ( 64× 64, icon only — small fallback)

Usage:  python assets/process-logo.py
"""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).parent
RAW  = HERE / "sinfluencer-logo-raw.png"
if not RAW.exists():
    raise SystemExit(f"missing {RAW} — drop the AI-generated PNG there first")

# -- 1) load + RGBA + luminance alpha ------------------------------------
img = Image.open(RAW).convert("RGBA")
W, H = img.size
print(f"loaded {RAW.name}  {W}x{H}")

# Use the max channel as the alpha — pure black -> 0 (transparent),
# pure red -> 255 (opaque), grey edges -> partial alpha (anti-aliased).
px = img.load()
for y in range(H):
    for x in range(W):
        r, g, b, _ = px[x, y]
        a = max(r, g, b)
        # Hard floor to drop near-black grain to fully transparent
        if a < 18:
            a = 0
        px[x, y] = (r, g, b, a)

# -- 2) trim to the actual content (kill empty margins) ------------------
def trim(im: Image.Image) -> Image.Image:
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im

# Full mark (icon + wordmark, transparent bg)
full = trim(img)
print(f"full mark trimmed to {full.size}")
full_512 = full.copy()
full_512.thumbnail((512, 512), Image.LANCZOS)
full_512.save(HERE / "sinfluencer-logo.png", optimize=True)
print(f"wrote sinfluencer-logo.png  {full_512.size}")

# -- 3) icon-only (top ~62% of original, before the wordmark) ------------
icon = img.crop((0, 0, W, int(H * 0.62)))
icon = trim(icon)
print(f"icon trimmed to {icon.size}")

icon_192 = icon.copy()
icon_192.thumbnail((192, 192), Image.LANCZOS)
icon_192.save(HERE / "sinfluencer-icon.png", optimize=True)
print(f"wrote sinfluencer-icon.png   {icon_192.size}")

icon_64 = icon.copy()
icon_64.thumbnail((64, 64), Image.LANCZOS)
icon_64.save(HERE / "sinfluencer-favicon.png", optimize=True)
print(f"wrote sinfluencer-favicon.png {icon_64.size}")

print("done.")
