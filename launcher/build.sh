#!/usr/bin/env bash
# Builds a signed APK. Needs: aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=1
VERSION_NAME=1.0
rm -rf build && mkdir -p build/gen build/classes ../downloads

aapt2 compile --dir res -o build/res.zip
aapt2 link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -A assets \
  --min-sdk-version 23 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --java build/gen -o build/unsigned.apk build/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d build/classes \
  $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=23 --output=build/classes.dex build/classes
(cd build && zip -qj unsigned.apk classes.dex)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS \
  --out ../downloads/aurora-launcher.apk build/aligned.apk
rm -f ../downloads/aurora-launcher.apk.idsig
apksigner verify --verbose ../downloads/aurora-launcher.apk
