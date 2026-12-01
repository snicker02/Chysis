#!/bin/sh
# render every technique at low res; montage to $1
res=${2:-256}; secs=${3:-12}
i=0
for t in 'Flip cup' 'Dirty puddle' 'Tree ring' 'Swirl' 'Puddles' 'Swipe' 'Dutch bloom' 'String pull'; do
  i=$((i+1)); n=$(printf %02d $i)
  timeout 600 python3 tests/tune.py /tmp/tq_$n "$t" $res $secs $secs >/tmp/tq_$n.log 2>&1 && mv /tmp/tq_${n}_01.png /tmp/tech_$n.png
  echo "$t: $(head -1 /tmp/tq_$n.log)"
done
python3 tests/grid.py /tmp/tech 8 4 $1
