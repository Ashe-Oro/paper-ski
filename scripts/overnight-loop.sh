#!/usr/bin/env bash
# Paper Ski overnight build -> verify -> review loop.
# Builder: Claude Fable -> (cap) Claude Opus -> (cap) Codex.  Reviewer: Claude Opus -> (cap) Codex.
# Subscription CLIs only: API key env vars are unset. Never pushes. Commits only green rounds; agent-logs/ is gitignored.
# Stops at DEADLINE (default 2026-12-02 07:45 EST) or when agent-logs/STOP exists.
set -uo pipefail
unset OPENAI_API_KEY ANTHROPIC_API_KEY ROCAS_OPENAI_API_KEY ROCAS_PROJECT_OPENAI_API_KEY ANTHROPIC_AUTH_TOKEN
export PATH="$HOME/.local/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT" || exit 2
LOGS="$ROOT/agent-logs"; mkdir -p "$LOGS"
DIRECTION="$LOGS/ashe-direction.md"; STATE="$LOGS/loop-state.json"; LOG="$LOGS/loop.log"; STOPFILE="$LOGS/STOP"
DEADLINE="${DEADLINE:-$(date -d '2026-12-02 07:45 EST' +%s)}"
FABLE_MODEL="${FABLE_MODEL:-claude-fable-5-2}"; OPUS_MODEL="${OPUS_MODEL:-claude-opus-5-5}"
CLAUDE_EFFORT="${CLAUDE_EFFORT:-high}"; CODEX_EFFORT="${CODEX_EFFORT:-high}"
BUILD_TIMEOUT="${BUILD_TIMEOUT:-4800}"; FIX_TIMEOUT="${FIX_TIMEOUT:-2400}"; REVIEW_TIMEOUT="${REVIEW_TIMEOUT:-1500}"
CAP_RETRY_SECS="${CAP_RETRY_SECS:-5400}"   # re-try a capped tier after 90 min (5-hour windows roll)
MAX_FIX="${MAX_FIX:-2}"
log(){ echo "[$(date '+%F %T %Z')] $*" >> "$LOG"; }
now(){ date +%s; }
left(){ echo $(( DEADLINE - $(now) )); }
should_stop(){ [ -e "$STOPFILE" ] || [ "$(left)" -le 300 ]; }

# ---- state ---------------------------------------------------------------
[ -f "$STATE" ] || echo '{}' > "$STATE"
setstate(){ # setstate key=json-value ...
  python3 - "$STATE" "$@" <<'PY'
import json,sys,datetime,os
p=sys.argv[1]
try: d=json.load(open(p))
except Exception: d={}
for kv in sys.argv[2:]:
    k,v=kv.split('=',1)
    try: d[k]=json.loads(v)
    except Exception: d[k]=v
d['updated_at']=datetime.datetime.now().astimezone().isoformat(timespec='seconds')
json.dump(d,open(p+'.tmp','w'),indent=2); os.replace(p+'.tmp',p)
PY
}
getstate(){ python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); v=d.get(sys.argv[2]); print("" if v is None else v)' "$STATE" "$1"; }
setstate pid=$$ status='"starting"' deadline="\"$(date -d @"$DEADLINE" '+%F %T %Z')\""
[ -n "$(getstate fable_capped)" ] || setstate fable_capped=false opus_capped=false fable_capped_at=0 opus_capped_at=0
trap 'setstate status="\"stopped (signal)\""; log "signal: exiting"; kill 0 2>/dev/null; exit 0' TERM INT

capped(){ # capped fable|opus -> 0 if still considered capped
  local c at; c="$(getstate ${1}_capped)"; at="$(getstate ${1}_capped_at)"; at="${at:-0}"
  if [ "$c" = "True" ]; then
    if [ $(( $(now) - ${at%.*} )) -ge "$CAP_RETRY_SECS" ]; then setstate ${1}_capped=false; log "$1: cap retry window passed, trying again"; return 1; fi
    return 0
  fi; return 1
}
is_cap_text(){ grep -qiE "usage limit|rate.?limit|limit reached|hit your limit|quota|too many requests|\b429\b|credit balance|out of credits|exceeded|limit will reset|resets at" "$@" 2>/dev/null; }

# run_claude MODEL PROMPT_FILE OUT_PREFIX TIMEOUT MODE(build|review)  -> rc 0 ok, 3 capped, 1 other failure
run_claude(){
  local model="$1" pf="$2" out="$3" tmo="$4" mode="$5" t
  t=$(( tmo < $(left) - 120 ? tmo : $(left) - 120 )); [ "$t" -gt 60 ] || return 1
  local perm=(--dangerously-skip-permissions)
  [ "$mode" = review ] && perm=(--permission-mode default --allowedTools "Read,Glob,Grep,Bash(ls:*),Bash(git log:*),Bash(git diff:*),Bash(cat:*)")
  log "claude $model ($mode, timeout ${t}s) -> $out.json"
  ( cd "$ROOT" && setsid timeout --kill-after=30 "$t" claude -p --model "$model" --effort "$CLAUDE_EFFORT" --output-format json \
      --no-session-persistence "${perm[@]}" < "$pf" > "$out.json" 2> "$out.stderr" ); local rc=$?
  python3 - "$out.json" "$out.md" <<'PY' ; local prc=$?
import json,sys
try: d=json.load(open(sys.argv[1]))
except Exception: sys.exit(2)
open(sys.argv[2],'w').write(str(d.get('result') or ''))
print('models', list((d.get('modelUsage') or {}).keys()), 'cost', d.get('total_cost_usd'), file=sys.stderr)
sys.exit(1 if d.get('is_error') else 0)
PY
  if [ "$rc" = 0 ] && [ "$prc" = 0 ]; then return 0; fi
  if is_cap_text "$out.json" "$out.stderr" "$out.md"; then log "claude $model: usage cap detected (rc=$rc)"; return 3; fi
  log "claude $model: failed rc=$rc parse=$prc ($(tail -c 300 "$out.stderr" 2>/dev/null | tr '\n' ' '))"; return 1
}
# run_codex PROMPT_FILE OUT_PREFIX TIMEOUT MODE [images...]
run_codex(){
  local pf="$1" out="$2" tmo="$3" mode="$4"; shift 4; local t imgs=()
  t=$(( tmo < $(left) - 120 ? tmo : $(left) - 120 )); [ "$t" -gt 60 ] || return 1
  for i in "$@"; do imgs+=(-i "$i"); done
  local sb=workspace-write; [ "$mode" = review ] && sb=read-only
  log "codex ($mode, timeout ${t}s) -> $out.md"
  ( cd "$ROOT" && setsid timeout --kill-after=30 "$t" codex exec --sandbox "$sb" --skip-git-repo-check -c "model_reasoning_effort=\"$CODEX_EFFORT\"" \
      -o "$out.md" "${imgs[@]}" -- - < "$pf" > "$out.log" 2>&1 ); local rc=$?
  [ "$rc" = 0 ] && [ -s "$out.md" ] && return 0
  is_cap_text "$out.log" && { log "codex: usage cap detected"; return 3; }
  log "codex failed rc=$rc"; return 1
}

# builder chain: Fable -> Opus -> Codex. Sets ACTIVE_BUILDER.
build_step(){ # PROMPT_FILE OUT_PREFIX TIMEOUT
  local pf="$1" out="$2" tmo="$3" rc
  if ! capped fable; then
    ACTIVE_BUILDER="fable"; setstate active_builder='"fable ('"$FABLE_MODEL"')"'
    run_claude "$FABLE_MODEL" "$pf" "$out-fable" "$tmo" build; rc=$?
    [ $rc = 0 ] && return 0
    [ $rc = 3 ] && setstate fable_capped=true fable_capped_at=$(now)
    [ $rc = 1 ] && log "fable failed (non-cap); falling through to opus for this step"
  fi
  should_stop && return 1
  if ! capped opus; then
    ACTIVE_BUILDER="opus"; setstate active_builder='"opus ('"$OPUS_MODEL"')"'
    run_claude "$OPUS_MODEL" "$pf" "$out-opus" "$tmo" build; rc=$?
    [ $rc = 0 ] && return 0
    [ $rc = 3 ] && setstate opus_capped=true opus_capped_at=$(now)
  fi
  should_stop && return 1
  ACTIVE_BUILDER="codex"; setstate active_builder='"codex"'
  run_codex "$pf" "$out-codex" "$tmo" build; rc=$?
  [ $rc = 3 ] && { log "ALL builders capped; sleeping 20 min"; setstate status='"all builders capped, waiting"'; sleep 1200; }
  return $rc
}

verify_round(){ # DIR -> 0 if green; writes verify-summary.md
  local d="$1" ok=0
  ( npm test > "$d/test.log" 2>&1 ) && T=true || { T=false; ok=1; }
  ( npm run build > "$d/build.log" 2>&1 ) && B=true || { B=false; ok=1; }
  P=false
  if [ "$B" = true ]; then ( timeout 420 node scripts/verify-play.mjs "$d" > "$d/verify.log" 2>&1 ) && P=true || ok=1; else ok=1; fi
  { echo "tests_passed=$T build_passed=$B playwright_passed=$P"; echo; echo "## test tail"; tail -25 "$d/test.log"; echo; echo "## build tail"; tail -15 "$d/build.log";
    echo; echo "## playwright"; cat "$d/verify.log" 2>/dev/null | tail -60; } > "$d/verify-summary.md"
  setstate tests_passed=$T build_passed=$B playwright_passed=$P
  log "verify $d: tests=$T build=$B playwright=$P"
  return $ok
}

write_build_prompt(){ # N DIR
  local n="$1" d="$2" pf="$2/build-prompt.md"
  {
    echo "# Paper Ski — round $n builder task"
    echo "You are the builder in an autonomous overnight loop for Ashe's papercraft downhill skiing game in $ROOT."
    echo "Read BRIEF.md fully first (it is the spec, including the camera and NO-BLUR rules and the window.__game test-hook contract)."
    echo "Look at the draft concept art: $(ls "$ROOT"/concept/*.png 2>/dev/null | tr '\n' ' ') (open them with your image/Read tool). Use the papercraft skill in .claude/skills/papercraft, but the brief wins: NO tilt-shift, NO blur, NO vignette."
    echo
    [ -f "$DIRECTION" ] && { echo "## Ashe's pinned creative direction (highest priority after keeping things working)"; cat "$DIRECTION"; echo; }
    if [ "$n" = 1 ] && [ -z "$(git log --oneline -1 -- src/main.js 2>/dev/null)" ]; then
      echo "## Goal: build playable v1 from the scaffold"
      echo "Create index.html + src/ game modules (keep src/papercraft/lib and src/harness.js as the kit; adapt or import as needed). Implement everything in BRIEF.md 'Gameplay v1', the Mario Kart-style chase camera with gentle carving sway, all controls, mobile buttons, the test hook, and Vitest unit tests for the pure logic. Set package.json version to 1.0.0 and add a CHANGELOG.md entry for 1.0.0. Write a short README.md (controls, run commands)."
    else
      echo "## Goal for this round"
      echo "Make the highest-impact improvements listed below, in order, without breaking anything that works. Then bump package.json version (minor for a feature milestone, patch for polish) and add a CHANGELOG.md entry describing what a player will notice."
      [ -f "$LOGS/next-priorities.md" ] && { echo; echo "### Reviewer's priorities from the previous round"; cat "$LOGS/next-priorities.md"; }
      [ -n "${PREV_DIR:-}" ] && [ -f "$PREV_DIR/verify-summary.md" ] && { echo; echo "### Previous round verification"; head -80 "$PREV_DIR/verify-summary.md"; }
      if [ -n "$(git status --porcelain)" ]; then echo; echo "NOTE: the working tree has uncommitted changes from a round that did not go green. Fix them first (read the verification above), or revert what is broken."; fi
    fi
    echo
    echo "## Definition of done (the loop checks these, you should too before stopping)"
    echo "1. npm test passes. 2. npm run build passes. 3. node scripts/verify-play.mjs $d/builder-check passes (reads dist/, so build first) — it tests Left/Right/A/D, Up/W, Down/S, Space, the chase camera, no-blur lens contract, zero console errors, and captures screenshots. Look at the screenshots it writes and fix what looks wrong."
    echo "Do NOT edit scripts/verify-play.mjs, scripts/overnight-loop.sh or anything in agent-logs/ except $d. Do not git commit (the loop commits). One build/test/browser at a time; stop any servers you start."
    echo "Finish with a short summary: what changed, what you verified, known issues."
  } > "$pf"; echo "$pf"
}
write_fix_prompt(){ # N DIR TRY
  local pf="$2/fix-prompt-$3.md"
  { echo "# Paper Ski — round $1 fix attempt $3"
    echo "The loop's verification of $ROOT failed. Read BRIEF.md (spec + test-hook contract) and the failure report below, fix the root causes in the game code (never weaken scripts/verify-play.mjs or the tests' intent), then re-run npm test, npm run build and node scripts/verify-play.mjs $2/fix-check-$3 until they pass. Do not commit."
    echo; cat "$2/verify-summary.md"; } > "$pf"; echo "$pf"
}
write_review_prompt(){ # N DIR
  local pf="$2/review-prompt.md"
  { echo "# Paper Ski — round $1 review"
    echo "You are the art director + game-feel reviewer for Ashe's papercraft downhill skiing game in $ROOT (spec: BRIEF.md; concept art: concept/*.png)."
    echo "Open and LOOK at these real gameplay screenshots from this round: $(ls "$2"/*.png 2>/dev/null | tr '\n' ' ')"
    echo "Also skim the code (src/) and git log/diff for this round. Verification result:"; head -40 "$2/verify-summary.md"
    [ -f "$DIRECTION" ] && { echo; echo "## Ashe's pinned creative direction (judge against this; your priorities must push the game toward it)"; cat "$DIRECTION"; }
    echo
    echo "Write your review in Markdown with exactly these sections:"
    echo "## Scores (1-10 each, one line of reasoning each): gameplay, arcade juice (Burnout/NFL Blitz energy: boost, callouts, combos, big air, impacts, SFX), visuals, controls, papercraft craft, camera (Mario Kart chase + gentle sway), no-blur crispness"
    echo "## What works"
    echo "## Next priorities"
    echo "A numbered list of 3-6 concrete, high-impact, buildable-in-one-round changes for the next builder, most important first, each with file/area hints and how to verify. Broken or ugly things first. When the basics are solid, favour Ashe's arcade direction (turbo meter, NEAR MISS/GATE SMASH/BIG AIR callouts, combo multipliers, explosive air + landing shockwaves, speed FOV + crisp paper rush lines, punchy SFX), then: better carving feel and edge grip, snow spray, pop-up alpine props on hinges, jump tricks and ramps/moguls, multiple runs/difficulty, crisp morning / golden-hour / snowfall paper lighting variations, synthesized paper audio, ghost run + local leaderboard, polished mobile touch controls, title/finish card craft."
    echo "Keep NO blur, Mario Kart chase camera, pure handmade papercraft (no GLB/asset packs) and the test-hook contract as hard constraints. Do not edit files."
    echo "Be a tough judge: 9+ means it truly looks amazing and is a blast to play, ready to show Ashe."
    echo "End your review with ONE final machine-readable line exactly like: SCORES_JSON: {\"gameplay\": 7, \"arcade\": 6, \"visuals\": 7, \"controls\": 8, \"papercraft\": 7, \"camera\": 8, \"crisp\": 9}"
  } > "$pf"; echo "$pf"
}
review_step(){ # N DIR -> writes DIR/review.md
  local pf; pf="$(write_review_prompt "$1" "$2")"; local rc=1
  if ! capped opus; then run_claude "$OPUS_MODEL" "$pf" "$2/review-opus" "$REVIEW_TIMEOUT" review; rc=$?
    [ $rc = 3 ] && setstate opus_capped=true opus_capped_at=$(now)
    [ $rc = 0 ] && cp "$2/review-opus.md" "$2/review.md" && REVIEWER=opus; fi
  if [ $rc != 0 ] && ! should_stop; then run_codex "$pf" "$2/review-codex" "$REVIEW_TIMEOUT" review "$2"/*.png; rc=$?
    [ $rc = 0 ] && cp "$2/review-codex.md" "$2/review.md" && REVIEWER=codex; fi
  return $rc
}

# ---- main ----------------------------------------------------------------
log "loop start pid=$$ deadline=$(date -d @"$DEADLINE" '+%F %T %Z')"
n=$(( $(getstate round || echo 0) + 0 )) 2>/dev/null || n=0
PREV_DIR=""; [ "$n" -gt 0 ] && PREV_DIR="$LOGS/round-$n"
while ! should_stop; do
  n=$((n+1)); D="$LOGS/round-$n"; mkdir -p "$D"
  setstate round=$n status='"building"'
  log "=== round $n ==="
  /home/box/bin/llm-usage --fresh > "$D/usage-before.txt" 2>&1
  pf="$(write_build_prompt "$n" "$D")"
  build_step "$pf" "$D/build" "$BUILD_TIMEOUT"; brc=$?
  echo "$ACTIVE_BUILDER" > "$D/builder.txt"
  should_stop && { log "stop requested/deadline during build"; break; }
  setstate status='"verifying"'
  green=1; verify_round "$D" && green=0
  for ((f=1; green!=0 && f<=MAX_FIX; f++)); do
    should_stop && break
    setstate status="\"fixing (attempt $f)\""
    fp="$(write_fix_prompt "$n" "$D" "$f")"; build_step "$fp" "$D/fix-$f" "$FIX_TIMEOUT"
    verify_round "$D" && green=0
  done
  shots="$(ls "$D"/*.png 2>/dev/null | python3 -c 'import sys,json; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))')"
  setstate latest_screenshots="$shots"
  if [ $green = 0 ]; then
    git add -A
    if git ls-files --cached | grep -qE '^(agent-logs|node_modules|dist)/'; then log "refusing to commit ignored dirs"; git reset -q; else
      ver="$(node -p 'require("./package.json").version')"
      git -c user.name="Paper Ski Loop" -c user.email="loop@paper-ski.local" commit -q -m "Round $n: v$ver ($ACTIVE_BUILDER build, verified green)" && log "committed $(git rev-parse --short HEAD) v$ver"
      setstate last_commit="\"$(git rev-parse --short HEAD) v$ver\"" last_green_round=$n
    fi
  else log "round $n not green; leaving changes uncommitted for the next round to fix"; fi
  should_stop && break
  setstate status='"reviewing"'
  REVIEWER=""
  if [ -n "$(ls "$D"/*.png 2>/dev/null)" ] && review_step "$n" "$D"; then
    sed -n '/^## Next priorities/,$p' "$D/review.md" > "$D/next-priorities.md"
    [ -s "$D/next-priorities.md" ] || cp "$D/review.md" "$D/next-priorities.md"
    { echo "> Pinned: also follow agent-logs/ashe-direction.md (Ashe's arcade direction) — it is never overwritten by reviews."; echo; cat "$D/next-priorities.md"; } > "$LOGS/next-priorities.md"
    summ="$(sed -n '/^## Scores/,/^## What works/p' "$D/review.md" | head -12 | python3 -c 'import sys,json; print(json.dumps(sys.stdin.read().strip()[:1200]))')"
    setstate latest_review_summary="$summ" latest_review="\"$D/review.md\"" last_reviewer="\"$REVIEWER\""
    sc="$(grep -oE 'SCORES_JSON: *\{.*\}' "$D/review.md" | tail -1 | sed 's/^SCORES_JSON: *//')"
    if [ -n "$sc" ] && echo "$sc" | python3 -c 'import json,sys; json.load(sys.stdin)' 2>/dev/null; then
      setstate latest_scores="$sc"
      hp="$(echo "$sc" | python3 -c 'import json,sys; d=json.load(sys.stdin); fun=min(d.get("gameplay",0),d.get("arcade",0)); print("yes" if d.get("visuals",0)>=9 and fun>=9 and (REVIEWER_OK:=True) else "no")')"
      if [ "$hp" = yes ] && [ $green = 0 ] && [ "$(getstate phase1_high_polish)" != "True" ]; then
        setstate phase1_high_polish=true phase1_high_polish_round=$n phase1_high_polish_at="\"$(date '+%F %T %Z')\"" phase2_ready=true \
          phase2_note='"Phase 1 hit >=9 visuals+fun. Routine may start ThreeJS Assets ski-resort pack version in /workspace/ski-resort-3d (separate project)."'
        log "PHASE 1 HIGH-POLISH reached in round $n: $sc"
      fi
    fi
  else
    log "review skipped/failed; next round uses verification output"
    { echo "## Next priorities"; echo "1. Make verification green. Failures:"; head -60 "$D/verify-summary.md"; } > "$LOGS/next-priorities.md"
  fi
  /home/box/bin/llm-usage --fresh > "$D/usage-after.txt" 2>&1
  PREV_DIR="$D"
  setstate status='"round complete"'
  log "round $n done (green=$([ $green = 0 ] && echo yes || echo no))"
done
setstate status="\"finished ($( [ -e "$STOPFILE" ] && echo stopfile || echo deadline))\""
log "loop finished"
