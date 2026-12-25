# Paper sheet reader

Reads a photo of a handwritten attendance sheet and turns it into names, dates and times. The main model
is our own, trained from scratch. On the agency's form, an open model gives a second opinion on each time. Both run
inside the visitor's browser. Photos never leave the device.

```
photo -> find the table -> cut out each box -> CellReader -> rules for that column -> person checks -> saved
         table.ts          spill.ts, cells.ts  (ONNX)       decode.ts               ScanReview.tsx
```

- **Finding the table:** plain image processing in TypeScript. Evens out shadows, finds ruled lines, and flattens the photo.
- **CellReader:** convolutions, then bidirectional LSTMs, trained with CTC (`model.py`). The website runs `cell-reader-4`,
  with 5.2 million parameters in a 10 MB file. `cell-reader-2` and `cell-reader-1`, ten times smaller, are kept so it's easy to go back.
- **Second opinion:** the agency's form has rows so tight that zeros sit on the ruled lines, and rubbing the lines out takes their
  bottoms off, so 4:30 looks like 4:35. `line-reader-1` reads those boxes with the lines left in (`lines.ts`), and `decode.ts` weighs
  both models' answers. It is [PP-OCRv6 small](https://github.com/PaddlePaddle/PaddleOCR) by Baidu and the PaddleOCR authors (Apache 2.0),
  not trained by us, and cut from 21 MB to 6 MB by `second_reader.py`. It is only downloaded for that form.
- **Rules:** instead of trusting the likeliest letters, `decode.ts` scores every time, mark or listed name that could be in that box. Unusual or uncertain answers are flagged.
- **Checking:** the server checks the result against saved records. Nothing is saved until the educator approves it.

## Train it on your computer

You need [Python](https://www.python.org/downloads/) 3.11 or newer, [Node.js](https://nodejs.org) and about 20 GB of free space. A graphics
card makes it many times faster: any recent NVIDIA card, or an AMD Radeon RX 7600 to 7900 or RX 9060 to 9070. In a terminal in this folder:

```
python run.py train
```

The first run installs everything into its own folder, picks the right build for your graphics card, checks that the card gives
the same answers as the processor, and downloads 1.4 GB of handwriting. AMD's build goes in `.dayhomeflow-amd` in your home
folder. With a graphics card it trains the large model, otherwise the small one. Each keeps its own progress. Stop any time with Ctrl+C and run the same command to carry on. It prints how long is left, and every 1,000 steps it
tests itself on people it doesn't train on and keeps the best version in `data/best-large.pt` or `data/best-small.pt`.

```
python run.py test photo.jpg --names "Ava Smith, Noah Lee"    read a real photo and see what it saw in every box
python run.py score --sheets 40                               compare it with the first version
python run.py use                                             try it in the website on this computer
```

When the practice cells have changed since your model was trained, `train` starts another, shorter round from the model you
have, at a gentler rate, and keeps the old one with "practice" and a number in its name. Use `--fresh` to start from nothing instead.

After a graphics driver update, or if the card wasn't picked up, run `python run.py setup`. If the card runs out of memory, add
`--batch 128`. To train for longer, add `--steps 120000`.

## What it learns from

- **98,800 real handwritten numbers** and 399,000 single letters from about 3,600 people: the forms in
  [NIST Special Database 19](https://www.nist.gov/srd/nist-special-database-19), published by the US
  government. Its terms for the data aren't clear, so ask NIST before selling anything trained on it. `forms.py` finds the boxes on
  each form and reads the printed answer above them.
- **Times and names** put together from one person's own letters, with different pens, slants, crossed sevens, tight boxes, blur,
  faded ink and faint, grainy pencil (`synth.py`).
- **Boxes from the agency's form**, whose rows are as short as the writing: ruled lines cut into the numbers and the rows above and
  below run in. Three in ten practice cells are like this.
- **Handwriting fonts** under open licences, for joined-up writing (`fonts.txt`).

Run `python synth.py` inside the environment to save a picture of what the model is given.

People are split into groups that never mix: 2,597 for training, 500 for picking the best version, and 500 for the final score.

## Results of the large model

Trained for 60,000 steps, then a second round of 30,000 with pencil, dotted am/pm and decimals added. Read perfectly:

| | `cell-reader-1` | First round | Second round (`cell-reader-2`) |
| --- | --- | --- | --- |
| 500 unseen people, first test: numbers / times / names | 39 / 59 / 34% | 87 / 89 / 73% | 88 / 87 / 72% |
| The same people, harder writing: numbers / times / names | 34 / 45 / 27% | 81 / 72 / 65% | 84 / 83 / 68% |
| Two real pencil pages, boxes cut by hand: whole numbers | 91 of 181 | 139 of 181 | 154 of 181 |
| The same pages: clock times | 0 of 15 | 6 of 15 | 8 of 15 |
| Days on 80 made-up pen sheets | 81.9% | 90.4% | 89.6% |
| Wrong days with no warning, of 2,396 | 13 | 6 | 8 |

The second round reads real pencil better but whole made-up sheets no better, so more training on made-up writing has little left
to give. The pages are 1910s weather records from the US National Archives and are never trained on.

One real attendance sheet, the agency's monthly form filled in by one person, has been read in the browser: 26 of 32 times right
against 13 for `cell-reader-1`, with every wrong day flagged. The code for that form was written using the same photo, so treat it
as a first check, not a score.

### Third round, and the blend on the website

30,000 more steps with boxes from the agency's form mixed in gave the third round. `cell-reader-4` is the blend: an even average of
its weights and `cell-reader-2`'s. All three were tested on four real forms filled in by different parents. Two of those are for
siblings with many of the same times, and the answers were mostly read by eye.

| | `cell-reader-2` | Third round | Blend (`cell-reader-4`) |
| --- | --- | --- | --- |
| Days right on 64 made-up agency forms, of 1,984 | 1,735 | 1,792 | 1,773 |
| Wrong days with no warning on those | 17 | 10 | 9 |
| Wrong days with no warning on 120 older made-up sheets | 12 | 12 | 8 |
| Clear times right on four real forms, of 72 | 60 | 55 | 59 |
| Wrong days with no warning on those | 0 | 0 | 0 |
| Days the scanner asks about on those | 33 | 32 | 28 |

The blend reads the real forms as well as `cell-reader-2`, asks less, and makes the fewest mistakes without a warning.

These are with the later fix in `spill.ts` for strokes that run into the day above or below. Before it, on the three forms that had
never been used to write any code, `cell-reader-2` got 74 of 90 days right with one wrong and unflagged. After it, 82 and none.
The fix was written by looking at those forms, so the made-up ones are the fairer check: 1,574 days right before, 1,735 after.

### With the second opinion

The same forms, before and after adding `line-reader-1` to `cell-reader-4`. Nothing was trained.

| | One model | Two models |
| --- | --- | --- |
| Clear times right on the four real forms, of 72 | 59 | 70 |
| Days right on those, of 121 | 106 | 115 |
| Wrong days with no warning on those | 0 | 0 |
| Days the scanner asks about on those | 28 | 30 |
| Clear times right on 20 blurred, darkened, tilted or shrunk copies, of 360 | 285 | 337 |
| Days right on 64 made-up agency forms, of 1,984 | 1,773 | 1,811 |
| Wrong days with no warning on those | 9 | 7 |
| Days the scanner asks about on those | 219 | 248 |

The idea came from mistakes on the same four real forms, so the made-up ones are the fairer check. The scanner asks a little more
often, and a sheet takes two or three seconds longer on a computer. Other kinds of sheet are read exactly as before.

## Results of `cell-reader-1`

Two honest measures, both on 500 people it has never seen:

| | Read perfectly |
| --- | --- |
| Real handwritten numbers, exactly as written, with no rules to help | 39.3% of 2,000 |
| Days on 20 made-up sheets filled in with real people's letters and digits | 68.8% of 1,104 |
| Days on 20 made-up sheets in handwriting fonts | 93.9% of 710 |

A small model trained with this kit for 17 minutes on a four-core processor, as a check that it works, read 73.4%, 78.7% and
93.5% on the same three. It was still behind on names (24.4% against 34.0% read perfectly), which need longer training.

The earlier 94.0% came from easier sheets: thicker pens, neater spacing and letters from the same collection it trained on.
None of these are photos of real attendance sheets, which is the test that matters most.

## Improve it with real sheets

Get the educator's permission first, cover or replace children's names, and keep the photos in `ml/scan/real`,
which git ignores. This repository is public, so real sheets must never be committed.

## Ship a new version

`python export.py data/best-large.pt OUT.onnx` makes the file to deploy. It can run in the browser as it does now, or on a server.
A server would mean photos leave the device, so the privacy policy would have to change first.
