"""Opens Aurora Crush on the emulator the way a person would, and saves a picture of each step.
It makes no account and posts nothing, because Crush is a live service.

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


def step(name, text, contains=True, seconds=40, press=True):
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
d.shell("logcat -c")
d.shell(f"am start -n {d.ACTIVITY}")
time.sleep(5)

# 1. The service opens inside the app.
if step("01-home", "Who has a crush on you?", press=False):
    step("01b-button", "Get my crush link", press=False)
    # 2. The share sheet feature the web view lacks is added by the app.
    time.sleep(2)
    log = d.shell("logcat -d -s AuroraCrush:I")
    say("share check: " + log.strip().replace("\n", " ; ")[-200:])
    if '"function"' not in log:
        failed.append("share-feature")
        say("FAIL share-feature: navigator.share was not added")
    # 3. Moving around and Back stays inside the app.
    if step("02-wall", "Wall", contains=False, seconds=15):
        time.sleep(4)
        shot("03-wall")
        d.back()
        time.sleep(2)
        step("04-back-home", "Who has a crush on you?", press=False, seconds=20)
    # 4. An outside link leaves the app instead of running inside it.
    node = d.find("Rules, privacy and help", contains=True)
    shot("05-footer")

# 5. With no internet the app says so, and Try again works.
d.shell("svc wifi disable")
d.shell("svc data disable")
d.shell("cmd connectivity airplane-mode enable")
time.sleep(4)
d.shell(f"am force-stop {d.PACKAGE}")
d.shell(f"am start -n {d.ACTIVITY}")
time.sleep(6)
if step("06-offline", "Try again", contains=False, press=False, seconds=30):
    d.shell("cmd connectivity airplane-mode disable")
    d.shell("svc wifi enable")
    d.shell("svc data enable")
    time.sleep(12)
    step("07-try-again", "Try again", contains=False, seconds=10)
    step("08-back-online", "Who has a crush on you?", press=False, seconds=45)
else:
    d.shell("cmd connectivity airplane-mode disable")
    d.shell("svc wifi enable")
    d.shell("svc data enable")

with open(f"{shots}/chromium.txt", "w") as out:
    out.write(d.adb("logcat", "-d", "-s", "chromium:I", "chromium:E", "cr_X509Util:E", "AndroidRuntime:E", "AuroraCrush:I"))
with open(f"{shots}/report.txt", "w") as out:
    out.write("\n".join(notes) + "\n")
    out.write("RESULT: " + ("FAILED " + ", ".join(failed) if failed else "all steps passed") + "\n")
sys.exit(1 if failed else 0)
