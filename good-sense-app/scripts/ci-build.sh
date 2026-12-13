#!/usr/bin/env bash
# Full Android build, run by .github/workflows/good-sense-apk.yml (from good-sense-app/).
set -euo pipefail
echo "== node $(node -v), java $(java -version 2>&1 | head -1)"
npm install --no-audit --no-fund
node scripts/prepare-www.mjs
rm -rf android
npx cap add android
npx capacitor-assets generate --android --iconBackgroundColor '#1A3FB0' --iconBackgroundColorDark '#1A3FB0' --splashBackgroundColor '#faf7f2' --splashBackgroundColorDark '#14171c'
node scripts/patch-android.mjs
npx cap sync android
(cd android && ./gradlew --no-daemon --stacktrace assembleRelease)
UNSIGNED=android/app/build/outputs/apk/release/app-release-unsigned.apk
[ -f "$UNSIGNED" ] || { echo "no unsigned apk"; ls -R android/app/build/outputs || true; exit 1; }
[ -n "${GS_KEY_PASS:-}" ] || { echo "::error::Missing repository secret GS_KEY_PASS (Settings → Secrets and variables → Actions)"; exit 1; }
mkdir -p signing
if [ ! -f signing/good-sense.p12.enc ]; then
  # First signed build: the key is created here, on GitHub, and only ever stored encrypted with GS_KEY_PASS.
  echo "== creating the app signing key (first signed build)"
  keytool -genkeypair -storetype PKCS12 -keystore /tmp/gs.p12 -alias goodsense -keyalg RSA -keysize 3072 -validity 10950 \
    -dname "CN=Good Sense, O=Elazar Nevo, C=IL" -storepass:env GS_KEY_PASS -keypass:env GS_KEY_PASS
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in /tmp/gs.p12 -out signing/good-sense.p12.enc -pass env:GS_KEY_PASS
  touch /tmp/gs-newkey
else
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in signing/good-sense.p12.enc -out /tmp/gs.p12 -pass env:GS_KEY_PASS \
    || { echo "::error::GS_KEY_PASS does not open signing/good-sense.p12.enc"; exit 1; }
fi
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$BT/zipalign" -p -f 4 "$UNSIGNED" /tmp/aligned.apk
"$BT/apksigner" sign --ks /tmp/gs.p12 --ks-type PKCS12 --ks-pass env:GS_KEY_PASS --key-pass env:GS_KEY_PASS --ks-key-alias goodsense --out good-sense.apk /tmp/aligned.apk
rm -f /tmp/gs.p12
"$BT/apksigner" verify --print-certs good-sense.apk | head -4
ls -la good-sense.apk
