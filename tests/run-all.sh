#!/bin/bash
# Build the fixture (demo data) into dist-test, serve it on 8090, run every test file.
cd "$(dirname "$0")/.." || exit 1
node build.mjs --data tests/fixture/data.json --out dist-test >/dev/null || exit 1
node build.mjs >/dev/null || exit 1   # real data -> dist (served on 8092 for real-data.js)
# start servers once (detached, no inherited stdout)
if ! curl -s -o /dev/null http://127.0.0.1:8090/; then setsid http-server dist-test/site -p 8090 -c-1 -s </dev/null >/dev/null 2>&1 & fi
if ! curl -s -o /dev/null http://127.0.0.1:8091/; then setsid node tests/server.js "$PWD/dist-test/site" 8091 </dev/null >/dev/null 2>&1 & fi
if ! curl -s -o /dev/null http://127.0.0.1:8092/; then setsid http-server dist/site -p 8092 -c-1 -s </dev/null >/dev/null 2>&1 & fi
sleep 1
fail=0
for t in ${@:-stage1 stage2 stage3 stage4 stage4b weather-error clock meeting walk-limit menu real-data}; do
  [ -f tests/$t.js ] || continue
  r=$(node tests/$t.js 2>&1); echo "$t: $(echo "$r" | grep -E '^===')"; echo "$r" | grep -E '^FAIL' ; echo "$r" | grep -q '^FAIL' && fail=1
done
exit $fail
