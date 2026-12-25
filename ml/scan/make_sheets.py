"""Makes practice attendance sheets with known answers.

Every name is made up. Never put a real sheet in this folder: the repository is public.

    python make_sheets.py                                  the eight sheets kept in this repository
    python make_sheets.py --many 60 --seed 1 --out DIR     a larger random set

Get the practice material first (python run.py prepare). It uses fonts the model never trained on, and
half of the random sheets are written with letters by real people it has never seen either.
"""
import argparse
import calendar
import json
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from data import DATA
from synth import Writers, change_pen, from_letters, trim

FONTS, WRITERS = [], []
OUT = Path(__file__).parent / "sheets"
KIDS = [("Ayaan", "Rahim"), ("Sophie", "Tran"), ("Mateo", "Silva"), ("Harper", "Young"), ("Noah", "Bird")]
MORE_KIDS = [("Zoe", "Martin"), ("Omar", "Haddad"), ("Lucas", "Wong"), ("Maya", "Singh"), ("Ella", "Novak"), ("Leo", "Garcia"),
             ("Fatima", "Noor"), ("Ethan", "Clark"), ("Ivy", "Olsen"), ("Kwame", "Boateng"), ("Mila", "Petrov"), ("Jack", "Reid")]
YEAR, MONTH = 2026, 11
PENCIL = (168, 168, 172)
INK = [(28, 38, 92), (30, 30, 34), (20, 60, 120)]


def clock(minutes, rng):
    """A time the way people write it, with the 24-hour value it stands for."""
    hour, minute = divmod(minutes, 60)
    twelve = hour % 12 or 12
    text = rng.choice([f"{twelve}:{minute:02}", f"{twelve}:{minute:02}", f"{twelve}:{minute:02}{'am' if hour < 12 else 'pm'}"])
    return text, f"{hour:02}:{minute:02}"


class Sheet:
    def __init__(self, seed, size=(1650, 1275), kids=KIDS, real=False, pencil=False):
        self.kids, self.real = kids, real
        self.rng = random.Random(seed)
        self.image = Image.new("RGB", size, (252, 251, 247))
        self.pen = ImageDraw.Draw(self.image)
        self.font = str(FONTS[seed % len(FONTS)])
        self.ink = PENCIL if pencil else INK[seed % len(INK)]
        self.print_font = str(DATA / "fonts" / "print" / "Lato-Regular.ttf")
        self.truth = []

    def printed(self, x, y, text, size=24):
        self.pen.text((x, y), text, font=ImageFont.truetype(self.print_font, size), fill=(40, 40, 40))

    def written(self, x, y, text, size=46):
        """Handwriting: each word drifts and tilts a little."""
        size += self.rng.randint(-3, 4)
        if self.real:
            layer = self.real_characters(text, size)
        else:
            font = ImageFont.truetype(self.font, size)
            box = font.getbbox(text)
            layer = Image.new("RGBA", (box[2] + 30, box[3] + 30), (0, 0, 0, 0))
            ImageDraw.Draw(layer).text((12, 8), text, font=font, fill=self.ink + (235,))
        layer = layer.rotate(self.rng.uniform(-3, 3), expand=True, resample=Image.BICUBIC)
        self.image.paste(layer, (x + self.rng.randint(-5, 6), y + self.rng.randint(-5, 5)), layer)

    def real_characters(self, text, size):
        rng = np.random.default_rng(self.rng.randrange(1 << 30))
        line = change_pen(trim(from_letters(text, WRITERS[0], rng)), rng)
        ys, xs = np.nonzero(line > 60)
        line = line[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        tall = max(8, round(size * 0.72 * (1.25 if any(c in "gjpqy" for c in text) else 1)))
        # People squeeze their writing to fit the box.
        wide = min(round(line.shape[1] * tall / line.shape[0]), round(len(text) * size * 0.5) + 12)
        alpha = Image.new("L", (wide + 24, tall + 20), 0)
        alpha.paste(Image.fromarray(line).resize((wide, tall), Image.LANCZOS), (12, 10))
        layer = Image.new("RGBA", alpha.size, self.ink + (0,))
        layer.putalpha(alpha)
        return layer

    def grid(self, xs, ys):
        for x in xs:
            self.pen.line((x, ys[0], x, ys[-1]), fill=(90, 90, 90), width=2)
        for y in ys:
            self.pen.line((xs[0], y, xs[-1], y), fill=(90, 90, 90), width=2)

    def day(self, child, name, day, drop_off="", pick_up="", absent=False, hours=""):
        self.truth.append({"child": child, "name": name, "date": f"{YEAR}-{MONTH:02}-{day:02}", "absent": absent,
                           "drop_off": drop_off, "pick_up": pick_up, "total_hours": hours})

    def save(self, name, tilt=0.0, shadow=False, blur=0.0):
        photo = np.asarray(self.image)[:, :, ::-1].astype(np.float32)
        height, width = photo.shape[:2]
        edge = 60
        photo = cv2.copyMakeBorder(photo, edge, edge, edge, edge, cv2.BORDER_CONSTANT, value=(72, 96, 122))
        h, w = photo.shape[:2]
        corners = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        bend = np.float32([[self.rng.uniform(-1, 1) * tilt * 9, self.rng.uniform(-1, 1) * tilt * 9] for _ in range(4)])
        photo = cv2.warpPerspective(photo, cv2.getPerspectiveTransform(corners, corners + bend), (w, h), borderValue=(72, 96, 122))
        turn = cv2.getRotationMatrix2D((w / 2, h / 2), tilt, 1)
        photo = cv2.warpAffine(photo, turn, (w, h), borderValue=(72, 96, 122))
        if shadow:
            photo *= np.clip(np.linspace(1.05, 0.55, w)[None, :, None] + np.linspace(0.08, -0.1, h)[:, None, None], 0, 1.05)
        if blur:
            photo = cv2.GaussianBlur(photo, (0, 0), blur)
        photo += np.random.default_rng(7).normal(0, 4, photo.shape)
        OUT.mkdir(exist_ok=True)
        cv2.imwrite(str(OUT / f"{name}.jpg"), np.clip(photo, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 78])
        data = {"year": YEAR, "month": MONTH, "children": self.kids, "entries": self.truth}
        (OUT / f"{name}.json").write_text(json.dumps(data, indent=1))


def weekly(name, seed, first_day, spell=lambda first, last: f"{first} {last}", kids=KIDS, real=False, pencil=False, **photo):
    """Children down the side, Monday to Friday across, In and Out in each day."""
    s = Sheet(seed, kids=kids, real=real, pencil=pencil)
    s.printed(60, 40, "DAYHOME SIGN-IN SHEET", 38)
    s.printed(60, 100, "Week of:")
    s.written(190, 78, f"Nov {first_day}")
    xs = [60, 330] + [330 + 126 * i for i in range(1, 11)]
    ys = [170, 220, 265] + [265 + 170 * i for i in range(1, 6)]
    s.grid(xs, ys)
    for d in range(5):
        s.printed(345 + d * 252, 182, f"{['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][d]} {first_day + d}")
        s.printed(360 + d * 252, 230, "In", 20)
        s.printed(486 + d * 252, 230, "Out", 20)
    for i, (first, last) in enumerate(kids):
        y = 265 + i * 170 + 50
        who = spell(first, last)
        s.written(75, y, who, 44)
        for d in range(5):
            x = 338 + d * 252
            roll = s.rng.random()
            if roll < 0.09:
                s.written(x + 70, y, "absent", 40)
                s.day(first, who, first_day + d, absent=True)
            elif roll < 0.16:
                continue  # Not in care that day: left blank.
            else:
                arrive, arrive_24 = clock(s.rng.choice(range(7 * 60, 9 * 60, 5)), s.rng)
                leave, leave_24 = clock(s.rng.choice(range(15 * 60 + 30, 17 * 60 + 45, 5)), s.rng)
                s.written(x, y, arrive, 38)
                s.written(x + 126, y, leave, 38)
                s.day(first, who, first_day + d, arrive_24, leave_24)
    s.save(name, **photo)


def daily(name, seed, day, kids=KIDS, real=False, pencil=False, **photo):
    """One day, one line per child."""
    s = Sheet(seed, (1150, 1100), kids, real, pencil)
    s.printed(60, 40, "DAILY ATTENDANCE", 38)
    s.printed(60, 115, "Date:")
    s.written(150, 92, f"November {day} 2026")
    xs, ys = [60, 480, 780, 1080], [190, 245] + [245 + 130 * i for i in range(1, 6)]
    s.grid(xs, ys)
    for x, text in zip(xs, ["Child", "Time in", "Time out"]):
        s.printed(x + 15, 203, text)
    for i, (first, last) in enumerate(kids):
        y = 245 + i * 130 + 32
        s.written(75, y, first, 52)
        if i == 2:
            s.written(500, y, "away sick", 48)
            s.day(first, first, day, absent=True)
            continue
        arrive, arrive_24 = clock(s.rng.choice(range(7 * 60, 9 * 60, 5)), s.rng)
        leave, leave_24 = clock(s.rng.choice(range(15 * 60 + 30, 17 * 60 + 45, 5)), s.rng)
        s.written(500, y, arrive, 52)
        s.written(800, y, leave, 52)
        s.day(first, first, day, arrive_24, leave_24)
    s.save(name, **photo)


def monthly(name, seed, kids=KIDS, real=False, pencil=False, **photo):
    """A whole month of hours only, with x and a marks, like many agency forms."""
    s = Sheet(seed, (2350, 900), kids, real, pencil)
    s.printed(60, 40, "MONTHLY HOURS", 38)
    s.printed(60, 105, "Month:")
    s.written(170, 82, "November 2026")
    days = calendar.monthrange(YEAR, MONTH)[1]
    xs = [60, 330] + [330 + 65 * i for i in range(1, days + 1)]
    ys = [170, 215] + [215 + 115 * i for i in range(1, 6)]
    s.grid(xs, ys)
    for d in range(1, days + 1):
        s.printed(330 + 65 * (d - 1) + 16, 180, str(d), 21)
    for i, (first, last) in enumerate(kids):
        y = 215 + i * 115 + 32
        s.written(75, y, f"{first} {last[0]}.", 44)
        for d in range(1, days + 1):
            x = 330 + 65 * (d - 1) + 2
            if calendar.weekday(YEAR, MONTH, d) > 4 or s.rng.random() < 0.05:
                s.written(x + 8, y, "x", 38)
            elif s.rng.random() < 0.06:
                s.written(x + 8, y, "a", 38)
                s.day(first, f"{first} {last[0]}.", d, absent=True)
            else:
                hours = s.rng.choice(["8", "8.5", "9", "7.5", "9.5"])
                s.written(x, y, hours, 32)
                s.day(first, f"{first} {last[0]}.", d, hours=hours)
    s.save(name, **photo)


def agency(name, seed, kids=KIDS, real=False, pencil=False, **photo):
    """The agency's monthly form: one child, with days 1 to 31 down the side in rows as short as the writing."""
    s = Sheet(seed, (1820, 1780), kids, real, pencil)
    first, last = kids[0]
    s.printed(60, 30, "CHILD'S MONTHLY RECORD", 34)
    s.printed(1000, 60, "Child's name:")
    s.written(1170, 30, f"{first} {last}", 46)
    left, top, row = 60, 190, 47
    xs = [left + round(1700 * x) for x in (0, 0.253, 0.294, 0.419, 0.54, 0.644, 0.752, 0.866, 1)]
    ys = [top + row * i for i in range(33)]
    s.grid(xs, ys)
    for x, text in zip(xs[1:], ["DATE", "A.M. IN", "A.M. OUT", "Initials", "P.M. IN", "P.M. OUT", "Initials"]):
        s.printed(x + 6, top + 12, text, 20)
    for i, text in {1: "DIRECTIONS", 3: "note the exact time", 4: "the child arrives", 9: "parent to initial", 18: "SYMBOLS", 19: "A - child is away", 23: "X - not scheduled", 27: "U - educator closed"}.items():
        s.printed(left + 10, ys[i] + 11, text, 20)
    size, shift = s.rng.randint(44, 62), s.rng.randint(-8, 6)  # One person's size, and how high they sit on the line.

    def initials(x, y):
        s.written(x + 25, y - 8, "".join(s.rng.choice("abcdehjklmnrst") for _ in range(2)).upper() if not real else s.rng.choice(["ks", "mt", "rb"]), 50)
        if s.rng.random() < 0.6:
            s.pen.arc((x + 15, y - 12, x + 105, y + row + 14), 0, 340, fill=s.ink, width=3)

    for day in range(1, 32):
        y = ys[day]
        s.printed(xs[1] + 22, y + 11, str(day), 22)
        at = y + shift + (row - round(size * 0.72)) // 2 - 10
        weekend = calendar.weekday(YEAR, 12, day) > 4
        roll = s.rng.random()
        mark = "x" if weekend else "a" if roll < 0.08 else "u" if roll < 0.12 else "x" if roll < 0.16 else ""
        if mark:
            s.written(xs[2] + s.rng.randint(20, 110), at, mark if s.rng.random() < 0.3 and not real else mark.upper() if not real else mark, size)
            if mark == "a":
                s.day(first, first, day, absent=True)
            continue
        if roll > 0.96:
            continue  # Left blank.
        times = s.rng.choice(range(7 * 60, 10 * 60 + 35, 5)), s.rng.choice(range(15 * 60, 17 * 60 + 45, 5))
        if s.rng.random() < 0.1:
            times = times[0], s.rng.choice(range(12 * 60, 15 * 60, 5))
        for x, box, minutes in zip((xs[2], xs[6]), (3, 7), times):
            s.written(x + s.rng.randint(0, 25), at, f"{minutes // 60 % 12 or 12}:{minutes % 60:02}", size)
            initials(xs[box + 1] if box == 3 else xs[7], y)
        s.day(first, first, day, *(f"{m // 60:02}:{m % 60:02}" for m in times))
    s.save(name, **photo)


def standard():
    weekly("week-clean", 0, 2)
    weekly("week-tilted", 1, 9, tilt=4)
    weekly("week-shadow", 2, 16, tilt=-2, shadow=True)
    weekly("week-blurry", 3, 23, tilt=2, blur=1.6)
    weekly("week-misspelled", 4, 2, spell=lambda f, l: {"Ayaan": "Ayan R", "Sophie": "Sofie", "Mateo": "Matteo Silva"}.get(f, f), tilt=1)
    daily("day-clean", 5, 12)
    daily("day-shadow", 6, 18, tilt=-5, shadow=True)
    monthly("month-hours", 7, tilt=1)


def many(count, seed, real, pencil=False, forms=False):
    """Random sheets: different children, handwriting, layouts and photo conditions."""
    for n in range(count):
        rng = random.Random(seed * 10_000 + n)
        photo = dict(tilt=rng.uniform(-6, 6), shadow=rng.random() < 0.35, blur=rng.choice([0, 0, 0.8, 1.2, 1.6]),
                     kids=rng.sample(KIDS + MORE_KIDS, 5), real=real and n % 2 == 1, pencil=pencil)
        hand = "real" if photo["real"] else "font"
        roll, key = rng.random(), seed * 10_000 + n
        if forms:
            agency(f"{n:03}-{hand}-form", key, **photo)
        elif roll < 0.6:
            weekly(f"{n:03}-{hand}-week", key, rng.choice([2, 9, 16, 23]), **photo)
        elif roll < 0.8:
            daily(f"{n:03}-{hand}-day", key, rng.randint(2, 27), **photo)
        else:
            monthly(f"{n:03}-{hand}-month", key, **photo)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--many", type=int)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--out")
    p.add_argument("--pencil", action="store_true", help="faint pencil instead of pen")
    p.add_argument("--forms", action="store_true", help="only the agency's form")
    a = p.parse_args()
    WRITERS.append(Writers("test"))
    FONTS.extend(WRITERS[0].fonts)
    if a.out:
        OUT = Path(a.out)
    if a.many:
        many(a.many, a.seed, True, a.pencil, a.forms)
    else:
        standard()
