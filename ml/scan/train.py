"""Trains CellReader on the cells made by synth.py.

    python train.py --data DIR --out cell-reader.pt --epochs 6
"""
import argparse
import glob
import time

import numpy as np
import torch
from torch import nn

from alphabet import BLANK, CHARS, WIDTH, decode_greedy
from model import CellReader


def load(data, split):
    xs, ts, ls = [], [], []
    for path in sorted(glob.glob(f"{data}/{split}-*-x.npy")):
        labels = np.load(path.replace("-x.npy", "-y.npz"))
        xs.append(np.load(path, mmap_mode="r"))
        ts.append(labels["targets"])
        ls.append(labels["lengths"])
    return xs, ts, ls


def batches(xs, ts, ls, size, rng):
    """Random batches of cells with similar widths, so little time goes on empty space."""
    for f in rng.permutation(len(xs)):
        order = rng.permutation(len(xs[f]))
        for start in range(0, len(order), size * 40):
            group = order[start:start + size * 40]
            images = np.asarray(xs[f][np.sort(group)])
            targets, lengths = ts[f][np.sort(group)], ls[f][np.sort(group)]
            widths = WIDTH - (images.max(1)[:, ::-1] > 40).argmax(1)
            by_width = np.argsort(widths)
            starts = np.arange(0, len(group) - size + 1, size)
            for i in rng.permutation(starts):
                pick = by_width[i:i + size]
                # A random margin on the right, because the browser pads cells too.
                width = min(WIDTH, (int(widths[pick].max()) + int(rng.integers(4, 40)) + 7) // 8 * 8)
                yield (torch.from_numpy(images[pick][:, :, :width]), torch.from_numpy(targets[pick].astype(np.int64)),
                       torch.from_numpy(lengths[pick].astype(np.int64)))


def score(model, xs, ts, ls, limit=6000):
    """Share of cells read perfectly, letter for letter, with no help from the decoder."""
    model.eval()
    right = total = 0
    with torch.no_grad():
        for x, t, l in zip(xs, ts, ls):
            x = np.asarray(x[:limit])
            for i in range(0, len(x), 256):
                best = model(torch.from_numpy(x[i:i + 256])[:, None].float() / 255).argmax(-1).numpy()
                for row, target, n in zip(best, t[i:i + 256], l[i:i + 256]):
                    right += decode_greedy(row) == "".join(CHARS[c - 1] for c in target[:n]).strip()
                    total += 1
    model.train()
    return right / max(total, 1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--resume")
    p.add_argument("--epochs", type=int, default=6)
    p.add_argument("--batch", type=int, default=96)
    p.add_argument("--rate", type=float, default=2.5e-3)
    a = p.parse_args()

    torch.manual_seed(0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = CellReader().to(device, memory_format=torch.channels_last)
    if a.resume:
        model.load_state_dict(torch.load(a.resume, map_location=device))
    print(f"{sum(q.numel() for q in model.parameters()):,} parameters on {device}", flush=True)

    train, test = load(a.data, "train"), load(a.data, "test")
    steps = a.epochs * sum(len(x) // a.batch for x in train[0])
    optimizer = torch.optim.AdamW(model.parameters(), lr=a.rate, weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, a.rate, total_steps=steps, pct_start=0.15)
    loss_of = nn.CTCLoss(blank=BLANK, zero_infinity=True)
    rng, started, step, running = np.random.default_rng(0), time.time(), 0, 0.0

    for epoch in range(a.epochs):
        for x, t, l in batches(*train, a.batch, rng):
            x = (x.to(device)[:, None].float() / 255).contiguous(memory_format=torch.channels_last)
            x = (x * (0.8 + 0.4 * torch.rand(len(x), 1, 1, 1, device=device))).clamp(0, 1)
            out = model(x).transpose(0, 1)
            loss = loss_of(out, t.to(device), torch.full((len(l),), out.shape[0]), l)
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            optimizer.step()
            schedule.step()
            step += 1
            running = loss.item() if step == 1 else running * 0.98 + loss.item() * 0.02
            if step % 200 == 0:
                print(f"epoch {epoch + 1} step {step}/{steps} loss {running:.3f} {time.time() - started:.0f}s", flush=True)
        torch.save({k: v.cpu() for k, v in model.state_dict().items()}, a.out)
        print(f"epoch {epoch + 1}: unseen cells read perfectly {score(model.cpu(), *test):.1%}", flush=True)
        model.to(device)


if __name__ == "__main__":
    main()
