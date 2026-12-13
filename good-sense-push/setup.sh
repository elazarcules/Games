#!/usr/bin/env bash
# עושים שכל – one-time setup of the reminder service on YOUR Cloudflare account (free plan is enough).
# Run from this folder:  bash setup.sh      (safe to run again – finished steps are skipped)
# Wrangler runs straight in the terminal so it can ask its questions (sign-in, workers.dev subdomain).
set -euo pipefail
cd "$(dirname "$0")"
W="${WRANGLER:-npx --yes wrangler@4}"

command -v node >/dev/null || { echo "✗ חסר Node.js. התקנה: ראו README (nvm install 22)"; exit 1; }
node -e "const[a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)" \
  || { echo "✗ צריך Node.js 22.19 ומעלה (יש $(node -v)). התקנה: nvm install 22 && nvm use 22"; exit 1; }

echo; echo "▶ 1/5 התחברות ל-Cloudflare"
if $W whoami 2>&1 | grep -qi "not authenticated"; then $W login; else echo "  כבר מחובר"; fi

echo; echo "▶ 2/5 אחסון (KV)"
if grep -q REPLACE_WITH_KV_ID wrangler.toml; then
  $W kv namespace list > .kv.json 2>/dev/null || echo '[]' > .kv.json
  id=$(node -e "const l=JSON.parse(require('fs').readFileSync('.kv.json','utf8')||'[]');const n=l.find(x=>x.title==='SUBS'||/-SUBS$/.test(x.title));process.stdout.write(n?n.id:'')" 2>/dev/null || true)
  if [ -z "$id" ]; then
    $W kv namespace create SUBS
    $W kv namespace list > .kv.json
    id=$(node -e "const l=JSON.parse(require('fs').readFileSync('.kv.json','utf8'));const n=l.find(x=>x.title==='SUBS'||/-SUBS$/.test(x.title));process.stdout.write(n?n.id:'')")
  fi
  rm -f .kv.json
  [ -n "$id" ] || { echo "✗ לא מצאתי את מזהה ה-KV. אפשר להעתיק אותו ידנית ל-wrangler.toml במקום REPLACE_WITH_KV_ID"; exit 1; }
  sed -i "s/REPLACE_WITH_KV_ID/$id/" wrangler.toml
  echo "  נוצר: $id"
else echo "  כבר קיים"; fi

echo; echo "▶ 3/5 מפתחות VAPID"
if grep -q REPLACE_WITH_VAPID_PUBLIC wrangler.toml; then
  node gen-vapid.mjs > .vapid.json
  pub=$(node -e "process.stdout.write(require('./.vapid.json').publicKey)")
  sed -i "s|REPLACE_WITH_VAPID_PUBLIC|$pub|" wrangler.toml
  echo "  נוצרו (המפתח הפרטי זמנית בקובץ .vapid.json, שלא עולה לגיט)"
else echo "  כבר קיימים"; fi

echo; echo "▶ 4/5 העלאה (בפעם הראשונה Cloudflare עשוי לשאול על כתובת workers.dev – לענות y ולבחור שם)"
if command -v script >/dev/null; then
  script -q -e -c "$W deploy" .deploy.log
else
  $W deploy | tee .deploy.log
fi
url=$(grep -aoE 'https://[a-z0-9.-]+\.workers\.dev' .deploy.log | head -1 || true)
rm -f .deploy.log

echo; echo "▶ 5/5 המפתח הפרטי כסוד בענן"
if [ -f .vapid.json ]; then
  node -e "process.stdout.write(JSON.stringify(require('./.vapid.json').privateJwk))" | $W secret put VAPID_PRIVATE_JWK
  rm -f .vapid.json
  echo "  נשמר, והקובץ המקומי נמחק"
else echo "  כבר שמור"; fi

pub=$(grep -oE 'VAPID_PUBLIC = "[^"]+"' wrangler.toml | cut -d'"' -f2)
echo
echo "✓ מוכן. להעתיק ולשלוח את השורה הזאת (אין בה סוד):"
echo
echo "{\"url\":\"${url:-<כתובת ה-workers.dev מהפלט של שלב 4>}\",\"key\":\"$pub\"}"
echo
