"""Downloads the practice material and packs it into a few fast files.

Handwriting: NIST Special Database 19 (see README.md about its terms), about 3,600 people. Fonts: see fonts.txt.
About 1.4 GB to download, once. Anything already finished is skipped, so it's safe to run again.
"""
import json
import os
import shutil
import urllib.parse
import urllib.request
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

from forms import ANSWERS, cut_box, find_boxes

HERE = Path(__file__).parent
DATA = HERE / "data"
NIST = "https://s3.amazonaws.com/nist-srd/SD19/"
SIZES = {"hsf_page.zip": 348196072, "by_class.zip": 1031576378}
FONTS = "https://raw.githubusercontent.com/google/fonts/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/"

# Whole groups of people are kept apart, so scores are always on writers the model has never seen.
SPLITS = {"train": ("hsf_0", "hsf_1", "hsf_2", "hsf_3", "hsf_6"), "check": ("hsf_7",), "test": ("hsf_4",)}
CLASSES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
PER_WRITER = 4


def fetch(url, path, size=None):
    """Downloads a file, picking up where it stopped if the connection drops."""
    path = Path(path)
    if path.exists() and (size is None or path.stat().st_size == size):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    for attempt in range(8):
        have = part.stat().st_size if part.exists() else 0
        if size and have >= size:
            break
        request = urllib.request.Request(url, headers={"Range": f"bytes={have}-"} if have else {})
        try:
            with urllib.request.urlopen(request, timeout=60) as reply, open(part, "ab" if reply.status == 206 else "wb") as out:
                done, shown = out.tell(), -1
                while block := reply.read(1 << 20):
                    out.write(block)
                    done += len(block)
                    if size and done * 20 // size != shown:
                        shown = done * 20 // size
                        print(f"  {path.name}: {done / 1e6:,.0f} of {size / 1e6:,.0f} MB", flush=True)
            if size is None or part.stat().st_size == size:
                break
        except OSError as problem:
            print(f"  {path.name}: {problem}. Trying again.", flush=True)
    if size and part.stat().st_size != size:
        raise SystemExit(f"{path.name} didn't download fully. Check your connection and run this again to continue.")
    os.replace(part, path)


def get_fonts():
    wanted = [line.split(" ", 1) for line in (HERE / "fonts.txt").read_text().splitlines() if line and line[0] != "#"]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda f: fetch(FONTS + urllib.parse.quote(f[1]), DATA / "fonts" / f[0] / f[1].rsplit("/", 1)[1]), wanted))


class Pieces:
    """Many small black and white pictures in one file, opened without loading it all into memory."""

    def __init__(self, name):
        info = np.load(DATA / f"{name}.npz")
        self.texts, self.writers = info["texts"], info["writers"]
        self.starts, self.shapes = info["starts"], info["shapes"]
        self.bits = np.load(DATA / f"{name}.npy", mmap_mode="r")

    def __len__(self):
        return len(self.texts)

    def __getitem__(self, i):
        h, w = self.shapes[i]
        start = self.starts[i]
        return np.unpackbits(self.bits[start:start + (h * w + 7) // 8], count=h * w).reshape(h, w) * np.uint8(255)


def save_pieces(name, pieces):
    pieces.sort(key=lambda p: (p[1], p[0]))
    packed = [np.packbits(p[2]) for p in pieces]
    starts = np.cumsum([0] + [len(p) for p in packed])[:-1]
    np.save(DATA / f"{name}.npy", np.concatenate(packed))
    np.savez(DATA / f"{name}.npz", texts=np.array([p[0] for p in pieces]), writers=np.array([p[1] for p in pieces]),
             starts=starts, shapes=np.array([p[2].shape for p in pieces]))
    print(f"  {name}: {len(pieces):,} from {len({p[1] for p in pieces}):,} people", flush=True)


def tight(ink):
    """Just the writing: no specks, no empty edges. ink is True where there is ink."""
    _, labels, stats, _ = cv2.connectedComponentsWithStats(ink.astype(np.uint8), connectivity=8)
    # Bits of the printed frame are flat and sit right at the edge.
    frame = (stats[:, 3] < 9) & (stats[:, 2] > 20) & ((stats[:, 1] == 0) | (stats[:, 1] + stats[:, 3] == len(ink)))
    small = np.flatnonzero((stats[:, 4] < 12) | frame)
    if len(small):
        ink = ink & ~np.isin(labels, small)
    ys, xs = np.flatnonzero(ink.any(1)), np.flatnonzero(ink.any(0))
    return ink[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] if len(ys) else None


_zip = None


def open_zip(path):
    global _zip
    cv2.setNumThreads(1)
    _zip = zipfile.ZipFile(path)


def picture(name):
    return cv2.imdecode(np.frombuffer(_zip.read(name), np.uint8), 0)


def cut_page(job):
    """Every number written on one form, with the number that was asked for."""
    name, answers = job
    writer = name.split("/")[-1][:-4]
    page = picture(name)
    boxes = find_boxes(page)
    if boxes is None:
        return []
    out = []
    for box, text in zip(boxes, ["0123456789"] * 3 + answers[writer[-2:]]):
        ink = tight(cut_box(page, box) < 128)
        if ink is not None and ink.shape[0] > 18 and ink.shape[1] > 12 * len(text):
            out.append((text, writer, ink))
    return out


def cut_letters(job):
    out = []
    for name, letter, writer in job:
        ink = tight(picture(name) < 128)
        if ink is not None:
            out.append((letter, writer, ink))
    return out


def letter_jobs(path, groups):
    """Which single characters to use: a few of each from every person."""
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        for letter in CLASSES:
            for group in groups:
                folder = f"by_class/{ord(letter):02x}/{group}"
                if f"{folder}.mit" not in names:
                    continue
                used, job = Counter(), []
                for line in z.read(f"{folder}.mit").decode().splitlines()[1:]:
                    file, source = line.split()
                    writer = source.split("/")[0]
                    if used[writer] < PER_WRITER and f"{folder}/{file}" in names:
                        used[writer] += 1
                        job.append((f"{folder}/{file}", letter, writer))
                yield job


def prepare(workers=None):
    """Gets everything ready for training."""
    DATA.mkdir(exist_ok=True)
    print("Getting fonts", flush=True)
    get_fonts()
    names = [f"{kind}-{split}" for split in SPLITS for kind in ("numbers", "letters")]
    if all((DATA / f"{n}.npz").exists() for n in names):
        print("Handwriting is ready")
        return
    need = sum(SIZES.values()) * 1.3
    if shutil.disk_usage(DATA).free < need:
        raise SystemExit(f"This needs {need / 1e9:.1f} GB of free disk space.")
    print("Getting handwriting (1.4 GB, once)", flush=True)
    for name, size in SIZES.items():
        fetch(NIST + name, DATA / "nist" / name, size)

    workers = workers or max(1, min(8, (os.cpu_count() or 2) - 1))
    print("Cutting out the writing (a few minutes)", flush=True)
    answers = json.loads(ANSWERS.read_text())
    path = DATA / "nist" / "hsf_page.zip"
    with zipfile.ZipFile(path) as z:
        pages = [n for n in z.namelist() if n.endswith(".png")]
    with Pool(workers, open_zip, (path,)) as pool:
        for split, groups in SPLITS.items():
            jobs = [(n, answers) for n in pages if n.split("/")[1] in groups]
            save_pieces(f"numbers-{split}", [p for out in pool.imap_unordered(cut_page, jobs, 10) for p in out])
    path = DATA / "nist" / "by_class.zip"
    with Pool(workers, open_zip, (path,)) as pool:
        for split, groups in SPLITS.items():
            save_pieces(f"letters-{split}", [p for out in pool.imap_unordered(cut_letters, letter_jobs(path, groups)) for p in out])


if __name__ == "__main__":
    prepare()
