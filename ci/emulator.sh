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
echo no | avdmanager create avd -n ci -k "$IMAGE" -d pixel_5 --force >/dev/null
emulator -avd ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 \
  > shots/emulator.log 2>&1 &
adb wait-for-device
timeout 600 bash -c 'until [ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 5; done'
sleep 20

# A key that only exists for this run. The published APK is signed elsewhere.
keytool -genkeypair -keystore ci.keystore -storepass android -keypass android -alias ci \
  -keyalg RSA -keysize 2048 -validity 2 -dname CN=ci >/dev/null 2>&1
BUILD_TOOLS=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
"$BUILD_TOOLS/apksigner" sign --ks ci.keystore --ks-pass pass:android --out ci.apk out/app-release-unsigned.apk

python3 ci/smoke.py ci.apk shots
