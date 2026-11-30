"""Prime Store 1.1 on an emulator: updating from 1.0, and Sign in with Primegram through the app and back."""
import json
import re
import sys
import time
import traceback

from device import *  # noqa: F403

out = sys.argv[1]
API = int(shell("getprop ro.build.version.sdk").strip())
OLD = API < 30  # these emulator images carry a web view too old to run the store's scripts
LINK = "primestore://signin?code=testcode&state=teststate0123456"
failures, notes = [], []


def note(text):
    notes.append(text)
    print(text, flush=True)


def dump(name):
    screenshot(f"{out}/{name}.png")
    shell("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
    open(f"{out}/{name}.xml", "w").write(adb("exec-out", "cat", "/sdcard/ui.xml"))


def check(condition, name, required=True):
    note(("PASS " if condition else "FAIL " if required else "WARN ") + name)
    if not condition:
        dump(f"{'fail' if required else 'warn'}-{len(notes)}")
        if required:
            failures.append(name)
    return bool(condition)


def shot(name):
    screenshot(f"{out}/{name}-{API}.png")


def focus():
    return shell("dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'")


def calm():
    """Closes "isn't responding" boxes a slow emulator shows."""
    for _ in range(3):
        if find("isn't responding", contains=True) is None:
            return
        node = find("Wait") or find("Close app")
        if node:
            tap(*center(node))
            time.sleep(3)


def version():
    found = re.search(r"versionCode=(\d+)", shell(f"dumpsys package {PACKAGE}"))
    return int(found.group(1)) if found else -1


def start(fresh=False):
    if fresh:
        shell(f"am force-stop {PACKAGE}")
        time.sleep(1)
    shell(f"am start -n {ACTIVITY}")
    time.sleep(3)
    calm()


def send(link):
    shell(f"am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '{link}'")
    time.sleep(4)
    calm()


def reach(text, contains=False, seconds=30):
    """Finds something, scrolling the sheet down if it is below the fold."""
    end = time.time() + seconds
    while time.time() < end:
        node = find(text, contains)
        w, h = screen_size()
        if node is not None and center(node)[1] < h * 0.9:
            return node
        swipe(w // 2, int(h * 0.72), w // 2, int(h * 0.45), 600)
        time.sleep(1.5)
    return None


def press(text, contains=False, seconds=30):
    node = reach(text, contains, seconds)
    if node is None:
        return False
    tap(*center(node))
    time.sleep(2)
    return True


def open_passport():
    for attempt in range(3):
        node = wait_for("Aurora Passport and settings", contains=True, seconds=40)
        if node is None:
            return False
        time.sleep(3)  # the button can be drawn a moment before the page answers to it
        tap(*center(node))
        if wait_for("Close", seconds=8) is not None:
            return True
        note(f"  the passport did not open on try {attempt + 1}")
    return False


def no_crash():
    crashes = adb("logcat", "-d", "-b", "crash")
    check("FATAL EXCEPTION" not in crashes or PACKAGE not in crashes, "no crash")


def calls():
    try:
        return [json.loads(line) for line in open(f"{out}/calls.log")]
    except FileNotFoundError:
        return []


def update():
    adb("uninstall", PACKAGE)
    check("Success" in adb("install", "-r", "ci/apks/store-1.0.apk") and version() == 1, "version 1.0 installs")
    result = adb("install", "-r", "downloads/prime-store.apk")
    check("Success" in result and version() == 2, f"1.1 installs over 1.0 with the same key {result.strip()}")
    resolved = shell(f"cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '{LINK}'")
    check(PACKAGE in resolved, "the phone gives primestore://signin to Prime Store")
    start(fresh=True)
    check(wait_for("Primegram", contains=True, seconds=60) is not None, "the live store opens in 1.1")
    shot("00-live")
    adb("uninstall", PACKAGE)
    check("Success" in adb("install", "-r", "ci/apks/test-signin.apk"), "the test build installs")


def sign_in():
    start(fresh=True)
    if not check(open_passport(), "the account button opens the passport"):
        return
    if not check(reach("Continue with Primegram") is not None, "the app offers Continue with Primegram"):
        return
    shot("01-signed-out")
    adb("logcat", "-c")
    press("Continue with Primegram")
    time.sleep(8)
    calm()
    check(PACKAGE not in focus(), "Primegram opens outside the store")
    asked = shell("logcat -d -b all | grep -o 'dat=https://example.com[^ ]*' | head -3")
    note("  opened: " + asked.strip().replace("\n", " | "))
    check("dat=https://example.com" in asked, "the browser was sent to the sign-in address")
    shot("02-browser")
    send(LINK)
    check(PACKAGE in focus(), "the answer brings the store back")
    check(wait_for("Sign out", seconds=30) is not None, "signed in")
    check(find("Sample Amina", contains=True) is not None, "shows who signed in")
    check(any(n == "connect_exchange" and g["p_code"] == "testcode" for n, g in calls()), "the code was traded with the secret")
    shot("03-signed-in")


def register():
    # The emulator's slow on-screen keyboard drops typed characters, so keys go straight to the page.
    for keyboard in shell("ime list -s").split():
        shell(f"ime disable {keyboard}")
    if not check(press("Register as a developer"), "the developer form opens"):
        return

    def fill(label, text):
        node = reach(label)
        if node is None:
            return False
        x, y = center(node)
        tap(x, y + int(screen_size()[1] * 0.04))  # the box sits under its label
        time.sleep(2)
        shell(f"input text '{text}'")
        # A slow emulator is still typing after the command returns.
        landed = wait_for(text.replace("%s", " "), contains=True, seconds=60) is not None
        note(f"  typed into {label}: {'yes' if landed else 'no'}")
        if "mInputShown=true" in shell("dumpsys input_method"):
            back()
            time.sleep(1.5)
        return landed

    typed = fill("Contact email", "dev@example.test") and fill("What do you build?", "Small%sgames%sand%stools%sfor%sphones")
    check(typed, "the fields can be typed in", required=False)
    shot("04-form")
    ticked = False
    for _ in range(3):
        if not press("I agree to the developer rules", contains=True):
            break
        box = find("I agree to the developer rules", contains=True)
        ticked = box is not None and box.get("checked") == "true"
        if ticked:
            break
    check(ticked, "the rules can be agreed to")
    press("Send registration")
    check(wait_for("Waiting for review", seconds=30) is not None or reach("Waiting for review") is not None, "registration is sent")
    check(any(n == "store_developer_save" and g["p_agree"] is True and g["p_email"] == "dev@example.test" for n, g in calls()),
          "with what was typed")
    shot("05-waiting")
    check(PACKAGE in focus(), "still in the store")


def again():
    start(fresh=True)
    open_passport()
    check(reach("Sign out") is not None, "still signed in after the app is closed")
    send(LINK.replace("teststate0123456", "someoneelse00000"))
    check(wait_for("start here", contains=True, seconds=20) is not None, "an answer the store didn't ask for is refused")
    check(find("Sign out") is not None, "and changes nothing")
    shot("06-forged")
    press("Sign out")
    if not check(reach("Continue with Primegram") is not None, "signed out"):
        return
    press("Continue with Primegram")
    time.sleep(6)
    shell(f"am force-stop {PACKAGE}")
    time.sleep(2)
    before = sum(1 for n, _ in calls() if n == "connect_exchange")
    send(LINK)
    check(wait_for("Sign out", seconds=60) is not None, "signs in even if the store was closed meanwhile")
    check(sum(1 for n, _ in calls() if n == "connect_exchange") == before + 1, "traded once")
    shot("07-cold-start")
    home()
    time.sleep(2)
    start()
    time.sleep(3)
    check(find("start here", contains=True) is None and sum(1 for n, _ in calls() if n == "connect_exchange") == before + 1,
          "coming back later does not replay the answer")
    send("primestore://signin?code=a%2523b&state=teststate0123456")
    check(sum(1 for n, _ in calls() if n == "connect_exchange") == before + 1 and find("Sign out") is not None, "odd links are ignored")
    no_crash()


def plain_page():
    start(fresh=True)
    told = wait_for("This browser is old", contains=True, seconds=60)
    check(told is not None, "an old phone is told why the page is plain")
    shot("01-plain")
    check(reach("Aurora Launcher", contains=True, seconds=90) is not None, "and is shown the apps")
    shot("02-plain-apps")
    no_crash()


for part in (update, plain_page) if OLD else (update, sign_in, register, again):
    try:
        calm()
        part()
    except Exception:
        failures.append(f"{part.__name__}: script error")
        note(traceback.format_exc())
        dump(f"error-{part.__name__}")
note(f"API {API}: {len(failures)} failures {failures}")
open(f"{out}/report.txt", "w").write("\n".join(notes) + "\n")
sys.exit(1 if failures else 0)
