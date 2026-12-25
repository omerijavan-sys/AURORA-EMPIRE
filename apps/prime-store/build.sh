#!/usr/bin/env bash
# Builds the signed Prime Store APK into ../../downloads.
# Needs: aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
# Testing: STORE_URL points the app at another copy of the store, OUT names another output file.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
LIVE_URL=https://auroraprime.co.ke/store.html
STORE_URL="${STORE_URL:-$LIVE_URL}"
OUT="${OUT:-../../downloads/prime-store.apk}"
VERSION_CODE=4
VERSION_NAME=1.3
rm -rf build && mkdir -p build/classes build/gen build/assets "$(dirname "$OUT")"

sed "s|@STORE_URL@|$STORE_URL|" Config.java.in > build/gen/Config.java
sed "s|@STORE_URL@|$STORE_URL|" android/assets/offline.html > build/assets/offline.html
cp android/AndroidManifest.xml build/AndroidManifest.xml
# Only a test build pointed at a plain http address may use unencrypted traffic.
case "$STORE_URL" in
  http://*) sed -i 's|usesCleartextTraffic="false"|usesCleartextTraffic="true"|' build/AndroidManifest.xml ;;
esac

aapt2 compile --dir android/res -o build/res.zip
# --warn-manifest-validation: this aapt2 predates the <queries> element.
aapt2 link -I "$ANDROID_JAR" --manifest build/AndroidManifest.xml -A build/assets \
  --warn-manifest-validation --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --java build/gen -o build/unsigned.apk build/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d build/classes \
  $(find android/src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && zip -qj unsigned.apk classes.dex)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out "$OUT" build/aligned.apk
rm -f "$OUT.idsig"
apksigner verify "$OUT"
echo "Built $OUT"
