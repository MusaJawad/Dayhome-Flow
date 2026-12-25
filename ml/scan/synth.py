"""Makes practice cells that look like a photographed attendance sheet.

Most are built from real handwriting: whole numbers exactly as someone wrote them, and times, names
and words put together from one person's own letters. The rest use handwriting fonts, mainly for
joined-up writing. Every cell is new, so the model never sees the same one twice.
"""
from functools import lru_cache

import cv2
import names
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from alphabet import encode
from data import DATA, Pieces
from prep import prep_cell

MORE_NAMES = """ayaan aarav aisha amira anaya arjun ibrahim yusuf musa zara zoya fatima omar hassan maryam
mateo sofia santiago valentina diego camila lucia thiago linh minh anh kai mei wei jia hiro yuki sakura
chidi amara kwame zainab adaeze olu noor layla leila rami sami elif emre oisin niamh saoirse freya bjorn
ingrid soren chloe zoe theo mila luca leo nora ezra isla wren jude remy ivy finn quinn rowan sage river
gurpreet simran harpreet jasleen manpreet dilshan priya rohan kiran tariq bilal hamza khadija nadia""".split()
MORE_LAST = """rahim rahman noor haddad singh kaur gill dhillon sidhu khan ahmed ali hussain malik patel sharma
nguyen tran pham le wong chan chen li wang zhang kim park garcia silva santos reyes cruz petrov novak olsen
boateng mensah okafor adeyemi osei tremblay gagnon roy cote macdonald oconnor""".split()
TIGHT = 0.3  # Share of cells from forms with rows as short as the writing.
ABSENT = ["absent", "abs", "a", "away", "sick", "absent", "a"]
OFF = ["x", "x", "x", "off", "closed", "-", "u"]


class Writers:
    """Real handwriting, sorted so that one person's letters can be used together."""

    def __init__(self, split):
        self.split = split
        self.numbers, self.letters = Pieces(f"numbers-{split}"), Pieces(f"letters-{split}")
        self.numbers_by, self.letters_by, self.by_letter = {}, {}, {}
        for i, w in enumerate(self.numbers.writers):
            self.numbers_by.setdefault(w, []).append(i)
        for i, (c, w) in enumerate(zip(self.letters.texts, self.letters.writers)):
            self.letters_by.setdefault(w, {}).setdefault(c, []).append(i)
            self.by_letter.setdefault(c, []).append(i)
        self.people = sorted(self.letters_by)
        self.fonts = sorted((DATA / "fonts" / ("train" if split == "train" else "test")).glob("*.ttf"))
        self.print = sorted((DATA / "fonts" / "print").glob("*.ttf"))


@lru_cache(64)
def open_font(path, size, weight):
    font = ImageFont.truetype(path, size)
    if weight is not None:
        try:
            axes = font.get_variation_axes()
            font.set_variation_by_axes([a["minimum"] + weight * (a["maximum"] - a["minimum"]) if b"eight" in a["name"] else a["default"] for a in axes])
        except OSError:
            pass  # Not a variable font.
    return font


def time_text(rng):
    hour = int(rng.integers(5, 20))
    minute = int(rng.integers(0, 60)) if rng.random() < 0.5 else int(rng.integers(0, 12)) * 5
    shown = hour if rng.random() < 0.06 else hour % 12 or 12
    text = f"{shown:02}" if rng.random() < 0.08 else f"{shown}"
    if rng.random() > 0.06:  # Otherwise, just the hour.
        text += f"{rng.choice([':', '.', '', '-'], p=[0.78, 0.08, 0.07, 0.07])}{minute:02}"
    if rng.random() < 0.4:
        ap = "am" if hour < 12 else "pm"
        text += rng.choice([ap, ap[0], f"{ap[0]}.m.", f"{ap[0]}.m"], p=[0.62, 0.12, 0.2, 0.06])
        if rng.random() < 0.35:
            text = text.replace("a", " a").replace("p", " p")
        text = text.upper() if rng.random() < 0.35 else text
    return text


def read_names(kind):
    """The package's own lists. Its helper functions read the whole file again for every name."""
    return [line.split()[0].title() for line in open(names.FILES[kind])]


FIRST, LAST = read_names("first:female") + read_names("first:male"), read_names("last")


def name_text(rng):
    first = FIRST[int(len(FIRST) * rng.random() ** 2)] if rng.random() < 0.55 else str(rng.choice(MORE_NAMES)).title()
    last = LAST[int(len(LAST) * rng.random() ** 2)] if rng.random() < 0.6 else str(rng.choice(MORE_LAST)).title()
    form = rng.random()
    text = first if form < 0.4 else f"{first} {last}" if form < 0.75 else f"{first} {last[0]}" if form < 0.9 else f"{first} {last[0]}."
    look = rng.random()
    return text.lower()[:24] if look < 0.12 else text.upper()[:24] if look < 0.2 else text[:24]


def sample_text(rng):
    r = rng.random()
    if r < 0.5:
        return time_text(rng)
    if r < 0.65:
        value = int(rng.integers(2, 48)) / 4 if rng.random() < 0.8 else int(rng.integers(10, 600)) / 10
        return f"{value:g}" if rng.random() < 0.85 else f"{value:.2f}"
    if r < 0.73:
        text = str(rng.choice(ABSENT if rng.random() < 0.65 else OFF))
        return text.upper() if rng.random() < 0.25 else text
    return name_text(rng)


# ---- Real handwriting -------------------------------------------------------------------------

def real_number(w, rng):
    """A number exactly as someone wrote it. Often made into a time by adding a colon between two digits."""
    i = int(rng.integers(len(w.numbers)))
    ink, text = w.numbers[i], str(w.numbers.texts[i])
    if rng.random() < 0.25:
        return ink, text

    # Digits that don't touch can be told apart, so the colon goes where it belongs.
    count, _, stats, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)
    spans = sorted((int(x), int(x + bw)) for x, y, bw, bh, area in stats[1:] if area > 40)
    merged = []
    for a, b in spans:
        if merged and a < merged[-1][1] - 2:
            merged[-1][1] = max(b, merged[-1][1])
        else:
            merged.append([a, b])
    if len(merged) != len(text):
        return ink, text
    if rng.random() < 0.2:  # Hours, such as 8.5 or 10.25.
        whole, part = int(rng.integers(1, 3)), int(rng.integers(1, 3))
        start = int(rng.integers(0, len(text) - 1))
        split, end = min(start + whole, len(text) - 1), min(start + whole + part, len(text))
        if end > split and text[start] != "0":
            return join_with(".", ink, merged, start, split, end, rng), f"{text[start:split]}.{text[split:end]}"
    runs = [(s, n) for n in (3, 4) for s in range(len(text) - n + 1)
            if 1 <= int(text[s:s + n - 2]) <= 12 and text[s] != "0" and int(text[s + n - 2:s + n]) < 60]
    if not runs:
        return ink, text
    start, n = runs[rng.integers(len(runs))]
    text, split = text[start:start + n], start + n - 2
    if rng.random() < 0.07:
        return ink[:, merged[start][0]:merged[start + n - 1][1]], text
    sep = str(rng.choice([":", ".", "-"], p=[0.86, 0.08, 0.06]))
    return join_with(sep, ink, merged, start, split, start + n, rng), text[:n - 2] + sep + text[n - 2:]


def join_with(mark, ink, spans, start, split, end, rng):
    """The digits from start to end, with a mark drawn in before split."""
    left, right = ink[:, spans[start][0]:spans[split - 1][1]], ink[:, spans[split][0]:spans[end - 1][1]]
    body = np.flatnonzero(right.any(1))
    drawn = small_mark(mark, len(ink), int(body[-1]), max(20, int(body[-1] - body[0])), rng)
    space = [np.zeros((len(ink), int(rng.integers(0, 12))), np.uint8) for _ in range(2)]
    return np.hstack([left, space[0], drawn, space[1], right])


def small_mark(c, height, base, tall, rng):
    """A colon, dot, dash or apostrophe, drawn the quick way people draw them."""
    r = max(2, int(rng.integers(2, 6)))
    wide = int(tall * rng.uniform(0.2, 0.45)) if c == "-" else 2 * r + int(rng.integers(2, 9))
    out = np.zeros((height, wide), np.uint8)
    for at in {":": (rng.uniform(0.02, 0.25), rng.uniform(0.45, 0.8)), ".": (rng.uniform(-0.02, 0.08),), "'": (rng.uniform(0.85, 1),), "-": (rng.uniform(0.35, 0.55),)}[c]:
        y = int(base - tall * at)
        if c == "-":
            cv2.line(out, (1, y), (wide - 2, y + int(rng.integers(-3, 4))), 255, r)
            continue
        x = wide // 2 + int(rng.integers(-1, 2))
        flick = (int(rng.integers(-3, 3)), int(rng.integers(0, 8 if c != "'" else 14)))
        if c == "." and rng.random() < 0.2:  # A quick dot often comes out more like a comma.
            flick = (-int(rng.integers(1, 8)), int(tall * rng.uniform(0.1, 0.28)))
        cv2.line(out, (x, y), (x + flick[0], y + flick[1]), 255, r)
    return out


def from_letters(text, w, rng):
    """Words and times put together from one person's own letters."""
    mine = w.letters_by[w.people[rng.integers(len(w.people))]]
    canvas = np.zeros((190, 90 * len(text) + 80), np.uint8)
    base, x, tall = 115, 20, 48
    gap = rng.normal(5, 5) if rng.random() < 0.8 else rng.uniform(-8, 0)  # Some people let their letters touch.
    drift, jitter = rng.uniform(-0.06, 0.06), rng.uniform(0, 3)
    for c in text:
        if c == " ":
            x += int(rng.integers(14, 32))
            continue
        line = int(base + drift * x + rng.normal(0, jitter))
        if c in ":.-'":
            mark = small_mark(c, 190, line, tall, rng)
            canvas[:, x:x + mark.shape[1]] |= mark
            x += mark.shape[1] + int(rng.integers(-2, 8))
            continue
        options = mine.get(c) or w.by_letter[c]
        ink = w.letters[options[rng.integers(len(options))]]
        if c in "17" and rng.random() < 0.2:
            ink = restyle(ink, c, rng)
        h, gw = ink.shape
        if h > 85 or gw > 85:
            ink = cv2.resize(ink, None, fx=80 / max(h, gw), fy=80 / max(h, gw), interpolation=cv2.INTER_AREA)
            h, gw = ink.shape
        if c.isdigit():
            tall = h
        top = min(190 - h, max(0, line - h + (int(h * 0.32) if c in "gjpqy" else 0)))
        x = max(0, x)
        np.maximum(canvas[top:top + h, x:x + gw], ink, out=canvas[top:top + h, x:x + gw])
        x += gw + int(gap + rng.normal(0, 2))
    return canvas


def restyle(ink, c, rng):
    """Some people cross their sevens, or give a one a flag and a foot. American forms rarely show it."""
    ink = np.pad(ink, ((0, 0), (8, 8)))
    h, w = ink.shape
    thick = max(2, int(rng.integers(3, 7)))
    if c == "7":
        y = int(h * rng.uniform(0.42, 0.6))
        xs = np.flatnonzero(ink[y])
        if len(xs):
            half = int(rng.integers(7, 13))
            cv2.line(ink, (int(xs.mean()) - half, y + int(rng.integers(-2, 3))), (int(xs.mean()) + half, y + int(rng.integers(-4, 2))), 255, thick)
    else:
        xs = np.flatnonzero(ink[min(3, h - 1)])
        if len(xs):
            cv2.line(ink, (int(xs.mean()), 2), (max(0, int(xs.mean()) - int(rng.integers(6, 13))), int(h * rng.uniform(0.15, 0.32))), 255, thick)
        if rng.random() < 0.3:
            xs = np.flatnonzero(ink[max(0, h - 4)])
            if len(xs):
                cv2.line(ink, (max(0, int(xs.mean()) - 8), h - 3), (min(w - 1, int(xs.mean()) + 8), h - 3), 255, thick)
    return ink


# ---- Fonts ------------------------------------------------------------------------------------

def from_font(text, w, rng):
    pool = w.print if rng.random() < 0.04 else w.fonts
    font = open_font(str(pool[rng.integers(len(pool))]), int(rng.choice([60, 68, 76])), float(rng.choice([0, 0.35, 0.7])))
    left, top, right, bottom = font.getbbox(text)
    loose = rng.random() < 0.5  # Letters drift instead of sitting on a perfect line.
    image = Image.new("L", (int(right - min(left, 0)) + 60 + 4 * len(text), int(bottom - min(top, 0)) + 40), 0)
    pen, x, y = ImageDraw.Draw(image), 25.0 - min(left, 0), 15 - min(top, 0)
    if not loose:
        pen.text((x, y), text, font=font, fill=255)
        return np.asarray(image).copy()
    spread = rng.uniform(0, 3)
    for c in text:
        pen.text((x, y + rng.uniform(-2.5, 2.5)), c, font=font, fill=255)
        x += font.getlength(c) + rng.uniform(-0.6, 1) * spread
    return np.asarray(image).copy()


# ---- Pen, paper and camera ----------------------------------------------------------------------

def change_pen(ink, rng):
    """Draws the same strokes with a different pen, from a fine ballpoint to a marker."""
    if len(ink) > 56:  # Finding the middle of each stroke is slow on big pictures.
        ink = cv2.resize(ink, None, fx=56 / len(ink), fy=56 / len(ink), interpolation=cv2.INTER_AREA)
    smooth = cv2.GaussianBlur(np.pad(ink, 6), (0, 0), 1)
    middle = cv2.ximgproc.thinning(((smooth > 110) * 255).astype(np.uint8))
    size = int(rng.choice([2, 3, 4, 5, 6, 8], p=[0.16, 0.27, 0.24, 0.16, 0.1, 0.07]))
    drawn = cv2.dilate(middle, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))
    return cv2.GaussianBlur(drawn, (0, 0), 0.7)


def waves(h, w, cell, rng):
    """Smooth random bumps from -1 to 1."""
    small = rng.uniform(-1, 1, (h // cell + 2, w // cell + 2)).astype(np.float32)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)


def bend(ink, rng):
    """Slant, tilt and a slight wobble, so no two copies of a letter look the same."""
    h, w = ink.shape
    shear = rng.uniform(-0.25, 0.25) if rng.random() < 0.6 else rng.uniform(-0.45, 0.6)
    turn = np.deg2rad(rng.uniform(-6, 6))
    stretch = rng.uniform(0.72, 1.2)
    m = np.float32([[stretch, -shear, 0], [np.tan(turn), 1, 0]])
    ends = m @ np.float32([[0, w, 0, w], [0, 0, h, h], [1, 1, 1, 1]])
    m[:, 2] = 3 - ends.min(1)
    size = np.ceil(ends.max(1) - ends.min(1)).astype(int) + 6
    ink = cv2.warpAffine(ink, m, (int(size[0]), int(size[1])))
    if rng.random() < 0.5:
        h, w = ink.shape
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        cell, by = int(rng.integers(18, 45)), rng.uniform(0.8, 3.2)
        ink = cv2.remap(ink, xs + by * waves(h, w, cell, rng), ys + by * waves(h, w, cell, rng), cv2.INTER_LINEAR)
    return ink


def trim(ink):
    ys, xs = np.flatnonzero((ink > 60).any(1)), np.flatnonzero((ink > 60).any(0))
    return ink[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] if len(ys) else None


def draw(rng, w):
    r = rng.random()
    if r < 0.3:
        return real_number(w, rng)
    text = sample_text(rng)
    return (from_letters(text, w, rng) if r < 0.68 else from_font(text, w, rng)), text


def form_text(rng):
    """What goes in one box of the agency's monthly form: a time to the nearest five minutes, or a mark."""
    if rng.random() < 0.2:
        return str(rng.choice(["a", "x", "u"], p=[0.35, 0.4, 0.25]))
    hour, minute = int(rng.integers(6, 19)), int(rng.integers(0, 12)) * 5 if rng.random() < 0.85 else int(rng.integers(0, 60))
    return f"{hour % 12 or 12}{rng.choice([':', '.', '-', ''], p=[0.82, 0.08, 0.04, 0.06])}{minute:02}"


def in_tight_row(ink, rng, w):
    """A box from a form whose rows are as short as the writing. The lines above and below cut into it, and the
    rows on either side run in. The app then separates them, so this follows ownRows and the erasing in table.ts."""
    ih, iw = ink.shape
    row = max(12, int(ih * rng.uniform(0.78, 1.25)))
    pad = int(iw * rng.uniform(0.05, 0.5)) + 4
    page = np.zeros((row * 3, iw + 2 * pad), np.uint8)
    own = np.zeros_like(page)

    def write(page, what, middle, left):
        top = int(middle - len(what) / 2 + rng.normal(0, 0.09) * row)
        a, b = max(0, top), min(len(page), top + len(what))
        c, d = max(0, left), min(page.shape[1], left + what.shape[1])
        if b > a and d > c:
            page[a:b, c:d] = np.maximum(page[a:b, c:d], what[a - top:b - top, c - left:d - left])

    for middle in (row * 0.5, row * 2.5):
        if rng.random() < 0.75:
            near = trim(from_letters(form_text(rng), w, rng))
            if near is not None:
                tall = max(8, int(ih * rng.uniform(0.85, 1.15)))
                near = cv2.resize(near, (max(4, int(near.shape[1] * tall / len(near))), tall), interpolation=cv2.INTER_AREA)
                write(page, near, middle, int(pad + rng.uniform(-0.25, 0.4) * iw))
    write(own, ink, row * 1.5, pad)
    page = np.maximum(page, own)

    # Erase both lines, leaving the half that a stroke runs into.
    half = max(1, round(ih * rng.uniform(0.025, 0.075)))
    for line in (row, row * 2):
        above, below = page[line - half - 1] > 65, page[line + half] > 65
        page[line - half:line][:, ~above] = 0
        page[line:line + half][:, ~below] = 0

    # A stroke belongs to the row holding most of it. Rows that run together are split at the line.
    count, labels, _, _ = cv2.connectedComponentsWithStats((page > 65).astype(np.uint8), connectivity=8)
    shares = np.stack([np.bincount(labels[r * row:(r + 1) * row].ravel(), minlength=count) for r in range(3)])
    owner = shares.argmax(0)
    owner[np.sort(shares, 0)[1] > shares.sum(0) * 0.3] = -1
    owner[0] = -1
    whose = owner[labels]
    inside = np.zeros(page.shape, bool)
    inside[row:row * 2] = True
    page[~((whose == 1) | ((whose == -1) & inside))] = 0
    ys = np.flatnonzero((whose == 1).any(1))
    top, bottom = (min(row, ys[0] - 2), max(row * 2, ys[-1] + 3)) if len(ys) else (row, row * 2)
    page = page[max(0, top):bottom]
    if ((page > 65) & (own[max(0, top):bottom] > 65)).sum() < 0.8 * (ink > 65).sum():
        return None  # Too much was cut off to still say what it was.
    return page


def make_cell(rng, w, drawn=None, tight=None):
    """One practice cell and its text, or None if the writing got lost."""
    if tight is None:
        tight = drawn is None and rng.random() < TIGHT
    if tight and drawn is None and rng.random() < 0.7:
        text = form_text(rng)
        drawn = (from_letters if rng.random() < 0.7 else from_font)(text, w, rng), text
    ink, text = drawn or draw(rng, w)
    ink = trim(ink)
    if ink is None:
        return None
    if rng.random() < 0.6:
        ink = change_pen(ink, rng)
    ink = trim(bend(ink, rng))
    if ink is None:
        return None
    ih, iw = ink.shape

    if tight:
        cell = in_tight_row(ink, rng, w)
        return None if cell is None else photograph(cell.astype(np.float32), ih, text, rng)

    # Place it in a box, a little off center. Small boxes leave little room.
    ch, cw = int(ih * rng.uniform(1.12, 3)), int(iw * rng.uniform(1.04, 2)) + 8
    y, x = int(rng.uniform(0.05, 0.95) * (ch - ih)), int(rng.uniform(0.02, 0.8) * (cw - iw))
    cell = np.zeros((ch, cw), np.float32)
    cell[y:y + ih, x:x + iw] = ink
    if text[-1] in "mM" and rng.random() < 0.2:  # The end of "am" ran over the line and was cut off.
        cell[:, x + int(iw * rng.uniform(0.88, 1)):] = 0
    if rng.random() < 0.12:  # The end of the box on the left ran over into this one.
        piece = w.letters[int(rng.integers(len(w.letters)))]
        piece = piece[:, int(piece.shape[1] * rng.uniform(0.3, 0.8)):]
        ph, inset = min(ch, max(4, int(ih * rng.uniform(0.3, 0.7)))), int(rng.uniform(0, 0.12) * ih)
        pw = max(2, int(piece.shape[1] * ph / piece.shape[0]))
        cell = np.pad(cell, ((0, 0), (max(0, inset + pw + int(rng.uniform(0.15, 0.6) * ih) - x), 0)))
        cw = cell.shape[1]
        top = min(ch - ph, max(0, y + int(rng.uniform(-0.2, 0.7) * ih)))
        cell[top:top + ph, inset:inset + pw] = np.maximum(cell[top:top + ph, inset:inset + pw], cv2.resize(piece, (pw, ph)))
    if rng.random() < 0.25:  # Traces of the ruled line that weren't fully removed.
        t, dark = int(rng.integers(1, 4)), rng.uniform(60, 220)
        if rng.random() < 0.5:
            cell[:, :t] = np.maximum(cell[:, :t], dark)
        else:
            cell[ch - t:] = np.maximum(cell[ch - t:], dark)
    if rng.random() < 0.12:  # A gap where a removed line crossed the writing.
        gx = int(rng.integers(0, cw))
        cell[:, gx:gx + int(rng.integers(1, 5))] = 0
    return photograph(cell, ih, text, rng)


def photograph(cell, ih, text, rng):
    """The camera, the paper and the app's own clean-up. The writing ends up 11 to 60 pixels tall."""
    ch, cw = cell.shape
    shrink = min(1.0, float(np.exp(rng.uniform(np.log(11), np.log(60)))) / ih)
    cell = cv2.resize(cell, (max(6, int(cw * shrink)), max(6, int(ch * shrink))), interpolation=cv2.INTER_AREA)
    if rng.random() < 0.65:
        cell = cv2.GaussianBlur(cell, (0, 0), rng.uniform(0.3, 1.2))
    peak = np.percentile(cell[cell > 40], 90) if (cell > 40).any() else 255
    noise = rng.uniform(1, 9)
    if rng.random() < 0.3:  # Pencil: faint and grainy, then darkened by the app, which darkens the paper's grain too.
        grain = rng.normal(0, 1, cell.shape).astype(np.float32)
        grain = cv2.GaussianBlur(grain, (0, 0), rng.uniform(0.4, 1.1))
        cell *= np.clip(1 + rng.uniform(0.1, 0.45) * grain / max(1e-3, grain.std()), 0.15, 1.6)
        cell *= rng.uniform(85, 170) / peak
        noise = rng.uniform(4, 16)
    else:
        cell *= rng.uniform(125, 235) / peak
    if rng.random() < 0.35:  # Ink that fades and skips.
        cell *= 1 - rng.uniform(0.1, 0.45) * np.abs(waves(*cell.shape, 9, rng))
    cell += rng.normal(0, noise, cell.shape)
    gray = np.clip(250 - cell, 0, 255).astype(np.uint8)
    if rng.random() < 0.4:
        gray = cv2.imdecode(cv2.imencode(".jpg", gray, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(45, 92))])[1], 0)
    out, has_ink = prep_cell(gray, min_kept=0.7)
    return ((out * 255).clip(0, 255).astype(np.uint8), text.lower()) if has_ink else None


def make_many(rng, writers, count):
    images, texts = [], []
    while len(texts) < count:
        cell = make_cell(rng, writers)
        if cell:
            images.append(cell[0])
            texts.append(encode(cell[1]))
    return np.stack(images), texts


if __name__ == "__main__":  # A quick look at what the model is given: writes practice.png.
    rng, w, rows = np.random.default_rng(), Writers("train"), []
    while len(rows) < 80:
        if cell := make_cell(rng, w, tight=len(rows) >= 40):
            image = cv2.copyMakeBorder(255 - cell[0], 2, 14, 2, 2, cv2.BORDER_CONSTANT, value=255)
            cv2.putText(image, cell[1], (4, 52), 0, 0.4, 90, 1, cv2.LINE_AA)
            rows.append(image)
    cv2.imwrite("practice.png", np.vstack([np.hstack(rows[i:i + 5]) for i in range(0, 80, 5)]))
    print("Saved practice.png")
