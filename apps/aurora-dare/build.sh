#!/usr/bin/env bash
# Builds the website (into ../../dare) and the signed Android app (into ../../downloads/aurora-dare.apk).
# Needs: Node, aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=1
VERSION_NAME=1.0
SITE=https://aurora-empire.vercel.app
rm -rf build && mkdir -p build/classes ../../downloads
npm ci --silent --no-audit --no-fund

# 1. The website, served from /dare/ of the Prime Store site.
rm -rf out ../../dare
NEXT_PUBLIC_BASE_PATH=/dare NEXT_PUBLIC_SITE_URL="$SITE" NEXT_PUBLIC_CANONICAL_URL="$SITE/dare/" npm run build --silent
cp -r out ../../dare

# 2. The app's own copy of the game: top of its private address, with invites pointing at the website.
rm -rf out
NEXT_PUBLIC_BASE_PATH= NEXT_PUBLIC_PUBLIC_URL="$SITE/dare/" NEXT_PUBLIC_SITE_URL="$SITE" npm run build --silent
mkdir -p build/assets
cp -r out/. build/assets/
rm -f build/assets/sw.js
# Android build tools skip folders that start with an underscore, so the code folder is renamed.
mv build/assets/_next build/assets/nx
rm -rf out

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
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS \
  --out ../../downloads/aurora-dare.apk build/aligned.apk
rm -f ../../downloads/aurora-dare.apk.idsig
apksigner verify --verbose ../../downloads/aurora-dare.apk
