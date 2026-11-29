# Word Quest: Band 1 Mastery

A vocabulary game for practising all 103 Band 1 English items. It is a full Progressive Web App: it installs to the Home Screen, runs full-screen and works offline. There's no server, no account and no tracking, and all progress stays on the device.

```
index.html             the whole game (HTML + CSS + JS + embedded fonts, ~390 KB)
manifest.webmanifest   PWA manifest (name, icons, full-screen display)
sw.js                  service worker (offline cache)
icons/                 192, 512, maskable 512, apple-touch 180
```

## Deploy (about 2 minutes)

Every host below serves the folder as static files over HTTPS. Service workers need HTTPS, or `localhost` for testing.

**GitHub Pages**
1. Create a repo and push these files to the root of `main`.
2. Go to Settings → Pages → Source: *Deploy from a branch* → `main` / root.
3. Open `https://<user>.github.io/<repo>/` on the iPad.

**Netlify:** drag the folder onto <https://app.netlify.com/drop>.

**Vercel:** run `npx vercel` in the folder, or import the repo and choose the "Other" framework with no build step.

**Local test:** run `python3 -m http.server 8080` in the folder and open `http://localhost:8080`.

To install it on an iPad or iPhone, open the URL in Safari, tap Share ⬆︎, then tap *Add to Home Screen*. On Android or Chrome, use the in-app *Install* button.

> **Why installing matters on iOS:** Safari may delete website storage after 7 days without a visit. An installed Home Screen app keeps its storage. The game also asks the browser for persistent storage, and parents can export a backup at any time.

**Shipping an update:** edit `index.html`, then change `CACHE = PREFIX + 'v1'` in `sw.js` (for example to `'v2'`). Players get the new version the next time they open the app, and the game shows an "Update ready" toast.

**Portrait only?** The game supports both orientations. To lock it, set `"orientation": "portrait"` in the manifest.

---

## How it plays

| Mode | Skill trained | Tiers 1 → 5 |
|---|---|---|
| 🕵️ Letter Detective | spelling, letter order and position | 1 missing letter → several missing → full scramble (first letter given) → full scramble → scramble + decoy letters, no picture |
| ⚡ Speed Spell | production (typing from a clue) | picture + definition + audio + first letter + letter boxes → … → audio-only dictation → definition only |
| 🧩 Meaning Match & Context | recognition, then use | pick the meaning (3 → 4 options, then same-group distractors) → **then** complete a sentence (multiple choice → typed with scaffold → typed with no help); tiers 4–5 reverse the question (meaning → word) |
| 💥 Quick Blitz | fast recognition | adaptive timer (8 s → 3.4 s); from tier 3 the word flashes and disappears |
| 📜 Story Builder | usage in a narrative | word bank → plus decoys → no picture hints → tier 5: type the missing words |
| 🐉 Mastery Arena | boss battle | built from the player's weakest words, including today's mistakes |

A daily **Quest** works like this: due reviews come first. New words follow, easiest first and rotating through the word groups so one session mixes things, actions, numbers and months. Each new word gets an intro card, and the player has to recall it two items later. A story and a Blitz burst are mixed in, and the boss closes the session. Each item targets that word's weakest skill (recognition, spelling or context), and the same mode never appears twice in a row.

Every mistake gets a specific explanation: a letter-by-letter diff ("Two letters swapped places: it's 'ie', not 'ei'"), what the chosen distractor actually means, a spelling tip for tricky words (`forty` has no "u"), and a capital-letter tip for months.

---

## Architecture & data model

```
DATA     VOCAB[103] {w, g(group), l(level 1-3), d(definition), he(Hebrew), e(emoji),
                     s(sentence with ___), tip, pair(confusable), pos}
         CONFLICTS (words whose meanings overlap — never offered as right + wrong)
         STORIES[31], STAGES[4], BOTS, WARDROBE, HAIR_COLORS, ACHIEVEMENTS, HE (Hebrew help)
CORE     Store (IndexedDB primary + localStorage mirror; newest write wins)
         G (meta + profiles), SRS, Tier, XP, Level, Progress, Board, Stage, Ach, Unlock, Rival, Pin, Usage
AVATAR   layered SVG renderer (+ boss, + robot portraits)
AUDIO    WebAudio-synthesised SFX in 3 packs + speechSynthesis
MODES    6 modes: build(word, tier, rng) → data, render(q, ctx) → UI
         Planner (quest / training / arena), Session (runner, boss, arena, ghost)
UI       router, feedback sheet, overlays, celebrations, particles, theme, Share, PWA
SCREENS  splash, trailer, profiles, hero creator, base, play, results, training,
         ladder, star map, wardrobe, trophies, settings, parent controls
```

**Storage keys**
- `wq:meta`: `{ profiles[], active, parent{pinHash, salt, dailyLimit, locked[], competitive, bots, ghost, sharing, hebrew, testDate}, rivals[], device{} }`
- `wq:p:<id>`: one profile:
  ```
  { id, nickname, avatar{skin, hair, hairColor, body, eyes, top, topColor, hat, glasses,
                         back, shoes, jewelry, effect, bg, particles, sound},
    xp, weeks{"W2026-11-29": xp}, stage, stageAt{n: ts}, arenaBest{n: run},
    words{id: {box, due, seen, ok, bad, lapses, skills{rec, spell, ctx}, days[], mastered}},
    modes{mode: {tier, max, recent[]}}, stats{…}, streak{cur, best, last, freezes},
    daily{day, goals[], m{}}, usage{day: seconds}, ach{}, unlocked{}, settings{} }
  ```

### Spaced repetition (Leitner boxes)
`box 0` means a new word. A **correct, unhinted answer on a word that is due** moves it up one box and pushes the next review further out:

| box | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| next review in | 10 min | 8 h | 1 day | 3 days | 7 days | 14 days | 30 days |

A mistake drops the word **two boxes** (minimum box 1, so it comes back in 10 minutes), and the Quest asks it again a few items later in a different mode. Reviewing a word **before it is due** counts as practice: half XP and no change of box, so grinding easy words can't fake mastery.

**A word counts as mastered** only when it is in box 4 or higher, has been answered correctly in all three skills (recognition, spelling, context), and has been answered correctly on at least two different days. If a parent sets a test date that is 3 days away or less, review gaps are capped at about 20 hours so every word comes back before the test. In the last 5 days, more new words are introduced each day.

### Adaptive difficulty
Each mode keeps its last answers as `{ok, fast}`, where "fast" means quicker than a target time that depends on the mode and word length.
- **Up one tier:** at least 80% correct over the last 5 answers, with at least 3 of them correct and fast.
- **Down one tier:** 50% correct or less over the last 4 answers.
- The tier used for a particular word is capped by how well that word is known: box 0 uses tier 1, box 1 uses up to tier 2, box 2 up to tier 3. New words always get scaffolding.
- Stage caps: Rookie ≤ 3, Challenger ≤ 4, Master and Legend ≤ 5.

### Scoring (shown to the player under Trophies → How points work)
`XP = base(mode) × tier multiplier (1 → 2.1) × ½ if hinted × ½ if early review × ½ for a retry + speed bonus`
- The speed bonus is available from Stage 2. It is paid only on a correct, unhinted answer **and** only while rolling accuracy is at least 80%, and it adds at most 50% of the base.
- A wrong answer earns 0 XP. Points are never taken away.
- **Level** comes from *Mastery Points* (the sum of memory boxes plus 5 per mastered word), not from XP or playtime. XP is the competitive score.
- Daily goals pay a fixed amount that is shown before the player starts.
- No reward is random: no loot boxes, spins, random drops or near-miss effects. The only randomness is shuffling answer options. Arena runs use a seeded generator so a ghost race replays exactly the same questions.

### Competitive multi-stage ladder
| Stage | Requirement to enter | Arena (10 questions) |
|---|---|---|
| 🛡️ Rookie Arena | start | words already met (easy ones first), 100 per correct answer, no speed bonus |
| ⚔️ Challenger League | 25 words learned (box 2+), 75% recent accuracy | speed bonus up to +30 |
| 🔥 Master Circuit | 60 learned, 20 mastered, 80% accuracy | harder tiers, speed bonus up to +60 |
| 👑 Legend Rank | 50 mastered, 85% accuracy | mastered words only, tier 5, speed bonus up to +100 |

"Recent accuracy" is measured over the last 40 answers and needs at least 20. A perfect arena run adds +100. Arena points never depend on anything except correct answers and time.

**Boards**
- **Weekly League:** weekly XP, resets every Sunday at 00:00. Finishing a week at #1 earns *Weekly Champion*.
- **Stage Boards:** each player's best Arena score per stage.
- **Stage Climb:** how many days each player took to reach each stage.
- **Ghost Mode:** replay any rival's (or your own) best Arena run on the *same* words, options and order, with a live race track.

**Who you compete with**
- Other player profiles on the same device (family and friends).
- **Rival codes:** each player can copy a `WQ1:…` code (nickname, character, stage, this week's XP and best arena runs) and send it to a friend on another device. Pasting it adds that friend as a rival, with their ghost runs. Nothing goes through a server.
- **"You · last week":** a personal-best line on the weekly board.
- **Training bots** (🤖 labelled *Bot*, never fake people) whose score rises in a straight line through the week. This gives a predictable target even for a single player.

The board compares who was above you before and after each answer. When you pass someone, a full-screen **Overtake!** animation plays with a stinger, and the home screen always says "You need X XP to overtake [name], about N strong answers."

### Character customization and unlocks
- **Always free:** 8 skin tones, 11 hairstyles, 7 hair colours, 3 body types, 3 eye styles, 4 basic outfits with 10 colours, headscarf, kippah, cap and beanie, glasses, backpack. Identity is never locked.
- **Earned by mastery only:** jersey, detective coat, ninja gi, wizard robe, star suit, legend regalia, capes, wings, jetpack, crowns and hats, star shades, gamer visor, medals, effects (sparkles, lightning, star orbit, fire, rainbow halo), backgrounds, particle packs and sound packs.
- Each lock shows its exact condition and a progress bar. Examples: Calendar Cape = master all 12 months; Rocket Sneakers = beat a ghost; Champion Sash = win a weekly league.
- Unlock condition types: `level, stage, mastered, learned, group, streak, achievement, overtakes, bosses, ghost, weeklyChampion`.

---

## Parent controls
Go to **Settings → Parents** (or the 🔒 link on the player screen) and create a 4-digit PIN. The PIN is stored salted and SHA-256 hashed. If it's forgotten, a grown-up maths question clears the PIN only; progress is kept.

- **Daily time limit** for each player (10–90 min), with "+15 min today". When the limit is reached, the answer in progress is saved and the game shows "see you tomorrow".
- **Test date:** a countdown on the home screen and shorter review gaps before the test.
- **Lock modes:** any of the 6 modes can be switched off. At least one question mode always stays on.
- **Competition switches:** leaderboards and overtakes, training bots, ghost races, share cards and rival codes, and the Hebrew help button.
- **Usage report:** active minutes per day for the last 14 days. Time is counted only while the app is visible and has been touched within the last minute.
- **Mastery details:** per word, the box, % correct, times seen, misses, skills (👁 recognise, ⌨️ spell, 🧩 use) and the next review. Filter by group or by "struggling" words. Shows accuracy for each mode.
- **Data:** export or import a JSON backup, reset one player's progress, delete a player, change the PIN.

## Hebrew support
The game is in English, with two layers of Hebrew support for players who don't read English well yet:

- **Hebrew instructions** (on by default for each new player; there's a switch on the character screen and under Settings → Language). The whole start-up flow is bilingual: the start screen, the trailer, "who's playing", and the character creator, including every hairstyle and outfit name. Buttons show a Hebrew line under the English one, and the helper character's instructions come with a Hebrew line. The first visit to Base Camp starts a 7-step guided tour in Hebrew that you can replay from Settings. The first time each game mode appears, a short how-to card explains it in Hebrew before the question starts, so no timer is running yet. The words being learned and the answers always stay in English.
- **Flip cards:** every new word appears on a card with the English word, definition and example sentence on the front. Tapping the card (or pressing Space) flips it to show the Hebrew meaning. Words on the star map open the same card.
- **The עזרה button** on every screen shows that screen's or mode's instructions in Hebrew. After an answer it also shows the Hebrew meaning of the word. During a question it explains the instructions only and never gives away the answer.

Parents can switch off all Hebrew support with one switch in Parent Controls.

## Accessibility & UX
- Andika for words (clear difference between I, l and 1) and Fredoka for headings, both embedded so they work offline.
- Touch targets are 48 px or larger, safe-area insets are respected, and the game works in portrait and landscape.
- Feedback colours are colour-blind safe (teal ✓ / orange ↺, always with an icon and text).
- Themes: Classic Study (light, dark or auto), Gamer Mode and High Contrast. Motion can be set to auto, calm or full (respects `prefers-reduced-motion`).
- Full keyboard support on desktop: type letters, use 1–4 or A–D for options, Enter to check or continue, Esc to close.
- The on-screen keyboard has no autocorrect, so spelling practice stays honest. Words are read aloud with the device's built-in voice (US or UK).

## Changing the word list
Edit `VOCAB_RAW` near the top of the script in `index.html`. Keep `d` free of the word itself, keep exactly one `___` in `s`, and add a pair to `CONFLICTS` if two words could both fit the same sentence. Stories use `{word-id}` blanks, and `{id^}` capitalises a blank at the start of a sentence.
