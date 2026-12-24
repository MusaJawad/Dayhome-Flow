"""Makes the sheet that visitors try on the homepage. Every name is made up.

    python make_demo.py [--font FILE] [--print-font FILE]

One pick-up box is left empty for the visitor to write in. Its corners in the photo are printed at the
end: copy them to dayhomeflow-client/src/components/scan-demo/sample.ts if they change.
"""
import argparse
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
FONTS = HERE / "data" / "fonts"
OUT = HERE.parent.parent / "dayhomeflow-client" / "public" / "demos" / "sheet.jpg"

PHOTO = (1280, 1160)
SCALE = 2  # Drawn larger than needed, then shrunk, so edges stay smooth.
INK = (24, 40, 104)
COLUMNS = [60, 400, 720, 1040]
ROWS = [190, 246] + [246 + 118 * i for i in range(1, 6)]
LINES = [("Ayaan", "7:30", "4:15"), ("Sofie", "7:45", "4:45"), ("Mateo", "8:15", ""), ("Harper", "absent", ""), ("Noah", "8:05", "5:20")]
SLIP = "4"  # Noah's pick-up was first written as 4 something, then written over.
VISITOR = (2, 2)  # Mateo's pick-up time

p = argparse.ArgumentParser()
p.add_argument("--font", default=FONTS / "test" / "NothingYouCouldDo.ttf")
p.add_argument("--print-font", default=FONTS / "print" / "Lato-Regular.ttf")
args = p.parse_args()
rng = random.Random(12)
grain = np.random.default_rng(12)

paper = Image.new("RGB", (1100 * SCALE, 920 * SCALE), (253, 252, 248))
pen = ImageDraw.Draw(paper)


def printed(x, y, text, size):
    pen.text((x * SCALE, y * SCALE), text, font=ImageFont.truetype(str(args.print_font), size * SCALE), fill=(44, 46, 52))


def written(x, y, text, size=56):
    """Each letter drifts a little, the way a hurried hand does."""
    for letter in text:
        font = ImageFont.truetype(str(args.font), (size + rng.randint(-2, 3)) * SCALE)
        layer = Image.new("RGBA", (120 * SCALE, 120 * SCALE))
        ImageDraw.Draw(layer).text((30 * SCALE, 20 * SCALE), letter, font=font, fill=INK + (238,))
        layer = layer.rotate(rng.uniform(-4, 4), resample=Image.BICUBIC)
        paper.paste(layer, (round((x - 30) * SCALE), round((y - 20 + rng.uniform(-2, 2)) * SCALE)), layer)
        x += font.getlength(letter) / SCALE + 1.5


printed(60, 48, "Daily sign-in", 44)
printed(60, 124, "Date", 24)
written(126, 100, "Thursday, Nov 12", 46)
for x in COLUMNS:
    pen.line([(x * SCALE, ROWS[0] * SCALE), (x * SCALE, ROWS[-1] * SCALE)], fill=(92, 96, 106), width=2 * SCALE)
for y in ROWS:
    pen.line([(COLUMNS[0] * SCALE, y * SCALE), (COLUMNS[-1] * SCALE, y * SCALE)], fill=(92, 96, 106), width=2 * SCALE)
for x, text in zip(COLUMNS, ["Child", "In", "Out"]):
    printed(x + 16, ROWS[0] + 13, text, 24)
for y, (name, came, left) in zip(ROWS[1:], LINES):
    written(COLUMNS[0] + 26, y + 26, name)
    written(COLUMNS[1] + 40, y + 28, came)
    if name == "Noah":
        written(COLUMNS[2] + 40, y + 26, SLIP)
    written(COLUMNS[2] + 40, y + 28, left)

# A table of painted boards.
w, h = PHOTO[0] * SCALE, PHOTO[1] * SCALE
desk = np.empty((h, w, 3), np.float32)
board = h // 5 + 1
for top in range(0, h, board):
    shade = np.array([52, 122, 128], np.float32) * rng.uniform(0.93, 1.07)
    streaks = cv2.GaussianBlur(grain.normal(0, 1, (board, w)).astype(np.float32), (0, 0), sigmaX=60, sigmaY=1.6)
    desk[top:top + board] = (shade + streaks[:, :, None] * 60)[: h - top]
    desk[top:top + 2 * SCALE] *= 0.62

flat = np.float32([[0, 0], [1100, 0], [1100, 920], [0, 920]])
seen = np.float32([[150, 66], [1206, 148], [1122, 1092], [44, 962]])
lens = cv2.getPerspectiveTransform(flat * SCALE, seen * SCALE)
sheet = cv2.warpPerspective(np.asarray(paper), lens, (w, h), flags=cv2.INTER_AREA)
mask = cv2.warpPerspective(np.full((920 * SCALE, 1100 * SCALE), 255, np.uint8), lens, (w, h))
shadow = np.roll(mask, (14 * SCALE, 10 * SCALE), (0, 1))
shadow = cv2.resize(cv2.GaussianBlur(cv2.resize(shadow, None, fx=0.25, fy=0.25), (0, 0), 6 * SCALE), (w, h))
desk *= 1 - 0.55 * shadow[:, :, None].astype(np.float32) / 255
part = mask[:, :, None].astype(np.float32) / 255
photo = cv2.resize(desk * (1 - part) + sheet * part, PHOTO, interpolation=cv2.INTER_AREA)

# Window light from the upper left, and a little camera noise.
y, x = np.mgrid[0:PHOTO[1], 0:PHOTO[0]].astype(np.float32)
light = 1.03 - 0.34 * (0.65 * x / PHOTO[0] + 0.35 * y / PHOTO[1]) ** 1.4
photo = photo * light[:, :, None] * np.array([1, 0.985, 0.95], np.float32) + grain.normal(0, 2.4, photo.shape)
Image.fromarray(np.clip(photo, 0, 255).astype(np.uint8)).save(OUT, quality=82, progressive=True)

row, column = VISITOR
box = np.float32([[COLUMNS[c], ROWS[1 + r]] for c, r in [(column, row), (column + 1, row), (column + 1, row + 1), (column, row + 1)]])
corners = cv2.perspectiveTransform(box[None], cv2.getPerspectiveTransform(flat, seen))[0]
print(OUT, OUT.stat().st_size // 1024, "KB")
print("Empty box:", [[round(float(v), 1) for v in corner] for corner in corners])
