#!/usr/bin/env bash
# Renderiza os anúncios do portal (HyperFrames, sem som) no runner do GitHub Actions.
# Saída: public/ads/<slug>.mp4 (H.264 yuv420p, faststart, sem áudio) + public/ads/<slug>.jpg (pôster) + qa/<slug>-{1,2,3}.jpg
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
OUT="$ROOT/../../public/ads"; QA="$ROOT/qa"; CACHE="${RUNNER_TEMP:-/tmp}/clips"
mkdir -p "$OUT" "$QA" "$CACHE"
ONLY="${ONLY:-}"
python3 - "$ROOT/ads_manifest.json" > "$CACHE/lista.tsv" <<'PY'
import json,sys
for m in json.load(open(sys.argv[1])): print(f'{m["slug"]}\t{m["clip_url"]}')
PY
while IFS=$'\t' read -r slug url <&3; do
  [ -n "$ONLY" ] && [[ "$slug" != *"$ONLY"* ]] && continue
  src="$CACHE/$(basename "$url")"
  [ -s "$src" ] || curl -sSfL -A "Mozilla/5.0" -o "$src" "$url"
  work="${RUNNER_TEMP:-/tmp}/work/$slug"; rm -rf "$work"; mkdir -p "$work/assets"
  cp -R "$ROOT/ads/$slug/." "$work/"; cp "$ROOT/shared/"* "$work/assets/"
  # keyframes densos para a busca quadro a quadro; sem áudio
  ffmpeg -nostdin -v error -y -i "$src" -t 6.5 -an -vf "fps=30,scale=-2:720" -c:v libx264 -preset veryfast -crf 18 -g 15 -pix_fmt yuv420p "$work/assets/clip.mp4"
  (cd "$work" && npx --yes hyperframes@0.10.11 check . --json > "$QA/$slug-check.json" || true)
  (cd "$work" && npx --yes hyperframes@0.10.11 render . -o "$work/raw.mp4" --quality delivery --workers 2 --chroma-subsampling 420 --quiet)
  ffmpeg -nostdin -v error -y -i "$work/raw.mp4" -an -c:v libx264 -profile:v main -level:v 4.0 -preset slow -crf 25 -pix_fmt yuv420p -movflags +faststart "$OUT/$slug.mp4"
  ffmpeg -nostdin -v error -y -ss 2.4 -i "$OUT/$slug.mp4" -frames:v 1 -q:v 4 "$OUT/$slug.jpg"
  i=1; for t in 1.8 4.9 7.4; do ffmpeg -nostdin -v error -y -ss $t -i "$OUT/$slug.mp4" -frames:v 1 -vf "scale=iw/2:-2" -q:v 5 "$QA/$slug-$i.jpg"; i=$((i+1)); done
  bad=$(ffmpeg -nostdin -v error -i "$OUT/$slug.mp4" -f null - 2>&1 || true)
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$slug.mp4")
  aud=$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$OUT/$slug.mp4" | wc -l)
  echo "$slug dur=$dur audio=$aud bytes=$(stat -c%s "$OUT/$slug.mp4") decode_errors=${#bad}"
done 3< "$CACHE/lista.tsv"
