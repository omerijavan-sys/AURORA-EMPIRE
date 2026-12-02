"""Plays Aurora Dare on the emulator the way a person would, and saves a picture of each step.

Usage: smoke.py <apk> <folder for pictures and notes>
"""
import sys
import time

import device as d

apk, shots = sys.argv[1], sys.argv[2]
notes = []
failed = []


def say(text):
    print(text, flush=True)
    notes.append(text)


def shot(name):
    d.screenshot(f"{shots}/{name}.png")


def step(name, text, contains=True, seconds=25, press=True):
    node = d.wait_for(text, contains=contains, seconds=seconds)
    shot(name)
    if node is None:
        failed.append(name)
        say(f"FAIL {name}: no '{text}' on screen")
        texts = sorted({n.get("text") or n.get("content-desc") for n in d.nodes() if (n.get("text") or n.get("content-desc"))})
        say("  on screen: " + " | ".join(texts)[:600])
        return None
    if press:
        d.tap(*d.center(node))
    say(f"ok   {name}")
    return node


d.adb("install", "-r", "-t", apk, check=True)
d.shell(f"pm revoke {d.PACKAGE} android.permission.CAMERA")
d.shell(f"pm revoke {d.PACKAGE} android.permission.RECORD_AUDIO")
d.shell("logcat -c")
d.shell(f"am start -n {d.ACTIVITY}")
time.sleep(4)

if step("01-gate", "I'm 16+"):
    time.sleep(1.5)
    step("02-home", "Play now")
    time.sleep(1.5)
    d.tap(*d.center(d.wait_for("Name, then enter", contains=True) or {"bounds": "[100,300][200,400]"}))
    time.sleep(1)
    d.shell("input text 'Brian,Akinyi,Mo'")
    time.sleep(1)
    if "mInputShown=true" in d.shell("dumpsys input_method"):
        d.shell("input keyevent KEYCODE_BACK")  # closes the keyboard (Back with no keyboard would leave the app)
    time.sleep(1)
    step("03-add", "Add", contains=False)
    time.sleep(1.5)
    shot("03b-players")
    step("04-start", "Let's spin")
    time.sleep(2)
    step("05-spin", "Spin it", contains=False)
    # The bottle turns and slows down; the game then asks truth or dare.
    step("06-choose", "Dare", contains=False, seconds=45)
    time.sleep(2)
    step("07-record-button", "Record proof", seconds=20) or step("07-record-button-b", "Film this dare", seconds=5)
    time.sleep(2)
    answered = d.allow_permissions()
    say(f"permission questions answered: {answered}")
    shot("08-camera")
    if answered == 0:
        say("note: no camera question appeared (permission already granted?)")
    step("09-cam-record", "Record 15s", seconds=30)
    time.sleep(21)
    shot("10-recorded")
    step("11-review", "Share to TikTok", seconds=40, press=False)
    step("12-download", "Download", contains=False, seconds=5)
    time.sleep(2)
    shot("13-after-download")
    saved = d.shell("ls -la '/sdcard/Movies/Aurora Dare/'")
    say("gallery folder: " + saved.strip().replace("\n", " ; ")[:300])
    if "aurora-dare" not in saved:
        failed.append("saved-file")
        say("FAIL saved-file: no video in Movies/Aurora Dare")
    step("14-share", "Share to TikTok", seconds=5)
    time.sleep(3)
    shot("15-sharesheet")
    focus = d.shell("dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'")
    say("focus after share: " + focus.strip().replace("\n", " ; ")[:300])
    if not any(word in focus for word in ("Chooser", "resolver", "Sharesheet", "intentresolver")):
        failed.append("share-sheet")
        say("FAIL share-sheet: the share sheet did not open")
    d.back()
    time.sleep(2)
    step("16-done", "Done, back to the game", seconds=10)
    time.sleep(2)
    shot("17-back-in-game")

with open(f"{shots}/chromium.txt", "w") as out:
    out.write(d.adb("logcat", "-d", "-s", "chromium:I", "chromium:E", "cr_X509Util:E", "AndroidRuntime:E"))
with open(f"{shots}/report.txt", "w") as out:
    out.write("\n".join(notes) + "\n")
    out.write("RESULT: " + ("FAILED " + ", ".join(failed) if failed else "all steps passed") + "\n")
sys.exit(1 if failed else 0)
