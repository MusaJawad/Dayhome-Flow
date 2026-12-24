"""Turns one cropped cell into model input.

dayhomeflow-client/src/scan/cells.ts does the same steps in the browser. If you change one,
change both, or the model will see something it wasn't trained on.
"""
import cv2
import numpy as np

from alphabet import HEIGHT, WIDTH

PAD = 4


def prep_cell(gray, min_kept=0):
    """gray: uint8, dark ink on a light, evenly lit background. Returns (ink 0..1, has_ink).

    With min_kept, cells where less than that share of the ink survives count as empty. Training uses
    it to throw away cells whose text can no longer be read off the picture.
    """
    h, w = gray.shape
    blank = np.zeros((HEIGHT, WIDTH), np.float32)
    ink = 255 - gray
    mask = (ink > 70).astype(np.uint8)

    count, labels, stats, centers = cv2.connectedComponentsWithStats(mask, connectivity=8)
    keep = np.zeros(count, bool)
    for i in range(1, count):
        x, y, cw, ch, area = stats[i]
        if area < max(4, h * w * 0.0004):
            continue  # Speck.
        cx, cy = centers[i]
        side = max(w * 0.07, h * 0.06)
        rule = ch >= 3 * cw and cw <= max(3, h * 0.05) and area >= 0.75 * cw * ch
        if rule and (cx < side or cx > w - side):
            continue  # A piece of ruled line.
        touches = x == 0 or y == 0 or x + cw == w or y + ch == h
        at_edge = cx < side or cx > w - side or cy < h * 0.12 or cy > h * 0.88
        if touches and at_edge:
            continue  # Leftover line, or writing from the next cell.
        keep[i] = True

    if not keep.any() or stats[keep, 4].sum() < min_kept * stats[1:, 4].sum():
        return blank, False

    boxes = stats[keep]
    x0, y0 = boxes[:, 0].min(), boxes[:, 1].min()
    x1, y1 = (boxes[:, 0] + boxes[:, 2]).max(), (boxes[:, 1] + boxes[:, 3]).max()
    if y1 - y0 < h * 0.06 and x1 - x0 < w * 0.05:
        return blank, False  # A stray dot isn't writing.

    dropped = np.isin(labels, np.flatnonzero(~keep)[1:]) if (~keep).sum() > 1 else np.zeros_like(mask, bool)
    ink = np.where(cv2.dilate(dropped.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, 0, ink).astype(np.uint8)
    crop = ink[y0:y1, x0:x1]

    inner = HEIGHT - 2 * PAD
    scale = min(inner / crop.shape[0], 2.0, (WIDTH - 2 * PAD) / crop.shape[1])
    nw, nh = max(1, round(crop.shape[1] * scale)), max(1, round(crop.shape[0] * scale))
    small = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    top = (HEIGHT - nh) // 2
    out = blank
    out[top:top + nh, PAD:PAD + nw] = small.astype(np.float32) / max(120, int(small.max()))
    return out, True
