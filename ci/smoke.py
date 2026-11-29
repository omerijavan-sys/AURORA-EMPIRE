"""
Updates a phone from Step 1 to the new build, then edits a video the way a person would:
picks files, plays, scrolls, splits, trims, changes speed, undoes, restarts the app.
"""
import re
import sys
import time
import traceback

from device import *  # noqa: F403

apk, old_apk, out = sys.argv[1], sys.argv[2], sys.argv[3]
FILES = ("alpha.mp4", "bravo.mp4", "charlie.mp4")
failures, notes = [], []


def note(text):
    notes.append(text)
    print(text, flush=True)


def dump(name):
    shell("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
    open(f"{out}/{name}.xml", "w").write(adb("exec-out", "cat", "/sdcard/ui.xml"))


def check(condition, name):
    note(("PASS " if condition else "FAIL ") + name)
    if not condition:
        failures.append(name)
        screenshot(f"{out}/fail-{len(notes)}.png")
        dump(f"fail-{len(notes)}")
    return bool(condition)


def shot(name):
    time.sleep(1)
    screenshot(f"{out}/{name}.png")


def press(text, contains=False, seconds=15):
    node = wait_for(text, contains, seconds)
    if node is None:
        note(f"  (nothing to press called {text!r})")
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


def restart():
    shell(f"am force-stop {PACKAGE}")
    time.sleep(1.5)
    start()


def until(condition, seconds=20):
    end = time.time() + seconds
    while True:
        value = condition()
        if value or time.time() > end:
            return value
        time.sleep(1)


def clock():
    """(position, length) in seconds, as the editor shows them."""
    for node in nodes():
        match = re.fullmatch(r"(\d+):(\d\d)\.(\d) / (\d+):(\d\d)\.(\d)", node.get("text", ""))
        if match:
            m1, s1, t1, m2, s2, t2 = map(int, match.groups())
            return m1 * 60 + s1 + t1 / 10, m2 * 60 + s2 + t2 / 10
    return None


def position():
    now = clock()
    return now[0] if now else -1


def length():
    now = clock()
    return now[1] if now else -1


def clip_nodes():
    return [dict(n.attrib) for n in nodes() if n.get("content-desc", "").startswith("Clip ")]


def clip_count():
    for node in clip_nodes():
        match = re.match(r"Clip \d+ of (\d+)", node["content-desc"])
        if match:
            return int(match.group(1))
    return 0


def expect_clips(number, name):
    got = until(lambda: clip_count() == number, 10)
    if not got:
        note(f"  clips: {[n['content-desc'] for n in clip_nodes()]}")
    return check(got, name)


def first_length():
    """How long the first clip is, read from its description."""
    for node in clip_nodes():
        match = re.match(r"Clip 1 of \d+, (\d+):(\d\d\.\d) long", node["content-desc"])
        if match:
            return int(match.group(1)) * 60 + float(match.group(2))
    return 0


def expect_length(low, high, name):
    got = until(lambda: low <= length() <= high, 10)
    note(f"  length is {length()}, wanted {low:.1f} to {high:.1f}")
    return check(got, name)


class Timeline:
    """Where things are on screen, worked out once the clips are showing."""

    def __init__(self):
        self.width, _ = screen_size()
        self.x = self.width // 2
        node = clip_nodes()[0]
        self.y = center(node)[1]
        density = int(re.findall(r"\d+", shell("wm density"))[-1]) / 160
        self.second = 56 * density  # pixels in one second at the starting zoom
        # Scrolling is done on the ruler, so a swipe can never catch a trim handle.
        self.ruler = self.y - int(45 * density)

    def scroll(self, seconds):
        """Moves the playhead later by about this much (earlier if negative)."""
        # A little short, because the timeline glides on after the finger lifts.
        distance = int(self.second * seconds / 1.07)
        swipe(self.x + distance // 2, self.ruler, self.x - distance // 2, self.ruler, 2000)
        time.sleep(1.5)

    def rewind(self):
        for _ in range(12):
            if position() == 0:
                return True
            swipe(self.width // 8, self.ruler, self.width * 7 // 8, self.ruler, 250)
            time.sleep(1.5)
        return False

    def go_to(self, seconds):
        self.rewind()
        self.scroll(seconds)


def tool(label):
    """Presses a button in the tool row, sliding the row along if it is off screen."""
    width, _ = screen_size()
    for attempt in range(4):
        node = find(label)
        if node is not None:
            x1, _, x2, _ = map(int, re.findall(r"\d+", node["bounds"]))
            if x2 - x1 > 60:
                tap(*center(node))
                time.sleep(1.5)
                return True
        anchor = find("Split") or find("Delete") or find("Duplicate")
        if anchor is None:
            break
        y = center(anchor)[1]
        # Well inside the screen: a swipe from the edge is Android's Back gesture.
        near, far = width // 5, width * 4 // 5
        if attempt < 2:
            swipe(far, y, near, y, 300)
        else:
            swipe(near, y, far, y, 300)
        time.sleep(1.2)
    note(f"  (no tool called {label!r})")
    return False


def new_project(name):
    press("New project")
    wait_for("Create project")
    press("Name")
    shell(f"input text {name}")
    time.sleep(1)
    press("Create project")


def pick_videos():
    """Chooses the three test videos in whichever picker this version of Android shows."""
    time.sleep(5)
    shot("picker")
    dump("picker")
    packages = {n.get("package") for n in nodes()}
    note(f"  picker: {sorted(packages)}")
    if any("documentsui" in p for p in packages):
        if wait_for("alpha.mp4", seconds=8) is None:
            press("Show roots", seconds=5)
            press("Videos", seconds=5)
            press("Movies", seconds=5)
            shot("picker-browsed")
            dump("picker-browsed")
        if wait_for("alpha.mp4", seconds=5) is None:
            # Some pickers only offer the folders once the phone's storage is switched on.
            if find("Open from"):
                back()
                time.sleep(1.5)
            press("More options", seconds=5)
            press("Show internal storage", seconds=5)
            press("Show roots", seconds=5)
            press("Android SDK", contains=True, seconds=5)
            press("Movies", seconds=5)
            shot("picker-storage")
            dump("picker-storage")
        first = wait_for("alpha.mp4", seconds=10)
        if first is None:
            return False
        hold(*center(first))
        time.sleep(1.5)
        press("bravo.mp4")
        press("charlie.mp4")
        shot("picker-chosen")
        dump("picker-chosen")
        for label in ("Select", "SELECT", "Open", "OPEN"):
            node = find(label)
            if node is not None:
                tap(*center(node))
                return True
        return False

    def thumbnails():
        return [
            dict(n.attrib)
            for n in nodes()
            if n.get("content-desc", "").startswith(("Video taken", "Video,"))
        ]

    if not until(lambda: len(thumbnails()) >= 3, 20):
        return False
    for node in thumbnails()[:3]:
        tap(*center(node))
        time.sleep(1.2)
    shot("picker-chosen")
    dump("picker-chosen")
    for node in nodes():
        for value in (node.get("text", ""), node.get("content-desc", "")):
            if re.fullmatch(r"(Add|Done|ADD|DONE)( ?\(\d+\))?", value):
                tap(*center(dict(node.attrib)))
                return True
    return False


def upgrade():
    check("Success" in adb("install", old_apk), "the Step 1 app installs")
    start()
    check(wait_for("No projects yet", seconds=60), "Step 1 starts empty")
    new_project("Old")
    check(wait_for("The timeline isn't built yet"), "Step 1 saves a project")
    back()
    time.sleep(2)
    shell(f"am force-stop {PACKAGE}")
    check("Success" in adb("install", "-r", apk), "the new version installs over it")
    start()
    check(wait_for("Old", seconds=60), "the Step 1 project survives the update")
    shot("01-home-after-update")
    press("Old")
    check(wait_for("Choose videos"), "the old project opens in the new editor")
    back()
    time.sleep(2)


def edit():
    new_project("Reel")
    check(wait_for("Choose videos"), "a new project asks for videos")
    shot("02-editor-empty")
    press("Choose videos")
    if not check(pick_videos(), "three videos can be chosen"):
        return False
    time.sleep(4)
    if not expect_clips_on_screen():
        return False
    expect_length(14.7, 15.4, "the timeline holds all fifteen seconds")
    check(position() == 0, "the playhead starts at the beginning")
    shot("03-editor-clips")
    timeline = Timeline()

    play = find("Play")
    tap(*center(play))
    time.sleep(2.5)
    screenshot(f"{out}/04-playing.png")
    time.sleep(1)
    # The same button pauses. The screen is too busy to be read while a video plays.
    tap(*center(play))
    time.sleep(1.5)
    played = position()
    check(1.5 <= played <= 9, f"play moves through the video and pause stops it (at {played})")
    still = position()
    check(still == played, "nothing moves after pause")

    check(timeline.rewind(), "swiping goes back to the start")
    timeline.scroll(2)
    where = position()
    check(1.0 <= where <= 3.6, f"swiping the timeline moves the playhead (at {where})")
    shot("05-scrolled")

    tool("Split")
    expect_clips(4, "Split cuts the clip at the playhead")
    expect_length(14.7, 15.4, "splitting keeps the length")
    check(find("Trim start handle"), "the new piece is selected")
    shot("06-split")
    press("Undo")
    expect_clips(3, "Undo joins it again")
    press("Redo")
    expect_clips(4, "Redo splits it again")
    press("Undo")
    expect_clips(3, "Undo once more")

    timeline.go_to(1.5)
    hold(timeline.x + int(timeline.second * 0.9), timeline.y)
    time.sleep(1.5)
    expect_clips(4, "pressing and holding a clip splits it there")
    press("Undo")
    expect_clips(3, "that can be undone too")

    timeline.rewind()
    whole, first = length(), first_length()
    note(f"  the first clip lasts {first}")
    # Halfway through the first clip, both of its edges are on screen.
    timeline.go_to(first / 2)
    tap(timeline.x - 40, timeline.y)
    time.sleep(1.5)
    handle = wait_for("Trim end handle")
    if check(handle, "tapping a clip selects it and shows its handles"):
        shot("07-selected")
        x, y = center(handle)
        swipe(x, y, x - int(timeline.second), y, 900)
        time.sleep(2)
        expect_length(whole - 1.4, whole - 0.6, "dragging the right handle trims the end")
        shot("08-trimmed-end")
        press("Undo")
        expect_length(whole - 0.05, whole + 0.05, "undo restores the end")
    timeline.go_to(first / 2)
    handle = wait_for("Trim start handle")
    if check(handle, "the left handle is within reach"):
        x, y = center(handle)
        swipe(x, y, x + int(timeline.second), y, 900)
        time.sleep(2)
        expect_length(whole - 1.4, whole - 0.6, "dragging the left handle trims the start")
        check(position() <= 0.1, "the playhead rests on the new start")
        shot("09-trimmed-start")
        press("Undo")
        expect_length(whole - 0.05, whole + 0.05, "undo restores the start")

    timeline.go_to(2)
    here = position()
    tool("End here")
    cut = whole - (first - here)
    expect_length(cut - 0.3, cut + 0.3, "End here cuts off the rest of the clip")
    press("Undo")
    expect_length(whole - 0.05, whole + 0.05, "undo brings the rest back")
    timeline.go_to(2)
    here = position()
    tool("Start here")
    expect_length(whole - here - 0.3, whole - here + 0.3, "Start here cuts off what came before")
    press("Undo")
    expect_length(whole - 0.05, whole + 0.05, "undo brings the beginning back")

    timeline.rewind()
    if not find("Trim start handle"):
        tap(timeline.x + 60, timeline.y)
        time.sleep(1.5)
    tool("Speed")
    check(wait_for("Speed 1x", contains=True), "Speed opens the speed panel")
    press("2x")
    check(wait_for("Speed 2x", contains=True), "2x is applied")
    expect_length(whole - first / 2 - 0.2, whole - first / 2 + 0.2, "a clip at 2x takes half the time")
    shot("10-speed")
    slider = find("Speed slider")
    if check(slider, "there is a speed slider"):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", slider["bounds"]))
        tap(x1 + (x2 - x1) // 4, (y1 + y2) // 2)
        time.sleep(1.5)
        slow = wait_for("Speed 0.", contains=True)
        check(slow, "the slider slows the clip down")
        check(until(lambda: length() > whole + 2, 8), "slow motion makes the timeline longer")
        note(f"  slider gave {slow and slow['text']}")
    press("1.5x")
    press("Done")
    check(wait_for("Split"), "Done returns to the tools")
    sped = length()
    play = find("Play")
    timeline.rewind()
    tap(*center(play))
    time.sleep(6.5)
    tap(*center(play))
    time.sleep(1.5)
    check(position() > first / 1.5 + 0.3, f"a sped-up clip plays on into the next one (at {position()})")

    timeline.rewind()
    if not find("Trim start handle"):
        tap(timeline.x + 60, timeline.y)
        time.sleep(1.5)
    tool("Duplicate")
    expect_clips(4, "a clip can be duplicated")
    check(length() > sped + 1, "the copy adds to the length")
    tool("Later")
    # Android reports a chosen item that is not a tab as "checked" rather than "selected".
    check(until(lambda: any(n["content-desc"].startswith("Clip 3 of 4") and "speed" in n["content-desc"]
                            and "true" in (n.get("checked"), n.get("selected"))
                            for n in clip_nodes()), 8), "Later moves the clip along")
    shot("11-duplicated")
    tool("Delete")
    expect_clips(3, "a clip can be deleted")
    expect_length(sped - 0.2, sped + 0.2, "back to the length before the copy")

    for lane in ("Text", "Music", "Effects", "Stickers"):
        check(find(lane), f"the {lane} track is shown")

    check(wait_for("Saved"), "the editor says the changes are saved")
    return True


def expect_clips_on_screen():
    return check(until(lambda: clip_count() == 3, 25), "the three videos appear on the timeline")


def keep():
    timeline = Timeline()
    saved_length = length()
    timeline.go_to(2)
    saved_position = position()

    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(5)
    check(clip_count() == 3 and abs(position() - saved_position) < 0.2, "turning the phone keeps the place")
    shot("12-landscape")
    shell("settings put system user_rotation 0")
    time.sleep(5)

    home()
    time.sleep(3)
    start()
    check(clip_count() == 3, "the project is there after leaving the app")

    restart()
    check(wait_for("Reel"), "the project is listed after a restart")
    check(find(f"0:{int(saved_length):02d}") or find(f"0:{round(saved_length):02d}"), "its card shows the length")
    shot("13-home-with-picture")
    press("Reel")
    check(until(lambda: clip_count() == 3, 15), "the clips are still there")
    expect_length(saved_length - 0.05, saved_length + 0.05, "with the same length")
    check(not any("missing" in n["content-desc"] for n in clip_nodes()), "the app may still read the videos")
    shot("14-reopened")

    # Killed straight after a change, without leaving the editor first.
    Timeline().go_to(2)
    tool("Split")
    time.sleep(2)
    restart()
    press("Reel")
    check(until(lambda: clip_count() == 4, 15), "a change made just before the app was killed is kept")
    back()
    time.sleep(2)

    press("Options for Reel")
    press("Duplicate")
    check(wait_for("Reel copy"), "the project can be duplicated")
    press("Reel copy")
    check(until(lambda: clip_count() == 4, 15), "the copy has the same clips")
    back()
    time.sleep(2)
    press("Options for Reel")
    press("Delete")
    wait_for("Delete this project?")
    press("Delete")
    time.sleep(2)
    press("Reel copy")
    check(until(lambda: clip_count() == 4, 15)
          and not any("missing" in n["content-desc"] for n in clip_nodes()),
          "deleting the original leaves the copy working")
    back()
    time.sleep(2)

    for name in FILES:
        shell(f"rm /sdcard/Movies/{name}")
    time.sleep(3)
    restart()
    press("Reel copy")
    check(until(lambda: any("video missing" in n["content-desc"] for n in clip_nodes()), 15),
          "a deleted video is marked as missing")
    check(wait_for("no longer on your phone", contains=True), "and the preview explains it")
    play = find("Play")
    if play:
        tap(*center(play))
        time.sleep(3)
        tap(*center(play))
        time.sleep(1.5)
    check(find("Play"), "the editor stays usable")
    shot("15-missing")


try:
    adb("logcat", "-c")
    upgrade()
    if edit():
        keep()
except Exception:
    failures.append("script error")
    note(traceback.format_exc())
    screenshot(f"{out}/error.png")
    dump("error")
finally:
    log = adb("logcat", "-d")
    open(f"{out}/logcat.txt", "w").write(log)
    crashes = [block for block in log.split("FATAL EXCEPTION")[1:] if PACKAGE in block[:800]]
    check(not crashes, "no crashes")
    check(f"ANR in {PACKAGE}" not in log, "never stopped responding")
    open(f"{out}/report.txt", "w").write("\n".join(notes) + f"\n\n{len(failures)} failed\n" + "\n".join(failures) + "\n")
sys.exit(bool(failures))
