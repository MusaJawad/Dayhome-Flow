"""Checks that a graphics card can really train the reader, not just that PyTorch can see it.

Some builds install fine and then fail, or quietly give wrong answers. So this runs a few real training steps of the large
model, compares the results with the processor's, and prints the card's number and memory if they match.
"""
import copy
import sys
import time

import torch
from torch import nn

from alphabet import HEIGHT, SIZE
from model import SIZES


def one_step(model, x, targets, lengths, device):
    model = copy.deepcopy(model).to(device)
    out = model(x.to(device)).transpose(0, 1)
    loss = nn.functional.ctc_loss(out, targets.to(device), torch.full((len(lengths),), out.shape[0]), lengths, zero_infinity=True)
    loss.backward()
    return out.detach().cpu(), torch.cat([p.grad.flatten().cpu() for p in model.parameters()])


def main():
    if not torch.cuda.is_available():
        raise SystemExit("PyTorch can't see a graphics card.")
    if "--without-miopen" in sys.argv:
        torch.backends.cudnn.enabled = False
    torch.manual_seed(0)
    model = SIZES["large"]().eval()  # No random dropout, so both should agree.
    model.reader.train()  # Graphics cards only train an LSTM in this mode...
    model.reader.dropout = 0.0  # ...so its dropout is switched off instead.
    for width in (64, 192):
        x, lengths = torch.rand(96, 1, HEIGHT, width), torch.full((96,), 5)
        targets = torch.randint(1, SIZE, (96, 5))
        (a, da), (b, db) = (one_step(model, x, targets, lengths, d) for d in ("cpu", "cuda"))
        if not torch.isfinite(b).all() or (a - b).abs().max() > 0.02 or (da - db).norm() > 0.02 * da.norm():
            raise SystemExit(f"The card gave different answers from the processor ({(a - b).abs().max():.3f}, {(da - db).norm() / da.norm():.3f}).")
    model = model.cuda()
    x = torch.rand(256, 1, HEIGHT, 128).cuda()
    for turn in range(12):
        if turn == 4:  # The first few include one-time preparation.
            torch.cuda.synchronize()
            started = time.time()
        model(x).sum().backward()
    torch.cuda.synchronize()
    print(f"CARD {torch.cuda.get_device_properties(0).total_memory} {256 * 8 / (time.time() - started):.0f} {torch.cuda.get_device_name(0)}")


if __name__ == "__main__":
    main()
