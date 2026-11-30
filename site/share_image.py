"""Share images (the picture shown when a page link is posted on LinkedIn, Bluesky, email...).

build.py calls make() for every page. Images are 1200 x 630 PNGs in the site's style and are
cached in .cache/og, so only new or changed pages are drawn again.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

W, H = 1200, 630
PAD = 80
INK, SOFT, GOLD, MINT = (255, 255, 255), (169, 186, 176), (242, 190, 85), (124, 196, 160)
VERSION = "1"  # bump to redraw every image after a design change


class ShareImages:
    def __init__(self, theme: Path, cache: Path, portrait: Path | None, footer: str):
        self.fonts_dir = theme / "static" / "fonts"
        self.cache = cache
        self.cache.mkdir(parents=True, exist_ok=True)
        self.portrait = portrait if portrait and portrait.exists() else None
        self.footer = footer
        try:
            self._font("bricolage.woff2", 40, 800)
            self.ok = True
        except Exception as exc:  # noqa: BLE001 - share images are optional
            print(f"  ! share images switched off (font problem: {exc})")
            self.ok = False

    def _font(self, name: str, size: int, weight: int | None = None, width: int = 100):
        f = ImageFont.truetype(str(self.fonts_dir / name), size)
        if weight is not None:
            axes = {a["name"]: a for a in f.get_variation_axes()}
            values = []
            for key, a in axes.items():
                if key == b"Weight":
                    values.append(weight)
                elif key == b"Width":
                    values.append(width)
                elif key == b"Optical size":
                    values.append(min(a["maximum"], max(a["minimum"], size)))
                else:
                    values.append(a["default"])
            f.set_variation_by_axes(values)
        return f

    @staticmethod
    def _wrap(text: str, font, max_w: int) -> list[str]:
        lines, line = [], ""
        for word in text.split():
            trial = (line + " " + word).strip()
            if font.getlength(trial) <= max_w or not line:
                line = trial
            else:
                lines.append(line)
                line = word
        if line:
            lines.append(line)
        return lines

    def _background(self) -> Image.Image:
        base = Image.new("RGB", (W, H), (8, 23, 15))
        glow = Image.new("RGB", (W, H), (26, 77, 61))
        mask = ImageOps.invert(Image.radial_gradient("L")).resize((1700, 1300)).crop((150, 230, 150 + W, 230 + H))
        img = Image.composite(glow, base, mask.point(lambda v: int(v * 0.95)))
        # faint contour rings, like a topographic map, in the top-right corner
        rings = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(rings)
        for r in range(70, 900, 46):
            d.ellipse((1080 - r, 90 - r * 0.82, 1080 + r, 90 + r * 0.82), outline=(124, 196, 160, 20), width=2)
        img.paste(rings, (0, 0), rings)
        return img

    def make(self, out_dir: Path, key: str, title: str, kicker: str = "", sub: str = "", portrait: bool = False,
             photo: Path | None = None) -> str | None:
        """Draw (or reuse) the share image for one page. Returns its file name, or None.

        With a photo (an essay's or op-ed's "image:"), the photo fills the background, darkened so the
        title stays readable, and the picture is saved as JPEG (smaller than PNG for photos)."""
        if not self.ok:
            return None
        photo = photo if photo and photo.exists() else None
        sig = hashlib.sha1("|".join([VERSION, title, kicker, sub, str(portrait), self.footer,
                                     str(self.portrait and self.portrait.stat().st_mtime),
                                     str(photo), str(photo and photo.stat().st_mtime)]).encode()).hexdigest()[:10]
        name = f"{key}-{sig}.{'jpg' if photo else 'png'}"
        cached = self.cache / name
        if not cached.exists():
            img = self._draw(title, kicker, sub, portrait and self.portrait is not None and not photo, photo)
            if photo:
                img.save(cached, "JPEG", quality=86, optimize=True, progressive=True)
            else:
                img.save(cached, optimize=True)
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / name).write_bytes(cached.read_bytes())
        return name

    def _photo_background(self, photo: Path) -> Image.Image:
        with Image.open(photo) as im:
            im = ImageOps.fit(ImageOps.exif_transpose(im).convert("RGB"), (W, H), centering=(0.5, 0.45))
        # dark forest-green wash, strongest on the left where the title sits
        shade = Image.new("RGB", (W, H), (8, 23, 15))
        ramp = Image.linear_gradient("L").rotate(-90, expand=True).resize((W, H))  # 255 on the left -> 0 on the right
        mask = ramp.point(lambda v: int(120 + v * 0.47))                           # 120..240 of 255
        return Image.composite(shade, im, mask)

    def _draw(self, title: str, kicker: str, sub: str, portrait: bool, photo: Path | None = None) -> Image.Image:
        img = self._photo_background(photo) if photo else self._background()
        d = ImageDraw.Draw(img)
        text_w = (W - PAD * 2) - (340 if portrait else 0)

        # header: monogram + name
        d.ellipse((PAD, 62, PAD + 58, 120), fill=MINT)
        mono = self._font("bricolage.woff2", 24, 800)
        d.text((PAD + 29, 91), "NK", font=mono, fill=(13, 28, 23), anchor="mm")
        d.text((PAD + 76, 74), "Naresh Khanal", font=self._font("bricolage.woff2", 28, 700), fill=INK)
        d.text((PAD + 76, 106), "Forest economist", font=self._font("bricolage.woff2", 22, 500), fill=SOFT)

        # title, shrunk until it fits in four lines
        for size in (76, 68, 60, 54, 48, 44, 40):
            tf = self._font("bricolage.woff2", size, 800, 92)
            lines = self._wrap(title, tf, text_w)
            if len(lines) <= 4:
                break
        lines = lines[:4]
        line_h = int(size * 1.08)
        block_h = line_h * len(lines)
        sub_lines = []
        if sub:
            sf = self._font("source-serif.woff2", 28, 400)
            sub_lines = self._wrap(sub, sf, text_w)
            if len(sub_lines) > 2:
                sub_lines = sub_lines[:2]
                while sub_lines[1] and sf.getlength(sub_lines[1] + "…") > text_w:
                    sub_lines[1] = sub_lines[1].rsplit(" ", 1)[0]
                sub_lines[1] = sub_lines[1].rstrip(",;:") + "…"
        kick_h = 44 if kicker else 0
        total = kick_h + block_h + (24 + 38 * len(sub_lines) if sub_lines else 0)
        y = max(170, (H - total) // 2 + 20)
        if kicker:
            kf = self._font("bricolage.woff2", 22, 700)
            k = kicker.upper()
            while kf.getlength(k) > text_w and len(k) > 10:
                k = k[:-2]
            d.text((PAD, y), k, font=kf, fill=GOLD)
            y += kick_h
        for ln in lines:
            d.text((PAD, y), ln, font=tf, fill=INK)
            y += line_h
        if sub_lines:
            y += 24
            for ln in sub_lines:
                d.text((PAD, y), ln, font=sf, fill=(201, 214, 207))
                y += 38

        # footer: gold rule + address
        d.rounded_rectangle((PAD, H - 74, PAD + 64, H - 68), radius=3, fill=GOLD)
        d.text((PAD + 82, H - 71), self.footer, font=self._font("bricolage.woff2", 22, 500), fill=SOFT, anchor="lm")

        if portrait:
            size_p = 300
            ph = ImageOps.fit(Image.open(self.portrait).convert("RGB"), (size_p, size_p), centering=(0.5, 0.3))
            m = Image.new("L", (size_p, size_p), 0)
            ImageDraw.Draw(m).ellipse((0, 0, size_p, size_p), fill=255)
            cx, cy = W - PAD - size_p // 2, H // 2 + 10
            d.ellipse((cx - size_p // 2 - 10, cy - size_p // 2 - 10, cx + size_p // 2 + 10, cy + size_p // 2 + 10), outline=GOLD, width=4)
            img.paste(ph, (cx - size_p // 2, cy - size_p // 2), m)
        return img
