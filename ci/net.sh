#!/usr/bin/env bash
# Asks whether Studio can reach Primegram when freshly installed and after updating from 0.4.0.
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


APP=ke.co.primegramx.studio
ask() {
  adb logcat -c
  adb shell "am instrument -w -e class '$APP.PrimegramScreenTest#saysWhetherTheRealPrimegramAnswers' $APP.test/androidx.test.runner.AndroidJUnitRunner" | tail -25
  adb logcat -d -s PrimegramReach:I | head -60
  echo "RESULT [$1]: $(adb logcat -d -s PrimegramReach:I | grep -o 'connection: .*')"
  adb shell dumpsys package $APP | grep -E "versionName|android.permission.INTERNET: granted|userId=" | head -4
}
boot() {
  adb wait-for-device
  until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 5; done
  sleep 40
}
sleep 40
adb install -t out/app-debug.apk >/dev/null
adb install -t out/app-debug-androidTest.apk >/dev/null
ask "fresh install"
adb uninstall $APP.test >/dev/null
adb uninstall $APP >/dev/null
adb install -t out/old.apk >/dev/null
adb shell am start -W -n $APP/.MainActivity >/dev/null
sleep 5
adb install -r -t out/app-debug.apk >/dev/null
adb install -t out/app-debug-androidTest.apk >/dev/null
ask "updated from 0.4.0"
adb shell am force-stop $APP
sleep 5
ask "updated, closed and opened again"
adb reboot
boot
ask "updated, phone restarted"
