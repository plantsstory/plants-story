# out/<国>/ → サイト（作業フォルダで: sh copy.sh <repo>/wireframe）
for d in out/*/; do s=$(basename "$d"); [ -f "out/$s/lines.webp" ] || { echo "$s: lines.webp がまだ"; continue; }
  mkdir -p "$1/images/climate/$s" "$1/data/climate"; cp "out/$s/"*.webp "$1/images/climate/$s/"; cp "out/$s/data.json" "$1/data/climate/$s.json"; done
