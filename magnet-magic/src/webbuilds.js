// Magnet Magic — builds copied from photos people share online (Pinterest,
// Instagram, printable build cards), laid out tile by tile. Front faces +z.
import { H3, v3, UP, at, flat, wall, tri, squareRing, polygon, polyFloor, cone, ringWalls } from './layout.js';
import { WHEEL_H } from './geom.js';

const RAIN = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
const S2 = Math.SQRT1_2;

// Square walls round a w × d footprint whose front-left corner is (x0, z0), one level at height y.
// Sides go: front (+z), right (+x), back, left. pick(i) may swap in another tile kind or skip ('-').
function walls(out, x0, z0, w, d, y, color, pick) {
  const P = [];
  for (let i = 0; i < w; i++) P.push([v3(x0 + i, y, z0), v3(x0 + i + 1, y, z0)]);
  for (let i = 0; i < d; i++) P.push([v3(x0 + w, y, z0 - i), v3(x0 + w, y, z0 - i - 1)]);
  for (let i = 0; i < w; i++) P.push([v3(x0 + w - i, y, z0 - d), v3(x0 + w - i - 1, y, z0 - d)]);
  for (let i = 0; i < d; i++) P.push([v3(x0, y, z0 - d + i), v3(x0, y, z0 - d + i + 1)]);
  P.forEach(([a, b], i) => {
    const s = (pick && pick(i)) || 'S';
    if (s === '-') return;
    out.push({ s, c: typeof color === 'function' ? color(i) : color, m: wall(a, b) });
  });
}
const cells = (out, x0, z0, w, d, y, color, s = 'S') => {
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) out.push({ s, c: typeof color === 'function' ? color(i, j) : color, m: flat(x0 + i, y, z0 - j) });
};
// A triangle standing in a vertical side plane, pointing straight out from a vertical edge.
const sideFin = (out, x, z, y, dir, color, s = 'T') => {
  const h = { T: H3, I: 1.5 }[s];
  out.push({ s, c: color, m: tri(v3(x, y, z), v3(x, y + 1, z), v3(x + dir[0] * h, y + 0.5, z + dir[1] * h)) });
};

// ------------------------------------------------------------------
function autobot() {
  const out = [];
  // feet: purple boxes with a toe plate in front
  for (const x0 of [-1.5, 0.5]) {
    walls(out, x0, 0.5, 1, 1, 0, 'purple');
    out.push({ s: 'S', c: 'purple', m: at(v3(x0, 0, 0.5), v3(1, 0, 0), v3(0, 0, 1)) });
  }
  walls(out, -1.5, 0.5, 1, 1, 1, 'red');   // left leg
  walls(out, 0.5, 0.5, 1, 1, 1, 'green');  // right leg
  walls(out, -1.5, 0.5, 3, 1, 2, 'blue');  // hips: one band across both legs
  cells(out, -1.5, 0.5, 3, 1, 3, 'blue');
  for (const x0 of [-1.5, 0.5]) out.push({ s: 'T', c: 'green', m: tri(v3(x0, 3, 0.5), v3(x0 + 1, 3, 0.5), v3(x0 + 0.5, 3 + H3, 0.5)) });
  walls(out, -0.5, 0.5, 1, 1, 3, 'green'); // waist
  walls(out, -0.5, 0.5, 1, 1, 4, (i) => (i === 0 ? 'blue' : 'teal')); // chest
  cone(out, squareRing(1, -0.5, 0.5), 5, 'T', (i) => (i === 0 ? 'blue' : 'orange')); // head
  // arms hang from the shoulders: a plate and a pointed hand
  for (const [sx, col] of [[-1, 'yellow'], [1, 'orange']]) {
    const A = v3(0.5 * sx, 5, 0.5), B = v3(0.5 * sx, 5, -0.5);
    const V = v3(sx * S2, -S2, 0);
    out.push({ s: 'S', c: col, m: at(sx < 0 ? A : B, sx < 0 ? v3(0, 0, -1) : v3(0, 0, 1), V) });
    const a2 = A.clone().add(V), b2 = B.clone().add(V);
    out.push({ s: 'I', c: col, m: tri(a2, b2, a2.clone().add(b2).multiplyScalar(0.5).addScaledVector(V, 1.5)) });
  }
  return out;
}

function rocket3d() { // the printable "ROCKET 3D" card: 14 squares, 4 triangles, 4 tall triangles
  const out = [];
  out.push({ s: 'S', c: 'green', m: flat(-0.5, 0, 0.5) });
  ['green', 'blue', 'red'].forEach((c, l) => walls(out, -0.5, 0.5, 1, 1, l, c));
  out.push({ s: 'S', c: 'red', m: flat(-0.5, 3, 0.5) });
  cone(out, squareRing(1, -0.5, 0.5), 3, 'I', 'yellow');
  for (const [x, z] of [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) sideFin(out, x, z, 0, [Math.sign(x) * S2, Math.sign(z) * S2], 'purple');
  return out;
}

function cat3d() {
  const out = [];
  out.push({ s: 'S', c: 'orange', m: flat(-0.5, 0, 0.5) });
  walls(out, -0.5, 0.5, 1, 1, 0, 'orange');
  walls(out, -0.5, 0.5, 1, 1, 1, 'orange');
  walls(out, -0.5, 0.5, 1, 1, 2, 'pink', (i) => (i === 0 ? 'W' : null)); // the face
  out.push({ s: 'S', c: 'pink', m: flat(-0.5, 3, 0.5) });
  // ears stand up on the sides of the head
  // ears splay out a little, like the photo
  const ear = (x, sx) => { const tilt = 0.42; return v3(x + sx * 1.5 * Math.sin(tilt), 3 + 1.5 * Math.cos(tilt), 0); };
  out.push({ s: 'I', c: 'blue', m: tri(v3(-0.5, 3, 0.5), v3(-0.5, 3, -0.5), ear(-0.5, -1)) });
  out.push({ s: 'I', c: 'blue', m: tri(v3(0.5, 3, -0.5), v3(0.5, 3, 0.5), ear(0.5, 1)) });
  // paws out to the sides at the bottom, arms (right triangles) above them
  sideFin(out, -0.5, 0.5, 0, [-1, 0], 'orange');
  sideFin(out, 0.5, 0.5, 0, [1, 0], 'orange');
  out.push({ s: 'R', c: 'purple', m: at(v3(-0.5, 1, 0.5), v3(-1, 0, 0), UP) });
  out.push({ s: 'R', c: 'purple', m: at(v3(0.5, 1, 0.5), v3(1, 0, 0), UP) });
  // tail sweeps up behind
  out.push({ s: 'I', c: 'orange', m: tri(v3(0.5, 1, -0.5), v3(-0.5, 1, -0.5), v3(0, 1 + 1.3, -0.5 - 0.75)) });
  return out;
}

function dog() {
  const out = [];
  walls(out, 0.5, 0.5, 1, 1, 0, 'yellow');   // front legs
  walls(out, -1.5, 0.5, 1, 1, 0, 'orange');  // back legs
  const cell = ['blue', 'pink', 'green'];
  walls(out, -1.5, 0.5, 3, 1, 1, (i) => (i < 3 ? cell[i] : i === 3 ? 'green' : i < 7 ? cell[6 - i] : 'blue'));
  out.push({ s: 'S', c: 'pink', m: flat(-0.5, 1, 0.5) });       // belly between the legs
  cells(out, -1.5, 0.5, 3, 1, 2, (i) => cell[i]);              // back
  // snout: four triangles meeting in front of the face
  const apex = v3(1.5 + S2, 1.5, 0);
  const F = [v3(1.5, 1, 0.5), v3(1.5, 1, -0.5), v3(1.5, 2, -0.5), v3(1.5, 2, 0.5)];
  for (let i = 0; i < 4; i++) out.push({ s: 'T', c: i % 2 ? 'orange' : 'pink', m: tri(F[i], F[(i + 1) % 4], apex) });
  // ears and tail
  out.push({ s: 'T', c: 'orange', m: tri(v3(0.5, 2, 0.5), v3(1.5, 2, 0.5), v3(1, 2 + H3, 0.5)) });
  out.push({ s: 'T', c: 'orange', m: tri(v3(1.5, 2, -0.5), v3(0.5, 2, -0.5), v3(1, 2 + H3, -0.5)) });
  out.push({ s: 'I', c: 'orange', m: tri(v3(-1.5, 2, 0.5), v3(-1.5, 2, -0.5), v3(-1.5 - 0.75, 2 + 1.3, 0)) });
  return out;
}

function owl() {
  const out = [];
  out.push({ s: 'L', c: 'green', m: flat(-1, 0, 1) });
  const C = [v3(-1, 0, 1), v3(1, 0, 1), v3(1, 0, -1), v3(-1, 0, -1)];
  for (let i = 0; i < 4; i++) out.push({ s: 'L', c: 'green', m: wall(C[i], C[(i + 1) % 4]) });
  // face: two blue eyes and a yellow beak, pink ears on top
  const y = 2;
  out.push({ s: 'T', c: 'yellow', m: tri(v3(-0.5, y, 1), v3(0.5, y, 1), v3(0, y + H3, 1)) });
  out.push({ s: 'T', c: 'blue', m: tri(v3(-1, y + H3, 1), v3(0, y + H3, 1), v3(-0.5, y, 1)) });
  out.push({ s: 'T', c: 'blue', m: tri(v3(0, y + H3, 1), v3(1, y + H3, 1), v3(0.5, y, 1)) });
  out.push({ s: 'T', c: 'pink', m: tri(v3(-1, y + H3, 1), v3(0, y + H3, 1), v3(-0.5, y + 2 * H3, 1)) });
  out.push({ s: 'T', c: 'pink', m: tri(v3(0, y + H3, 1), v3(1, y + H3, 1), v3(0.5, y + 2 * H3, 1)) });
  // wings: big right triangles hanging from the shoulders
  out.push({ s: 'K', c: 'orange', m: at(v3(-1, 2, 1), v3(-1, 0, 0), v3(0, -1, 0)) });
  out.push({ s: 'K', c: 'purple', m: at(v3(1, 2, 1), v3(1, 0, 0), v3(0, -1, 0)) });
  // feet
  out.push({ s: 'T', c: 'green', m: tri(v3(-1, 0, 1), v3(0, 0, 1), v3(-0.5, 0, 1 + H3)) });
  out.push({ s: 'T', c: 'green', m: tri(v3(0, 0, 1), v3(1, 0, 1), v3(0.5, 0, 1 + H3)) });
  return out;
}

function fish() {
  const out = [];
  walls(out, -1, 0.5, 2, 1, 0, 'orange', (i) => (i === 1 || i === 4 ? 'W' : null)); // eyes near the head
  cells(out, -1, 0.5, 2, 1, 1, 'blue');
  const apex = v3(1 + S2, 0.5, 0);
  const F = [v3(1, 0, 0.5), v3(1, 0, -0.5), v3(1, 1, -0.5), v3(1, 1, 0.5)];
  for (let i = 0; i < 4; i++) out.push({ s: 'T', c: i % 2 ? 'red' : 'teal', m: tri(F[i], F[(i + 1) % 4], apex) });
  // tail: two triangles fanning out behind
  for (const sz of [1, -1]) out.push({ s: 'T', c: sz > 0 ? 'yellow' : 'green', m: tri(v3(-1, 0, 0.5 * sz), v3(-1, 1, 0.5 * sz), v3(-1 - H3 * S2, 0.5, sz * (0.5 + H3 * S2))) });
  // side fins on the floor
  out.push({ s: 'T', c: 'purple', m: tri(v3(0, 0, 0.5), v3(1, 0, 0.5), v3(0.5, 0, 0.5 + H3)) });
  out.push({ s: 'T', c: 'purple', m: tri(v3(1, 0, -0.5), v3(0, 0, -0.5), v3(0.5, 0, -0.5 - H3)) });
  return out;
}

function plane() {
  const out = [];
  const col = ['purple', 'blue', 'green', 'yellow']; // tail to nose
  walls(out, -2, 0.5, 4, 1, 0, (i) => (i < 4 ? col[i] : i === 4 ? 'red' : i < 9 ? col[8 - i] : 'purple'), (i) => (i === 4 ? '-' : (i === 1 || i === 2 || i === 6 || i === 7) ? 'W' : null));
  cells(out, -2, 0.5, 4, 1, 1, (i) => col[i]);
  const apex = v3(2 + S2, 0.5, 0);
  const F = [v3(2, 0, 0.5), v3(2, 0, -0.5), v3(2, 1, -0.5), v3(2, 1, 0.5)];
  for (let i = 0; i < 4; i++) out.push({ s: 'T', c: 'red', m: tri(F[i], F[(i + 1) % 4], apex) });
  // wings: a square and an extra-tall triangle each side
  for (const sz of [1, -1]) {
    const z = 0.5 * sz;
    out.push({ s: 'S', c: 'yellow', m: at(v3(0, 0, z), v3(1, 0, 0), v3(0, 0, sz)) });
    out.push({ s: 'J', c: 'green', m: tri(v3(0, 0, z + sz), v3(1, 0, z + sz), v3(0.5, 0, z + sz * 2.83)) });
    out.push({ s: 'T', c: 'purple', m: tri(v3(-2, 0, z), v3(-1, 0, z), v3(-1.5, 0, z + sz * H3)) }); // tailplane
  }
  out.push({ s: 'I', c: 'purple', m: tri(v3(-2, 1, 0.5), v3(-2, 1, -0.5), v3(-2, 2.5, 0)) }); // fin
  return out;
}

function twinTowers() {
  const out = [];
  for (const x0 of [-1.5, 0.5]) {
    out.push({ s: 'S', c: 'blue', m: flat(x0, 0, 0.5) });
    for (let l = 0; l < 4; l++) walls(out, x0, 0.5, 1, 1, l, (i) => RAIN[(l * 2 + i + (x0 > 0 ? 3 : 0)) % 8]);
    cone(out, squareRing(1, x0, 0.5), 4, 'I', (i) => RAIN[(i + 4) % 8]);
  }
  // the bridge between them, with rails above and a truss below
  out.push({ s: 'S', c: 'green', m: flat(-0.5, 2, 0.5) });
  for (const z of [0.5, -0.5]) {
    const a = v3(-0.5, 2, z), b = v3(0.5, 2, z);
    out.push({ s: 'T', c: 'green', m: tri(a, b, v3(0, 2 + H3, z)) });
    out.push({ s: 'T', c: 'yellow', m: tri(a, b, v3(0, 2 - H3, z)) });
  }
  for (const [x, dir] of [[-1.5, -1], [1.5, 1]]) for (const z of [0.5, -0.5]) sideFin(out, x, z, 1, [dir, 0], dir < 0 ? 'orange' : 'yellow');
  return out;
}

function carousel() {
  const out = [];
  const P = polygon(6);
  const c = P.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / 6);
  const outward = (i) => { const m = P[i].clone().add(P[(i + 1) % 6]).multiplyScalar(0.5); return m.sub(c).setY(0).normalize(); };
  // a dodecagon of hexagon, squares and triangles, on the floor and again as the canopy
  const ring = (y, col, withCentre) => {
    if (withCentre) out.push({ s: 'X', c: 'yellow', m: polyFloor(P) });
    for (let i = 0; i < 6; i++) {
      const A = P[i].clone().setY(y), B = P[(i + 1) % 6].clone().setY(y);
      out.push({ s: 'S', c: col(i), m: at(A, B.clone().sub(A), outward(i)) });
    }
    for (let i = 0; i < 6; i++) {
      const V = P[(i + 1) % 6].clone().setY(y);
      out.push({ s: 'T', c: col(i + 3), m: tri(V.clone().add(outward(i)), V.clone().add(outward((i + 1) % 6)), V) });
    }
  };
  ring(0, (i) => RAIN[i % 8], true);
  ringWalls(out, P, 0, 'S', 'yellow');
  ringWalls(out, P, 1, 'S', 'orange', (i) => (i % 2 ? 'W' : null));
  ring(2, (i) => RAIN[(i + 2) % 8], false);
  cone(out, P, 2, 'I', (i) => RAIN[(i + 1) % 8]);
  // little flags hanging round the canopy
  for (let i = 0; i < 6; i++) {
    const n = outward(i);
    const A = P[i].clone().setY(2).add(n), B = P[(i + 1) % 6].clone().setY(2).add(n);
    out.push({ s: 'T', c: RAIN[(i + 5) % 8], m: tri(A, B, A.clone().add(B).multiplyScalar(0.5).add(v3(0, -H3, 0))) });
  }
  return out;
}

function steamboat() {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const x = -1.5 + i;
    out.push({ s: 'S', c: RAIN[i * 2], m: at(v3(x, 0, 0), v3(1, 0, 0), v3(0, H3, 0.5)) });   // hull, a V on its keel
    out.push({ s: 'S', c: RAIN[i * 2 + 1], m: at(v3(x, 0, 0), v3(1, 0, 0), v3(0, H3, -0.5)) });
  }
  cells(out, -1.5, 0.5, 3, 1, H3, 'yellow');
  out.push({ s: 'T', c: 'purple', m: tri(v3(-1.5, H3, 0.5), v3(-1.5, H3, -0.5), v3(-1.5, 0, 0)) }); // stern
  const P = v3(1.5 + 0.8165, 0.57735, 0); // the prow: three triangles meeting at a point
  out.push({ s: 'T', c: 'red', m: tri(v3(1.5, 0, 0), v3(1.5, H3, 0.5), P) });
  out.push({ s: 'T', c: 'red', m: tri(v3(1.5, H3, -0.5), v3(1.5, 0, 0), P) });
  out.push({ s: 'T', c: 'green', m: tri(v3(1.5, H3, 0.5), v3(1.5, H3, -0.5), P) });
  walls(out, -1.5, 0.5, 1, 1, H3, (i) => (i === 1 ? 'blue' : 'green'), (i) => (i === 1 ? 'W' : null)); // cabin
  cone(out, squareRing(1, -1.5, 0.5), H3 + 1, 'T', (i) => (i % 2 ? 'purple' : 'red'));
  out.push({ s: 'J', c: 'purple', m: wall(v3(0.5, H3, 0.5), v3(0.5, H3, -0.5)) }); // funnel
  return out;
}

function marbleTower() {
  const out = [];
  const levels = 6;
  for (const [x0, inner] of [[-1.5, 1], [0.5, 3]]) {
    out.push({ s: 'S', c: 'blue', m: flat(x0, 0, 0.5) });
    for (let l = 0; l < levels; l++) walls(out, x0, 0.5, 1, 1, l, RAIN[(l + (x0 > 0 ? 2 : 0)) % 8], (i) => (i === inner ? null : 'W'));
    cone(out, squareRing(1, x0, 0.5), levels, 'I', x0 < 0 ? 'teal' : 'yellow');
  }
  // zig-zag ramps between the columns, each hinged on a seam and resting on the other side
  const d = 0.866;
  out.push({ s: 'B', c: 'yellow', m: at(v3(-0.5, 6, 0.5), v3(0.5, -d, 0), v3(0, 0, -1)) });
  out.push({ s: 'B', c: 'green', m: at(v3(0.5, 4, -0.5), v3(-0.5, -d, 0), v3(0, 0, 1)) });
  out.push({ s: 'B', c: 'teal', m: at(v3(-0.5, 2, 0.5), v3(0.5, -d, 0), v3(0, 0, -1)) });
  return out;
}

function archBridge() {
  const out = [];
  const L = 4;
  for (let i = 0; i < L; i++) {
    const x = -L / 2 + i;
    out.push({ s: 'A', c: RAIN[i % 8], m: wall(v3(x, 0, 0.5), v3(x + 1, 0, 0.5)) });
    out.push({ s: 'A', c: RAIN[(i + 4) % 8], m: wall(v3(x + 1, 0, -0.5), v3(x, 0, -0.5)) });
  }
  cells(out, -L / 2, 0.5, L, 1, 1, 'blue', 'N');
  const c30 = Math.cos(Math.PI / 6), s30 = 0.5;
  out.push({ s: 'U', c: 'blue', m: at(v3(-L / 2, 1, 0.5), v3(-c30, -s30, 0), v3(0, 0, -1)) });
  out.push({ s: 'U', c: 'blue', m: at(v3(L / 2, 1, -0.5), v3(c30, -s30, 0), v3(0, 0, 1)) });
  for (let i = 0; i < L; i++) {
    const x = -L / 2 + i;
    out.push({ s: 'F', c: 'yellow', m: wall(v3(x, 1, 0.5), v3(x + 1, 1, 0.5)) });
    out.push({ s: 'F', c: 'yellow', m: wall(v3(x + 1, 1, -0.5), v3(x, 1, -0.5)) });
  }
  // a little car waiting at the bottom of the ramp
  const cx = -L / 2 - 2 * c30 - 2.4;
  out.push({ s: 'C', c: 'red', m: flat(cx, WHEEL_H, 0.5) });
  out.push({ s: 'W', c: 'red', m: wall(v3(cx + 2, WHEEL_H, 0.5), v3(cx + 2, WHEEL_H, -0.5)) });
  out.push({ s: 'S', c: 'red', m: wall(v3(cx, WHEEL_H, -0.5), v3(cx, WHEEL_H, 0.5)) });
  out.push({ s: 'B', c: 'orange', m: flat(cx, WHEEL_H + 1, 0.5) });
  return out;
}

// Two floors of stacked bridges, joined by long ramps: up, up again, down, down.
function skyway() {
  const out = [];
  const R = 2 * Math.SQRT2; // a 3-long ramp climbs one floor over this much floor
  const side = (x0, y, n, col) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + 2 * i;
      out.push({ s: 'Aw', c: col(i), m: wall(v3(x, y, 0.5), v3(x + 2, y, 0.5)) });
      out.push({ s: 'Aw', c: col(i + 3), m: wall(v3(x + 2, y, -0.5), v3(x, y, -0.5)) });
    }
  };
  side(0, 0, 5, (i) => RAIN[i % 8]);                     // first floor: five bridges a side
  for (let x = 0; x < 10; x++) out.push({ s: 'N', c: 'blue', m: flat(x, 1, 0.5) });
  side(4, 1, 1, () => 'purple');                          // second floor sits on the middle bridges
  for (let x = 4; x < 6; x++) out.push({ s: 'N', c: 'blue', m: flat(x, 2, 0.5) });
  const ramp = (x, y, dx, dy) => out.push({ s: 'U3', c: 'blue', m: at(v3(x, y, 0.5), v3(dx, dy, 0), v3(0, 0, -1)) });
  ramp(-R, 0, R, 1);       // floor -> first floor
  ramp(4 - R, 1, R, 1);    // first floor -> second floor (rests on the first deck)
  ramp(6, 2, R, -1);       // second floor -> first floor
  ramp(10, 1, R, -1);      // first floor -> floor
  const cx = -R - 2.6;     // the car waits at the bottom
  out.push({ s: 'C', c: 'red', m: flat(cx, WHEEL_H, 0.5) });
  out.push({ s: 'W', c: 'red', m: wall(v3(cx + 2, WHEEL_H, 0.5), v3(cx + 2, WHEEL_H, -0.5)) });
  out.push({ s: 'S', c: 'red', m: wall(v3(cx, WHEEL_H, -0.5), v3(cx, WHEEL_H, 0.5)) });
  out.push({ s: 'B', c: 'orange', m: flat(cx, WHEEL_H + 1, 0.5) });
  return out;
}

// A rocket made flat on the floor: three tall triangles round one tip. Lift the
// tip and they swing up and click shut into a spike standing on three corners.
const FOLD_N = 3, FOLD_SHAPE = 'I', FOLD_H = 1.5;
function foldFan() {
  const out = [];
  const L = Math.hypot(0.5, FOLD_H), al = 2 * Math.atan(0.5 / FOLD_H);
  const apex = v3(0, 0, -0.9);
  const d = (th) => v3(Math.sin(th), 0, Math.cos(th)).multiplyScalar(L).add(apex);
  const order = [0, 1, -1]; // middle first, then the side on the right, then the left
  for (const k of order) out.push({ s: FOLD_SHAPE, c: ['red', 'yellow', 'blue'][order.indexOf(k)], m: tri(d((k - 0.5) * al), d((k + 0.5) * al), apex) });
  return out;
}
function foldRocket() {
  const P = polygon(FOLD_N, 0, 0.1);
  const out = [];
  cone(out, P, 0, FOLD_SHAPE, 'red');
  return [out[0].m, out[1].m, out[2].m]; // front face <- middle, right <- right, left <- left
}

function truck() {
  const out = [];
  const y = WHEEL_H;
  out.push({ s: 'Y', c: 'red', m: flat(-1.5, y, 0.5) });
  // cab at the front
  out.push({ s: 'W', c: 'blue', m: wall(v3(1.5, y, 0.5), v3(1.5, y, -0.5)) });
  out.push({ s: 'W', c: 'blue', m: wall(v3(0.5, y, 0.5), v3(1.5, y, 0.5)) });
  out.push({ s: 'W', c: 'blue', m: wall(v3(1.5, y, -0.5), v3(0.5, y, -0.5)) });
  out.push({ s: 'S', c: 'blue', m: wall(v3(0.5, y, -0.5), v3(0.5, y, 0.5)) });
  out.push({ s: 'S', c: 'yellow', m: flat(0.5, y + 1, 0.5) });
  // the box behind
  for (const [a, b] of [[-1.5, -0.5], [-0.5, 0.5]]) {
    out.push({ s: 'S', c: 'orange', m: wall(v3(a, y, 0.5), v3(b, y, 0.5)) });
    out.push({ s: 'S', c: 'orange', m: wall(v3(b, y, -0.5), v3(a, y, -0.5)) });
  }
  out.push({ s: 'S', c: 'orange', m: wall(v3(-1.5, y, -0.5), v3(-1.5, y, 0.5)) });
  out.push({ s: 'B', c: 'green', m: flat(-1.5, y + 1, 0.5) });
  return out;
}

// id, name, where it comes from, its victory dance, how it is laid out
export const WEB_BUILDS = [
  { id: 'autobot', he: 'רובוט אוטובוט', credit: 'רובוט "Autobots, roll out!" מאינסטגרם, דרך Pinterest', finale: 'wobble', turn: 45, make: autobot },
  { id: 'rocket3d', he: 'טיל תלת־ממד', credit: 'כרטיס "ROCKET 3D": 14 ריבועים, 4 משולשים, 4 משולשים גבוהים', finale: 'launch', make: rocket3d },
  { id: 'cat3d', he: 'חתול תלת־ממד', credit: 'כרטיס "3D CAT" מ־Pinterest', finale: 'wobble', turn: 45, make: cat3d },
  { id: 'dog', he: 'כלב', credit: 'כלב קוביות מ־Pinterest', finale: 'walk', flap: [{ tiles: [26], hinge: 26, beats: 9, amp: 28 }], make: dog },
  { id: 'owl', he: 'ינשוף', credit: 'סרטון ינשוף מ־Pinterest', finale: 'parts', turn: 45, ms: 3200, flap: [{ tiles: [10], hinge: 10, beats: 6, amp: 35 }, { tiles: [11], hinge: 11, beats: 6, amp: 35 }], make: owl },
  { id: 'fish', he: 'דג', credit: 'דג משולשים מ־Pinterest', finale: 'swim', make: fish },
  { id: 'rainbowplane', he: 'מטוס קשת', credit: 'מטוס קשת מ־Pinterest', finale: 'fly', make: plane },
  { id: 'twintowers', he: 'מגדלי תאומים עם גשר', credit: 'שני מגדלים עם גשר באמצע, מ־Pinterest', finale: 'tower', make: twinTowers },
  { id: 'carousel', he: 'קרוסלה', credit: 'קרוסלה מ־Pinterest', finale: 'parts', ms: 6000, spinAll: { turns: 2 }, make: carousel },
  { id: 'steamboat', he: 'ספינת קיטור', credit: '"stoomboot" מ־Pinterest', finale: 'sail', make: steamboat },
  { id: 'marbletower', he: 'מגדל גולות', credit: 'מגדל גולות עם רמפות בזיגזג, מ־Pinterest', finale: 'marble', make: marbleTower },
  { id: 'archbridge', he: 'גשר קשתות עם מכונית', credit: 'גשרים ומעברים עיליים לרכבים, adventure-in-a-box', finale: 'bridge', car: 22, make: archBridge },
  { id: 'skyway', he: 'כביש בשתי קומות', credit: 'גשרים נערמים ורמפות ארוכות (Connetix Creative Roads)', finale: 'bridge', car: 28, make: skyway },
  { id: 'rocketfold', he: 'טיל מתקפל', credit: 'בונים שטוח על הרצפה ומרימים: המשולשים נסגרים לטיל שעומד על שלוש קצוות', finale: 'fold', fold: foldRocket, make: foldFan },
  { id: 'truck', he: 'משאית', credit: 'בסיס משאית של Connetix או רכבת של Playmags', finale: 'drive', make: truck },
];
