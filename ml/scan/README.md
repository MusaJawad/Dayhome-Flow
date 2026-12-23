# Paper sheet reader

Reads a photo of a handwritten attendance sheet and turns it into names, dates and times. The model
is our own, trained from scratch, and runs inside the visitor's browser. Photos never leave the device.

```
photo -> find the table -> cut out each box -> CellReader -> rules for that column -> person checks -> saved
         table.ts          spill.ts, cells.ts  (ONNX)       decode.ts               ScanReview.tsx
```

- **Finding the table:** plain image processing in TypeScript. Evens out shadows, finds ruled lines, and flattens the photo.
- **CellReader:** a CRNN (convolutions, then a bidirectional LSTM) trained with CTC. 512,338 parameters, a 2 MB file.
- **Rules:** instead of trusting the likeliest letters, `decode.ts` scores every time, mark or listed name that could be in that box. Unusual or uncertain answers are flagged.
- **Checking:** the server checks the result against saved records. Nothing is saved until the educator approves it.

## Results

Measured on 60 made-up sheets (1,776 days), generated after every setting was fixed and scored once.

| Handwriting | Sheets | Days exactly right | Wrong and not flagged |
| --- | --- | --- | --- |
| Handwriting fonts not used in training | 30 | 95.4% | 0 |
| Characters by real people (EMNIST test split) | 30 | 92.6% | 7 |
| **All** | **60** | **94.0%** | **7 (0.4%)** |

One small change came after this score: a sheet is now refused when over 60% of its entries are doubtful.

**What this doesn't show:** these are simulated photos. Real sheets have joined-up writing, crossings-out,
creases and other layouts, so expect lower accuracy until it's tested on real ones.

It reads tables with names down the left and either in/out times for a day or 5 to 7 days, or hours for
5 to 7 days or a month. The Print a sheet page makes one that fits.

## Train it again

```
pip install -r requirements.txt
python synth.py --emnist EMNIST --fonts FONTS --out data --count 80000 --seed 1     # repeat with other seeds
python synth.py --emnist EMNIST --fonts FONTS --out data --count 6000 --seed 99 --split test
python train.py --data data --out cell-reader.pt --epochs 5
python export.py cell-reader.pt ../../dayhomeflow-client/public/models/cell-reader-1.onnx
```

`EMNIST` holds the "byclass" files from NIST. `FONTS` has `train`, `print` and `test` folders of open-licence
handwriting and ordinary fonts. The current model had 5 epochs on 240,000 cells, then 3 more on 240,000 new
ones that include writing spilling over from the next box. Each round took under an hour on two CPU cores.

To keep training from the current model, add `--resume cell-reader-1.pt --rate 0.0015`.

## Score it

```
python make_sheets.py --fonts FONTS/test                                                  # the eight in sheets/
python make_sheets.py --fonts FONTS/test --emnist EMNIST --many 60 --seed 123 --out big   # a large set
cd ../../dayhomeflow-client && SHEETS=../ml/scan/big npm run eval:scan
```

## Ship a new version

The website loads the model as an ordinary file, so there is no model server to run or pay for. Export to a
new name (`cell-reader-2.onnx`), change `MODEL_VERSION` in `src/scan/scanPhoto.ts`, score it, and deploy the site.

## Improve it with real sheets

Get the educator's permission first, cover or replace children's names, and keep the photos in `ml/scan/real`,
which git ignores. This repository is public, so real sheets must never be committed.
