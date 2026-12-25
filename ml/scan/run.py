"""The one file to run. It sets itself up the first time.

    python run.py                     a menu
    python run.py train               train the model (stop with Ctrl+C, run again to carry on)
    python run.py test photo.jpg      read a photo of a sheet and show the result
    python run.py score               compare your model with the one on the website
    python run.py use                 try your model in the website on this computer
    python run.py setup               set up again, for example after a graphics driver update

On Windows, "py run.py" works too.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent.parent / "dayhomeflow-client"
# Where the packages go. AMD's build gets its own space, so the other keeps working. That one is in the home folder, because
# its long file names, and compiling for the card, can fail inside a deep folder or one with a space in its name.
SPACES = {"nvidia": HERE / ".venv", "cpu": HERE / ".venv", "amd": Path.home() / ".dayhomeflow-amd"}
AMD_INDEX = "https://stable.repo.amd.com/rocm/whl-next/"
# The cards AMD supports on Windows and Linux, and the name of the build each one needs.
AMD_CARDS = {"7900": "gfx1100", "7800": "gfx1101", "7700": "gfx1101", "7600": "gfx1102", "9070": "gfx1201", "9060": "gfx1200"}


def python_in(space):
    return space / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def card_names():
    """The graphics cards in this computer, as the system names them."""
    look = ["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name"] if os.name == "nt" else ["lspci"]
    try:
        found = subprocess.run(look, capture_output=True, text=True, timeout=60).stdout
    except (OSError, subprocess.TimeoutExpired):
        return []
    return [line.strip() for line in found.splitlines() if line.strip()]


def amd_build():
    """Which AMD build fits, such as gfx1101 for an RX 7800 XT. None if there's no supported card."""
    for name in card_names():
        if match := re.search(r"Radeon.*RX (\d{4})", name):
            if match[1] in AMD_CARDS:
                return AMD_CARDS[match[1]]
    return None


def check_card(python, extra=()):
    """Tries each card PyTorch can see, and returns the settings for the one with the most memory that passes.

    A processor with built-in Radeon graphics shows up as a second, tiny card, so the first isn't always the right one.
    """
    good, problem = [], ""
    for number in range(3):
        env = {**os.environ, "HIP_VISIBLE_DEVICES": str(number), "CUDA_VISIBLE_DEVICES": str(number)}
        for args in extra or ((),):
            tried = subprocess.run([python, HERE / "check_card.py", *args], capture_output=True, text=True, env=env, cwd=HERE)
            line = next((l for l in tried.stdout.splitlines() if l.startswith("CARD ")), None)
            if line:
                _, memory, speed, name = line.split(" ", 3)
                good.append((int(memory), {"card": str(number), "name": name, "speed": int(speed), "miopen": not args}))
                break
            if "can't see" in tried.stderr:
                break
            problem = tried.stderr.strip()[-1500:] or problem
    if good:
        return max(good, key=lambda g: g[0])[1]
    if problem:
        print(f"\nWhat went wrong:\n{problem}")
    return None


def install(space, *torch):
    """Makes a separate space for the packages, so nothing else on the computer changes. Returns False if PyTorch won't install."""
    python = python_in(space)
    if not python.exists():
        subprocess.run([sys.executable, "-m", "venv", space], check=True)
    pip = [python, "-m", "pip", "install", "--disable-pip-version-check"]
    subprocess.run([*pip, "-r", HERE / "requirements.txt"], check=True)
    return subprocess.run([*pip, *torch]).returncode == 0


def set_up_amd(build):
    print(f"\nSetting up PyTorch for your AMD card ({build}), once. This downloads a few GB.\n", flush=True)
    space = SPACES["amd"]
    if install(space, "--index-url", AMD_INDEX, f"torch[device-{build}]"):
        print("\nChecking that the card gives the right answers. The first time takes a few minutes.", flush=True)
        # MIOpen is AMD's library of fast building blocks. If it doesn't work on this computer, PyTorch's own can stand in.
        if card := check_card(python_in(space), ((), ("--without-miopen",))):
            print(f"\n{card['name']} works: about {card['speed']:,} cells a second.")
            (space / "ready").write_text(json.dumps(card))
            return True
    print("\nYour AMD card can't be used yet, so this will use the processor. Update AMD Software: Adrenalin Edition, then run\n"
          "python run.py setup to try again. Please also paste the error above to Claude.")
    space.mkdir(exist_ok=True)
    (space / "failed").write_text("Delete this file, or run setup, to try the card again.")
    return False


def set_up_other():
    print("Setting up, once.\n", flush=True)
    space = SPACES["cpu"]
    card = {}
    if shutil.which("nvidia-smi"):
        # Current builds cover GTX 16 and RTX cards. Older cards need the last build made for them.
        for build, version in (("cu132", "torch"), ("cu126", "torch==2.14.*")):
            print(f"\nInstalling PyTorch for your graphics card ({build})\n", flush=True)
            if install(space, "--force-reinstall", version, "--index-url", f"https://download.pytorch.org/whl/{build}"):
                if card := check_card(python_in(space)):
                    print(f"\n{card['name']} works.")
                    break
        else:
            print("\nYour graphics card was found but PyTorch can't use it. Update its driver from nvidia.com, then run\n"
                  "python run.py setup. Until then, training will use the processor, which is much slower.")
    if not card and not install(space, "torch"):
        raise SystemExit("PyTorch couldn't be installed. The error is above.")
    (space / "ready").write_text(json.dumps(card or {}))
    print("\nReady.\n")


def pick_space(again=False):
    """The space to run in, set up if needed. Prefers a graphics card."""
    if sys.version_info < (3, 11):
        raise SystemExit("This needs Python 3.11 or newer. Get it from https://www.python.org/downloads/ and run this again.")
    amd = SPACES["amd"]
    if again:
        for mark in ("ready", "failed"):
            (amd / mark).unlink(missing_ok=True)
    if (amd / "ready").exists():
        return amd
    if not (amd / "failed").exists() and (build := amd_build()) and set_up_amd(build):
        return amd
    if again or not (SPACES["cpu"] / "ready").exists():
        set_up_other()
    return SPACES["cpu"]


def newest_model():
    from train import best_model

    if path := best_model():
        return path
    print("You haven't trained a model yet, so this uses the first one.\n")
    return HERE / "cell-reader-1.pt"


def test(photo, names, model):
    """Reads one photo with the website's own code and opens a page that shows what it saw."""
    import base64
    import html
    import io
    import tempfile
    import webbrowser

    import numpy as np
    from PIL import Image, ImageOps

    from export import export

    if not photo.exists():
        raise SystemExit(f"There's no file at {photo}")
    npm_ready()
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        image = ImageOps.exif_transpose(Image.open(photo)).convert("RGB")
        image.thumbnail((2200, 2200), Image.LANCZOS)  # The website does the same.
        image.save(folder / "photo.jpg", quality=95)
        export(model, folder / "model.onnx")
        subprocess.run(["node", "scripts/read-photo.mjs", folder / "photo.jpg", folder / "model.onnx", folder / "out.json", *names], cwd=SITE, check=True)
        result = json.loads((folder / "out.json").read_text(encoding="utf-8"))
        photo_data = base64.b64encode((folder / "photo.jpg").read_bytes()).decode()

    def shown(e):
        if e["absent"]:
            return "absent"
        return f"{e['totalHours']} h" if e["totalHours"] else f"{e['dropOff'] or '?'} to {e['pickUp'] or '?'}"

    rows = []
    for e in result["entries"]:
        doubt = e["unclear"] + ([] if e["nameIsSure"] or not names else ["name"])
        print(f"  {e['name'] or '?':<22} day {e['day'] + 1:<3} {shown(e):<16} {'check: ' + ', '.join(doubt).replace('_', ' ') if doubt else ''}")
        rows.append(f"<tr class='{'doubt' if doubt else ''}'><td>{html.escape(e['name'])}<td>{e['day'] + 1}<td>{shown(e)}<td>{', '.join(doubt).replace('_', ' ')}")
    if result["error"]:
        print(f"\n  {result['error']}")
    cells = []
    for box in result["boxes"]:
        ink = Image.fromarray(np.frombuffer(base64.b64decode(box["ink"]), np.uint8).reshape(40, box["width"]))

        png = io.BytesIO()
        ink.save(png, "PNG")
        cells.append(f"<figure><img src='data:image/png;base64,{base64.b64encode(png.getvalue()).decode()}'><figcaption>{html.escape(box['text']) or '&nbsp;'}</figcaption></figure>")
    page = HERE / "result.html"
    page.write_text(f"""<!doctype html><meta charset=utf-8><title>What the scanner read</title><style>
body{{font:16px/1.5 system-ui;margin:2rem auto;max-width:1100px;padding:0 1rem;color:#222}} table{{border-collapse:collapse}} td,th{{padding:.3rem 1rem;border-bottom:1px solid #ddd;text-align:left}}
.doubt{{background:#fff1c9}} section{{display:flex;flex-wrap:wrap;gap:.6rem}} figure{{margin:0;border:1px solid #ddd;padding:.4rem}} figure img{{display:block;height:40px}} .photo{{max-width:100%}}</style>
<h1>What the scanner read</h1><p>{html.escape(result['error'])}</p><table><tr><th>Name<th>Day<th>Read as<th>Not sure about</tr>{''.join(rows)}</table>
<h2>Every box, before any rules</h2><p>The exact letters the model saw. Boxes can appear twice, because pairs are also read as one wide box.</p><section>{''.join(cells)}</section>
<h2>Photo</h2><img class=photo src="data:image/jpeg;base64,{photo_data}">""", encoding="utf-8")
    print(f"\nOpening {page}")
    webbrowser.open(page.as_uri())


def score(sheets):
    from model import load_model
    from train import best_model, exam, from_a_list, grade

    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print("Reading words by 500 people neither model has ever seen.\n")
    questions = exam("test", 2000, seed=11)
    best = best_model()
    models = {"first version": HERE / "cell-reader-1.pt", **({"yours": best} if best else {})}
    print(f"{'':<18}{'real numbers':>14}{'hours':>10}{'times':>10}{'names':>10}{'agency form':>14}{'names, from a list':>20}")
    for name, path in models.items():
        model = load_model(path)[0].to(device)
        marks = grade(model, questions, device)
        print(f"{name:<18}{marks['numbers']:>14.1%}{marks['hours']:>10.1%}{marks['times']:>10.1%}{marks['names']:>10.1%}{marks['form']:>14.1%}{from_a_list(model, questions['names'], device):>20.1%}")
    print("\nThis counts only perfect readings, letter for letter. The app does better, because it knows what a time looks like.\n"
          "The last column is closer to real use: picking the right child from a list of 12, which the app also does.\n"
          "The agency form's boxes are cut from rows as short as the writing.\n"
          "Real numbers were written as you see them. Hours, times and names are put together from real letters and fonts.")
    if sheets:
        npm_ready()
        from export import export

        folder = HERE / "data" / f"sheets-{sheets}"
        if not folder.exists():
            subprocess.run([sys.executable, "make_sheets.py", "--many", str(sheets), "--seed", "2027", "--out", folder], cwd=HERE, check=True)
        for name, path in models.items():
            print(f"\nWhole made-up sheets, read by the model {name}:", flush=True)
            export(path, HERE / "data" / "score.onnx")
            subprocess.run(["node", "scripts/eval-scan.mjs"], cwd=SITE, check=True, env={**os.environ, "SHEETS": str(folder), "MODEL": str(HERE / "data" / "score.onnx")})


def npm_ready():
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit("This needs Node.js, which the website uses too. Get it from https://nodejs.org")
    if not (SITE / "node_modules" / "jpeg-js").exists():
        print("Installing the website's packages, once", flush=True)
        subprocess.run([npm, "install"], cwd=SITE, check=True)


def use(model):
    from export import export

    export(model, SITE / "public" / "models" / "cell-reader-local.onnx")
    settings = SITE / ".env.local"
    lines = [l for l in settings.read_text(encoding="utf-8").splitlines() if not l.startswith("VITE_SCAN_MODEL=")] if settings.exists() else []
    settings.write_text("\n".join(lines + ["VITE_SCAN_MODEL=cell-reader-local", ""]), encoding="utf-8")
    print(f"""
The website on this computer now uses your model. The live site doesn't change.

  cd "{SITE}"
  npm run dev

If it was already running, stop it and start it again. To go back, delete the VITE_SCAN_MODEL line in {settings}""")


def menu():
    print("What do you want to do?\n\n  1  Train the model\n  2  Test it on a photo\n  3  Score it\n  4  Try it in the website on this computer\n")
    pick = input("Type a number: ").strip()
    if pick == "2":
        return ["test", input("Drag the photo here, then press Enter: ").strip().strip("&").strip().strip("\"'")]
    return {"1": ["train"], "3": ["score"], "4": ["use"]}.get(pick) or sys.exit("Nothing picked.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    does = p.add_subparsers(dest="do", metavar="")
    does.add_parser("setup")
    does.add_parser("prepare")
    t = does.add_parser("train")
    t.add_argument("--size", choices=["small", "large"], help="large needs a graphics card")
    t.add_argument("--steps", type=int, help="how long to train")
    t.add_argument("--batch", type=int, help="cells per step. Lower it if the graphics card runs out of memory")
    t.add_argument("--workers", type=int, help="how many processor cores make practice cells")
    t.add_argument("--fresh", action="store_true", help="start over instead of carrying on")
    t = does.add_parser("test")
    t.add_argument("photo", type=Path)
    t.add_argument("--names", default="", help='the children on your list, such as "Ava Smith, Noah Lee"')
    t.add_argument("--first-model", action="store_true", help="use the first version, to compare")
    does.add_parser("score").add_argument("--sheets", type=int, default=0, help="also read this many made-up sheets")
    does.add_parser("use")
    a = p.parse_args(sys.argv[1:] or menu())

    if a.do == "prepare" or a.do == "train":
        from data import prepare

        prepare()
    if a.do == "train":
        from train import train

        train(a.size, a.steps, a.batch, a.workers, a.fresh)
    elif a.do == "test":
        test(a.photo.resolve(), [n.strip() for n in a.names.split(",") if n.strip()], HERE / "cell-reader-1.pt" if a.first_model else newest_model())
    elif a.do == "score":
        from data import prepare

        prepare()
        score(a.sheets)
    elif a.do == "use":
        use(newest_model())


if __name__ == "__main__":
    if "SCAN_INSIDE" in os.environ:
        main()
        sys.exit()
    asked_setup = sys.argv[1:2] == ["setup"]
    space = pick_space(again=asked_setup)
    if asked_setup:
        sys.exit()
    chosen = json.loads((space / "ready").read_text().replace("ok", "{}"))  # Early versions wrote "ok".
    settings = {"SCAN_INSIDE": "1"}
    if chosen:
        settings |= {"HIP_VISIBLE_DEVICES": chosen["card"], "CUDA_VISIBLE_DEVICES": chosen["card"], "SCAN_MIOPEN": str(int(chosen["miopen"]))}
    inside = subprocess.Popen([python_in(space), __file__, *sys.argv[1:]], env={**os.environ, **settings})
    while True:
        try:
            sys.exit(inside.wait())
        except KeyboardInterrupt:
            pass  # Ctrl+C reaches the training too. Give it time to save instead of cutting it off.
