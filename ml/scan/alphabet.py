"""What the model can write. Index 0 is the CTC blank. Case is ignored on purpose."""

CHARS = "0123456789abcdefghijklmnopqrstuvwxyz:.-' "
BLANK = 0
SIZE = len(CHARS) + 1
HEIGHT, WIDTH = 40, 320

_INDEX = {c: i + 1 for i, c in enumerate(CHARS)}


def encode(text):
    return [_INDEX[c] for c in text.lower()]


def decode_greedy(best):
    """Collapse repeats, then drop blanks."""
    out, last = [], BLANK
    for i in best:
        if i != last and i != BLANK:
            out.append(CHARS[i - 1])
        last = i
    return "".join(out).strip()
