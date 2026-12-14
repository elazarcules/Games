// Magnet Heroes (גיבורי המגנטים) — build recipes for Watch Magic.
// Each step hangs one tile from a tile already placed, and names the pose by intent
// ("up", "lean", "close"...). The same snap rules a child uses resolve every step,
// so every show is a build a child could make by hand.
import { Vector3 } from 'three';
import { World, edgeCandidates, floorCandidate } from './geom.js';

// Car base edges (C), counted round the base: 0 left-rear side, 1 left-front side,
// 2 front end, 3 right-front side, 4 right-rear side, 5 rear end. Front is +x.
const ring = (on, c, pick = 'up', dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]) =>
  dirs.map((edge, i) => ({ s: 'S', c: Array.isArray(c) ? c[i % c.length] : c, on, edge, pick }));
const stack = (from, c, shape = 'S', pick = 'up') =>
  from.map((on, i) => ({ s: shape, c: Array.isArray(c) ? c[i % c.length] : c, on, edge: 'top', pick }));
const sh = (dir) => ({ dir, shared: true });

function rocket(at = [0, 0], base = 0) {
  const b = base;
  return [
    { s: 'S', c: 'blue', floor: at },                                  // b
    ...ring(b, 'blue'),                                                // b+1..b+4
    { s: 'R', c: 'red', on: b + 1, edge: { corner: [1, 1] }, pick: 'fin' },
    { s: 'R', c: 'red', on: b + 1, edge: { corner: [1, -1] }, pick: 'fin' },
    { s: 'R', c: 'red', on: b + 3, edge: { corner: [-1, 1] }, pick: 'fin' },
    { s: 'R', c: 'red', on: b + 3, edge: { corner: [-1, -1] }, pick: 'fin' }, // b+5..b+8
    ...stack([b + 1, b + 2, b + 3, b + 4], 'yellow'),                  // b+9..b+12
    ...stack([b + 9, b + 10, b + 11, b + 12], ['purple', 'blue']),     // b+13..b+16
    ...stack([b + 13, b + 14, b + 15, b + 16], 'yellow'),              // b+17..b+20
    ...stack([b + 17, b + 18, b + 19, b + 20], 'red', 'I', 'lean'),    // b+21..b+24 nose
  ];
}

export const RECIPES = sortByStars([
  { id: 'racer', he: 'מכונית מרוץ', en: 'Race Car', stars: 2, finale: 'drive',
    steps: [
      { s: 'C', c: 'red', floor: [0, 0] },
      { s: 'S', c: 'blue', on: 0, edge: 5, pick: 'up' },
      { s: 'S', c: 'blue', on: 0, edge: 0, pick: 'up' },
      { s: 'S', c: 'blue', on: 0, edge: 4, pick: 'up' },
      { s: 'S', c: 'yellow', on: 1, edge: 'top', pick: 'close' },
      { s: 'R', c: 'orange', on: 0, edge: 1, pick: 'close' },
      { s: 'R', c: 'orange', on: 0, edge: 3, pick: 'close' },
      { s: 'H', c: 'yellow', on: 0, edge: 2, pick: 'up' },
      { s: 'H', c: 'red', on: 4, edge: sh([-1, 0]), pick: 'up' },
    ] },
  { id: 'firetruck', he: 'כבאית', en: 'Fire Truck', stars: 3, finale: 'drive',
    steps: [
      { s: 'C', c: 'red', floor: [0, 0] },                                // 0 rear base
      { s: 'C', c: 'red', floor: [2, 0] },                                // 1 front base
      { s: 'S', c: 'blue', on: 1, edge: 2, pick: 'up' },                  // 2 windshield
      { s: 'S', c: 'red', on: 1, edge: 1, pick: 'up' },                   // 3
      { s: 'S', c: 'red', on: 1, edge: 3, pick: 'up' },                   // 4
      { s: 'S', c: 'red', on: 1, edge: 0, pick: 'up' },                   // 5
      { s: 'S', c: 'red', on: 1, edge: 4, pick: 'up' },                   // 6
      { s: 'S', c: 'red', on: 0, edge: 0, pick: 'up' },                   // 7
      { s: 'S', c: 'red', on: 0, edge: 1, pick: 'up' },                   // 8
      { s: 'S', c: 'red', on: 0, edge: 3, pick: 'up' },                   // 9
      { s: 'S', c: 'red', on: 0, edge: 4, pick: 'up' },                   // 10
      { s: 'S', c: 'red', on: 0, edge: 5, pick: 'up' },                   // 11
      { s: 'S', c: 'yellow', on: 7, edge: 'top', pick: 'close' },         // 12
      { s: 'S', c: 'yellow', on: 8, edge: 'top', pick: 'close' },         // 13
      { s: 'S', c: 'yellow', on: 5, edge: 'top', pick: 'close' },         // 14
      { s: 'S', c: 'red', on: 2, edge: 'top', pick: 'close' },            // 15 cab roof
      { s: 'T', c: 'blue', on: 15, edge: sh([0, 1]), pick: 'up' },        // sirens
      { s: 'T', c: 'red', on: 15, edge: sh([0, -1]), pick: 'up' },
      { s: 'H', c: 'yellow', on: 12, edge: sh([0, 1]), pick: 'up' },      // ladder rails
      { s: 'H', c: 'yellow', on: 13, edge: sh([0, 1]), pick: 'up' },
    ] },
  { id: 'bus', he: 'אוטובוס קומתיים', en: 'Double-Decker Bus', stars: 3, finale: 'drive',
    steps: [
      { s: 'C', c: 'red', floor: [0, 0] },
      { s: 'C', c: 'red', floor: [2, 0] },
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'red', on: 0, edge: e, pick: 'up' })),   // 2..5
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'red', on: 1, edge: e, pick: 'up' })),   // 6..9
      { s: 'S', c: 'red', on: 0, edge: 5, pick: 'up' },                                // 10 back
      { s: 'S', c: 'blue', on: 1, edge: 2, pick: 'up' },                               // 11 windshield
      ...stack([2, 3, 4, 5, 6, 7, 8, 9], 'yellow'),                                    // 12..19 upper deck
      ...stack([10], 'red'),                                                           // 20
      ...stack([11], 'blue'),                                                          // 21
      { s: 'S', c: 'red', on: 12, edge: 'top', pick: 'close' },
      { s: 'S', c: 'red', on: 13, edge: 'top', pick: 'close' },
      { s: 'S', c: 'red', on: 16, edge: 'top', pick: 'close' },
      { s: 'S', c: 'red', on: 17, edge: 'top', pick: 'close' },
    ] },
  { id: 'train', he: 'רכבת קיטור', en: 'Steam Train', stars: 3, finale: 'drive', smoke: 14,
    steps: [
      { s: 'C', c: 'blue', floor: [-2, 0] },                              // 0 carriage
      { s: 'C', c: 'orange', floor: [0, 0] },                             // 1 coal car
      { s: 'C', c: 'green', floor: [2, 0] },                              // 2 engine
      { s: 'S', c: 'green', on: 2, edge: 0, pick: 'up' },                 // 3 cab
      { s: 'S', c: 'green', on: 2, edge: 4, pick: 'up' },                 // 4
      { s: 'S', c: 'red', on: 3, edge: 'top', pick: 'close' },            // 5 cab roof
      { s: 'S', c: 'red', on: 2, edge: 1, pick: 'up' },                   // 6 boiler
      { s: 'S', c: 'red', on: 2, edge: 3, pick: 'up' },                   // 7
      { s: 'S', c: 'yellow', on: 2, edge: 2, pick: 'up' },                // 8 front
      { s: 'S', c: 'red', on: 8, edge: 'top', pick: 'close' },            // 9 boiler top
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'orange', on: 1, edge: e, pick: 'up' })), // 10..13 coal car
      { s: 'I', c: 'purple', on: 9, edge: sh([1, 0]), pick: 'up' },       // 14 chimney
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'blue', on: 0, edge: e, pick: 'up' })),   // 15..18 carriage
      { s: 'S', c: 'blue', on: 0, edge: 5, pick: 'up' },                  // 19
      { s: 'S', c: 'yellow', on: 15, edge: 'top', pick: 'close' },
      { s: 'S', c: 'yellow', on: 16, edge: 'top', pick: 'close' },
    ] },
  { id: 'rocket', he: 'חללית גלקסיה', en: 'Galaxy Rocket', stars: 3, finale: 'launch', steps: rocket() },
  { id: 'castle', he: 'מגדל הטירה', en: 'Castle Tower', stars: 3, finale: 'bounce',
    steps: [{ s: 'L', c: 'purple', floor: [0, 0] },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(e => ({ s: 'S', c: e % 2 ? 'blue' : 'purple', on: 0, edge: e, pick: 'up' })),
      ...stack([1, 2, 3, 4, 5, 6, 7, 8], ['purple', 'blue']),
      ...stack([9, 10, 11, 12, 13, 14, 15, 16], ['yellow', 'orange'], 'T', 'up')] },
  { id: 'plane', he: 'מטוס', en: 'Airplane', stars: 4, finale: 'fly',
    steps: [
      { s: 'C', c: 'blue', floor: [0, 0] },                               // 0
      { s: 'S', c: 'blue', on: 0, edge: 2, pick: 'flat' },                // 1 front floor
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'blue', on: 0, edge: e, pick: 'up' })),   // 2..5
      { s: 'S', c: 'blue', on: 1, edge: [0, 1], pick: 'up' },             // 6
      { s: 'S', c: 'blue', on: 1, edge: [0, -1], pick: 'up' },            // 7
      { s: 'S', c: 'blue', on: 0, edge: 5, pick: 'up' },                  // 8 tail end
      { s: 'S', c: 'purple', on: 8, edge: 'top', pick: 'close' },         // 9 roof
      { s: 'M', c: 'yellow', on: 9, edge: [1, 0], ej: 1, pick: 'flat' },  // 10 wings: one rectangle resting across the body
      { s: 'S', c: 'purple', on: 10, edge: [1, 0], pick: 'close' },       // 11
      { s: 'T', c: 'orange', on: 1, edge: [1, 0], extra: [35.26], onlyExtra: true, pick: 'high' }, // 12 nose
      { s: 'T', c: 'orange', on: 6, edge: [1, 0], pick: 'close' },        // 13
      { s: 'T', c: 'orange', on: 7, edge: [1, 0], pick: 'close' },        // 14
      { s: 'T', c: 'orange', on: 11, edge: [1, 0], pick: 'close' },       // 15
      { s: 'R', c: 'red', on: 9, edge: sh([-1, 0]), pick: 'up' },         // 16 tail fin (upright: it balances)
    ] },
  { id: 'robot', he: 'רובוט', en: 'Robot', stars: 4, finale: 'wobble',
    steps: [
      { s: 'S', c: 'blue', floor: [0, 0] },                               // 0 leg A
      ...ring(0, 'blue'),                                                 // 1..4
      { s: 'S', c: 'blue', floor: [2, 0] },                               // 5 leg B
      ...ring(5, 'blue'),                                                 // 6..9
      { s: 'S', c: 'red', on: 3, edge: 'top', pick: 'close' },            // 10 hips
      { s: 'S', c: 'red', on: 10, edge: sh([1, 0]), pick: 'flat' },       // 11
      { s: 'S', c: 'red', on: 6, edge: 'top', pick: 'close' },            // 12
      { s: 'S', c: 'red', on: 10, edge: sh([-1, 0]), pick: 'up' },        // 13 body
      { s: 'S', c: 'red', on: 10, edge: sh([0, 1]), pick: 'up' },         // 14
      { s: 'S', c: 'red', on: 10, edge: sh([0, -1]), pick: 'up' },        // 15
      { s: 'S', c: 'red', on: 11, edge: [0, 1], pick: 'up' },             // 16
      { s: 'S', c: 'red', on: 11, edge: [0, -1], pick: 'up' },            // 17
      { s: 'S', c: 'red', on: 12, edge: sh([1, 0]), pick: 'up' },         // 18
      { s: 'S', c: 'red', on: 12, edge: sh([0, 1]), pick: 'up' },         // 19
      { s: 'S', c: 'red', on: 12, edge: sh([0, -1]), pick: 'up' },        // 20
      { s: 'S', c: 'orange', on: 13, edge: 'top', pick: 'close' },        // 21 shoulders
      { s: 'S', c: 'orange', on: 21, edge: [1, 0], pick: 'close' },       // 22
      { s: 'S', c: 'orange', on: 22, edge: [1, 0], pick: 'close' },       // 23
      { s: 'S', c: 'yellow', on: 22, edge: sh([-1, 0]), pick: 'up' },     // 24 head
      { s: 'S', c: 'yellow', on: 22, edge: sh([1, 0]), pick: 'up' },      // 25
      { s: 'S', c: 'yellow', on: 22, edge: sh([0, 1]), pick: 'up' },      // 26
      { s: 'S', c: 'yellow', on: 22, edge: sh([0, -1]), pick: 'up' },     // 27
      { s: 'S', c: 'yellow', on: 24, edge: 'top', pick: 'close' },        // 28
      { s: 'I', c: 'purple', on: 28, edge: sh([1, 0]), pick: 'up' },      // 29 antenna
      { s: 'S', c: 'orange', on: 14, edge: sh([-1, 0]), pick: 'along' },  // 30 arms: on the body's corners, like doors
      { s: 'T', c: 'green', on: 30, edge: 'bottom', pick: 'along' },      // 31 hands hang below
      { s: 'S', c: 'orange', on: 19, edge: sh([1, 0]), pick: 'along' },   // 32
      { s: 'T', c: 'green', on: 32, edge: 'bottom', pick: 'along' },      // 33
    ] },
  // From here on: builds people share online, redone tile by tile with the same magnets.
  { id: 'windmill', he: 'טחנת רוח', en: 'Windmill', stars: 3, finale: 'parts', ms: 4200,
    spin: [{ tiles: [17, 18, 19, 20], about: 17, axis: [0, 0, 1], turns: 3 }],
    steps: [
      { s: 'S', c: 'orange', floor: [0, 0] },                             // 0
      ...ring(0, ['yellow', 'orange']),                                   // 1..4 (1 faces +x)
      ...stack([1, 2, 3, 4], ['orange', 'yellow']),                       // 5..8
      ...stack([5, 6, 7, 8], ['yellow', 'orange']),                       // 9..12
      ...stack([9, 10, 11, 12], 'red', 'T', 'lean'),                      // 13..16 roof
      // the hub hangs on the front corner like a door (a door hinge holds; a shelf would droop)
      { s: 'S', c: 'purple', on: 10, edge: sh([1, 0]), pick: 'along' },  // 17 hub
      { s: 'I', c: 'blue', on: 17, edge: 'top', pick: 'along' },          // 18..20 sails: up (balanced),
      { s: 'I', c: 'green', on: 17, edge: [1, 0], pick: 'along' },        // out (door hinge),
      { s: 'I', c: 'blue', on: 17, edge: 'bottom', pick: 'along' },       // and down (hanging)
    ] },
  { id: 'ship', he: 'ספינת פיראטים', en: 'Pirate Ship', stars: 3, finale: 'sail',
    steps: [
      { s: 'S', c: 'orange', floor: [-1, 0] },                            // 0 stern deck
      { s: 'S', c: 'orange', floor: [0, 0] },                             // 1
      { s: 'S', c: 'orange', floor: [1, 0] },                             // 2
      ...[0, 1, 2].flatMap(i => [[0, 1], [0, -1]].map(edge => ({ s: 'H', c: 'red', on: i, edge, pick: 'up' }))), // 3..8 sides
      { s: 'H', c: 'red', on: 0, edge: [-1, 0], pick: 'up' },             // 9 stern
      { s: 'T', c: 'orange', on: 2, edge: [1, 0], pick: 'flat' },         // 10 bow deck
      { s: 'H', c: 'red', on: 10, edge: [0, 1], pick: 'up' },             // 11 bow
      { s: 'H', c: 'red', on: 10, edge: [0, -1], pick: 'up' },            // 12
      ...stack([3, 4, 9], 'purple'),                                      // 13..15 captain's cabin
      { s: 'S', c: 'purple', on: 13, edge: 'top', pick: 'close' },        // 16
      { s: 'S', c: 'yellow', on: 1, edge: sh([1, 0]), pick: 'up' },       // 17 mast, held by the deck and both rails
      { s: 'S', c: 'yellow', on: 17, edge: 'top', pick: 'up' },           // 18 upper mast
      { s: 'S', c: 'yellow', on: 18, edge: [0, 1], pick: 'along' },       // 19 sails hang on its sides like doors
      { s: 'S', c: 'yellow', on: 18, edge: [0, -1], pick: 'along' },      // 20 (the same on both sides, so it balances)
      { s: 'T', c: 'purple', on: 18, edge: 'top', pick: 'up' },           // 21 flag
    ] },
  { id: 'heli', he: 'מסוק', en: 'Helicopter', stars: 4, finale: 'heli',
    spin: [{ tiles: [14, 15, 16, 17, 18, 19, 20, 21, 22], about: 18, axis: [0, 1, 0], turns: 11 },
           { tiles: [13], about: 13, axis: [1, 0, 0], turns: 16 }],
    steps: [
      { s: 'S', c: 'blue', floor: [0, 0] },                               // 0 cockpit
      { s: 'S', c: 'blue', floor: [-1, 0] },                              // 1 cabin
      { s: 'S', c: 'blue', on: 0, edge: [1, 0], pick: 'up' },             // 2 windshield
      { s: 'S', c: 'red', on: 0, edge: [0, 1], pick: 'up' },              // 3
      { s: 'S', c: 'red', on: 0, edge: [0, -1], pick: 'up' },             // 4
      { s: 'S', c: 'red', on: 1, edge: [0, 1], pick: 'up' },              // 5
      { s: 'S', c: 'red', on: 1, edge: [0, -1], pick: 'up' },             // 6
      { s: 'S', c: 'red', on: 1, edge: [-1, 0], pick: 'up' },             // 7
      { s: 'S', c: 'red', on: 3, edge: 'top', pick: 'close' },            // 8 roof
      { s: 'S', c: 'red', on: 5, edge: 'top', pick: 'close' },            // 9
      { s: 'S', c: 'yellow', on: 1, edge: sh([-1, 0]), pick: 'flat' },    // 10 tail boom, lying on the floor
      { s: 'S', c: 'yellow', on: 10, edge: [-1, 0], pick: 'flat' },       // 11
      { s: 'R', c: 'red', on: 11, edge: [0, 1], pick: 'up' },             // 12 tail fin
      { s: 'H', c: 'purple', on: 11, edge: [-1, 0], pick: 'up' },         // 13 tail rotor
      { s: 'H', c: 'purple', on: 8, edge: sh([1, 0]), pick: 'up' },       // 14..17 a little box on the roof
      { s: 'H', c: 'purple', on: 8, edge: sh([0, 1]), pick: 'up' },
      { s: 'H', c: 'purple', on: 8, edge: sh([-1, 0]), pick: 'up' },
      { s: 'H', c: 'purple', on: 8, edge: sh([0, -1]), pick: 'up' },
      { s: 'S', c: 'purple', on: 14, edge: 'top', pick: 'close' },        // 18 rotor hub, a lid on the box
      { s: 'I', c: 'yellow', on: 18, edge: sh([1, 0]), pick: 'up' },      // 19..22 blades stand up round it
      { s: 'I', c: 'orange', on: 18, edge: sh([0, 1]), pick: 'up' },
      { s: 'I', c: 'yellow', on: 18, edge: sh([-1, 0]), pick: 'up' },
      { s: 'I', c: 'orange', on: 18, edge: sh([0, -1]), pick: 'up' },
    ] },
  { id: 'crane', he: 'מנוף', en: 'Tower Crane', stars: 4, finale: 'parts', ms: 5200,
    spin: [{ tiles: [17, 18, 19, 20, 21], about: 17, axis: [0, 1, 0], turns: 1 }],
    steps: [
      { s: 'S', c: 'yellow', floor: [0, 0] },                             // 0
      ...ring(0, 'yellow'),                                               // 1..4 (1 faces +x, 3 faces -x)
      ...stack([1, 2, 3, 4], 'orange'),                                   // 5..8
      ...stack([5, 6, 7, 8], 'yellow'),                                   // 9..12
      ...stack([9, 10, 11, 12], 'orange'),                                // 13..16
      // the jib is one long rectangle lying across the top of the tower: it rests
      // on it like a seesaw (squares stuck out sideways would just droop)
      { s: 'G', c: 'yellow', on: 14, edge: 'top', ej: 1, toward: [1, 0], pick: 'close' }, // 17 jib
      { s: 'H', c: 'red', on: 17, edge: [1, 0], pick: 'down' },           // 18 hook line hangs
      { s: 'T', c: 'red', on: 18, edge: 'bottom', pick: 'down' },         // 19 hook
      { s: 'S', c: 'purple', on: 17, edge: [-1, 0], pick: 'down' },       // 20 counterweights hang at the back
      { s: 'S', c: 'blue', on: 20, edge: 'bottom', pick: 'along' },       // 21 (enough to balance the hook)
    ] },
  { id: 'stego', he: 'סטגוזאורוס על גלגלים', en: 'Pull-Along Stegosaurus', stars: 5, finale: 'drive',
    steps: [
      { s: 'C', c: 'green', floor: [0, 0] },                              // 0 rear base
      { s: 'C', c: 'green', floor: [2, 0] },                              // 1 front base
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'green', on: 0, edge: e, pick: 'up' })),  // 2..5
      ...[0, 1, 3, 4].map(e => ({ s: 'S', c: 'green', on: 1, edge: e, pick: 'up' })),  // 6..9
      { s: 'S', c: 'green', on: 0, edge: 5, pick: 'up' },                 // 10 rear
      { s: 'S', c: 'green', on: 1, edge: 2, pick: 'up' },                 // 11 front
      { s: 'S', c: 'yellow', on: 2, edge: 'top', extra: [30], onlyExtra: true, pick: 'ridge' }, // 12 back roof
      { s: 'S', c: 'yellow', on: 3, edge: 'top', extra: [30], onlyExtra: true, pick: 'ridge' }, // 13
      { s: 'S', c: 'yellow', on: 6, edge: 'top', extra: [30], onlyExtra: true, pick: 'ridge' }, // 14
      { s: 'S', c: 'yellow', on: 7, edge: 'top', extra: [30], onlyExtra: true, pick: 'ridge' }, // 15
      { s: 'S', c: 'yellow', on: 4, edge: 'top', pick: 'close' },         // 16
      { s: 'S', c: 'yellow', on: 5, edge: 'top', pick: 'close' },         // 17
      { s: 'S', c: 'yellow', on: 8, edge: 'top', pick: 'close' },         // 18
      { s: 'S', c: 'yellow', on: 9, edge: 'top', pick: 'close' },         // 19
      { s: 'T', c: 'green', on: 10, edge: 'top', pick: 'close' },         // 20 gables
      { s: 'T', c: 'green', on: 11, edge: 'top', pick: 'close' },         // 21
      { s: 'T', c: 'orange', on: 12, edge: { top: true, shared: true }, pick: 'up' }, // 22..25 back plates
      { s: 'I', c: 'red', on: 13, edge: { top: true, shared: true }, pick: 'up' },
      { s: 'I', c: 'red', on: 14, edge: { top: true, shared: true }, pick: 'up' },
      { s: 'T', c: 'orange', on: 15, edge: { top: true, shared: true }, pick: 'up' },
      { s: 'S', c: 'green', on: 1, edge: { dir: [1, 0], shared: true }, pick: 'flat' }, // 26 head
      { s: 'H', c: 'green', on: 26, edge: [1, 0], pick: 'up' },           // 27
      { s: 'H', c: 'green', on: 26, edge: [0, 1], pick: 'up' },           // 28
      { s: 'H', c: 'green', on: 26, edge: [0, -1], pick: 'up' },          // 29
      { s: 'S', c: 'yellow', on: 28, edge: 'top', pick: 'close' },        // 30
      { s: 'S', c: 'green', on: 0, edge: { dir: [-1, 0], shared: true }, pick: 'flat' }, // 31 tail
      { s: 'I', c: 'green', on: 31, edge: [-1, 0], pick: 'along' },       // 32
      { s: 'T', c: 'orange', on: 31, edge: [0, 1], pick: 'up' },          // 33 tail spikes
      { s: 'T', c: 'orange', on: 31, edge: [0, -1], pick: 'up' },         // 34
    ] },
  { id: 'dragon', he: 'דרקון מעופף', en: 'Flying Dragon', stars: 5, finale: 'fly',
    flap: [{ tiles: [21, 22, 29], hinge: 21 }, { tiles: [23, 24, 30], hinge: 23 }],
    steps: [
      { s: 'S', c: 'green', floor: [0, 0] },                              // 0 chest
      { s: 'S', c: 'green', floor: [-1, 0] },                             // 1 belly
      { s: 'S', c: 'green', on: 0, edge: [0, 1], pick: 'up' },            // 2
      { s: 'S', c: 'green', on: 0, edge: [0, -1], pick: 'up' },           // 3
      { s: 'S', c: 'green', on: 0, edge: [1, 0], pick: 'up' },            // 4
      { s: 'S', c: 'green', on: 1, edge: [0, 1], pick: 'up' },            // 5
      { s: 'S', c: 'green', on: 1, edge: [0, -1], pick: 'up' },           // 6
      { s: 'S', c: 'green', on: 1, edge: [-1, 0], pick: 'up' },           // 7
      { s: 'S', c: 'yellow', on: 5, edge: 'top', pick: 'close' },         // 8 back
      ...stack([2, 3, 4], 'green'),                                       // 9..11 neck
      { s: 'S', c: 'green', on: 8, edge: [1, 0], pick: 'up' },            // 12
      { s: 'S', c: 'yellow', on: 9, edge: 'top', pick: 'close' },         // 13
      { s: 'S', c: 'orange', on: 13, edge: sh([1, 0]), pick: 'up' },      // 14 head, sitting on the neck
      { s: 'S', c: 'green', on: 13, edge: sh([0, 1]), pick: 'up' },       // 15
      { s: 'S', c: 'green', on: 13, edge: sh([0, -1]), pick: 'up' },      // 16
      { s: 'S', c: 'green', on: 13, edge: sh([-1, 0]), pick: 'up' },      // 17
      { s: 'S', c: 'yellow', on: 15, edge: 'top', pick: 'close' },        // 18
      { s: 'T', c: 'red', on: 18, edge: sh([0, 1]), pick: 'up' },         // 19 horns
      { s: 'T', c: 'red', on: 18, edge: sh([0, -1]), pick: 'up' },        // 20
      { s: 'S', c: 'purple', on: 8, edge: sh([0, 1]), pick: 'up' },       // 21 wings raised (held out flat they'd droop)
      { s: 'I', c: 'blue', on: 21, edge: 'top', pick: 'along' },          // 22
      { s: 'S', c: 'purple', on: 8, edge: sh([0, -1]), pick: 'up' },      // 23
      { s: 'I', c: 'blue', on: 23, edge: 'top', pick: 'along' },          // 24
      { s: 'S', c: 'green', on: 1, edge: sh([-1, 0]), pick: 'flat' },     // 25 tail, lying on the floor
      { s: 'I', c: 'green', on: 25, edge: [-1, 0], pick: 'along' },       // 26
      { s: 'T', c: 'red', on: 25, edge: [0, 1], pick: 'up' },             // 27 spikes
      { s: 'T', c: 'red', on: 25, edge: [0, -1], pick: 'up' },            // 28
      { s: 'R', c: 'purple', on: 21, edge: [-1, 0], pick: 'along' },      // 29 wing membranes
      { s: 'R', c: 'purple', on: 23, edge: [-1, 0], pick: 'along' },      // 30
    ] },
  { id: 'launchpad', he: 'אתר שיגור', en: 'Launch Pad', stars: 5, finale: 'launch', launch: 0,
    steps: [
      ...rocket([0, 0], 0),                                               // 0..24
      { s: 'S', c: 'orange', floor: [2, 0] },                             // 25 gantry
      ...ring(25, 'orange'),                                              // 26..29
      ...stack([26, 27, 28, 29], 'yellow'),                               // 30..33
      ...stack([30, 31, 32, 33], 'orange'),                               // 34..37
      ...stack([34, 35, 36, 37], 'yellow'),                               // 38..41
      { s: 'H', c: 'red', on: 36, edge: { top: true, shared: true }, pick: 'in' }, // 42 arm toward the rocket
      { s: 'S', c: 'orange', on: 38, edge: 'top', pick: 'close' },        // 43 tower roof
      { s: 'T', c: 'green', on: 43, edge: sh([1, 0]), pick: 'up' },       // 44 flag
    ] },
]);

// easiest first, so the list climbs from 2 stars to 5
function sortByStars(list) { return list.map((r, i) => [r, i]).sort((a, b) => a[0].stars - b[0].stars || a[1] - b[1]).map(x => x[0]); }


function horiz(v) { return v.clone().setY(0); }
function centreOf(tiles) {
  const c = new Vector3();
  tiles.forEach(t => c.add(t.center));
  return c.multiplyScalar(1 / Math.max(1, tiles.length));
}

function pickEdge(p, sel, w) {
  if (typeof sel === 'number') return p.bonds[sel] && p.bonds[sel].length < 2 ? sel : -1;
  if (Array.isArray(sel)) sel = { dir: sel };
  if (typeof sel === 'string') sel = { [sel]: true };
  if (!sel) return -1;
  const want = sel.shared || sel.corner ? 1 : 0;
  let pool = p.edges.map((e, i) => i).filter(i => p.bonds[i].length === want);
  if (sel.corner) pool = pool.filter(i => Math.abs(p.edges[i].a.y - p.edges[i].b.y) > 0.5 * p.edges[i].len);
  if (!pool.length) return -1;
  const best = (f) => pool.reduce((b, i) => (b < 0 || f(i) > f(b) + 1e-3 ? i : b), -1);
  if (sel.free) return pool[0];
  if (sel.top) return best(i => p.edges[i].mid.y);
  if (sel.bottom) return best(i => -p.edges[i].mid.y);
  if (sel.touch) return pool.find(i => p.edges[i].a.distanceTo(sel.pt) < 0.03 || p.edges[i].b.distanceTo(sel.pt) < 0.03) ?? -1;
  if (sel.corner) {
    const cen = centreOf(w.cluster(p));
    const d = new Vector3(sel.corner[0], 0, sel.corner[1]).normalize();
    return best(i => horiz(p.edges[i].mid.clone().sub(cen)).dot(d));
  }
  if (sel.dir) { // the edge furthest that way; on a long side, the one in the middle
    const d = new Vector3(sel.dir[0], 0, sel.dir[1]).normalize();
    return best(i => { const v = horiz(p.edges[i].mid.clone().sub(p.center)); const a = v.dot(d); return a - 0.002 * v.addScaledVector(d, -a).length(); });
  }
  return -1;
}

function pickCand(cs, st, p, ei, w) {
  const rule = st.pick;
  const cen = centreOf(w.tiles);
  const mid = p.edges[ei].mid;
  const ny = c => Math.abs(c.normal.y);
  // how squarely a pose points away from the build, through its edge
  const outward = (c) => {
    const a = horiz(c.centre.clone().sub(mid)), b = horiz(mid.clone().sub(cen));
    return a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8 ? 0 : a.normalize().dot(b.normalize());
  };
  if (st.ej !== undefined) cs = cs.filter(c => c.ej === st.ej); // which edge of the new tile meets the old one
  if (st.toward) { // among equals, the pose reaching furthest this way
    const d = new Vector3(st.toward[0], 0, st.toward[1]).normalize();
    cs = cs.map(c => Object.assign(c, { closures: c.closures + horiz(c.centre.clone()).dot(d) * 1e-3 }));
  }
  if (st.onlyExtra) {
    const ex = (st.extra || []).flatMap(d => [d, -d].map(x => x * Math.PI / 180));
    cs = cs.filter(c => ex.some(x => Math.abs(Math.atan2(Math.sin(c.phi - x), Math.cos(c.phi - x))) < 0.02));
  }
  const by = (list, f) => list.sort((a, b) => f(b) - f(a))[0] || null;
  switch (rule) {
    case 'up': return by(cs.filter(c => ny(c) < 0.05), c => c.centre.y);
    case 'flat': return by(cs.filter(c => ny(c) > 0.95 && Math.abs(c.centre.y - mid.y) < 0.05), c => c.closures * 10 + outward(c));
    case 'lean': return by(cs.filter(c => ny(c) > 0.05 && ny(c) < 0.98 && c.centre.y > mid.y), c => c.closures * 10 + c.centre.y);
    case 'close': return by(cs.filter(c => c.closures > 0), c => c.closures * 10 + c.centre.y);
    case 'in': return by(cs.filter(c => ny(c) > 0.95), c => -c.centre.distanceTo(cen));
    case 'out': return by(cs.filter(c => ny(c) > 0.95), c => c.centre.distanceTo(cen));
    case 'high': return by(cs, c => c.centre.y);
    case 'fin': return by(cs.filter(c => ny(c) < 0.05), c => Math.round(outward(c) * 100) - c.centre.y * 0.5);
    case 'wing': return by(cs.filter(c => ny(c) > 0.95), c => outward(c));
    // keep going in the parent's own plane (blades, flat tails)
    case 'along': return by(cs.filter(c => Math.abs(c.normal.dot(p.normal)) > 0.99 && Math.abs(c.centre.clone().sub(p.center).dot(p.normal)) < 0.02), c => c.centre.distanceTo(p.center));
    case 'down': return by(cs.filter(c => ny(c) < 0.05), c => -c.centre.y);
    // a sloping roof that leans in over the build
    case 'ridge': return by(cs.filter(c => ny(c) > 0.05 && ny(c) < 0.98 && c.centre.y > mid.y), c => c.closures * 10 - horiz(c.centre.clone().sub(cen)).length());
    default: return null;
  }
}

// Turn a recipe into placed tiles, in build order. Throws if a step can't snap.
export function resolveRecipe(r) {
  const w = new World();
  const out = [];
  r.steps.forEach((st, i) => {
    let k;
    if (st.floor) {
      k = floorCandidate(w, st.s, new Vector3(st.floor[0], 0, st.floor[1]), st.turn || 0);
      if (!k) throw new Error(`${r.id} step ${i}: floor spot taken`);
    } else {
      const p = w.tiles[st.on];
      if (!p) throw new Error(`${r.id} step ${i}: no tile ${st.on}`);
      const ei = pickEdge(p, st.edge, w);
      if (ei < 0) throw new Error(`${r.id} step ${i}: no free edge ${JSON.stringify(st.edge)}`);
      const cs = edgeCandidates(w, st.s, p, ei, st.extra || []);
      k = pickCand(cs, st, p, ei, w);
      if (!k) throw new Error(`${r.id} step ${i}: no '${st.pick}' pose`);
    }
    const t = w.add(st.s, st.c, k.m);
    out.push({ shape: st.s, color: st.c, m: k.m.clone(), floor: !!st.floor, parent: k.parent ? w.tiles.indexOf(k.parent) : -1, ei: k.ei, ej: k.ej, phi: k.phi, seam: k.floor ? t.center.clone() : k.parent.edges[k.ei].mid.clone() });
  });
  return { id: r.id, tiles: out, world: w };
}
