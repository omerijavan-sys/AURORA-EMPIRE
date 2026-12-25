#!/usr/bin/env python3
"""Builds signed Android APKs for AURORA EMPIRE web apps from one shared WebView wrapper.

  KEYS=/private/folder python3 build.py [app ...]

apps.json lists each app (package, label, start page, pages that stay in the app, colours, icon, output).
Each app is signed with KEYS/<app>.p12, whose password is in KEYS/<app>.pass. Keep that folder private and
never commit it: every update of an app must be signed with the same key. Raise version_code for each release
and update data-version and data-sha256 on the app's Prime Store listing.
Needs: aapt2, javac, dalvik-exchange, zipalign, apksigner, Pillow, android.jar (API 23).
"""
import hashlib, json, os, shutil, subprocess, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
JAR = os.environ.get("ANDROID_JAR", "/usr/lib/android-sdk/platforms/android-23/android.jar")
KEYS = Path(os.environ.get("KEYS", "")).expanduser()
APPS = json.loads((HERE / "apps.json").read_text())

def run(*cmd, **kw):
    subprocess.run(cmd, check=True, **kw)

def build(name, a):
    out = HERE / "build" / name
    shutil.rmtree(out, ignore_errors=True)
    src = out / "src" / Path(*a["package"].split("."))
    src.mkdir(parents=True); (out / "classes").mkdir()
    # Java
    java = (HERE / "MainActivity.java.in").read_text()
    for k, v in {"PKG": a["package"], "LABEL": a["label"], "HOME": a["home"], "BG": a["bg"], "UA": a["ua"],
                 "INSIDE": ", ".join(json.dumps(x) for x in a["inside"]), "MIC": str(a["mic"]).lower(), "CAMERA": str(a.get("camera", False)).lower(), "LOCATION": str(a["location"]).lower(), "BROWSER": str(a.get("browser", False)).lower(), "SCHEME": a.get("scheme", ""), "MEDIA": str(a.get("media", False)).lower(), "GALLERY": str(a.get("gallery", False)).lower(), "FALLBACK": a.get("fallback", ""), "AWAKE": str(a.get("awake", False)).lower()}.items():
        java = java.replace(f"@{k}@", v)
    (src / "MainActivity.java").write_text(java)
    for extra in ("AdBlock", "SiteView", "Fullscreen"):
        (src / f"{extra}.java").write_text((HERE / f"{extra}.java.in").read_text().replace("@PKG@", a["package"]))
    # Resources
    res = out / "res"
    (res / "values").mkdir(parents=True)
    (res / "values" / "styles.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="bg">{a["bg"]}</color>
    <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/bg</item>
        <item name="android:statusBarColor">@color/bg</item>
        <item name="android:navigationBarColor">@color/bg</item>
    </style>
</resources>''')
    icon = Image.open(HERE / a["icon"]).convert("RGBA")
    for d, s in (("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        (res / f"drawable-{d}").mkdir()
        icon.resize((s, s), Image.LANCZOS).save(res / f"drawable-{d}" / "icon.png", optimize=True)
    # "bundle": files and folders (paths from the repository root) copied to assets/site/ at the same paths as on the
    # web, so the app has its own copy of its pages to fall back on (see MainActivity.switchToCopy).
    assets = out / "assets"
    for item in a.get("bundle", []):
        src_path, dst = (HERE / "../.." / item).resolve(), assets / "site" / item
        if src_path.is_dir(): shutil.copytree(src_path, dst)
        else: dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy(src_path, dst)
    perms = ["android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE"]
    if a["mic"]: perms += ["android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS"]
    if a.get("camera"): perms += ["android.permission.CAMERA"]
    if a.get("media") or a.get("gallery"):  # photos and videos for the gallery picker and the page's own gallery (MainActivity.MEDIA, GALLERY)
        perms += ['android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32', "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO"]
    if a["location"]: perms += ["android.permission.ACCESS_COARSE_LOCATION"]
    # An app with "scheme" gets sign-in back from the browser (e.g. Google) at <scheme>://auth#tokens.
    scheme_filter = f'''            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="{a['scheme']}" android:host="auth" />
            </intent-filter>
''' if a.get("scheme") else ""
    # A browser takes web links from other apps (so it can be the default), and looks up the other browsers.
    browser = a.get("browser", False)
    web_filter = '''            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="http" />
                <data android:scheme="https" />
            </intent-filter>
''' if browser else ""
    queries = '''    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="http" />
        </intent>
    </queries>
''' if browser else ""
    (out / "AndroidManifest.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{a["package"]}">
{chr(10).join(f'    <uses-permission android:name="{p}" />' for p in perms)}
{queries}    <application android:label="{a["label"]}" android:icon="@drawable/icon" android:allowBackup="false"
        android:usesCleartextTraffic="{str(a.get("browser", False)).lower()}" android:hardwareAccelerated="true" android:theme="@style/AppTheme">
        <activity android:name=".MainActivity" android:exported="true" android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|uiMode"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
{scheme_filter}{web_filter}        </activity>
    </application>
</manifest>''')
    # Compile, link, dex, sign
    run("aapt2", "compile", "--dir", str(res), "-o", str(out / "res.zip"))
    run("aapt2", "link", "-I", JAR, "--manifest", str(out / "AndroidManifest.xml"), "--min-sdk-version", "24", "--target-sdk-version", "34",
        "--version-code", str(a["version_code"]), "--version-name", a["version_name"], *(["-A", str(assets)] if assets.is_dir() else []),
        "-o", str(out / "unsigned.apk"), str(out / "res.zip"))
    run("javac", "-nowarn", "-source", "8", "-target", "8", "-bootclasspath", JAR, "-d", str(out / "classes"), *map(str, out.joinpath("src").rglob("*.java")))
    run("dalvik-exchange", "--dex", "--min-sdk-version=24", f"--output={out / 'classes.dex'}", str(out / "classes"))
    run("zip", "-qj", str(out / "unsigned.apk"), str(out / "classes.dex"))
    run("zipalign", "-f", "-p", "4", str(out / "unsigned.apk"), str(out / "aligned.apk"))
    dest = (HERE / a["output"]).resolve()
    env = {**os.environ, "KS_PASS": (KEYS / f"{name}.pass").read_text().strip()}
    run("apksigner", "sign", "--ks", str(KEYS / f"{name}.p12"), "--ks-pass", "env:KS_PASS", "--out", str(dest), str(out / "aligned.apk"), env=env)
    Path(str(dest) + ".idsig").unlink(missing_ok=True)
    run("apksigner", "verify", str(dest))
    shutil.rmtree(out)
    print(f"{name}: {dest.name} {dest.stat().st_size // 1024} KB sha256={hashlib.sha256(dest.read_bytes()).hexdigest()}")

if __name__ == "__main__":
    if not KEYS.is_dir(): sys.exit("Set KEYS to the private folder holding <app>.p12 and <app>.pass")
    for name in sys.argv[1:] or APPS:
        build(name, APPS[name])
