#!/usr/bin/env bash
# Make a Cut Notes review copy: H.264 MP4, 720p on the short side, sized to fit the ~15 MB upload limit.
# Usage: ./review-copy.sh render.mov [out.mp4]
set -euo pipefail
in="${1:?usage: review-copy.sh <video> [out.mp4]}"
out="${2:-${in%.*}-cutnotes.mp4}"
command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null || {
  echo "ffmpeg is missing: brew install ffmpeg (Windows: winget install ffmpeg)" >&2; exit 1; }

dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
read -r w h < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$in" | tr x ' ')
# 14 MB budget minus 160 kbps of audio, capped at 6 Mbps
vb=$(awk -v d="$dur" 'BEGIN { v = int(14 * 8 * 1024 / d - 160); if (v > 6000) v = 6000; if (v < 150) v = 150; print v }')
if [ "$w" -le "$h" ]; then sc="scale=720:-2"; else sc="scale=-2:720"; fi

ffmpeg -v error -y -i "$in" -vf "$sc" -c:v libx264 -preset medium -pix_fmt yuv420p \
  -b:v "${vb}k" -maxrate "$((vb * 14 / 10))k" -bufsize "$((vb * 2))k" \
  -c:a aac -b:a 160k -movflags +faststart "$out"

size=$(wc -c < "$out" | tr -d ' ')
fps=$(ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate -of csv=p=0 "$out" | awk -F/ '{ printf "%.3f", ($2 ? $1/$2 : $1) }')
echo "$out  $((size / 1024 / 1024)) MB  fps=$fps"
[ "$size" -le $((15 * 1024 * 1024)) ] || echo "Still over 15 MB: give the user the full render's path to drop into the page." >&2
