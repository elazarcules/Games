# עושים שכל – אפליקציית אנדרואיד (Capacitor)

אותו קוד בדיוק כמו באתר (`../mabat-pro`), עטוף כאפליקציה. בתוך האפליקציה:
- **תזכורות** נוצרות בטלפון עצמו, בשעה מדויקת, בלי שרת. מתוזמנים 30 הימים הבאים, והתזכורת של היום מתבטלת אחרי אימון.
- **קבצים** (דוח PDF, גיבוי, CSV, יומן) נשמרים או נשלחים דרך חלון השיתוף של הטלפון.
- **רטט** משתמש ב-Vibration API עם בחירת עוצמה, ובאייפון בהמשך דרך Haptics.

## בנייה אוטומטית
כל דחיפה ל-`main` שמשנה את `mabat-pro/` או את `good-sense-app/` בונה APK חתום ב-GitHub Actions
(`.github/workflows/good-sense-apk.yml`) ומעלה אותו לכתובת קבועה:
https://github.com/elazarcules/Games/releases/download/good-sense-apk/good-sense.apk

תוצאת הריצה האחרונה וסוף הלוג נכתבים לענף `ci-status`.

## חתימה
המפתח (PKCS12, alias `goodsense`, תקף עד 2056) שמור מוצפן ב-`signing/good-sense.p12.enc`.
הסיסמה נמצאת רק בסוד `GS_KEY_PASS` של הריפו ואצל הבעלים. אותו מפתח נחוץ לכל עדכון בעתיד, וגם ל-Google Play.
אסור לאבד את הסיסמה: בלעדיה אי אפשר לעדכן את האפליקציה המותקנת, וצריך להסיר ולהתקין מחדש (והנתונים נמחקים).

## בנייה מקומית (רשות)
Node 24, Java 21, Android SDK:
```bash
cd good-sense-app && GS_KEY_PASS=... bash scripts/ci-build.sh
```
