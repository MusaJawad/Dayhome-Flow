"""Scores the whole scan pipeline on the practice sheets.

Start the API locally with Vision__ApiKey set, then:

    python run_eval.py                      # http://localhost:5192
    python run_eval.py http://localhost:5192 week-clean

It uses your API key, so each sheet costs a little. Nothing is saved to attendance.
"""
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import date
from pathlib import Path

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5192") + "/api"
ONLY = set(sys.argv[2:])
SHEETS = Path(__file__).parent / "sheets"
DOUBT = {"unclear", "check-name", "unknown-child", "bad-date", "other-month", "future-date",
         "missing-time", "time-order", "odd-hours", "duplicate"}


def call(path, token=None, body=None, content_type="application/json"):
    headers = {"Content-Type": content_type, **({"Authorization": f"Bearer {token}"} if token else {})}
    request = urllib.request.Request(BASE + path, body, headers, method="POST")
    with urllib.request.urlopen(request, timeout=180) as response:
        return json.loads(response.read())


def send_photo(token, photo, year, month):
    mark = uuid.uuid4().hex
    parts = [f'--{mark}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in {"year": year, "month": month, "today": date.today()}.items()]
    parts.append(f'--{mark}\r\nContent-Disposition: form-data; name="photo"; filename="s.jpg"\r\n'
                 f"Content-Type: image/jpeg\r\n\r\n".encode() + photo + f"\r\n--{mark}--\r\n".encode())
    return call("/Scans", token, b"".join(parts), f"multipart/form-data; boundary={mark}")


def main():
    files = [f for f in sorted(SHEETS.glob("*.json")) if not ONLY or f.stem in ONLY]
    first = json.loads(files[0].read_text())
    token = call("/Auth/register", body=json.dumps({
        "email": f"eval-{int(time.time())}@example.com", "password": uuid.uuid4().hex,
        "businessName": "Eval", "providerName": "Eval"}).encode())["token"]
    ids = {}
    for given, family in first["children"]:
        child = call("/Children", token, json.dumps({"firstName": given, "lastName": family, "dailyRate": 0}).encode())
        ids[given] = child["id"]

    total = {"days": 0, "right": 0, "missed": 0, "extra": 0, "wrong": 0, "wrong_unflagged": 0, "flagged": 0}
    print(f"{'sheet':<17}{'days':>5}{'right':>7}{'wrong':>7}{'missed':>8}{'extra':>7}{'flagged':>9}{'silent errors':>15}{'sec':>6}")

    for file in files:
        truth = json.loads(file.read_text())
        started = time.time()
        try:
            rows = send_photo(token, file.with_suffix(".jpg").read_bytes(), truth["year"], truth["month"])["rows"]
        except urllib.error.HTTPError as error:
            print(f"{file.stem:<17} failed: {error.read().decode()[:120]}")
            total["days"] += len(truth["entries"])
            total["missed"] += len(truth["entries"])
            continue

        lookup = {"Ayan": "Ayaan", "Sofie": "Sophie", "Matteo": "Mateo"}
        expected = {}
        for e in truth["entries"]:
            given = e["name"].split()[0]
            expected[(ids[lookup.get(given, given)], e["date"])] = e

        score = dict.fromkeys(total, 0)
        score["days"] = len(expected)
        for row in rows:
            doubtful = bool(DOUBT & set(row["issues"]))
            score["flagged"] += doubtful
            want = expected.pop((row["childId"], row["date"]), None)
            if want is None:
                score["extra"] += 1
                score["wrong_unflagged"] += not doubtful
                continue
            hours = float(want["total_hours"]) if want["total_hours"] else None
            same = (row["wasPresent"] != want["absent"] and (row["dropOff"] or "") == want["drop_off"]
                    and (row["pickUp"] or "") == want["pick_up"] and row["hoursOnly"] == hours)
            score["right" if same else "wrong"] += 1
            score["wrong_unflagged"] += not same and not doubtful
        score["missed"] = len(expected)
        for key in total:
            total[key] += score[key]
        print(f"{file.stem:<17}{score['days']:>5}{score['right']:>7}{score['wrong']:>7}{score['missed']:>8}"
              f"{score['extra']:>7}{score['flagged']:>9}{score['wrong_unflagged']:>15}{time.time() - started:>6.0f}")

    print(f"\nRead correctly: {total['right'] / max(total['days'], 1):.1%} of {total['days']} days")
    print(f"Silent errors (wrong and not flagged): {total['wrong_unflagged']}. This is the number to drive to zero.")


if __name__ == "__main__":
    main()
