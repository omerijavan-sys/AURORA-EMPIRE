"""Installs the release build, walks through every screen and fails on a crash or a missing result."""
import sys
import time
import traceback

from device import *  # noqa: F403

apk, out = sys.argv[1], sys.argv[2]
failures, notes = [], []
SERVICE = f"{PACKAGE}/{PACKAGE}.system.AuroraAccessibilityService"
TEST_PIN = "2580"  # a made-up PIN for the throwaway emulator
widget_y = 600  # found by the widget checks


def note(text):
    notes.append(text)
    print(text, flush=True)


def check(condition, name, required=True):
    note(("PASS " if condition else "FAIL " if required else "WARN ") + name)
    if not condition:
        screenshot(f"{out}/{'fail' if required else 'warn'}-{len(notes)}.png")
        if required:
            failures.append(name)
    return bool(condition)


def shot(name):
    screenshot(f"{out}/{name}.png")


def dismiss_system_dialogs():
    for _ in range(3):
        if find("isn't responding", contains=True) is None:
            return
        node = find("Wait") or find("Close app")
        if node is None:
            return
        tap(*center(node))
        time.sleep(3)


def press(text, contains=False, seconds=15):
    node = wait_for(text, contains, seconds)
    if node is None:
        return False
    tap(*center(node))
    time.sleep(1.5)
    return True


def go_home():
    home()
    time.sleep(2)


def focus():
    return shell("dumpsys window | grep mCurrentFocus")


def section(function):
    """One part of the walk-through. A surprise in one part doesn't stop the rest."""
    try:
        dismiss_system_dialogs()
        go_home()
        function()
    except Exception:
        failures.append(f"{function.__name__}: script error")
        note(traceback.format_exc())
        shot(f"error-{function.__name__}")


def swipe_home(direction):
    y = int(H * 0.60)
    moves = {
        "up": (W // 2, int(H * 0.72), W // 2, int(H * 0.40)),
        "left": (int(W * 0.85), y, int(W * 0.15), y),
        "right": (int(W * 0.15), y, int(W * 0.85), y),
    }
    swipe(*moves[direction])
    time.sleep(2)


def open_drawer():
    swipe_home("up")
    if wait_for("Search apps", contains=True, seconds=10) is not None:
        return True
    # Reported, so a swipe that goes missing is never silent.
    check(False, "swipe up worked the first time", required=False)
    swipe_home("up")
    return wait_for("Search apps", contains=True) is not None


def search_for(text):
    if not open_drawer() or not press("Search apps", contains=True):
        return False
    shell("input text '%s'" % text.replace(" ", "%s"))
    time.sleep(2)
    return True


def open_settings():
    return open_drawer() and press("Settings") and wait_for("Launcher settings") is not None


def scroll_to(text, tries=8, contains=False):
    for _ in range(tries):
        node = find(text, contains)
        if node is not None and center(node)[1] < H * 0.9:
            return node
        swipe(W // 2, int(H * 0.75), W // 2, int(H * 0.40), 500)
        time.sleep(1)
    return None


def home_and_icons():
    shot("01-home")
    check(wait_for("then press and hold an app", contains=True), "empty home screen shows its hint")
    check(find("Choose your city", contains=True), "widget stack shows the weather page")
    check(open_drawer(), "swipe up opens the app list")
    shot("02-apps")
    check(find("Hidden apps"), "app list has its toolbar")
    go_home()
    if not check(search_for("clock"), "the search box takes text"):
        return
    row = wait_for("Clock")
    if not check(row, "search finds an app as you type"):
        return
    shot("03-search")
    hold(*center(row))
    add = wait_for("Add to home")
    if not check(add, "long press shows the menu"):
        return
    shot("04-menu")
    tap(*center(add))
    time.sleep(2)
    go_home()
    icon = wait_for("Clock")
    if not check(icon, "the app is added to the home screen"):
        return
    x, y = center(icon)
    output = drag(x, y, int(W * 0.87), int(H * 0.62))
    if output.strip():
        note("drag: " + output.strip()[:300])
    time.sleep(2)
    moved = find("Clock")
    if not check(moved is not None and center(moved)[0] > W // 2, "drag and drop moves the icon"):
        return
    shot("05-dragged")
    tap(*center(moved))
    time.sleep(6)
    check(PACKAGE not in focus(), "tapping an icon opens the app")
    go_home()
    check(wait_for("Clock"), "Home returns to the launcher with the icon saved")


def search_everything():
    search_for("2+3*4")
    check(wait_for("= 14"), "search answers a sum")
    go_home()
    search_for("wifi")
    check(wait_for("Wi-Fi"), "search finds a phone setting")
    check(find("Search the web", contains=True), "search offers the web")
    shot("06-search-settings")


def hide_and_unhide():
    search_for("calendar")
    row = wait_for("Calendar")
    if not check(row, "found an app to hide", required=False):
        return
    hold(*center(row))
    if not check(press("Hide app"), "the menu can hide an app"):
        return
    if not check(wait_for("Choose a PIN"), "hiding the first app asks for a PIN"):
        return
    press("New PIN")
    shell(f"input text {TEST_PIN}")
    time.sleep(1)
    press("Repeat PIN")
    shell(f"input text {TEST_PIN}")
    time.sleep(1)
    shot("07-pin")
    if not check(press("Save PIN"), "the PIN can be saved"):
        return
    time.sleep(3)
    go_home()
    search_for("calendar")
    time.sleep(1)
    check(find("Calendar") is None, "a hidden app leaves search")
    go_home()
    open_drawer()
    press("Hidden apps")
    if not check(wait_for("Enter your PIN"), "hidden apps ask for the PIN"):
        return
    press("PIN")
    shell("input text 1111")
    time.sleep(1)
    press("Unlock")
    check(wait_for("Wrong PIN"), "a wrong PIN is refused")
    press("PIN")
    shell(f"input text {TEST_PIN}")
    time.sleep(1)
    press("Unlock")
    row = wait_for("Calendar")
    if check(row, "the right PIN shows the hidden app"):
        shot("08-hidden")
        hold(*center(row))
        check(press("Unhide app"), "an app can be unhidden")


def focus_mode():
    open_drawer()
    if not check(press("Focus off"), "Focus Mode has a switch"):
        return
    check(wait_for("Focus on"), "Focus Mode turns on")
    shot("09-focus")
    go_home()
    search_for("clock")
    check(find("Clock") is None, "Focus Mode hides non-work apps", required=False)
    go_home()
    open_drawer()
    check(press("Focus on"), "Focus Mode turns off")


def widgets():
    anchor = wait_for("Choose your city", contains=True)
    if not check(anchor, "widget stack is on the home screen"):
        return
    global widget_y
    _, y = center(anchor)
    widget_y = y

    def next_page():
        swipe(int(W * 0.8), y, int(W * 0.15), y, 300)
        time.sleep(2)

    next_page()
    check(wait_for("Battery", contains=True), "widgets swipe to the battery")
    shot("10-battery")
    next_page()
    check(wait_for("Play") or find("Pause"), "widgets swipe to music")
    next_page()
    check(wait_for("calendar", contains=True), "widgets swipe to the calendar")
    next_page()
    if check(press("Add task"), "widgets swipe to the to-do list"):
        press("What needs doing", contains=True)
        shell("input text Buy%smilk")
        time.sleep(1)
        press("Add task")
        check(wait_for("Buy milk"), "a task is saved")
        shot("11-todo")


def screen_time():
    swipe_home("right")
    check(wait_for("Screen time"), "swipe right opens screen time")
    check(wait_for("on screen today"), "screen time shows today's total")
    shot("12-screen-time")


def search_gesture():
    swipe_home("left")
    check(wait_for("Search apps", contains=True), "swipe left opens search")


def settings_and_themes():
    blank = (W // 2, int(H * 0.66))
    hold(*blank)
    if check(wait_for("Home screen"), "holding the home screen opens its menu"):
        press("Launcher settings")
    if not check(wait_for("Launcher settings"), "settings open"):
        return
    shot("13-settings")
    check(find("Get Primegram X"), "settings show the Primegram card")
    for theme, name in (("Light", "14-light"), ("AMOLED black", "15-amoled")):
        scroll_to("Theme")
        if check(press(theme), f"{theme} theme can be chosen"):
            shot(name + "-settings")
            go_home()
            shot(name + "-home")
            open_drawer()
            shot(name + "-apps")
            go_home()
            open_settings()
    scroll_to("Theme")
    check(press("Aurora gradient"), "back to the Aurora theme")
    if check(scroll_to("Icon shape"), "icon settings exist"):
        press("Icon shape")
        check(press("Squircle"), "the icon shape can be changed")
        shot("16-shape")
    check(scroll_to("Pinch"), "every gesture can be set")
    shot("17-gestures")
    if check(scroll_to("City"), "weather city can be set", required=False):
        press("City")
        press("City name")
        shell("input text Nairobi")
        time.sleep(1)
        press("Save city")
        time.sleep(8)
        go_home()
        # The stack remembers its page, so go back to the first one.
        for _ in range(5):
            if find("To-do") is None and find("Add task") is None:
                node = find("MET Norway", contains=True) or find("Nairobi", contains=True)
                if node is not None:
                    break
            swipe(int(W * 0.15), widget_y, int(W * 0.8), widget_y, 300)
            time.sleep(2)
        time.sleep(6)
        shot("18-weather")
        check(find("MET Norway", contains=True), "weather loads for the chosen city", required=False)
    go_home()
    shot("19-home-squircle")


LOOKS = (
    ("android", "Round icons, a pill dock", True),
    ("apple", "Smooth squircle icons", True),
    ("harmony", "Rounded icons, a frosted", False),
)


def looks():
    """Switches to each look, checks the home screen and the app list, then returns to the Aurora look."""
    for name, detail, has_search_pill in LOOKS:
        go_home()
        if not check(open_settings(), f"{name}: settings open"):
            return
        if not check(scroll_to(detail, tries=6, contains=True) and press(detail, contains=True), f"{name}: the look can be chosen"):
            continue
        go_home()
        time.sleep(2)
        shot(f"30-look-{name}-home")
        pill = find("Search", contains=True) is not None
        check(pill == has_search_pill, f"{name}: the home screen {'has' if has_search_pill else 'has no'} search pill")
        check(find("Focus"), f"{name}: Focus Mode is still one tap away")
        if check(open_drawer(), f"{name}: swipe up opens the app list"):
            shot(f"31-look-{name}-apps")
            check(find("Clock"), f"{name}: the app list shows apps")
            go_home()
            if has_search_pill and press("Search", contains=True, seconds=5):
                check(wait_for("Search apps", contains=True, seconds=8), f"{name}: the search pill opens search")
                shot(f"32-look-{name}-search")
                go_home()
        if check(open_settings(), f"{name}: settings still open"):
            shot(f"33-look-{name}-settings")
    go_home()
    if open_settings() and scroll_to("The original Aurora style", tries=6, contains=True):
        press("The original Aurora style", contains=True)
    go_home()
    shot("34-look-aurora-again")


def lock_and_limits():
    shell(f"settings put secure enabled_accessibility_services {SERVICE}")
    shell("settings put secure accessibility_enabled 1")
    time.sleep(4)
    # Use the app for a moment so that screen time has something to list.
    if find("Clock") is None:
        search_for("clock")
        row = wait_for("Clock")
        if row is not None:
            hold(*center(row))
            press("Add to home")
        go_home()
    icon = wait_for("Clock")
    if not check(icon, "Clock is on the home screen"):
        return
    tap(*center(icon))
    time.sleep(8)
    go_home()
    swipe_home("right")
    row = wait_for("Clock")
    if not check(row, "screen time lists the app just used"):
        return
    tap(*center(row))
    time.sleep(1.5)
    if not check(press("1 minute"), "a daily limit can be set"):
        return
    check(wait_for("Limit: 1 minute a day"), "the limit is shown")
    shot("20-limit")
    go_home()
    icon = wait_for("Clock")
    if not check(icon, "the limited app is on the home screen"):
        return
    # Reading the screen pauses accessibility services, so let ours reconnect and then look away.
    time.sleep(6)
    tap(*center(icon))
    time.sleep(100)
    if not check(PACKAGE in focus(), "an app over its limit is closed", required=False):
        note("focus: " + focus().strip())
    go_home()
    time.sleep(3)
    icon = wait_for("Clock")
    if icon is not None:
        tap(*center(icon))
        check(wait_for("Daily limit reached"), "an app over its limit can't be reopened", required=False)
        shot("21-limit-reached")
        press("OK")
    go_home()
    time.sleep(6)
    x, y = W // 2, int(H * 0.66)
    shell(f"input tap {x} {y} & sleep 0.08; input tap {x} {y}; wait")
    time.sleep(3)
    state = shell("dumpsys power | grep mWakefulness=")
    check("Asleep" in state or "Dozing" in state, "double tap locks the screen", required=False)
    shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")
    time.sleep(3)


def main():
    global W, H
    adb("install", "-r", "-g", apk, check=True)
    for setting in ("window_animation_scale", "transition_animation_scale"):
        shell(f"settings put global {setting} 0")
    shell(f"appops set {PACKAGE} android:get_usage_stats allow")
    shell(f"cmd role add-role-holder android.app.role.HOME {PACKAGE}")
    shell("settings put system screen_off_timeout 1800000")
    shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")
    adb("logcat", "-c")
    shell(f"am force-stop {PACKAGE}")
    start = shell(f"am start -W -n {ACTIVITY}")
    note("cold start: " + " ".join(line.strip() for line in start.splitlines() if "Time" in line))
    time.sleep(8)
    W, H = screen_size()
    for part in (
        home_and_icons, search_everything, hide_and_unhide, focus_mode, widgets,
        screen_time, search_gesture, settings_and_themes, looks, lock_and_limits,
    ):
        section(part)


W, H = 1080, 2340
try:
    main()
except Exception:
    failures.append("script error")
    note(traceback.format_exc())
    screenshot(f"{out}/error.png")

log = adb("logcat", "-d", "-v", "brief")
lines = log.splitlines()
crashes = [i for i, line in enumerate(lines) if "FATAL EXCEPTION" in line]
mine = ["\n".join(lines[i:i + 60]) for i in crashes if PACKAGE in "\n".join(lines[i:i + 8])]
if mine:
    failures.append("the app crashed")
    note("\n\n".join(mine))
if any(f"ANR in {PACKAGE}" in line for line in lines):
    failures.append("the app stopped responding")
wanted = ("AndroidRuntime", "aurora", PACKAGE)
open(f"{out}/logcat.txt", "w").write("\n".join(l for l in lines if any(w in l for w in wanted))[-60000:])
summary = "\n".join(notes) + f"\n\n{len(failures)} failure(s): {failures}\n"
open(f"{out}/report.txt", "w").write(summary)
print(summary)
sys.exit(1 if failures else 0)
