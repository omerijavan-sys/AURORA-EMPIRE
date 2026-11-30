"""
Updates a phone from Step 2 to the new build, then edits videos the way a person would: picks files,
plays, scrolls, splits, trims, changes speed, adds text, captions and a song, cuts to the beat,
undoes, restarts the app, looks through Primegram's music, and makes and uses a template.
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
        anchor = (find("Split") or find("Delete") or find("Duplicate")
                  or find("Add") or find("Start here") or find("Volume") or find("Edit"))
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


def to_home():
    for _ in range(5):
        if find("New project"):
            return True
        back()
        time.sleep(2)
    return check(False, "Back leads to the project list")


def upgrade():
    check("Success" in adb("install", old_apk), "the Step 2 app installs")
    start()
    check(wait_for("No projects yet", seconds=60), "Step 2 starts empty")
    new_project("Old")
    check(wait_for("Choose videos"), "Step 2 makes a project")
    press("Choose videos")
    check(pick_videos(), "Step 2 takes three videos")
    time.sleep(4)
    check(until(lambda: clip_count() == 3, 25), "they are on the Step 2 timeline")
    time.sleep(3)
    to_home()
    shell(f"am force-stop {PACKAGE}")
    check("Success" in adb("install", "-r", apk), "the new version installs over it")
    start()
    check(wait_for("Old", seconds=60), "the Step 2 project survives the update")
    shot("01-home-after-update")
    press("Old")
    check(until(lambda: clip_count() == 3, 20), "so do its clips")
    expect_length(14.7, 15.4, "with the same length")
    check(not any("missing" in n["content-desc"] for n in clip_nodes()), "and the videos can still be read")
    to_home()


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
        check(find(f"{lane} track, empty"), f"the {lane} track is shown")

    check(wait_for("Saved"), "the editor says the changes are saved")
    return True


def expect_clips_on_screen():
    return check(until(lambda: clip_count() == 3, 25), "the three videos appear on the timeline")


def bounds(node):
    return tuple(map(int, re.findall(r"\d+", node["bounds"])))


def spans(name):
    """When each text or song of this name starts and ends, read from the timeline."""
    found = []
    for node in nodes():
        match = re.match(re.escape(name) + r", from (\d+):(\d\d\.\d) to (\d+):(\d\d\.\d)",
                         node.get("content-desc", ""))
        if match:
            m1, s1, m2, s2 = match.groups()
            found.append((int(m1) * 60 + float(s1), int(m2) * 60 + float(s2)))
    return found


def expect_span(name, begins, ends, label, slack=0.25):
    def right():
        return any(abs(a - begins) <= slack and abs(b - ends) <= slack for a, b in spans(name))
    got = until(right, 10)
    if not got:
        note(f"  {name}: {spans(name)}, wanted about {begins} to {ends}")
    return check(got, label)


def keyboard_up():
    return "mInputShown=true" in shell("dumpsys input_method")


def type_text(text):
    time.sleep(2)
    spaced = text.replace(" ", "%s")
    shell(f"input text '{spaced}'")
    time.sleep(2)
    # Back closes the keyboard first. Without a keyboard it would close the panel.
    if keyboard_up():
        back()
        time.sleep(1.5)


def in_panel(label, contains=False):
    """Finds something in an open panel, sliding the panel along if it is lower down."""
    width, height = screen_size()
    for _ in range(4):
        node = find(label, contains)
        # A box reaching the bottom of the screen is partly scrolled under the
        # navigation bar, where a tap does not reach it.
        if node is not None and bounds(node)[3] <= height * 0.96:
            return node
        swipe(width // 2, int(height * 0.9), width // 2, int(height * 0.76), 500)
        time.sleep(1)
    note(f"  (nothing in the panel called {label!r})")
    return None


def choose_file(name, folder):
    """Chooses one file in Android's file picker, from the recent files or from its folder."""
    stem = name.rsplit(".", 1)[0]

    def offered():
        for node in nodes():
            if "documentsui" in node.get("package", "") and node.get("text", "") in (name, stem):
                return dict(node.attrib)
        return None

    time.sleep(4)
    node = until(offered, 6)
    shot(f"file-{stem}")
    dump(f"file-{stem}")
    if not node:
        press("More options", seconds=5)
        if not press("Show internal storage", seconds=4):
            back()
            time.sleep(1)
        press("Show roots", seconds=5)
        # The phone's own storage is named after the model: "Android SDK built for
        # x86_64" on Android 10, "sdk_gphone64_x86_64" on Android 15.
        wait_for("Downloads", seconds=5)
        storage = "sdk_gphone" if find("sdk_gphone", contains=True) else "Android SDK"
        press(storage, contains=True, seconds=5)
        for _ in range(3):
            if find(folder):
                break
            width, height = screen_size()
            swipe(width // 2, height * 3 // 4, width // 2, height // 2, 500)
            time.sleep(1)
        press(folder, seconds=5)
        shot(f"file-{stem}-folder")
        dump(f"file-{stem}-folder")
        node = until(offered, 10)
    if not node:
        # Leave the picker, so that the steps after this one start in the app.
        for _ in range(4):
            if not any("documentsui" in n.get("package", "") for n in nodes()):
                break
            back()
            time.sleep(1.5)
        return False
    tap(*center(node))
    time.sleep(3)
    return True


def song_playing():
    """True when Android reports that this app is playing something marked as music."""
    pid = shell(f"pidof {PACKAGE}").strip()
    lines = [
        line.strip() for line in shell("dumpsys audio").splitlines()
        if re.search(rf"/{pid}\b", line) and "state:started" in line
    ]
    for line in lines:
        note(f"  audio: {line[:200]}")
    return any("CONTENT_TYPE_MUSIC" in line for line in lines)


def deselect(timeline):
    tap(timeline.x, timeline.ruler)
    time.sleep(1.2)


def pick(name):
    """Selects a text or the song by tapping it on the timeline."""
    node = wait_for(name, contains=True, seconds=10)
    if node is None:
        return False
    tap(*center(node))
    time.sleep(1.5)
    return True


def free_songs():
    tool("Music")
    press("Free songs")
    check(wait_for("Search free songs"), "free songs open")
    # This asks the real Wikimedia Commons.
    answer = until(lambda: find("Use") or find("No free songs", contains=True) or find("aren't available", contains=True)
                   or find("Couldn't reach", contains=True) or find("Restart the phone", contains=True), 60)
    check(answer, "and it says what there is")
    if answer:
        note(f"  Commons says: {answer.get('text')!r}")
    shot("23-free-songs")
    if find("Use") is None:
        press("Back to the editor")
        return
    for line in [n.get("text", "") for n in nodes() if n.get("text")][:24]:
        note(f"    {line}")
    press("Use")
    if check(until(lambda: blocks("Music "), 90), "a free song goes on the music track"):
        note(f"  {blocks('Music ')[0]}")
        note(f"  credit: {blocks('Title Music')}")
        shot("23-free-song-used")
        press("Undo")
        check(until(lambda: not blocks("Music ") and not blocks("Title Music"), 8),
              "Undo takes the song and its credit away together")
    else:
        press("Back to the editor", seconds=3)


def blocks(prefix):
    """The descriptions of the things on the timeline whose description starts like this."""
    found = (n.get("content-desc", "") for n in nodes())
    return [d for d in found if d.startswith(prefix) and ", from " in d]


def song_maker():
    tool("Music")
    press("Make a song")
    check(wait_for("Aurora makes a new instrumental", contains=True), "the song maker opens")
    shot("23-song-maker")
    press("Listen")
    check(until(song_playing, 90), "a song Aurora made can be heard")
    press("Stop")
    press("Use this song")
    if check(until(lambda: any("idea" in d for d in blocks("Music ")), 90), "it goes on the music track"):
        note(f"  {blocks('Music ')[0]}")
        shot("24-made-song")
        press("Undo")


def ai_edit():
    tool("AI edit")
    check(wait_for("Continue with Primegram"), "AI edit asks to sign in with Primegram first")
    shot("24-ai-edit")
    press("Done")


def words():
    new_project("Beat")
    press("Choose videos")
    if not check(pick_videos(), "videos for the second project are chosen"):
        return
    time.sleep(4)
    if not expect_clips_on_screen():
        return
    timeline = Timeline()

    # A title
    tool("Text")
    check(wait_for("Words"), "Text opens a box to type in")
    type_text("Hello")
    check(wait_for("showing Hello", contains=True), "the words appear on the video as they are typed")
    press("Neon")
    press("Yellow text")
    shot("20-text-panel")
    press("Done")
    expect_span("Title Hello", 0, 3, "the text is on its track for three seconds")
    press("Undo")
    check(until(lambda: not spans("Title Hello"), 8), "Undo takes the text away")
    press("Redo")
    expect_span("Title Hello", 0, 3, "Redo brings it back")

    pick("Title Hello")
    block = find("Title Hello", contains=True)
    if check(block, "the text can be selected on the timeline"):
        x1, y1, _, y2 = bounds(block)
        x, y = x1 + int(timeline.second * 0.6), (y1 + y2) // 2
        swipe(x, y, x + int(timeline.second * 2), y, 900)
        time.sleep(2)
        expect_span("Title Hello", 2, 5, "dragging moves the text later")
        press("Undo")
        expect_span("Title Hello", 0, 3, "and Undo moves it back")
    timeline.go_to(1.5)
    handle = wait_for("Trim end handle")
    if check(handle, "the selected text has handles"):
        x, y = center(handle)
        swipe(x, y, x - int(timeline.second), y, 900)
        time.sleep(2)
        expect_span("Title Hello", 0, 2, "dragging its handle shortens it")
        press("Undo")
        expect_span("Title Hello", 0, 3, "Undo lengthens it again")

    # Fingers on the video itself
    frame = wait_for("showing Hello", contains=True)
    if check(frame, "the text shows at the playhead"):
        x1, y1, x2, y2 = bounds(frame)
        x = (x1 + x2) // 2
        high, low = y1 + int((y2 - y1) * 0.4), y1 + int((y2 - y1) * 0.7)
        swipe(x, high, x, low, 900)
        time.sleep(2)
        shot("21-text-moved")
        deselect(timeline)
        check(find("Add"), "tapping the ruler lets the text go")
        tap(x, low)
        time.sleep(1.5)
        check(find("Edit"), "the text was dragged to where it is tapped")
        tap(x, low)
        check(wait_for("Words"), "tapping it again opens it for changes")
        press("Done")

    # Captions from a script
    deselect(timeline)
    tool("Captions")
    check(wait_for("Make captions"), "Captions opens its panel")
    press("Script")
    type_text("Hello and welcome to Aurora Studio. This is a test of the captions. "
              "They are cut into short lines.")
    shot("22-captions-panel")
    press("Make captions")
    check(wait_for("Caption Hello and welcome", contains=True, seconds=60), "the script becomes captions")
    check(wait_for("welcome to Aurora", contains=True), "they show on the video")
    shot("23-captions")
    tool("Captions")
    check(wait_for("Delete all 3 captions"), "there are three of them")

    # Captions from a subtitle file
    press("Use an .srt file")
    check(choose_file("words.srt", "Download"), "a subtitle file can be chosen")
    expect_span("Caption From the file", 0.5, 2.5, "its captions come in at their own times", slack=0.05)
    check(not spans("Caption Hello and welcome to Aurora Studio."), "they replace the earlier ones")

    # A song
    tool("Music")
    check(wait_for("From this phone") and find("From Primegram") and find("Free songs") and find("Make a song"),
          "Music asks where the song comes from")
    shot("23-music-sources")
    press("From Primegram")
    check(wait_for("Primegram music") and find("Search songs or people"), "Primegram's songs open")
    # This asks the real Primegram, so what is listed depends on what people have shared there.
    answer = until(lambda: find("Use") or find("No songs", contains=True) or find("isn't available", contains=True)
                   or find("Couldn't reach", contains=True) or find("Restart the phone", contains=True), 40)
    check(answer, "and it says what there is")
    if answer:
        note(f"  Primegram says: {answer.get('text')!r}")
    # This run updated Studio from a version without the internet permission, which Android 10 only
    # grants for real after a restart.
    if shell("getprop ro.build.version.sdk").strip() == "29":
        check(find("Restart the phone", contains=True), "after updating on Android 10 it says to restart the phone")
    shot("23-primegram-music")
    press("Back to the editor")
    check(until(lambda: clip_count() == 3, 10), "Back returns to the editor")
    free_songs()
    song_maker()
    ai_edit()
    tool("Music")
    press("From this phone")
    check(choose_file("beat120.m4a", "Music"), "a song can be chosen")
    expect_span("Music beat120", 0, 20, "the song is on the music track")
    shot("24-song")
    tool("Beats")
    found = wait_for("beats a minute", contains=True, seconds=90)
    if check(found, "the beat of the song is found"):
        note(f"  {found['text']}")
        check(int(found["text"].split()[0]) in (119, 120, 121), "at the right speed")
        shot("25-beats")
        press("Every 4")
        expect_length(5.7, 6.4, "Every 4 makes each clip four beats long")
        shot("26-cut-to-beat")
        press("Undo")
        expect_length(14.7, 15.4, "Undo brings the old cuts back")
    press("Done")

    # Sound
    tool("Volume")
    slider = wait_for("Song volume slider")
    if check(slider, "there is a volume slider for the song"):
        x1, y1, x2, y2 = bounds(slider)
        tap((x1 + x2) // 2, (y1 + y2) // 2)
        check(until(lambda: any(re.fullmatch(r"Song [45]\d%", n.get("text", "")) for n in nodes()), 8),
              "the song gets quieter")
    slider = find("Video volume slider")
    if check(slider, "and one for the videos"):
        x1, y1, x2, y2 = bounds(slider)
        # The reported box is wider than the part that takes touches, so a tap at its
        # very edge misses. Dragging from the middle well past the end reaches zero;
        # stopping at the edge can leave it at 1%.
        swipe((x1 + x2) // 2, (y1 + y2) // 2, x1 // 2, (y1 + y2) // 2, 800)
        check(wait_for("Videos 0%", seconds=8), "the videos can be silenced")
    chip = in_panel("2 s")
    if check(chip, "the song can fade"):
        tap(*center(chip))
        time.sleep(1.5)
        check(any(n.get("text") == "2 s" and "true" in (n.get("checked"), n.get("selected")) for n in nodes()),
              "the chosen fade is marked")
    # The test videos are bright colour bars, so a black preview has lost its picture.
    preview = find("Preview", contains=True)
    if check(preview, "the preview is on screen"):
        box = bounds(preview)
        shown = until(lambda: colourful(box) > 0.5, 15)
        note(f"  {colourful(box):.0%} of the preview is coloured")
        check(shown, "the paused preview keeps its picture")
    shot("27-sound")
    press("Done")

    timeline = Timeline()
    timeline.rewind()
    play = find("Play")
    tap(*center(play))
    time.sleep(2.5)
    check(song_playing(), "the song plays along with the video")
    screenshot(f"{out}/28-playing-with-text.png")
    tap(*center(play))
    time.sleep(2)
    check(position() >= 2, f"playback moved on (to {position()})")
    check(not song_playing(), "pause stops the song too")

    timeline.rewind()
    deselect(timeline)
    pick("Music beat120")
    block = find("Music beat120", contains=True)
    if check(block, "the song can be selected"):
        x1, y1, _, y2 = bounds(block)
        x, y = x1 + int(timeline.second), (y1 + y2) // 2
        swipe(x, y, x + int(timeline.second), y, 900)
        time.sleep(2)
        expect_span("Music beat120", 1, 21, "dragging moves the song")
        press("Undo")
        expect_span("Music beat120", 0, 20, "Undo puts it back")
        handle = wait_for("Trim start handle")
        if check(handle, "the song has handles"):
            x, y = center(handle)
            swipe(x, y, x + int(timeline.second), y, 900)
            time.sleep(2)
            expect_span("Music beat120", 1, 20, "its start can be trimmed")
            press("Undo")
            expect_span("Music beat120", 0, 20, "and restored")

    deselect(timeline)
    pick("Title Hello")
    tool("Duplicate")
    expect_span("Title Hello", 3, 6, "a text can be duplicated")
    tool("Delete")
    check(until(lambda: not any(a > 2 for a, _ in spans("Title Hello")), 8), "and deleted")
    check(wait_for("Saved"), "the changes are saved")

    # Everything is still there after the app is closed
    restart()
    press("Beat")
    check(until(lambda: clip_count() == 3, 20), "the second project reopens")
    expect_span("Title Hello", 0, 3, "with its title")
    expect_span("Caption From the file", 0.5, 2.5, "its captions")
    expect_span("Music beat120", 0, 20, "and its song")
    shot("29-reopened")
    tool("Volume")
    check(wait_for("Videos 0%"), "the volume was kept")
    press("Done")
    tool("Beats")
    check(wait_for("beats a minute", contains=True, seconds=20), "so was the beat")
    press("Done")

    to_home()
    press("Options for Beat")
    press("Duplicate")
    check(wait_for("Beat copy"), "a project with text and music can be duplicated")
    press("Options for Beat")
    press("Delete")
    wait_for("Delete this project?")
    press("Delete")
    time.sleep(2)
    press("Beat copy")
    expect_span("Music beat120", 0, 20, "the copy keeps the song after the original is deleted")
    expect_span("Title Hello", 0, 3, "and the title")
    check(not any("missing" in n.get("content-desc", "") for n in nodes()), "nothing is missing from it")
    to_home()

    shell("rm /sdcard/Music/beat120.m4a")
    time.sleep(3)
    restart()
    press("Beat copy")
    check(wait_for("song missing", contains=True), "a deleted song is marked as missing")
    play = find("Play")
    if play:
        tap(*center(play))
        time.sleep(3)
        tap(*center(play))
        time.sleep(1.5)
    check(find("Play"), "the video still plays without it")
    shot("30-missing-song")
    to_home()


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


def attempt(part):
    """Runs one part of the walk-through. If the script itself trips, the other parts still run."""
    try:
        return part()
    except Exception:
        failures.append(f"script error in {part.__name__}")
        note(traceback.format_exc())
        screenshot(f"{out}/error-{part.__name__}.png")
        dump(f"error-{part.__name__}")
        return None


def templates():
    """Saves the first project as a template, makes a project from it, and deletes both again."""
    to_home()
    press("Reel")
    check(until(lambda: clip_count() == 3, 20), "the project for the template is open")
    whole = length()
    to_home()
    press("Create template")
    check(wait_for("Choose the project to make it from."), "Create template asks which project")
    shot("50-choose-project")
    press("Reel  (", contains=True)
    check(wait_for("Save as template") and find("Save template"), "and what to call it")
    press("Name")
    # Replaces the project's name, so the template can be told apart from it. Where the tap left the
    # cursor differs between Android versions, so what is on both sides of it is deleted.
    shell("input keyevent" + " 67" * 10 + " 112" * 10)
    shell("input text Shape")
    time.sleep(1)
    shot("51-name-template")
    press("Save template")
    check(wait_for("is now in Templates", contains=True, seconds=10), "it says the template was saved")
    card = wait_for("Shape")
    if not check(card and find("3 videos,", contains=True), "the template is in the row, with its three places"):
        return
    time.sleep(4)
    shot("52-template-card")
    press("Shape")
    check(wait_for("Choose videos") and find("Rename") and find("Delete"), "a template can be used, renamed or deleted")
    shot("53-template-menu")
    press("Choose videos")
    check(pick_videos(), "three videos can be chosen for it")
    check(until(lambda: clip_count() == 3, 30), "they make a new project with three clips")
    check(wait_for("Shape", seconds=10), "named after the template")
    expect_length(whole - 0.4, whole + 0.2, "cut to the same lengths")
    shot("54-from-template")
    restart()
    check(wait_for("3 videos,", contains=True, seconds=10), "the template is still there after a restart")
    press("3 videos,", contains=True)
    press("Delete")
    check(wait_for("Delete this template?"), "deleting a template asks first")
    press("Delete")
    time.sleep(2)
    check(not find("3 videos,", contains=True), "the template can be deleted")
    press("Options for Shape")
    press("Delete")
    wait_for("Delete this project?")
    press("Delete")
    time.sleep(2)
    check(not find("Shape") and find("Create template"), "and so can the project made from it")


def second_project():
    to_home()
    words()


def primegram():
    """The Primegram X card sits under the projects. The walk-through only looks, so no browser opens."""
    to_home()
    wide, tall = screen_size()
    for _ in range(6):
        if find("Get Primegram X"):
            break
        swipe(wide // 2, tall * 3 // 4, wide // 2, tall // 4)
        time.sleep(1.5)
    check(find("Get Primegram X"), "the Primegram X card is under the projects")
    shot("31-primegram-card")
    for _ in range(6):
        if find("New project"):
            break
        swipe(wide // 2, tall // 4, wide // 2, tall * 3 // 4)
        time.sleep(1.5)


def press_last(text):
    """Presses the lowest thing with exactly this text, for a button that shares its words with a title."""
    until(lambda: find(text), 10)
    matching = [dict(n.attrib) for n in nodes() if n.get("text", "") == text]
    if not matching:
        note(f"  (nothing to press called {text!r})")
        return False
    tap(*center(max(matching, key=lambda node: center(node)[1])))
    time.sleep(1.5)
    return True


def gallery():
    """The videos in the phone's gallery: (id, name, folder, length in ms, shorter side, longer side)."""
    rows = shell("content query --uri content://media/external/video/media "
                 "--projection _id:_display_name:relative_path:duration:width:height")
    found = []
    for line in rows.splitlines():
        match = re.search(r"_id=(\d+), _display_name=(.*?), relative_path=(.*?), "
                          r"duration=(\w+), width=(\w+), height=(\w+)", line)
        if match:
            number, name, folder, long_, wide, tall = match.groups()
            sides = sorted(int(v) for v in (wide, tall) if v.isdigit())
            found.append((number, name, folder, int(long_) if long_.isdigit() else 0, *(sides or [0, 0])))
    return found


def share_to_studio(number):
    """Hands a gallery video to Studio the way another app's Share button does."""
    address = f"content://media/external/video/media/{number}"
    result = shell(f"am start -a android.intent.action.SEND -t video/mp4 -d {address} "
                   f"--eu android.intent.extra.STREAM {address} --grant-read-uri-permission -n {ACTIVITY}")
    note(f"  shared {address}: {result.strip().splitlines()[-1] if result.strip() else ''}")
    time.sleep(3)


def export_and_share():
    """Saves the first project as a video, then shares videos into Studio as another app would."""
    to_home()
    press("Reel")
    check(until(lambda: clip_count() == 3, 20), "the project to export is open")
    whole = length()
    press("Export")
    check(wait_for("720p, smaller"), "Export asks how sharp to make the video")
    shot("40-export-choose")
    press("720p, smaller")
    began = time.time()
    press_last("Export video")
    screenshot(f"{out}/41-exporting.png")
    saved = wait_for("Video saved", seconds=240)
    note(f"  export of {whole} s of video: done after about {time.time() - began:.0f} s")
    if not check(saved, "the video is exported"):
        dump("export-stuck")
        restart()
        return
    shot("42-exported")

    def exported():
        return [v for v in gallery() if v[2] == "Movies/Aurora Studio/" and v[3] > 0]

    videos = until(exported, 20)
    if check(videos, "it is in the gallery, in Movies/Aurora Studio"):
        number, name, _, long_, short, tall = videos[-1]
        note(f"  {name}: {long_} ms, {short} by {tall}")
        check(name.startswith("Reel ") and name.endswith(".mp4"), "named after the project")
        check(abs(long_ / 1000 - whole) <= 0.5, "as long as the timeline")
        check((short, tall) == (720, 1280), "at the size chosen")
    press("Post on Primegram")
    check(wait_for("take a video yet", contains=True), "without Primegram X, it says what to do")
    check(find("Get Primegram X") and find("Share"), "and offers the other ways to send it")
    shot("43-no-primegram")
    press("Done")
    check(until(lambda: clip_count() == 3, 10), "Done goes back to the editor")

    # Another app's video arrives while Studio is open.
    others = [v for v in gallery() if v[1] == "charlie.mp4"]
    if check(others, "there is another video to share"):
        share_to_studio(others[0][0])
        check(until(lambda: clip_count() == 1, 40), "a shared video opens as a new project")
        check(wait_for("Shared video", seconds=10), "named Shared video")
        expect_length(4.7, 5.3, "holding the whole video")
        shot("44-shared")
    # And while Studio is closed.
    if videos:
        shell(f"am force-stop {PACKAGE}")
        time.sleep(1.5)
        share_to_studio(videos[-1][0])
        check(until(lambda: clip_count() == 1, 60), "sharing to a closed Studio works too")
        check(wait_for("Shared video 2", seconds=10), "in a second project")
        expect_length(whole - 0.5, whole + 0.5, "with the exported video in it")
    restart()
    to_home()
    for name in ("Shared video 2", "Shared video"):
        press(f"Options for {name}")
        press("Delete")
        wait_for("Delete this project?")
        press("Delete")
        time.sleep(2)
        check(not find(name), f"{name} can be deleted")
    # Later steps choose from the gallery, so it goes back to just the test videos.
    for video in exported():
        shell(f"content delete --uri content://media/external/video/media/{video[0]}")
    check(until(lambda: not exported(), 20), "the exported videos are cleared away")


def reopen_and_keep():
    to_home()
    press("Reel")
    check(until(lambda: clip_count() == 3, 20), "the first project is as it was")
    keep()


try:
    adb("logcat", "-c")
    attempt(upgrade)
    if attempt(edit):
        attempt(export_and_share)
        attempt(templates)
        attempt(second_project)
        attempt(reopen_and_keep)
        attempt(primegram)
finally:
    log = adb("logcat", "-d")
    open(f"{out}/logcat.txt", "w").write(log)
    crashes = [block for block in log.split("FATAL EXCEPTION")[1:] if PACKAGE in block[:800]]
    check(not crashes, "no crashes")
    check(f"ANR in {PACKAGE}" not in log, "never stopped responding")
    open(f"{out}/report.txt", "w").write("\n".join(notes) + f"\n\n{len(failures)} failed\n" + "\n".join(failures) + "\n")
sys.exit(bool(failures))
