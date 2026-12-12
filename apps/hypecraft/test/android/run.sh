#!/usr/bin/env bash
# Runs LinksTest on a plain JVM: MainActivity compiled against android.jar, with a stand-in Uri loaded first.
set -euo pipefail
cd "$(dirname "$0")"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
javac -nowarn -d "$out/fake" fake/android/net/Uri.java
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$out/app" $(find ../../android/src -name '*.java') 2>/dev/null
javac -nowarn -cp "$out/fake:$out/app" -d "$out/test" LinksTest.java
java -cp "$out/fake:$out/app:$out/test:$ANDROID_JAR" LinksTest
