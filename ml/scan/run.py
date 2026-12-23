"""The one file to run. It sets itself up the first time.

    python run.py                     a menu
    python run.py train               train the model (stop with Ctrl+C, run again to carry on)
    python run.py test photo.jpg      read a photo of a sheet and show the result
    python run.py score               compare your model with the one on the website
    python run.py use                 try your model in the website on this computer

On Windows, "py run.py" works too.
"""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent.parent / "dayhomeflow-client"
ROOM = HERE / ".venv"
PYTHON = ROOM / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
READY = ROOM / "ready"
GPU_CHECK = "import torch; x = torch.randn(8, 1, 40, 80).cuda(); print(torch.nn.Conv2d(1, 8, 3).cuda()(x).sum().item())"


def pip(*what):
    subprocess.run([PYTHON, "-m", "pip", "install", "--disable-pip-version-check", *what], check=True)


def gpu_works():
    return subprocess.run([PYTHON, "-c", GPU_CHECK], capture_output=True).returncode == 0


def set_up():
    """Installs everything into its own folder, so nothing else on the computer changes."""
    if sys.version_info < (3, 10):
        raise SystemExit("This needs Python 3.10 or newer. Get it from https://www.python.org/downloads/ and run this again.")
    print("Setting up, once. This downloads a few GB if you have an NVIDIA graphics card.\n")
    if not PYTHON.exists():
        subprocess.run([sys.executable, "-m", "venv", ROOM], check=True)
    pip("-r", str(HERE / "requirements.txt"))
    if shutil.which("nvidia-smi"):
        # Current builds cover GTX 16 and RTX cards. Older cards need the last build made for them.
        for build, version in (("cu132", "torch"), ("cu126", "torch==2.14.*")):
            print(f"\nInstalling PyTorch for your graphics card ({build})\n")
            tried = subprocess.run([PYTHON, "-m", "pip", "install", "--disable-pip-version-check", "--force-reinstall", version,
                                    "--index-url", f"https://download.pytorch.org/whl/{build}"])
            if tried.returncode == 0 and gpu_works():
                print("\nYour graphics card works.")
                break
        else:
            print("\nYour graphics card was found but PyTorch can't use it. Update its driver from nvidia.com, delete the .venv\n"
                  "folder and run this again. Until then, training will use the processor, which is much slower.")
            pip("torch")
    else:
        print("\nNo NVIDIA graphics card found, so training will use the processor. That works, but it's much slower.")
        pip("torch")
    READY.write_text("ok")
    print("\nReady.\n")


def newest_model():
    from train import BEST

    if BEST.exists():
        return BEST
    print("You haven't trained a model yet, so this uses the first one.\n")
    return HERE / "cell-reader-1.pt"


def test(photo, names, model):
    """Reads one photo with the website's own code and opens a page that shows what it saw."""
    import base64
    import html
    import io
    import json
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
    from train import BEST, exam, grade

    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print("Reading words by 500 people neither model has ever seen.\n")
    questions = exam("test", 2000, seed=11)
    models = {"on the website": HERE / "cell-reader-1.pt", **({"yours": BEST} if BEST.exists() else {})}
    print(f"{'':<18}{'real numbers':>14}{'times':>10}{'names':>10}")
    for name, path in models.items():
        marks = grade(load_model(path)[0].to(device), questions, device)
        print(f"{name:<18}{marks['numbers']:>14.1%}{marks['times']:>10.1%}{marks['names']:>10.1%}")
    print("\nThis counts only perfect readings, letter for letter. The app does better, because it knows what a time looks like.\n"
          "Real numbers were written as you see them. Times and names are put together from real letters and fonts.")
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
    t.add_argument("--first-model", action="store_true", help="use the model on the website, to compare")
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
    if Path(sys.prefix).resolve() != ROOM.resolve() and "--no-venv" not in sys.argv:
        if not READY.exists():
            set_up()
        inside = subprocess.Popen([PYTHON, __file__, *sys.argv[1:]])
        while True:
            try:
                sys.exit(inside.wait())
            except KeyboardInterrupt:
                pass  # Ctrl+C reaches the training too. Give it time to save instead of cutting it off.
    if "--no-venv" in sys.argv:
        sys.argv.remove("--no-venv")
    main()
