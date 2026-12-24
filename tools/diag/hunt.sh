# The circle run again and again until an Enter is late: hunt.sh <rounds> <trips> "<settings>" ["<settings>" ...], one browser at a time.
# Each round takes every setting once, so all of them meet the same hour of the same computer. One line a run in out/gpu/hunt.txt.
rounds=$1; trips=$2; shift 2; mkdir -p out/gpu
for k in $(seq "$rounds"); do for s in "$@"; do
  [ -e out/gpu/stop ] && { echo "stopped by hand" >> out/gpu/hunt.txt; exit 0; }
  env $s node tools/diag/circle.mjs ${MODE:-trip} "$trips" > out/gpu/last.txt 2>&1; code=$?
  echo "$(date -u +%H:%M:%S) [$s] ${MODE:-trip} $trips exit $code: $(grep -c 'LATE' out/gpu/last.txt) late | $(grep ' done ' out/gpu/last.txt | cut -d'|' -f1-3)" >> out/gpu/hunt.txt
  if [ $code != 0 ] || grep -q LATE out/gpu/last.txt; then cp out/gpu/last.txt "out/gpu/caught-$(date -u +%H%M%S).txt"; exit 1; fi
done; done
