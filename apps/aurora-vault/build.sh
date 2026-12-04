#!/usr/bin/env bash
# Builds the website (into ../../vault) and the signed APK (into ../../downloads).
# Needs: Node 22+, JDK 21 and the Android SDK (platform 35, build-tools 35) with ANDROID_HOME set.
# Signing: set KEYSTORE (path to the Aurora Vault upload key) and KEYSTORE_PASS. Keep both private and never commit them.
# Bump versionCode/versionName in android/app/build.gradle for every new release.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to your signing key file}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the signing key password}"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
mkdir -p ../../downloads
npm ci --silent --no-audit --no-fund
npm test
npm run build
rm -rf ../../vault && cp -r dist ../../vault
npx cap sync android
trap 'rm -f android/keystore.properties' EXIT
printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=aurora-vault\nkeyPassword=%s\n' "$(realpath "$KEYSTORE")" "$KEYSTORE_PASS" "$KEYSTORE_PASS" > android/keystore.properties
(cd android && ./gradlew --no-daemon -q assembleRelease)
cp android/app/build/outputs/apk/release/app-release.apk ../../downloads/aurora-vault.apk
"$ANDROID_HOME"/build-tools/35.0.0/apksigner verify --verbose ../../downloads/aurora-vault.apk
sha256sum ../../downloads/aurora-vault.apk
