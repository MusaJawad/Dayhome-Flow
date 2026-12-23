"""CellReader: reads one handwritten cell.

Convolutions find strokes, bidirectional LSTMs read them left to right, and CTC training means we
never have to mark where each letter starts.

"first" is the model the website launched with. "small" and "large" are the ones to train now:
small suits a computer without a graphics card, large is the accurate one.
"""
import torch
from torch import nn

from alphabet import SIZE


def block(i, o, pool):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.MaxPool2d(pool))


class FirstReader(nn.Module):
    def __init__(self):
        super().__init__()
        self.strokes = nn.Sequential(
            # A striding first layer halves the image straight away, which keeps the model fast.
            nn.Conv2d(1, 24, 5, stride=2, padding=2, bias=False),  # 20 x W/2
            nn.BatchNorm2d(24),
            nn.ReLU(inplace=True),
            block(24, 48, 2),           # 10 x W/4
            block(48, 96, (2, 1)),      # 5 x W/4
            nn.Conv2d(96, 128, (5, 3), padding=(0, 1), bias=False),  # 1 x W/4
            nn.BatchNorm2d(128),
            nn.ReLU(inplace=True),
        )
        self.reader = nn.LSTM(128, 128, bidirectional=True, batch_first=True)
        self.drop = nn.Dropout(0.2)
        self.letters = nn.Linear(256, SIZE)

    def forward(self, x):
        """x: (batch, 1, 40, W), ink 0..1, W up to 320. Returns log-probabilities (batch, W/4, SIZE)."""
        x = self.strokes(x).squeeze(2).transpose(1, 2)
        x, _ = self.reader(x)
        return self.letters(self.drop(x)).log_softmax(-1)


class Residual(nn.Module):
    """Two convolutions that adjust their input instead of replacing it, so deep stacks still learn."""

    def __init__(self, i, o):
        super().__init__()
        self.change = nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
                                    nn.Conv2d(o, o, 3, padding=1, bias=False), nn.BatchNorm2d(o))
        self.keep = nn.Identity() if i == o else nn.Sequential(nn.Conv2d(i, o, 1, bias=False), nn.BatchNorm2d(o))

    def forward(self, x):
        return torch.relu(self.keep(x) + self.change(x))


class DeepReader(nn.Module):
    """Same input and output as FirstReader, so everything around it stays the same."""

    def __init__(self, widths, depth, memory, layers):
        super().__init__()
        a, b, c, d = widths
        self.strokes = nn.Sequential(
            nn.Conv2d(1, a, 3, padding=1, bias=False), nn.BatchNorm2d(a), nn.ReLU(inplace=True),  # Full size, to keep thin strokes.
            nn.Conv2d(a, a, 3, stride=2, padding=1, bias=False), nn.BatchNorm2d(a), nn.ReLU(inplace=True),  # 20 x W/2
            *[Residual(a, a) for _ in range(depth)], nn.MaxPool2d(2),  # 10 x W/4
            Residual(a, b), *[Residual(b, b) for _ in range(depth)], nn.MaxPool2d((2, 1)),  # 5 x W/4
            Residual(b, c), *[Residual(c, c) for _ in range(depth)],
            nn.Conv2d(c, d, (5, 3), padding=(0, 1), bias=False), nn.BatchNorm2d(d), nn.ReLU(inplace=True),  # 1 x W/4
        )
        self.reader = nn.LSTM(d, memory, layers, bidirectional=True, batch_first=True, dropout=0.25 if layers > 1 else 0)
        self.drop = nn.Dropout(0.25)
        self.letters = nn.Linear(memory * 2, SIZE)

    def forward(self, x):
        x = self.strokes(x).squeeze(2).transpose(1, 2)
        # Full precision from here on. Some graphics cards can't run an LSTM in half, and CTC is fussy about rounding.
        with torch.autocast(x.device.type, enabled=False):
            x, _ = self.reader(self.drop(x.float()))
            return self.letters(self.drop(x)).log_softmax(-1)


SIZES = {
    "first": FirstReader,
    "small": lambda: DeepReader((24, 48, 96, 160), 0, 128, 1),
    "large": lambda: DeepReader((48, 96, 192, 320), 1, 256, 2),
}


def load_model(path):
    """Opens any saved model, including the first one, which was saved without its size."""
    saved = torch.load(path, map_location="cpu", weights_only=True)
    size = saved.get("size", "first")
    model = SIZES[size]()
    model.load_state_dict(saved.get("model", saved))
    return model.eval(), size
