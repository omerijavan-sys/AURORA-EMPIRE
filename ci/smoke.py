"""Installs the release build, uses the home screen the way a person would and fails on a crash."""
import sys
import time
import traceback

from device import *  # noqa: F403

apk, out = sys.argv[1], sys.argv[2]
ACTIVITY = f"{PACKAGE}/{PACKAGE}.MainActivity"
failures, notes = [], []


def note(text):
    notes.append(text)
    print(text, flush=True)


def check(condition, name):
    note(("PASS " if condition else "FAIL ") + name)
    if not condition:
        failures.append(name)
        screenshot(f"{out}/fail-{len(notes)}.png")
        shell("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
        open(f"{out}/fail-{len(notes)}.xml", "w").write(adb("exec-out", "cat", "/sdcard/ui.xml"))
    return bool(condition)


def shot(name):
    time.sleep(1)
    screenshot(f"{out}/{name}.png")


def press(text, contains=False, seconds=15):
    node = wait_for(text, contains, seconds)
    if node is None:
        return False
    tap(*center(node))
    time.sleep(1.5)
    return True


def start():
    result = shell(f"am start -W -n {ACTIVITY}")
    time.sleep(3)
    for line in result.splitlines():
        if line.startswith("TotalTime"):
            note(f"  start: {line}")
    for _ in range(3):
        if find("isn't responding", contains=True) is None:
            return
        press("Wait", seconds=3)


def walk():
    start()
    check(wait_for("Aurora Studio", seconds=60), "the home screen opens")
    for text in ("New project", "Auto Edit", "Templates", "Trending", "My projects", "No projects yet"):
        check(wait_for(text), f"home shows {text}")
    shot("01-home-empty")
    press("Auto Edit")
    check(wait_for("isn't built yet", contains=True, seconds=8), "Auto Edit says it isn't ready")
    time.sleep(5)

    press("New project")
    check(wait_for("Create project"), "New project opens the sheet")
    shot("02-new-project")
    press("16:9")
    press("Name")
    shell("input text Goals")
    time.sleep(1)
    press("Create project")
    check(wait_for("The timeline isn't built yet"), "creating opens the project")
    shot("03-project")
    back()
    time.sleep(2)
    check(wait_for("Goals"), "Back returns to the list with the project")
    check(find("Edited just now"), "the card shows when it was edited")
    check(find("0:00"), "the card shows its length")
    check(find("16:9"), "the card shows its format")

    press("Aura")
    check(wait_for("New Aura project"), "a template opens the sheet for that template")
    press("Create project")
    wait_for("The timeline isn't built yet")
    back()
    time.sleep(2)
    check(wait_for("Project 1"), "an unnamed project gets a number")
    check(find("9:16, Aura"), "the template is shown on the card")
    shot("04-home-projects")

    press("Options for Goals")
    check(wait_for("Duplicate"), "the options button opens the menu")
    shot("05-options")
    press("Duplicate")
    check(wait_for("Goals copy"), "a project can be duplicated")

    node = wait_for("Project 1")
    if node:
        hold(*center(node))
        time.sleep(2)
    check(press("Rename"), "long-press opens the menu")
    field = wait_for("Name")
    if field:
        tap(*center(field))
        time.sleep(1)
        shell("input keyevent KEYCODE_MOVE_END")
        for _ in range(12):
            shell("input keyevent KEYCODE_DEL")
        shell("input text Derby")
        time.sleep(1)
    press("Rename")
    check(wait_for("Derby"), "a project can be renamed")

    press("Options for Goals copy")
    press("Delete")
    check(wait_for("Delete this project?"), "deleting asks first")
    shot("06-delete")
    press("Cancel")
    check(wait_for("Goals copy"), "Cancel keeps the project")
    press("Options for Goals copy")
    press("Delete")
    wait_for("Delete this project?")
    press("Delete")
    time.sleep(2)
    check(find("Goals copy") is None, "confirming deletes it")

    shell(f"am force-stop {PACKAGE}")
    time.sleep(1)
    start()
    check(wait_for("Derby") and wait_for("Goals"), "projects are still there after a restart")
    shot("07-after-restart")

    width, height = screen_size()
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    check(wait_for("New project"), "the home screen works sideways")
    shot("08-landscape")
    shell("settings put system user_rotation 0")


try:
    check("Success" in adb("install", apk), "the app installs")
    adb("logcat", "-c")
    walk()
    # A second cold start, after Android has had a chance to settle.
    shell(f"am force-stop {PACKAGE}")
    time.sleep(2)
    start()
except Exception:
    failures.append("script error")
    note(traceback.format_exc())
    screenshot(f"{out}/error.png")
finally:
    log = adb("logcat", "-d")
    open(f"{out}/logcat.txt", "w").write(log)
    crashes = [block for block in log.split("FATAL EXCEPTION")[1:] if PACKAGE in block[:800]]
    check(not crashes, "no crashes")
    open(f"{out}/report.txt", "w").write("\n".join(notes) + f"\n\n{len(failures)} failed\n" + "\n".join(failures) + "\n")
sys.exit(bool(failures))
