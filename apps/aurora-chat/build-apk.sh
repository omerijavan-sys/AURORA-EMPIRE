#!/usr/bin/env bash
# Builds the signed Aether APK into ../../downloads/aurora-chat.apk.
# The app opens the live web app (https://auroraprime.co.ke/chat/), so web updates reach it without a new APK.
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private, never commit them, and sign every update with the same key.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=5
VERSION_NAME=1.4
rm -rf build-apk && mkdir -p build-apk/classes ../../downloads
if command -v aapt2 >/dev/null; then
  aapt2 compile --dir android/res -o build-apk/res.zip
  aapt2 link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml \
    --min-sdk-version 24 --target-sdk-version 34 \
    --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -o build-apk/unsigned.apk build-apk/res.zip
else # the older aapt (apt install aapt) packs the same resources
  aapt package -f -M android/AndroidManifest.xml -S android/res -I "$ANDROID_JAR" \
    --min-sdk-version 24 --target-sdk-version 34 \
    --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -F build-apk/unsigned.apk
fi
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d build-apk/classes $(find android/src -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build-apk/classes.dex build-apk/classes
(cd build-apk && zip -qj unsigned.apk classes.dex)
zipalign -f -p 4 build-apk/unsigned.apk build-apk/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out ../../downloads/aurora-chat.apk build-apk/aligned.apk
rm -f ../../downloads/aurora-chat.apk.idsig
apksigner verify --verbose ../../downloads/aurora-chat.apk
rm -rf build-apk
