#!/usr/bin/env bash
# עושים שכל – one-time setup of the reminder service on YOUR Cloudflare account (free plan is enough).
# Run from this folder:  bash setup.sh
# It: signs you in, creates the storage, creates the VAPID keys, deploys, and prints what to send back.
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "צריך Node.js 18 ומעלה (sudo apt install nodejs npm, או nvm)"; exit 1; }
W="npx --yes wrangler@4"

echo "▶ 1/5 התחברות ל-Cloudflare (ייפתח דפדפן)"
$W whoami >/dev/null 2>&1 || $W login

if grep -q REPLACE_WITH_KV_ID wrangler.toml; then
  echo "▶ 2/5 יצירת אחסון (KV)"
  out=$($W kv namespace create SUBS 2>&1); echo "$out"
  id=$(printf '%s' "$out" | grep -oE '[0-9a-f]{32}' | head -1)
  [ -n "$id" ] || { echo "לא מצאתי את מזהה ה-KV בפלט – אפשר להעתיק אותו ידנית ל-wrangler.toml"; exit 1; }
  sed -i "s/REPLACE_WITH_KV_ID/$id/" wrangler.toml
else echo "▶ 2/5 האחסון כבר קיים"; fi

NEWKEY=0
if grep -q REPLACE_WITH_VAPID_PUBLIC wrangler.toml; then
  echo "▶ 3/5 יצירת מפתחות VAPID"
  node gen-vapid.mjs > .vapid.json
  pub=$(node -e "process.stdout.write(require('./.vapid.json').publicKey)")
  sed -i "s|REPLACE_WITH_VAPID_PUBLIC|$pub|" wrangler.toml
  NEWKEY=1
else echo "▶ 3/5 המפתחות כבר קיימים"; fi

echo "▶ 4/5 העלאה"
dep=$($W deploy 2>&1); echo "$dep"
url=$(printf '%s' "$dep" | grep -oE 'https://[a-z0-9.-]+\.workers\.dev' | head -1)

if [ "$NEWKEY" = 1 ]; then
  echo "▶ 5/5 שמירת המפתח הפרטי כסוד בענן (לא נשמר בקוד)"
  node -e "process.stdout.write(JSON.stringify(require('./.vapid.json').privateJwk))" | $W secret put VAPID_PRIVATE_JWK
  rm -f .vapid.json
else echo "▶ 5/5 הסוד כבר שמור"; fi

pub=$(grep -oE 'VAPID_PUBLIC = "[^"]+"' wrangler.toml | cut -d'"' -f2)
echo
echo "✓ מוכן. לשלוח את שתי השורות האלה (אין בהן סוד):"
echo "{\"url\":\"${url:-<כתובת ה-workers.dev מהפלט למעלה>}\",\"key\":\"$pub\"}"
