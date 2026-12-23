"""Finds the boxes on NIST's handwriting sample forms, and the numbers people were asked to write in them.

About 3,600 people each filled in one form (NIST Special Database 19, public domain). Every form has
28 boxes of numbers with the right answer printed above each one, which makes them ideal practice:
real pens, real joined-up digits, real boxes.

    python forms.py PAGES nist-answers.json     read the printed answers (already done, and kept in this folder)
"""
import json
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

ROWS = [3, 5, 5, 5, 5, 5]  # The first row is always 0123456789, three times.
ANSWERS = Path(__file__).parent / "nist-answers.json"


def find_boxes(page):
    """The 28 number boxes as (x, y, width, height), in reading order. None if any can't be found."""
    top = 255 - page[600:1750]
    lines = cv2.morphologyEx(top, cv2.MORPH_OPEN, np.ones((1, 80), np.uint8))
    lines |= cv2.morphologyEx(top, cv2.MORPH_OPEN, np.ones((70, 1), np.uint8))
    lines = cv2.morphologyEx(lines, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    _, _, stats, _ = cv2.connectedComponentsWithStats(lines)
    boxes = [(int(x), int(y) + 600, int(w), int(h)) for x, y, w, h, _ in stats[1:] if 75 < h < 135 and 100 < w < 680]
    boxes.sort(key=lambda b: b[1])
    if len(boxes) != sum(ROWS):
        return None
    out = []
    for count in ROWS:
        row, boxes = boxes[:count], boxes[count:]
        if row[-1][1] - row[0][1] > 60:
            return None
        out += sorted(row)
    return out


def cut_box(page, box):
    """What was written in a box, without its printed frame."""
    x, y, w, h = box
    inner = page[y:y + h, x:x + w]
    # The frame leans slightly with the page, so look for where it ends on each side.
    ink = inner < 128
    def edge(share):
        near = np.flatnonzero(share[:18] > 0.35)
        return int(near[-1]) + 2 if len(near) else 8
    left, right = edge(ink.mean(0)), edge(ink.mean(0)[::-1])
    top, bottom = edge(ink.mean(1)), edge(ink.mean(1)[::-1])
    return inner[top:h - bottom, left:w - right]


def expected_length(box):
    """Wider boxes are for longer numbers, from 2 digits to 6."""
    return int(np.argmin([abs(box[2] - w) for w in (125, 185, 245, 300, 600)])) + 2


def printed_marks(page, box):
    """The printed digits above a box, as small standard images."""
    x, y, w, h = box
    strip = 255 - page[y - 48:y - 3, max(0, x - 15):x + w + 15]
    _, labels, stats, _ = cv2.connectedComponentsWithStats((strip > 128).astype(np.uint8))
    marks = []
    for i, (sx, sy, sw, sh, _) in enumerate(stats):
        if i == 0 or not 20 < sh < 36 or not 8 < sw < 150:
            continue
        shape = (labels[sy:sy + sh, sx:sx + sw] == i).astype(np.float32)
        parts = max(1, round(sw / 21))  # Printed digits sometimes touch.
        for n in range(parts):
            piece = shape[:, sw * n // parts:sw * (n + 1) // parts]
            inked = np.flatnonzero(piece.any(0))
            piece = piece[:, inked[0]:inked[-1] + 1]
            image = cv2.resize(piece, (16, 24), interpolation=cv2.INTER_AREA)
            marks.append((sx + sw * n // parts, image - image.mean(), piece.shape[1]))
    return [(image, width) for _, image, width in sorted(marks, key=lambda m: m[0])]


def read_answers(path):
    """Reads the printed answers on one page by comparing them with its own printed 0 to 9."""
    page = cv2.imread(str(path), 0)
    boxes = find_boxes(page)
    if boxes is None:
        return path.stem, None
    known = [marks for box in boxes[:3] if len(marks := printed_marks(page, box)) == 10]
    if not known:
        return path.stem, None

    def closest(mark):
        image, width = mark
        gaps = [min(((image - row[d][0]) ** 2).sum() + 0.3 * (width - row[d][1]) ** 2 for row in known) for d in range(10)]
        return str(int(np.argmin(gaps)))

    texts = ["".join(closest(m) for m in printed_marks(page, box)) for box in boxes[3:]]
    # A blank means this page's print couldn't be read. The other pages of the same form decide.
    return path.stem, [text if len(text) == expected_length(box) else "" for text, box in zip(texts, boxes[3:])]


def main(pages, out):
    votes, missed = defaultdict(lambda: [Counter() for _ in range(25)]), 0
    with Pool() as pool:
        for name, answers in pool.imap_unordered(read_answers, sorted(Path(pages).rglob("*.png")), chunksize=20):
            if answers is None:
                missed += 1
                continue
            for box, text in zip(votes[name[-2:]], answers):
                if text:
                    box[text] += 1
    result = {}
    for form in sorted(votes):
        best = [box.most_common(1)[0] for box in votes[form]]
        result[form] = [text for text, _ in best]
        worst = min(n / sum(box.values()) for (_, n), box in zip(best, votes[form]))
        if any(sorted(map(len, result[form][i:i + 5])) != [2, 3, 4, 5, 6] for i in range(0, 25, 5)) or worst < 0.6:
            print("check form", form, result[form], f"{worst:.0%}")
    json.dump(result, open(out, "w"), indent=0)
    print(f"{len(result)} forms, {missed} pages skipped")


if __name__ == "__main__":
    main(*sys.argv[1:3])
