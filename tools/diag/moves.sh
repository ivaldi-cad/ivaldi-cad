for s in "1366 768" "2560 1440"; do for d in "Bed King" "Conference" "Vanity Wall"; do node tools/diag/move.mjs $s "$d" || { echo "STOPPED at $s $d"; exit 1; }; done; done
