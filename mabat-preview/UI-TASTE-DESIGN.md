# Good Sense — UI Taste Engine

## Product DNA
Hebrew RTL visual cognitive training for adults, including deaf users. Adult, warm, encouraging, non-clinical. No audio dependency. Preserve existing illustrations, tangram identity, coach, training mechanics and local data.

## Art direction
Warm paper and restrained teal; saffron as an accent. Light canvas #F7F5EF, surface #FFFEFA, ink #202E35, primary #245A56. Dark canvas #151B20, surface #222C33, ink #F3F5F2, primary #A4D9CB. Keep semantic feedback and task-specific stimulus colors distinct. Rubik self-hosted; respect text-size settings. Radius 12/16/20px. Prefer borders and spacing over shadows. Keep primary actions prominent and secondary actions quieter. Avoid truncating Hebrew labels.

## Implementation
The taste-engine style block in index.html is the current override layer. Passes 1–2 are CSS-only. Original HTML and JavaScript were compared byte-for-byte against main after removing this block. Do not alter game timing, scoring, adaptation, privacy, storage, navigation or offline behavior as part of visual polish.

## Release gates (pending browser verification)
- Render home for first-time and returning users, game selection, instructions, active games, results, progress, settings and family screens.
- Check widths 320, 390, 768, 1024 and 1440 CSS px; portrait and landscape; all text sizes; RTL; light/dark; high contrast and reduced motion.
- Check contrast, keyboard focus, touch targets, text wrapping, overflow, image crops and video fallback.
- Exercise training start/finish, difficulty, timing, feedback, progress persistence, navigation, privacy and offline/PWA cache update. Check that semantic token changes do not affect task interpretation.
- Capture before/after screenshots and fix regressions before merging. No claim of visual or WCAG verification until these checks run.
