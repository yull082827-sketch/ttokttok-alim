#!/bin/bash
# GoatCounter 읽기 전용 토큰을 이 컴퓨터의 .env.goatcounter 에만 저장한다 (git 에 올라가지 않음).
# 붙여 넣은 글자는 화면에 보이지 않는다.
set -u
cd "$(dirname "$0")/.." || exit 1
FILE=.env.goatcounter
printf '토큰을 붙여 넣고 Enter 를 누르세요 (화면에는 보이지 않아요): '
IFS= read -rs T; echo
T=$(printf '%s' "$T" | tr -d '[:space:]')
if [[ ! "$T" =~ ^[A-Za-z0-9_-]{20,}$ ]]; then echo "토큰 모양이 아니에요. 저장하지 않았어요. 다시 실행해 주세요."; exit 1; fi
OLD=""; [ -f "$FILE" ] && OLD=$(cat "$FILE")
(umask 077; printf 'GOATCOUNTER_TOKEN=%s\n' "$T" > "$FILE"); chmod 600 "$FILE"; unset T
if node --env-file="$FILE" scripts/visitors.ts; then
  echo; echo "등록 완료. 이제 매일 18시 점검 때 방문자 수가 일지에 적혀요."
else
  if [ -n "$OLD" ]; then printf '%s\n' "$OLD" > "$FILE"; else rm -f "$FILE"; fi
  echo "숫자를 읽지 못해 저장을 취소했어요."; exit 1
fi
