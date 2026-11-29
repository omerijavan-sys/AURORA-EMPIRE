"""Installs the app, walks through it and fails on a crash or a missing screen."""
import sys
import time
import traceback

from device import *  # noqa: F403

apk, out = sys.argv[1], sys.argv[2]
failures, notes = [], []


def check(condition, name):
    notes.append(("PASS " if condition else "FAIL ") + name)
    print(notes[-1], flush=True)
    if not condition:
        failures.append(name)
        screenshot(f"{out}/fail-{len(failures)}.png")


def dismiss_system_dialogs():
    for label in ("Wait", "Close app"):
        node = find(label)
        if node is not None and find("isn't responding", contains=True) is not None:
            tap(*center(node))
            time.sleep(2)


def main():
    adb("install", "-r", "-g", apk, check=True)
    shell("settings put global window_animation_scale 0")
    shell(f"appops set {PACKAGE} android:get_usage_stats allow")
    shell(f"cmd role add-role-holder android.app.role.HOME {PACKAGE}")
    shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")
    adb("logcat", "-c")
    shell(f"am force-stop {PACKAGE}")
    start = shell(f"am start -W -n {ACTIVITY}")
    notes.append("cold start: " + " ".join(l.strip() for l in start.splitlines() if "Time" in l))
    time.sleep(8)
    dismiss_system_dialogs()
    w, h = screen_size()
    screenshot(f"{out}/01-home.png")
    check(wait_for("Swipe up", contains=True) is not None, "empty home screen shows its hint")

    swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.25))
    check(wait_for("All apps") is not None, "swipe up opens the app list")
    screenshot(f"{out}/02-apps.png")

    row = wait_for("Settings") or wait_for("Clock")
    check(row is not None, "installed apps are listed")
    if row is not None:
        name = row.get("text")
        hold(*center(row))
        add = wait_for("Add to home")
        check(add is not None, "long press shows the menu")
        if add is not None:
            screenshot(f"{out}/03-menu.png")
            tap(*center(add))
            time.sleep(3)
            icon = wait_for(name)
            check(icon is not None, "the app is added to the home screen")
            screenshot(f"{out}/04-added.png")
            if icon is not None:
                x, y = center(icon)
                swipe(x, y, int(w * 0.87), int(h * 0.55), 2000)
                time.sleep(2)
                moved = find(name)
                check(moved is not None and center(moved)[0] > w // 2, "drag and drop moves the icon")
                screenshot(f"{out}/05-dragged.png")
                if moved is not None:
                    tap(*center(moved))
                    time.sleep(5)
                    check(PACKAGE not in shell("dumpsys window | grep mCurrentFocus"), "tapping an icon opens the app")
                    home()
                    time.sleep(3)
                    check(find(name) is not None, "Home returns to the launcher with the icon saved")


try:
    main()
except Exception:
    failures.append("script error")
    notes.append(traceback.format_exc())
    screenshot(f"{out}/error.png")

log = adb("logcat", "-d", "-v", "brief")
crashes = [i for i, line in enumerate(log.splitlines()) if "FATAL EXCEPTION" in line]
lines = log.splitlines()
mine = ["\n".join(lines[i:i + 60]) for i in crashes if PACKAGE in "\n".join(lines[i:i + 8])]
if mine:
    failures.append("the app crashed")
    notes.append("\n\n".join(mine))
open(f"{out}/logcat.txt", "w").write("\n".join(l for l in lines if "AndroidRuntime" in l or "aurora" in l.lower() or PACKAGE in l)[-60000:])
open(f"{out}/report.txt", "w").write("\n".join(notes) + f"\n\n{len(failures)} failure(s): {failures}\n")
print(open(f"{out}/report.txt").read())
sys.exit(1 if failures else 0)
