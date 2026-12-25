#!/usr/bin/env bash
# Builds the signed Nuron APK into ../../downloads/aurora-chat.apk.
# The app opens the live web app (https://auroraprime.co.ke/chat/), so web updates reach it without a new APK.
# Signing: set KEYSTORE (path) and KEYSTORE_PASS. Keep both private, never commit them, and sign every update with the same key.
# Push notifications: put the Firebase config for ke.co.primegramx.nuron at apps/aurora-chat/google-services.json
# (Firebase console, Project settings, Your apps). Without it the app is built without push. Needs python3 and internet.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
PACKAGE=ke.co.primegramx.nuron
VERSION_CODE=11
VERSION_NAME=1.10
GOOGLE_SERVICES="${GOOGLE_SERVICES:-google-services.json}"
rm -rf build-apk && mkdir -p build-apk/classes build-apk/gen build-apk/res ../../downloads

MANIFEST=android/AndroidManifest.xml
RES_JAR="$ANDROID_JAR"
LINK=() ; LIBS=() ; SRC=(android/src)
if [ -f "$GOOGLE_SERVICES" ]; then
  [ -d build-push/lib ] || { mkdir -p build-push; (cd build-push && python3 ../push/resolve.py); }
  [ -f build-push/r8.jar ] || curl -fsS -o build-push/r8.jar https://dl.google.com/dl/android/maven2/com/android/tools/r8/8.5.35/r8-8.5.35.jar
  # Firebase's libraries use newer Android attributes than the API 23 jar has, so resources are linked against API 30.
  RES_JAR=build-push/android-all-11.jar
  [ -f "$RES_JAR" ] || curl -fsS -o "$RES_JAR" https://repo1.maven.org/maven2/org/robolectric/android-all/11-robolectric-6757853/android-all-11-robolectric-6757853.jar
  PACKAGES= ; DIRS=()
  for f in build-push/lib/*.aar; do
    d="build-apk/aar/$(basename "$f" .aar)"; mkdir -p "$d"; unzip -q "$f" -d "$d"; DIRS+=("$d")
    [ -f "$d/classes.jar" ] && LIBS+=("$d/classes.jar")
    if [ -d "$d/res" ]; then
      zip="build-apk/res/$(basename "$d").zip"; aapt2 compile --dir "$d/res" -o "$zip"; LINK+=(-R "$zip")
      PACKAGES="$PACKAGES:$(grep -o 'package="[^"]*"' "$d/AndroidManifest.xml" | cut -d'"' -f2)"
    fi
  done
  for f in build-push/lib/*.jar; do LIBS+=("$f"); done
  mkdir -p build-apk/push-res/values
  python3 push/values.py "$GOOGLE_SERVICES" "$PACKAGE" build-apk/push-res/values/firebase.xml
  aapt2 compile --dir build-apk/push-res -o build-apk/res/firebase.zip; LINK+=(-R build-apk/res/firebase.zip)
  python3 push/manifest.py android/AndroidManifest.xml build-apk/AndroidManifest.xml "${DIRS[@]}"
  MANIFEST=build-apk/AndroidManifest.xml
  LINK+=(--extra-packages "${PACKAGES#:}" --java build-apk/gen)
  SRC+=(push/src)
else
  echo "No $GOOGLE_SERVICES: building without push notifications."
fi

aapt2 compile --dir android/res -o build-apk/app-res.zip
aapt2 link -I "$RES_JAR" --manifest "$MANIFEST" --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --auto-add-overlay \
  -o build-apk/unsigned.apk build-apk/app-res.zip ${LINK[@]+"${LINK[@]}"}

CP=$(IFS=:; echo "${LIBS[*]-}")
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$CP" -d build-apk/classes $(find "${SRC[@]}" build-apk/gen -name '*.java')
if [ -f "$GOOGLE_SERVICES" ]; then
  java -cp build-push/r8.jar com.android.tools.r8.D8 --release --min-api 24 --lib "$ANDROID_JAR" --output build-apk \
    ${LIBS[@]+"${LIBS[@]}"} $(find build-apk/classes -name '*.class')
else
  dalvik-exchange --dex --min-sdk-version=24 --output=build-apk/classes.dex build-apk/classes
fi
(cd build-apk && zip -qj unsigned.apk classes*.dex)
zipalign -f -p 4 build-apk/unsigned.apk build-apk/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out ../../downloads/aurora-chat.apk build-apk/aligned.apk
rm -f ../../downloads/aurora-chat.apk.idsig
apksigner verify --verbose ../../downloads/aurora-chat.apk
rm -rf build-apk
