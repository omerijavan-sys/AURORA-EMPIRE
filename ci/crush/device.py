"""Small helpers for driving the emulator through adb."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "ke.co.primegramx.crush"
ACTIVITY = f"{PACKAGE}/{PACKAGE}.MainActivity"


def adb(*args, check=False, binary=False):
    result = subprocess.run(["adb", *args], capture_output=True, timeout=120)
    if check and result.returncode:
        raise RuntimeError(f"adb {args}: {result.stderr.decode(errors='replace')}")
    return result.stdout if binary else result.stdout.decode(errors="replace")


def shell(command):
    return adb("shell", command)


def screenshot(path):
    with open(path, "wb") as out:
        out.write(adb("exec-out", "screencap", "-p", binary=True))


def nodes():
    for _ in range(6):
        shell("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
        xml = adb("exec-out", "cat", "/sdcard/ui.xml")
        if xml.startswith("<?xml"):
            return list(ET.fromstring(xml.encode()).iter("node"))
        time.sleep(2)
    return []


def center(node):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
    return (x1 + x2) // 2, (y1 + y2) // 2


def find(text, contains=False):
    """The attributes of the first node whose text or description matches, or None."""
    for node in nodes():
        for value in (node.get("text", ""), node.get("content-desc", "")):
            if value.lower() == text.lower() or (contains and text.lower() in value.lower()):
                # A plain dict: an XML element without children would count as false.
                return dict(node.attrib)
    return None


def wait_for(text, contains=False, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        node = find(text, contains)
        if node is not None:
            return node
        time.sleep(1)
    return None


def screen_size():
    w, h = re.findall(r"(\d+)x(\d+)", shell("wm size"))[-1]
    return int(w), int(h)


def tap(x, y):
    shell(f"input tap {x} {y}")


def swipe(x1, y1, x2, y2, ms=250):
    shell(f"input swipe {x1} {y1} {x2} {y2} {ms}")


def hold(x, y, ms=900):
    swipe(x, y, x, y, ms)


def drag(x1, y1, x2, y2, steps=8):
    """Press and hold, then move and let go, as a finger does. A plain swipe starts moving at once."""
    moves = "; ".join(
        f"input motionevent MOVE {x1 + (x2 - x1) * i // steps} {y1 + (y2 - y1) * i // steps}"
        for i in range(1, steps + 1)
    )
    return shell(
        f"input motionevent DOWN {x1} {y1}; sleep 1.2; {moves}; sleep 0.3; input motionevent UP {x2} {y2}"
    )


def back():
    shell("input keyevent KEYCODE_BACK")


def home():
    shell("input keyevent KEYCODE_HOME")


def tap_node(node):
    tap(*center(node))


def allow_permissions(rounds=3, seconds=8):
    """Taps Allow on Android's camera and microphone questions, as a person would. Returns how many it answered."""
    answered = 0
    ids = ("permission_allow_foreground_only_button", "permission_allow_button", "permission_allow_one_time_button")
    for _ in range(rounds):
        end = time.time() + seconds
        hit = None
        while time.time() < end and hit is None:
            for node in nodes():
                if node.get("resource-id", "").split("/")[-1] in ids:
                    hit = node
                    break
            if hit is None:
                time.sleep(1)
        if hit is None:
            break
        tap_node(hit)
        answered += 1
        time.sleep(2)
    return answered
