#!/usr/bin/env bash
# Temporary: saves a few real answers from Wikimedia Commons, to build the free song search against.
set -u
mkdir -p out/probe
AGENT="AuroraStudio/0.6 (https://aurora-empire.vercel.app/; support@primegramx.co.ke) Android"
n=0
for words in "music" "afrobeat" "piano instrumental" "hip hop beat" "gospel song" "kenya music"; do
  n=$((n + 1))
  curl -sS --max-time 40 -A "$AGENT" -G https://commons.wikimedia.org/w/api.php \
    --data-urlencode action=query --data-urlencode format=json --data-urlencode formatversion=2 \
    --data-urlencode generator=search --data-urlencode "gsrsearch=$words filetype:audio filesize:>500" \
    --data-urlencode gsrnamespace=6 --data-urlencode gsrlimit=30 \
    --data-urlencode prop=imageinfo --data-urlencode "iiprop=url|size|mime|extmetadata" \
    --data-urlencode "iiextmetadatafilter=LicenseShortName|License|LicenseUrl|Artist|ObjectName|Attribution|AttributionRequired|Restrictions|NonFree|Credit" \
    -D "out/probe/$n.headers" -o "out/probe/$n.json"
  echo "$n $words" >> out/probe/queries.txt
  sleep 2
done
url=$(python3 -c "import json;p=json.load(open('out/probe/1.json'))['query']['pages'];print(p[0]['imageinfo'][0]['url'])")
curl -sS --max-time 40 -A "$AGENT" -I "$url" > out/probe/download.headers
echo "$url" > out/probe/download.url
