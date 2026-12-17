#!/usr/bin/env bash
# Builds the website (into ../../cinema) and the signed Android app (into ../../downloads/aurora-cinema.apk).
# Needs: Node, aapt2, javac, dalvik-exchange, zipalign, apksigner and an android.jar.
#   Ubuntu: apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private and never commit them.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
VERSION_CODE=3
VERSION_NAME=1.2
export VITE_PUBLIC_URL=https://aurora-empire.vercel.app/cinema/
# Primegram's Supabase project. The anon key is public by design (row-level security protects the data).
export VITE_SUPABASE_URL=https://nrtvvddlnreqskzqksss.supabase.co
export VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA
rm -rf build && mkdir -p build/classes ../../downloads
npm ci --silent --no-audit --no-fund

# 1. The website, served from /cinema/ of the Prime Store site.  2. The app's own copy, at the top of its private address.
npm run build:web --silent
npm run build:app --silent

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
  --out ../../downloads/aurora-cinema.apk build/aligned.apk
rm -f ../../downloads/aurora-cinema.apk.idsig
apksigner verify --verbose ../../downloads/aurora-cinema.apk
