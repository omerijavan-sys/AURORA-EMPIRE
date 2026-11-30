#!/usr/bin/env bash
# Boots a throwaway emulator, installs the release build and drives it with ci/smoke.py.
set -euo pipefail
API="$1"
SDK="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$SDK/emulator:$PATH"
mkdir -p shots

echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' \
  | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm

IMAGE="system-images;android-$API;google_apis;x86_64"
yes | sdkmanager --licenses >/dev/null 2>&1 || true
sdkmanager "platform-tools" "emulator" "$IMAGE" >/dev/null
# Both tools must agree where virtual devices live; their defaults differ on these runners.
export ANDROID_AVD_HOME="$HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd -n ci -k "$IMAGE" -d pixel_5 --force >/dev/null
emulator -list-avds
emulator -avd ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 \
  > shots/emulator.log 2>&1 &
EMULATOR=$!
booted=
for _ in $(seq 120); do
  if ! kill -0 "$EMULATOR" 2>/dev/null; then break; fi
  if [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then booted=1; break; fi
  sleep 5
done
if [ -z "$booted" ]; then
  echo "The emulator did not boot" | tee shots/report.txt
  tail -50 shots/emulator.log
  exit 1
fi
sleep 20

# A key that only exists for this run. The published APK is signed elsewhere.
keytool -genkeypair -keystore ci.keystore -storepass android -keypass android -alias ci \
  -keyalg RSA -keysize 2048 -validity 2 -dname CN=ci >/dev/null 2>&1
BUILD_TOOLS=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
sign() { "$BUILD_TOOLS/apksigner" sign --ks ci.keystore --ks-pass pass:android --out "$2" "$1"; }
sign out/app-release-unsigned.apk ci.apk
sign out/old.apk old.apk

# Gesture tests, including the two-finger pinch that adb cannot make, and tests that make real videos.
adb install -t out/app-debug.apk >/dev/null
adb install -t out/app-debug-androidTest.apk >/dev/null
status=0
timeout 900 adb shell am instrument -w ke.co.primegramx.studio.test/androidx.test.runner.AndroidJUnitRunner \
  | tee shots/gestures.txt
grep -q "^OK (" shots/gestures.txt || status=1
adb logcat -d -s ExporterTest:I > shots/exporter.txt || true
adb logcat -d -s PrimegramReach:I > shots/reach.txt || true
# The pictures the screen tests took of themselves.
for picture in library free maker aurora; do
  adb exec-out run-as ke.co.primegramx.studio cat "files/$picture.png" > "shots/$picture.png" || true
done
adb logcat -d -s SongMaker:I > shots/maker.txt || true
adb uninstall ke.co.primegramx.studio.test >/dev/null
adb uninstall ke.co.primegramx.studio >/dev/null

# Three short videos, a song and a subtitle file for the pickers to offer.
offer() {
  adb shell mkdir -p "/sdcard/$2"
  adb push "ci/media/$1" "/sdcard/$2/" >/dev/null
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
    -d "file:///sdcard/$2/$1" >/dev/null
}
for file in alpha.mp4 bravo.mp4 charlie.mp4; do offer "$file" Movies; done
offer beat120.m4a Music
offer words.srt Download
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1 || true
sleep 10
# The picker remembers that there were no videos until its helpers start afresh.
adb shell am force-stop com.android.providers.media || true
adb shell am force-stop com.android.documentsui || true
sleep 5
for kind in video audio; do
  adb shell content query --uri "content://media/external/$kind/media" --projection _display_name:duration
done | tee shots/media.txt

timeout 2100 python3 ci/smoke.py ci.apk old.apk shots || status=1
exit $status
