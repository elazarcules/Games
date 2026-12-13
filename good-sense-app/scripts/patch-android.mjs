// Adjusts the generated Android project: permissions for reminders and vibration, portrait only,
// the white notification icon, and a version number per build.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
const A = new URL('../android/app/', import.meta.url).pathname;
const mf = A + 'src/main/AndroidManifest.xml';
let m = readFileSync(mf, 'utf8');
for (const p of ['POST_NOTIFICATIONS', 'SCHEDULE_EXACT_ALARM', 'RECEIVE_BOOT_COMPLETED', 'VIBRATE', 'WAKE_LOCK'])
  if (!m.includes(`android.permission.${p}"`)) m = m.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
if (!m.includes('android:screenOrientation')) m = m.replace(/<activity\b/, '<activity\n            android:screenOrientation="portrait"');
writeFileSync(mf, m);
mkdirSync(A + 'src/main/res/drawable', { recursive: true });
copyFileSync(new URL('../../mabat-pro/badge-96.png', import.meta.url).pathname, A + 'src/main/res/drawable/ic_stat_gs.png');
const n = +(process.env.BUILD_NUMBER || 1);
let g = readFileSync(A + 'build.gradle', 'utf8');
g = g.replace(/versionCode\s+\d+/, `versionCode ${n}`).replace(/versionName\s+"[^"]*"/, `versionName "1.0.${n}"`);
writeFileSync(A + 'build.gradle', g);
console.log('android patched: version 1.0.' + n);
