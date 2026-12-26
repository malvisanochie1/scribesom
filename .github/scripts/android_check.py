"""Drives the installed app on an Android emulator the way a team member would."""

import base64
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ElementTree
from pathlib import Path

PACKAGE = "com.scribesom.app"
SCREENS = Path("screens")
TALK = Path("talk.m4a")


def adb(*arguments: str, is_quiet: bool = False) -> str:
    result = subprocess.run(["adb", *arguments], capture_output=True, timeout=120)
    if result.returncode != 0 and not is_quiet:
        print(f"adb {arguments[0]} failed: {result.stderr.decode(errors='replace')[:300]}")
    return result.stdout.decode(errors="replace")


def screenshot(name: str) -> None:
    image = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60)
    path = SCREENS / f"{len(list(SCREENS.iterdir())) + 1:02d}-{name}.jpg"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "-", "-vf", "scale=360:-1", "-q:v", "7", str(path)],
        input=image.stdout,
        check=False,
    )


def visible_nodes() -> list[tuple[str, tuple[int, int]]]:
    adb("shell", "rm", "-f", "/sdcard/view.xml", is_quiet=True)
    adb("shell", "uiautomator", "dump", "/sdcard/view.xml", is_quiet=True)
    content = adb("exec-out", "cat", "/sdcard/view.xml", is_quiet=True)
    try:
        root = ElementTree.fromstring(content)
    except ElementTree.ParseError:
        return []
    nodes = []
    for node in root.iter("node"):
        left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds", "0 0 0 0")))
        centre = ((left + right) // 2, (top + bottom) // 2)
        for label in (node.get("text"), node.get("content-desc")):
            if label:
                nodes.append((label, centre))
    return nodes


def find(pattern: str, seconds: int = 30, is_field: bool = False) -> tuple[int, int]:
    deadline = time.time() + seconds
    while time.time() < deadline:
        nodes = visible_nodes()
        if any("isn't responding" in label for label, _ in nodes):
            # The emulator's own apps can hang while it is still starting.
            wait = next(centre for label, centre in nodes if label == "Wait")
            adb("shell", "input", "tap", *map(str, wait))
            time.sleep(5)
            continue
        matches = [centre for label, centre in nodes if re.search(pattern, label, re.IGNORECASE)]
        if matches:
            # A text box comes after the label that shares its name.
            return matches[-1] if is_field else matches[0]
        time.sleep(1)
    screenshot("not-found")
    print("On screen:", [label for label, _ in visible_nodes()])
    sys.exit(f"FAILED: could not find '{pattern}'")


def tap(pattern: str, seconds: int = 30, is_field: bool = False) -> None:
    x, y = find(pattern, seconds, is_field)
    adb("shell", "input", "tap", str(x), str(y))
    time.sleep(1.5)


def expect_recording(moment: str) -> None:
    """Asks Android itself, because a screen that keeps moving cannot be read."""
    services = adb("shell", "dumpsys", "activity", "services", PACKAGE)
    if not re.search(r"AudioRecordingService[\s\S]*?isForeground=true", services):
        screenshot("not-recording")
        sys.exit(f"FAILED: not recording {moment}")
    print(f"Recording {moment}")


def open_app() -> None:
    adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")


def check_recording() -> None:
    tap("^Record a teaching")
    tap("^Start recording")
    time.sleep(12)
    expect_recording("after pressing record")
    screenshot("recording")
    adb("shell", "input", "keyevent", "KEYCODE_SLEEP")
    time.sleep(15)
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    time.sleep(2)
    screenshot("recording-after-lock")
    expect_recording("after the screen was locked")

    adb("shell", "am", "force-stop", PACKAGE)
    open_app()
    find("preparing|Sending|Listening|Writing|No teaching could be heard", 60)
    screenshot("recovered-after-kill")
    print("Recording survived a force-stop")


def hide_keyboard() -> None:
    """The keyboard moves the page, so it goes away before anything else is tapped."""
    if "mInputShown=true" in adb("shell", "dumpsys", "input_method"):
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        time.sleep(1.5)


def sign_in() -> None:
    find("^Sign in$", 90)
    for label, variable in (("^Email$", "SIGN_IN_EMAIL"), ("^Code$", "SIGN_IN_CODE")):
        tap(label, is_field=True)
        adb("shell", "input", "text", os.environ[variable])
        time.sleep(1)
        hide_keyboard()
    x, y = [centre for label, centre in visible_nodes() if label == "Sign in"][-1]
    adb("shell", "input", "tap", str(x), str(y))
    find("^Record a teaching", 60)
    screenshot("home")
    print("Signed in")


def check_note() -> None:
    tap("^Upload a recording")
    time.sleep(4)
    tap("^Show roots")
    tap("^Downloads")
    screenshot("file-picker")
    tap(r"^talk\.m4a")
    find("being prepared|Your recording is safe", 60)
    screenshot("preparing")
    time.sleep(25)
    adb("shell", "am", "force-stop", PACKAGE)
    print("App closed while the server writes")
    time.sleep(150)
    open_app()
    find("^Record a teaching", 60)
    screenshot("home-after-return")
    tap("6 min")
    find("^Approve this note", 900)
    screenshot("note")
    print("Note prepared")
    tap("^Approve this note")
    if any(label == "Approve anyway" for label, _ in visible_nodes()):
        tap("^Approve anyway")
    for document in ("Word", "PDF"):
        tap(f"^{document}$")
        time.sleep(8)
        screenshot(f"share-{document.lower()}")
        find(rf"\.{'docx' if document == 'Word' else 'pdf'}", 20)
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        time.sleep(2)
        print(f"{document} document made and offered for sharing")


def main() -> None:
    SCREENS.mkdir(exist_ok=True)
    time.sleep(45)
    adb("install", "-r", "app.apk")
    adb("shell", "pm", "grant", PACKAGE, "android.permission.RECORD_AUDIO")
    adb("shell", "pm", "grant", PACKAGE, "android.permission.POST_NOTIFICATIONS", is_quiet=True)
    adb("push", str(TALK), "/sdcard/Download/talk.m4a")
    open_app()
    sign_in()
    check_recording()
    check_note()


if __name__ == "__main__":
    try:
        main()
    finally:
        adb("root", is_quiet=True)
        time.sleep(3)
        print("Problem log:")
        print(adb("shell", "cat", f"/data/data/{PACKAGE}/files/Teachings/diagnostics.log"))
        log = adb("logcat", "-d", "-s", "ReactNativeJS:V", "AndroidRuntime:E", "MediaRecorder:V", is_quiet=True)
        print(log[-3000:])
        for path in sorted(SCREENS.iterdir()):
            print(f"SCREEN {path.name} {base64.b64encode(path.read_bytes()).decode()}")
