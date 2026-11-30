#!/usr/bin/env bash
# Joins the seven build clips into the film the homepage hero scrubs through.
#   tools/make-build-film.sh clip1.mp4 clip2.mp4 ... clip7.mp4     (in step order)
# Each clip is one step, so the joined film shows step k at k/7 of its length, which is what
# public/assets/home/home.js expects. Each 5 s clip is sampled down to 30 frames (the scroll
# stretches it back out) with a keyframe every 3 frames so it seeks smoothly; audio is dropped. Needs ffmpeg. Then run: node build.js
set -euo pipefail
[ "$#" -ge 2 ] || { echo "need the clips, in film order" >&2; exit 1; }
out="$(cd "$(dirname "$0")/.." && pwd)/public/assets/home/build"
inputs=(); filter=""
n=0
for f in "$@"; do inputs+=(-i "$f"); filter+="[$n:v]trim=duration=5,setpts=(PTS-STARTPTS)/4,fps=24,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1[v$n];"; n=$((n+1)); done
cat=""; for ((i=0; i<$#; i++)); do cat+="[v$i]"; done
ffmpeg -y -v error "${inputs[@]}" -filter_complex "${filter}${cat}concat=n=$#:v=1:a=0,format=yuv420p,split=2[a][b];[b]scale=640:360[c]" \
  -map "[a]" -an -c:v libx264 -g 3 -crf 30 -preset slow -movflags +faststart "$out/build.mp4" \
  -map "[c]" -an -c:v libx264 -g 3 -crf 31 -preset slow -movflags +faststart "$out/build-small.mp4"
ls -la "$out"/build*.mp4
