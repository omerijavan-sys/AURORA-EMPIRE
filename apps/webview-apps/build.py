#!/usr/bin/env python3
"""Builds signed Android APKs for AURORA EMPIRE web apps from one shared WebView wrapper.

  KEYS=/private/folder python3 build.py [app ...]

apps.json lists each app (package, label, start page, pages that stay in the app, colours, icon, output).
Each app is signed with KEYS/<app>.p12, whose password is in KEYS/<app>.pass. Keep that folder private and
never commit it: every update of an app must be signed with the same key. Raise version_code for each release
and update data-version and data-sha256 on the app's Prime Store listing.
Needs: aapt2, javac, dalvik-exchange, zipalign, apksigner, Pillow, android.jar (API 23).
"""
import hashlib, json, os, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
JAR = os.environ.get("ANDROID_JAR", "/usr/lib/android-sdk/platforms/android-23/android.jar")
# Apps with "assistant" declare a microphone foreground service and Android 14 permissions, which the API 23 jar doesn't
# know: they compile and link against a newer platform (an android.jar of API 34, or Robolectric's android-all 14 jar).
JAR_ASSISTANT = os.environ.get("ANDROID_JAR_ASSISTANT", "/usr/lib/android-sdk/platforms/android-34/android.jar")
# "Hey Aurora" listens with Vosk (offline speech, Apache 2.0) through JNA: the same libraries Primegram X uses.
ASSISTANT_LIBS = [
    ("https://repo1.maven.org/maven2/com/alphacephei/vosk-android/0.3.47/vosk-android-0.3.47.aar", "vosk-android-0.3.47.aar"),
    ("https://repo1.maven.org/maven2/net/java/dev/jna/jna/5.13.0/jna-5.13.0.aar", "jna-5.13.0.aar"),
]
ABIS = ("arm64-v8a", "armeabi-v7a")

def fetch_lib(url, name):
    """Downloads a library from Maven Central once (build/deps), checked against Maven's own SHA-1."""
    deps = HERE / "build" / "deps"; deps.mkdir(parents=True, exist_ok=True)
    f = deps / name
    if not f.exists():
        data = urllib.request.urlopen(url, timeout=120).read()
        want = urllib.request.urlopen(url + ".sha1", timeout=60).read().decode().split()[0].strip()
        if hashlib.sha1(data).hexdigest() != want: sys.exit(f"{name}: checksum doesn't match Maven Central's")
        f.write_bytes(data)
    return f
KEYS = Path(os.environ.get("KEYS", "")).expanduser()
APPS = json.loads((HERE / "apps.json").read_text())

def run(*cmd, **kw):
    subprocess.run(cmd, check=True, **kw)

ASSISTANT_STYLE = '''
    <style name="AppTheme.Assistant" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowIsTranslucent">true</item>
        <item name="android:windowBackground">@android:color/transparent</item>
        <item name="android:windowNoTitle">true</item>
        <item name="android:backgroundDimEnabled">false</item>
        <item name="android:windowAnimationStyle">@null</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>'''

def assistant_parts(a):
    """The assistant window, the digital-assistant service Android lists in its settings, and "Hey Aurora"."""
    p = a["package"]
    return f'''        <activity android:name=".AssistantActivity" android:exported="true" android:theme="@style/AppTheme.Assistant"
            android:launchMode="singleInstance" android:taskAffinity="{p}.assistant" android:excludeFromRecents="true"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:windowSoftInputMode="adjustNothing">
            <intent-filter>
                <action android:name="android.intent.action.ASSIST" />
                <action android:name="android.intent.action.VOICE_ASSIST" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
            <intent-filter>
                <action android:name="{p}.AURORA_ASSIST" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
        </activity>
        <service android:name=".AuroraWakeService" android:exported="false" android:foregroundServiceType="microphone" />
        <service android:name=".AuroraVoiceInteractionService" android:exported="true" android:permission="android.permission.BIND_VOICE_INTERACTION" android:label="{a["label"]}">
            <meta-data android:name="android.voice_interaction" android:resource="@xml/aurora_voice_interaction" />
            <intent-filter><action android:name="android.service.voice.VoiceInteractionService" /></intent-filter>
        </service>
        <service android:name=".AuroraVoiceInteractionSessionService" android:exported="true" android:permission="android.permission.BIND_VOICE_INTERACTION" />
        <service android:name=".AuroraRecognitionStub" android:exported="true" android:label="{a["label"]}">
            <intent-filter><action android:name="android.speech.RecognitionService" /><category android:name="android.intent.category.DEFAULT" /></intent-filter>
        </service>
        <receiver android:name=".AuroraBootReceiver" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
'''

def build(name, a):
    out = HERE / "build" / name
    shutil.rmtree(out, ignore_errors=True)
    src = out / "src" / Path(*a["package"].split("."))
    src.mkdir(parents=True); (out / "classes").mkdir()
    # Java
    java = (HERE / "MainActivity.java.in").read_text()
    for k, v in {"PKG": a["package"], "LABEL": a["label"], "HOME": a["home"], "BG": a["bg"], "UA": a["ua"],
                 "INSIDE": ", ".join(json.dumps(x) for x in a["inside"]), "MIC": str(a["mic"]).lower(), "CAMERA": str(a.get("camera", False)).lower(), "LOCATION": str(a["location"]).lower(), "BROWSER": str(a.get("browser", False)).lower(), "SCHEME": a.get("scheme", ""), "MEDIA": str(a.get("media", False)).lower(), "GALLERY": str(a.get("gallery", False)).lower(), "FALLBACK": a.get("fallback", ""), "AWAKE": str(a.get("awake", False)).lower(), "ASSISTANT": str(bool(a.get("assistant"))).lower()}.items():
        java = java.replace(f"@{k}@", v)
    (src / "MainActivity.java").write_text(java)
    for extra in ("AdBlock", "SiteView", "Fullscreen"):
        (src / f"{extra}.java").write_text((HERE / f"{extra}.java.in").read_text().replace("@PKG@", a["package"]))
    # "assistant": the phone's digital-assistant window and "Hey Aurora" with the app closed (assistant/)
    assistant = a.get("assistant")
    jar = JAR_ASSISTANT if assistant else JAR
    libjars, natives = [], {}
    if assistant:
        host = a["home"].split("/")[2]
        for t in sorted((HERE / "assistant").glob("*.java.in")):
            j = t.read_text()
            for k, v in {"PKG": a["package"], "ASSIST_URL": assistant["url"], "HOME_HOST": host, "UA": a["ua"]}.items(): j = j.replace(f"@{k}@", v)
            (src / t.name[:-3]).write_text(j)
        for url, lib in ASSISTANT_LIBS:
            with zipfile.ZipFile(fetch_lib(url, lib)) as z:
                cj = out / "libs" / (lib[:-4] + ".jar"); cj.parent.mkdir(exist_ok=True)
                # Vosk's own Android helpers (org.vosk.android: SpeechService, StorageService) use Java 8 lambdas, which
                # dalvik-exchange can't turn into dex below API 26; VoskWake doesn't use them, so they're left out
                import io
                with zipfile.ZipFile(io.BytesIO(z.read("classes.jar"))) as src_jar, zipfile.ZipFile(cj, "w") as dst_jar:
                    for e in src_jar.infolist():
                        if not e.filename.startswith("org/vosk/android/"): dst_jar.writestr(e, src_jar.read(e.filename))
                libjars.append(cj)
                for n in z.namelist():
                    parts = n.split("/")
                    if len(parts) == 3 and parts[0] == "jni" and parts[1] in ABIS and n.endswith(".so"): natives[f"lib/{parts[1]}/{parts[2]}"] = z.read(n)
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
    </style>{ASSISTANT_STYLE if assistant else ""}
</resources>''')
    if assistant:
        (res / "xml").mkdir()
        (res / "xml" / "aurora_voice_interaction.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:sessionService="{a["package"]}.AuroraVoiceInteractionSessionService"
    android:recognitionService="{a["package"]}.AuroraRecognitionStub"
    android:supportsAssist="true"
    android:supportsLaunchVoiceAssistFromKeyguard="true" />''')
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
    if assistant: perms += ["android.permission.FOREGROUND_SERVICE", "android.permission.FOREGROUND_SERVICE_MICROPHONE", "android.permission.POST_NOTIFICATIONS",
                            "android.permission.WAKE_LOCK", "android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.SYSTEM_ALERT_WINDOW", "android.permission.USE_FULL_SCREEN_INTENT"]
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
        android:usesCleartextTraffic="{str(a.get("browser", False)).lower()}" android:hardwareAccelerated="true" android:theme="@style/AppTheme"{' android:extractNativeLibs="true"' if assistant else ""}>
        <activity android:name=".MainActivity" android:exported="true" android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|uiMode"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
{scheme_filter}{web_filter}        </activity>
{assistant_parts(a) if assistant else ""}    </application>
</manifest>''')
    # Compile, link, dex, sign
    run("aapt2", "compile", "--dir", str(res), "-o", str(out / "res.zip"))
    run("aapt2", "link", "-I", jar, "--manifest", str(out / "AndroidManifest.xml"), "--min-sdk-version", "24", "--target-sdk-version", "34",
        "--version-code", str(a["version_code"]), "--version-name", a["version_name"], *(["-A", str(assets)] if assets.is_dir() else []),
        "-o", str(out / "unsigned.apk"), str(out / "res.zip"))
    # a newer platform jar may hold only Android's own classes: java.* still come from the API 23 jar after it
    boot = jar if jar == JAR else os.pathsep.join([jar, JAR])
    run("javac", "-nowarn", "-source", "8", "-target", "8", "-bootclasspath", boot, *(["-classpath", os.pathsep.join(map(str, libjars))] if libjars else []),
        "-d", str(out / "classes"), *map(str, out.joinpath("src").rglob("*.java")))
    run("dalvik-exchange", "--dex", "--min-sdk-version=24", f"--output={out / 'classes.dex'}", str(out / "classes"), *map(str, libjars))
    run("zip", "-qj", str(out / "unsigned.apk"), str(out / "classes.dex"))
    if natives:
        with zipfile.ZipFile(out / "unsigned.apk", "a", zipfile.ZIP_DEFLATED) as z:
            for n, data in sorted(natives.items()): z.writestr(n, data)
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
