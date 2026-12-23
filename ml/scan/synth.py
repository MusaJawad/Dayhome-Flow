"""Makes training cells: real handwritten characters from EMNIST, plus handwriting fonts.

    python synth.py --emnist DIR --fonts DIR --out DIR --count 200000 --seed 1
"""
import argparse
import gzip
from multiprocessing import Pool
from pathlib import Path

import cv2
import names
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from alphabet import HEIGHT, WIDTH, encode
from prep import prep_cell

CLASSES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
MORE_NAMES = """ayaan aarav aisha amira anaya arjun ibrahim yusuf musa zara zoya fatima omar hassan maryam
mateo sofia santiago valentina diego camila lucia thiago linh minh anh kai mei wei jia hiro yuki sakura
chidi amara kwame zainab adaeze olu noor layla leila rami sami elif emre oisin niamh saoirse freya bjorn
ingrid soren chloe zoe theo mila luca leo nora ezra isla wren jude remy ivy finn quinn rowan sage river
gurpreet simran harpreet jasleen manpreet dilshan priya rohan kiran tariq bilal hamza khadija nadia""".split()
ABSENT = ["absent", "abs", "a", "away", "sick", "absent", "a"]
OFF = ["x", "x", "off", "closed", "-", "n/a".replace("/", "")]

FONTS, PRINT, GLYPHS = [], [], {}


def load(emnist, fonts, split="train"):
    def idx(name, header):
        with gzip.open(Path(emnist) / f"byclass-{split}-{name}.gz", "rb") as f:
            return np.frombuffer(f.read(), np.uint8, offset=header)

    labels = idx("labels-idx1", 8)
    images = idx("images-idx3", 16).reshape(-1, 28, 28).transpose(0, 2, 1)  # Stored sideways.
    for i, c in enumerate(CLASSES):
        GLYPHS[c] = images[np.flatnonzero(labels == i)[:9000]].copy()
    folder = Path(fonts)
    FONTS.extend(sorted((folder / ("train" if split == "train" else "test")).glob("*.ttf")))
    PRINT.extend(sorted((folder / "print").glob("*.ttf")))


def sample_text(rng):
    r = rng.random()
    if r < 0.5:
        hour = int(rng.integers(5, 20))
        minute = int(rng.integers(0, 60)) if rng.random() < 0.6 else int(rng.integers(0, 12)) * 5
        shown = hour if rng.random() < 0.06 else hour % 12 or 12
        sep = rng.choice([":", ".", ""], p=[0.86, 0.09, 0.05])
        text = f"{shown:02}" if rng.random() < 0.08 else f"{shown}"
        if rng.random() < 0.06:
            pass  # Just the hour.
        else:
            text += f"{sep}{minute:02}"
        if rng.random() < 0.42:
            ap = "am" if hour < 12 else "pm"
            text += rng.choice([ap, f" {ap}", ap[0], ap.upper()], p=[0.5, 0.2, 0.1, 0.2])
        return text
    if r < 0.6:
        value = int(rng.integers(2, 48)) / 4
        return f"{value:g}" if rng.random() < 0.85 else f"{value:.2f}"
    if r < 0.69:
        text = str(rng.choice(ABSENT if rng.random() < 0.65 else OFF))
        return text.upper() if rng.random() < 0.2 else text
    first = names.get_first_name() if rng.random() < 0.6 else str(rng.choice(MORE_NAMES)).title()
    last = names.get_last_name()
    form = rng.random()
    text = first if form < 0.4 else f"{first} {last}" if form < 0.75 else f"{first} {last[0]}" if form < 0.9 else f"{first} {last[0]}."
    return text.lower() if rng.random() < 0.12 else text[:24]


def from_glyphs(text, rng):
    """A line of real handwritten characters, sized the way letters sit on a line."""
    tall = int(rng.integers(34, 54))
    canvas = np.zeros((tall * 2, len(text) * tall + 60), np.uint8)
    x, base = 12, int(tall * 1.4)
    gap = rng.uniform(-0.02, 0.14) * tall
    for c in text:
        if c == " ":
            x += int(tall * rng.uniform(0.3, 0.6))
            continue
        if c in ":.-'":
            r = max(2, int(tall * rng.uniform(0.045, 0.085)))
            spots = {":": (0.18, 0.55), ".": (0.03,), "'": (0.92,), "-": (0.42,)}[c]
            for s in spots:
                cy = base - int(tall * (s + rng.uniform(-0.05, 0.05)))
                if c == "-":
                    cv2.line(canvas, (x, cy), (x + tall // 3, cy + int(rng.integers(-3, 4))), 255, r)
                else:
                    cv2.ellipse(canvas, (x + r, cy), (r, int(r * rng.uniform(1, 1.7))), 0, 0, 360, 255, -1)
            x += (tall // 3 if c == "-" else 2 * r) + int(tall * 0.08)
            continue
        glyph = GLYPHS[c][rng.integers(len(GLYPHS[c]))]
        ys, xs = np.nonzero(glyph > 60)
        if len(ys) == 0:
            continue
        glyph = glyph[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        size = 0.64 if c in "acemnorsuvwxz" else 0.95
        drop = 0.28 if c in "gjpqy" else 0
        gh = max(6, int(tall * size * rng.uniform(0.88, 1.1)))
        gw = max(3, int(glyph.shape[1] * gh / glyph.shape[0] * rng.uniform(0.85, 1.15)))
        gw = min(gw, int(tall * 1.1))
        glyph = cv2.resize(glyph, (gw, gh), interpolation=cv2.INTER_CUBIC)
        top = base - gh + int(tall * (drop + rng.uniform(-0.05, 0.05)))
        area = canvas[top:top + gh, x:x + gw]
        np.maximum(area, glyph[:area.shape[0], :area.shape[1]], out=area)
        x += gw + int(gap + rng.uniform(-0.03, 0.05) * tall)
    canvas = canvas[:, :x + 12]
    k = int(rng.integers(0, 3))
    if k == 1:
        canvas = cv2.dilate(canvas, np.ones((2, 2), np.uint8))
    elif k == 2 and tall > 44:
        canvas = cv2.erode(canvas, np.ones((2, 2), np.uint8))
    return canvas


def from_font(text, rng):
    pool = PRINT if rng.random() < 0.08 else FONTS
    font = ImageFont.truetype(str(pool[rng.integers(len(pool))]), int(rng.integers(34, 60)))
    if rng.random() < 0.5:  # Letters drift instead of sitting on a perfect line.
        parts = [(c, font.getlength(c)) for c in text]
        image = Image.new("L", (int(sum(p[1] for p in parts) + 60 + 3 * len(text)), 130), 0)
        pen, x = ImageDraw.Draw(image), 20.0
        spread = rng.uniform(0, 3)
        for c, width in parts:
            pen.text((x, 25 + rng.uniform(-2.5, 2.5)), c, font=font, fill=255)
            x += width + rng.uniform(-0.5, 1) * spread
    else:
        image = Image.new("L", (int(font.getlength(text)) + 60, 130), 0)
        ImageDraw.Draw(image).text((20, 25), text, font=font, fill=255)
    out = np.asarray(image).copy()
    if rng.random() < 0.3:
        out = cv2.dilate(out, np.ones((2, 2), np.uint8))
    return out


def make_cell(text, rng):
    ink = from_glyphs(text, rng) if rng.random() < 0.5 else from_font(text, rng)
    ys, xs = np.nonzero(ink > 60)
    if len(ys) == 0:
        return None
    ink = ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    ih, iw = ink.shape

    # Slant and tilt.
    shear, turn = rng.uniform(-0.3, 0.3), np.deg2rad(rng.uniform(-5, 5))
    m = np.float32([[1, shear, 0], [np.tan(turn), 1, 0]])
    ends = m @ np.float32([[0, iw, 0, iw], [0, 0, ih, ih], [1, 1, 1, 1]])
    m[:, 2] = -ends.min(1)
    size = np.ceil(ends.max(1) - ends.min(1)).astype(int) + 1
    ink = cv2.warpAffine(ink, m, (int(size[0]), int(size[1])))
    ih, iw = ink.shape

    # Place it in a cell, photographed small or large, a little off center.
    ch, cw = int(ih * rng.uniform(1.25, 3.4)), int(iw * rng.uniform(1.06, 2.2)) + 8
    cell = np.zeros((ch, cw), np.float32)
    y, x = int(rng.uniform(0.1, 0.9) * (ch - ih)), int(rng.uniform(0.02, 0.7) * (cw - iw))
    cell[y:y + ih, x:x + iw] = ink
    if text[-1] in "mM" and rng.random() < 0.2:  # The end of "am" ran over the line and was cut off.
        cell[:, x + int(iw * rng.uniform(0.86, 1)):] = 0
    if rng.random() < 0.16:  # The end of the box on the left ran over into this one.
        piece = from_glyphs(str(rng.choice(list("mmmnaykgr0535"))), rng)
        ys, xs = np.nonzero(piece > 60)
        if len(ys):
            piece = piece[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            piece = piece[:, int(piece.shape[1] * rng.uniform(0, 0.8)):]
            ph = max(4, int(ih * rng.uniform(0.4, 0.8)))
            pw = max(2, int(piece.shape[1] * ph / piece.shape[0]))
            piece = cv2.resize(piece, (pw, ph))
            inset = int(rng.uniform(0, 0.2) * ih)  # Erasing the line leaves a small gap before it.
            room = inset + pw + int(rng.uniform(0.05, 0.6) * ih)
            cell = np.pad(cell, ((0, 0), (max(0, room - x), 0)))
            cw = cell.shape[1]
            top = min(ch - ph, max(0, y + int(rng.uniform(-0.2, 0.7) * ih)))
            cell[top:top + ph, inset:inset + pw] = np.maximum(cell[top:top + ph, inset:inset + pw], piece)
    if rng.random() < 0.25:  # Traces of the ruled line that weren't fully removed.
        t = int(rng.integers(1, 3))
        if rng.random() < 0.5:
            cell[:, 0:t] = np.maximum(cell[:, 0:t], rng.uniform(60, 220))
        else:
            cell[ch - t:, :] = np.maximum(cell[ch - t:, :], rng.uniform(60, 220))
    if rng.random() < 0.15:  # A gap where a removed line crossed the writing.
        gx = int(rng.integers(0, cw))
        cell[:, gx:gx + int(rng.integers(1, 4))] = 0

    shrink = rng.uniform(0.32, 1.0)
    cell = cv2.resize(cell, None, fx=shrink, fy=shrink, interpolation=cv2.INTER_AREA)
    if rng.random() < 0.6:
        cell = cv2.GaussianBlur(cell, (0, 0), rng.uniform(0.3, 1.3))
    cell *= rng.uniform(0.45, 0.95)
    cell += rng.normal(0, rng.uniform(1, 9), cell.shape)
    gray = np.clip(250 - cell, 0, 255).astype(np.uint8)
    if rng.random() < 0.4:
        gray = cv2.imdecode(cv2.imencode(".jpg", gray, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(45, 92))])[1], 0)
    out, has_ink = prep_cell(gray)
    return out if has_ink else None


def job(args):
    seed, count = args
    rng = np.random.default_rng(seed)
    import random
    random.seed(seed)
    x = np.zeros((count, HEIGHT, WIDTH), np.uint8)
    texts = []
    while len(texts) < count:
        text = sample_text(rng)
        cell = make_cell(text, rng)
        if cell is None:
            continue
        x[len(texts)] = np.clip(cell * 255, 0, 255).astype(np.uint8)
        texts.append(text.lower())
    return x, texts


def generate(count, seed, workers=2):
    chunk = 1000
    with Pool(workers) as pool:
        parts = pool.map(job, [(seed * 100003 + i, chunk) for i in range(count // chunk)], chunksize=2)
    return np.concatenate([p[0] for p in parts]), [t for p in parts for t in p[1]]


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--emnist", required=True)
    p.add_argument("--fonts", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--count", type=int, default=100_000)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--split", default="train", choices=["train", "test"])
    a = p.parse_args()
    load(a.emnist, a.fonts, a.split)
    images, texts = generate(a.count, a.seed)
    lengths = np.array([len(encode(t)) for t in texts], np.uint8)
    targets = np.zeros((len(texts), 28), np.uint8)
    for row, t in zip(targets, texts):
        row[:len(t)] = encode(t)
    Path(a.out).mkdir(parents=True, exist_ok=True)
    np.save(f"{a.out}/{a.split}-{a.seed}-x.npy", images)
    np.savez(f"{a.out}/{a.split}-{a.seed}-y.npz", targets=targets, lengths=lengths)
    print(a.split, a.seed, images.shape)
