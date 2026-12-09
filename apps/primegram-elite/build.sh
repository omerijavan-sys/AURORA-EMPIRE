#!/usr/bin/env bash
# Builds the website (into ../../elite) and the signed APK (into ../../downloads/primegram-elite.apk).
# Needs: Node, aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
# To check that the APK builds without your key, run with UNSIGNED=1 (writes build/unsigned-aligned.apk only).
set -euo pipefail
cd "$(dirname "$0")"
if [ "${UNSIGNED:-}" != "1" ]; then
  : "${KEYSTORE:?Set KEYSTORE to your signing key file}"
  : "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
fi
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=1
VERSION_NAME=1.0
rm -rf build && mkdir -p build/classes ../../downloads
npm ci --silent --no-audit --no-fund
npm run build:web --silent
npm run build:app --silent
node test/size.cjs

aapt2 compile --dir android/res -o build/res.zip
aapt2 link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml -A build/assets \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -o build/unsigned.apk build/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d build/classes \
  $(find android/src -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && zip -qj unsigned.apk classes.dex)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk

if [ "${UNSIGNED:-}" = "1" ]; then
  cp build/aligned.apk build/unsigned-aligned.apk
  echo "Built build/unsigned-aligned.apk (not signed: not for release)."
  exit 0
fi
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS \
  --out ../../downloads/primegram-elite.apk build/aligned.apk
rm -f ../../downloads/primegram-elite.apk.idsig
apksigner verify --verbose ../../downloads/primegram-elite.apk
echo
echo "For the Prime Store listing (store.html, the Android download button):"
echo "  size:   $(du -k ../../downloads/primegram-elite.apk | cut -f1) KB"
echo "  sha256: $(sha256sum ../../downloads/primegram-elite.apk | cut -d' ' -f1)"
echo "  data-version=\"$VERSION_CODE\""
