#!/usr/bin/env bash
# Builds the website (into ../../auratunes) and the signed offline APK (into ../../downloads).
# Needs: Node, aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
# Sign every update with the same key, or phones will refuse to install it over the old version.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=1
VERSION_NAME=0.1
rm -rf build && mkdir -p build/classes ../../downloads
npm ci --silent --no-audit --no-fund

# Website, served at /auratunes/
npm run export
# APK copy: same app with no base path, served from the APK's assets
rm -rf .next out && STATIC_EXPORT=1 npx next build
cp -r out build/assets
rm -rf .next out

aapt2 compile --dir android-webview/res -o build/res.zip
aapt2 link -I "$ANDROID_JAR" --manifest android-webview/AndroidManifest.xml -A build/assets \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -o build/unsigned.apk build/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d build/classes \
  $(find android-webview/src -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && zip -qj unsigned.apk classes.dex)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS \
  --out ../../downloads/auratunes.apk build/aligned.apk
rm -f ../../downloads/auratunes.apk.idsig
apksigner verify --verbose ../../downloads/auratunes.apk
echo "sha256: $(sha256sum ../../downloads/auratunes.apk | cut -d' ' -f1)"
echo "size:   $(du -k ../../downloads/auratunes.apk | cut -f1) KB"
