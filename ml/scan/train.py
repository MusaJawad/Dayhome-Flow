"""Trains the reader. Start it with run.py, which gets the practice material first."""
import copy
import math
import os
import queue
import signal
import threading
import time
from multiprocessing import get_context, parent_process

import cv2
import numpy as np
import torch
from torch import nn

from alphabet import BLANK, HEIGHT, WIDTH, decode_greedy, encode
from data import DATA
from model import SIZES
from synth import Writers, form_text, from_font, from_letters, make_cell, make_many, name_text, time_text

LONGEST = 28
PRACTICE = 3  # Goes up when the practice cells change, because marks from different practice can't be compared.


def file_for(kind, size):
    """Each size keeps its own progress ("last") and best version ("best")."""
    return DATA / f"{kind}-{size}.pt"


def adopt_old_files():
    """The first version of this kit had one file for every size. Its saved progress still counts."""
    for kind in ("last", "best"):
        old = DATA / f"{kind}.pt"
        if old.exists():
            new = file_for(kind, open_saved(old)["size"])
            if not new.exists() or old.stat().st_mtime > new.stat().st_mtime:
                os.replace(old, new)


def best_model():
    """The trained model with the best marks, whatever its size."""
    adopt_old_files()
    found = [path for size in SIZES if (path := file_for("best", size)).exists()]
    def quality(path):
        saved = open_saved(path)
        return saved.get("practice", 1), sum(saved["marks"].values())
    return max(found, key=quality, default=None)


def worker(seed, out, stop):
    """Makes fresh practice cells until told to stop."""
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl+C is for the trainer, which then stops the workers.
    cv2.setNumThreads(1)
    rng, writers = np.random.default_rng(seed), Writers("train")
    running = lambda: not stop.is_set() and parent_process().is_alive()
    while running():
        made = make_many(rng, writers, 256)
        while running():
            try:
                out.put(made, timeout=1)
                break
            except queue.Full:
                pass
    out.cancel_join_thread()


class PracticePool:
    """A big shuffled pile of cells. Workers keep swapping old ones for new ones while training draws from it."""

    def __init__(self, size, workers, seed):
        self.images = np.zeros((size, HEIGHT, WIDTH), np.uint8)
        self.targets, self.lengths = np.zeros((size, LONGEST), np.int64), np.zeros(size, np.int64)
        self.widths = np.zeros(size, np.int64)
        self.size, self.made, self.used, self.lock = size, 0, 0, threading.Lock()
        context = get_context("spawn")  # The same way on Windows, Mac and Linux.
        self.queue, self.stop = context.Queue(workers * 2), context.Event()
        self.workers = [context.Process(target=worker, args=((seed, i), self.queue, self.stop), daemon=True) for i in range(workers)]
        for w in self.workers:
            w.start()
        threading.Thread(target=self._fill, daemon=True).start()

    def _fill(self):
        while not self.stop.is_set():
            if self.made > self.size + self.used:  # Far enough ahead. Leave the processor to training.
                time.sleep(0.1)
                continue
            try:
                images, texts = self.queue.get(timeout=1)
            except queue.Empty:
                continue
            at = (self.made + np.arange(len(texts))) % self.size
            widths = WIDTH - (images.max(1)[:, ::-1] > 40).argmax(1)
            with self.lock:
                self.images[at], self.widths[at] = images, widths
                for i, t in zip(at, texts):
                    self.lengths[i] = len(t)
                    self.targets[i, :len(t)] = t
            self.made += len(texts)

    def check(self):
        if not all(w.is_alive() for w in self.workers):
            raise SystemExit("One of the practice makers stopped. The error is above. Your last saved step is safe.")

    def wait_for(self, count):
        while self.made < count:
            self.check()
            time.sleep(0.5)

    def batches(self, size, rng, grid):
        """Endless batches. Cells of similar width go together, so little time is spent on empty space.

        Widths are rounded up to a multiple of grid. Graphics cards prepare once for every new width, so they get few.
        """
        while True:
            pick = rng.integers(0, min(self.made, self.size), size * 24)
            with self.lock:
                images, widths, targets, lengths = self.images[pick], self.widths[pick], self.targets[pick], self.lengths[pick]
            order = np.argsort(widths)
            for start in rng.permutation(np.arange(0, len(pick), size)):
                rows = order[start:start + size]
                self.used += size
                width = min(WIDTH, (int(widths[rows[-1]]) + int(rng.integers(4, 40)) + grid - 1) // grid * grid)
                yield torch.from_numpy(images[rows][:, None, :, :width]), torch.from_numpy(targets[rows]), torch.from_numpy(lengths[rows])

    def close(self):
        self.stop.set()
        for w in self.workers:
            w.join(5)


def exam(split, count, seed=7):
    """Fixed questions written by people the model never trains on, in groups."""
    rng, w = np.random.default_rng(seed), Writers(split)
    usable = [i for i, t in enumerate(w.numbers.texts) if len(t) < 7]
    def fill(make, tight=False):
        cells = []
        while len(cells) < count:
            if cell := make_cell(rng, w, make(), tight):
                cells.append(cell)
        return np.stack([c[0] for c in cells]), [c[1] for c in cells]
    def number():
        i = int(rng.choice(usable))
        return w.numbers[i], str(w.numbers.texts[i])
    def written(text_of):
        text = text_of(rng)
        return (from_letters if rng.random() < 0.7 else from_font)(text, w, rng), text
    def hours():
        value = int(rng.integers(2, 48)) / 4
        return f"{value:g}"
    return {"numbers": fill(number), "hours": fill(lambda: written(lambda _: hours())), "times": fill(lambda: written(time_text)), "names": fill(lambda: written(name_text)),
            "form": fill(lambda: written(form_text), tight=True)}


def grade(model, questions, device="cpu"):
    """Share of cells read perfectly, letter for letter, with no help from the rules the app adds later."""
    model.eval()
    out = {}
    with torch.inference_mode():
        for kind, (images, texts) in questions.items():
            right = 0
            for i in range(0, len(images), 128):
                x = torch.from_numpy(images[i:i + 128]).to(device)[:, None].float() / 255
                for row, text in zip(model(x).argmax(-1).cpu().numpy(), texts[i:i + 128]):
                    right += decode_greedy(row) == text.strip()
            out[kind] = right / len(images)
    return out


def from_a_list(model, names, device="cpu", children=12, seed=3):
    """How often the right name is picked from a list of children, the way the app does it."""
    images, texts = names
    rng, right = np.random.default_rng(seed), 0
    model.eval()
    with torch.inference_mode():
        for i, text in enumerate(texts):
            others = [t for t in rng.choice(texts, children * 2) if t != text][:children - 1]
            options = [encode(t.strip()) for t in (text, *others)]
            out = model(torch.from_numpy(images[i:i + 1]).to(device)[:, None].float() / 255).cpu().expand(len(options), -1, -1).transpose(0, 1)
            lengths = torch.tensor([len(o) for o in options])
            loss = nn.functional.ctc_loss(out, torch.tensor(sum(options, [])), torch.full((len(options),), len(out)), lengths, reduction="none")
            right += int(loss.argmin()) == 0
    return right / len(texts)


def rate_at(step, steps, top):
    """Warms up for a moment, then eases down to almost nothing."""
    warm = min(1000, steps // 20)
    if step < warm:
        return top * (step + 1) / warm
    return top * (0.01 + 0.99 * 0.5 * (1 + math.cos(math.pi * (step - warm) / max(1, steps - warm))))


def save(path, **what):
    torch.save(what, f"{path}.tmp")
    os.replace(f"{path}.tmp", path)  # So a power cut can't leave half a file.


def open_saved(path):
    """Opens saved progress. Early versions kept the learning rate as a NumPy number, which PyTorch refuses unless it's allowed by name."""
    with torch.serialization.safe_globals([np._core.multiarray.scalar, np.dtype, np.dtypes.Float64DType]):
        return torch.load(path, map_location="cpu", weights_only=True)


def clock(seconds):
    return f"{int(seconds // 3600)}h {int(seconds % 3600 // 60):02}m"


def train(size=None, steps=None, batch=None, workers=None, fresh=False, pool_size=120_000, check_every=1000, rate=1e-3):
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if os.environ.get("SCAN_MIOPEN") == "0":
        torch.backends.cudnn.enabled = False  # run.py found that AMD's fast building blocks don't work here.
    adopt_old_files()
    size = size or ("large" if device == "cuda" else "small")
    last, best_file = file_for("last", size), file_for("best", size)
    saved = open_saved(last) if last.exists() and not fresh else None
    old = saved and saved.get("practice", 1) < PRACTICE
    if old:  # A model that learned from older practice keeps what it knows and does a second, gentler round.
        start_from = open_saved(best_file if best_file.exists() else last)["model"]
        for path in (last, best_file):
            if path.exists():
                os.replace(path, path.with_name(f"{path.stem}-practice{saved.get('practice', 1)}.pt"))
        steps, rate = steps or (30_000 if device == "cuda" else 6_000), rate * 0.5
        batch, saved = batch or saved["batch"], None
    if saved and saved["step"] >= saved["steps"] and (steps is None or steps <= saved["step"]):
        print(f"Training already finished. Use --steps {saved['steps'] * 2} to train longer, or --fresh to start over.")
        return
    steps = steps or (saved["steps"] if saved else 60_000 if device == "cuda" else 12_000)
    batch = batch or (saved["batch"] if saved else 256 if device == "cuda" else 96)
    workers = workers or max(1, min(12, (os.cpu_count() or 2) - 1))

    model = SIZES[size]().to(device, memory_format=torch.channels_last)
    print(f"Training the {size} model ({sum(p.numel() for p in model.parameters()):,} parameters) on "
          f"{torch.cuda.get_device_name() if device == 'cuda' else 'the processor, because no graphics card was set up'}")
    average = copy.deepcopy(model).eval()  # A running average of the model reads better than any one moment of it.
    optimizer = torch.optim.AdamW(model.parameters(), lr=rate, weight_decay=0.02)
    half = device == "cuda"
    kind = torch.bfloat16 if half and torch.cuda.is_bf16_supported(including_emulation=False) else torch.float16
    scaler = torch.amp.GradScaler(enabled=half and kind == torch.float16)
    step, best, spent = 0, 0.0, 0.0
    if saved:
        model.load_state_dict(saved["now"])
        average.load_state_dict(saved["model"])
        optimizer.load_state_dict(saved["optimizer"])
        scaler.load_state_dict(saved["scaler"]) if saved["scaler"] and scaler.is_enabled() else None
        step, best, spent = saved["step"], saved["best"], saved["spent"]
        rate = saved.get("rate", rate)
        print(f"Carrying on from step {step:,}")
    elif old:
        model.load_state_dict(start_from)
        average.load_state_dict(start_from)
        print("Starting another round from the model you already trained. The old one is kept, with \"practice\" in its name.")

    def keep():
        save(last, practice=PRACTICE, rate=rate, size=size, steps=steps, batch=batch, step=step, best=best, spent=spent + time.time() - started, model=average.state_dict(),
             now=model.state_dict(), optimizer=optimizer.state_dict(), scaler=scaler.state_dict())

    print("Writing the first practice cells", flush=True)
    questions = exam("check", 1000)
    started = time.time()
    if old:
        marks = grade(average, questions, device)
        best = sum(marks.values()) / len(marks)
        save(best_file, practice=PRACTICE, size=size, model={k: v.cpu() for k, v in average.state_dict().items()}, step=0, marks=marks)
        print("  where it starts, new people: " + ", ".join(f"{k} {v:.1%}" for k, v in marks.items()), flush=True)
        keep()
    pool = PracticePool(pool_size, workers, seed=step)
    loss_of = nn.CTCLoss(blank=BLANK, zero_infinity=True)
    first, running = step, None
    try:
        pool.wait_for(min(20_000, pool_size, steps * batch))
        started = time.time()
        batches = pool.batches(batch, np.random.default_rng(step), 32 if device == "cuda" else 8)
        model.train()
        while step < steps:
            x, t, l = next(batches)
            x = x.to(device, non_blocking=True, memory_format=torch.channels_last).float() / 255
            x = (x * (0.8 + 0.4 * torch.rand(len(x), 1, 1, 1, device=device))).clamp(0, 1)
            for group in optimizer.param_groups:
                group["lr"] = rate_at(step, steps, rate)
            with torch.autocast(device, kind, enabled=half):
                out = model(x).transpose(0, 1)
            loss = loss_of(out, t.to(device), torch.full((len(l),), out.shape[0]), l)
            optimizer.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            scaler.step(optimizer)
            scaler.update()
            step += 1
            with torch.no_grad():
                hold = min(0.999, step / (step + 20))
                for a, b in zip(average.state_dict().values(), model.state_dict().values()):
                    a.lerp_(b, 1 - hold) if a.is_floating_point() else a.copy_(b)

            if step % 100 == 0:
                pool.check()
                value = loss.item()
                running = value if running is None else running * 0.8 + value * 0.2
                pace = (time.time() - started) / (step - first)
                print(f"step {step:,} of {steps:,}  loss {running:.3f}  about {clock(pace * (steps - step))} left  "
                      f"({pool.made:,} cells made)", flush=True)
            if step % check_every == 0 or step == steps:
                marks = grade(average, questions, device)
                overall = sum(marks.values()) / len(marks)
                note = ""
                if overall > best:
                    best, note = overall, "  (best so far, saved)"
                    save(best_file, practice=PRACTICE, size=size, model={k: v.cpu() for k, v in average.state_dict().items()}, step=step, marks=marks)
                print("  read perfectly, new people: " + ", ".join(f"{k} {v:.1%}" for k, v in marks.items()) + note, flush=True)
                keep()
    except KeyboardInterrupt:
        print("\nStopping. Your progress is saved. Run the same command to carry on.")
        keep()
        return
    finally:
        pool.close()
    print(f"Finished in {clock(spent + time.time() - started)}. Now run: python run.py score")
