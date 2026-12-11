#!/usr/bin/env bash
# Builds Aurora AI into ../../ai (served at /ai/) and puts Aurora's artwork where Primegram's code expects it (/aurora/, /forge/).
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci
npm run build
rm -rf ../../aurora ../../forge
cp -r site-root/aurora site-root/forge ../../
echo "Built ai/, aurora/ and forge/"
