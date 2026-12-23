"""CellReader: a small CRNN that reads one handwritten cell.

Convolutions find strokes, a bidirectional LSTM reads them left to right, and CTC training
means we never have to mark where each letter starts.
"""
import torch
from torch import nn

from alphabet import SIZE


def block(i, o, pool):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.MaxPool2d(pool))


class CellReader(nn.Module):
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
