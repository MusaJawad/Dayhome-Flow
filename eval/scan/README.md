# Scan accuracy kit

Measures how well DayhomeFlow reads paper sheets, from photo to checked rows.

- `sheets/` holds practice sheets with their correct answers. All names are made up.
- `run_eval.py` sends each one through a running API and scores the result.
- `make_sheets.py` makes the practice sheets from handwriting fonts (needs Pillow, NumPy and OpenCV).

Run it before changing the model, the prompt or the checks, and compare the totals.
The number that matters most is **silent errors**: days read wrongly without being flagged.

Handwriting fonts are neater than real handwriting, so expect real sheets to score lower.
Test with real ones on your own computer, with permission, and **never commit them**. This
repository is public. The `real/` folder is ignored by git for that purpose.
