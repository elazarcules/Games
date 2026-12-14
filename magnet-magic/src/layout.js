// Magnet Heroes (גיבורי המגנטים) — laying tiles out with plain geometry (used by the generated
// families and the builds copied from photos).
import { Vector3, Matrix4 } from 'three';

export const S3 = Math.sqrt(3);
export const H3 = S3 / 2;

export const SIZES = [
  { id: 's', he: 'קטן', max: 20 },
  { id: 'm', he: 'בינוני', max: 50 },
  { id: 'l', he: 'גדול', max: 120 },
  { id: 'xl', he: 'ענק', max: Infinity },
];
export const sizeOf = (n) => SIZES.find(s => n <= s.max).id;

export const RAINBOW = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
export const v3 = (x, y, z) => new Vector3(x, y, z);
export const UP = v3(0, 1, 0);

// A tile whose local x axis runs along U and local y axis along V, local origin at O.
export function at(O, U, V) {
  const u = U.clone().normalize(), v = V.clone().normalize();
  return new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v)).setPosition(O);
}
export const flat = (x, y, z) => at(v3(x, y, z), v3(1, 0, 0), v3(0, 0, -1));      // lying, local +y toward -z
export const wall = (A, B) => at(A, B.clone().sub(A), UP);                          // standing on segment A→B
// A triangle-shaped tile on base A→B tipping toward `apex`.
export function tri(A, B, apex) {
  const U = B.clone().sub(A).normalize();
  const mid = A.clone().add(B).multiplyScalar(0.5);
  return at(A, U, apex.clone().sub(mid));
}

// Corners of a regular k-gon with unit sides, centred at (cx, cz), first edge along +x at the front.
export function polygon(k, cx = 0, cz = 0) {
  const R = 1 / (2 * Math.sin(Math.PI / k));
  const out = [];
  for (let i = 0; i < k; i++) {
    const th = -Math.PI / 2 - Math.PI / k + (2 * Math.PI * i) / k;
    out.push(v3(cx + R * Math.cos(th), 0, cz - R * Math.sin(th)));
  }
  return out;
}
// Footprint outlines: list of corner points going round, every side 1 long.
export function squareRing(n, x0 = 0, z0 = 0) {
  const P = [];
  for (let i = 0; i < n; i++) P.push(v3(x0 + i, 0, z0));
  for (let i = 0; i < n; i++) P.push(v3(x0 + n, 0, z0 - i));
  for (let i = 0; i < n; i++) P.push(v3(x0 + n - i, 0, z0 - n));
  for (let i = 0; i < n; i++) P.push(v3(x0, 0, z0 - n + i));
  return P;
}
export const lift = (p, y) => v3(p.x, y, p.z);

// A ring of walls on a closed outline at height y.
export function ringWalls(out, P, y, shape, color, pick) {
  for (let i = 0; i < P.length; i++) {
    const a = lift(P[i], y), b = lift(P[(i + 1) % P.length], y);
    out.push({ s: pick ? pick(i, P.length) || shape : shape, c: typeof color === 'function' ? color(i) : color, m: wall(a, b) });
  }
}

// Pointed roof of k triangles over a regular polygon (sides of length 1).
export function cone(out, P, y, shape, color) {
  const k = P.length;
  const hT = { T: H3, I: 1.5, J: 1.83 }[shape];
  const c = P.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / k);
  const apo = 1 / (2 * Math.tan(Math.PI / k));
  const H = Math.sqrt(Math.max(0.0001, hT * hT - apo * apo));
  const apex = v3(c.x, y + H, c.z);
  for (let i = 0; i < k; i++) out.push({ s: shape, c: typeof color === 'function' ? color(i) : color, m: tri(lift(P[i], y), lift(P[(i + 1) % k], y), apex) });
  return y + H;
}

// Square pyramid of side n, faces tiled with equilateral triangles.
export function pyramidFaces(out, x0, z0, n, y, color) {
  const corners = [v3(x0, y, z0), v3(x0 + n, y, z0), v3(x0 + n, y, z0 - n), v3(x0, y, z0 - n)];
  const apex = v3(x0 + n / 2, y + n / Math.SQRT2, z0 - n / 2);
  for (let f = 0; f < 4; f++) {
    const A = corners[f], B = corners[(f + 1) % 4];
    const U = B.clone().sub(A).normalize();
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const V = apex.clone().sub(mid).normalize(); // up the slope; the slope is n * H3 long
    const P = (u, w) => A.clone().addScaledVector(U, u).addScaledVector(V, w * H3);
    for (let r = 0; r < n; r++) {
      for (let i = 0; i < n - r; i++) {
        const u0 = i + r / 2;
        out.push({ s: 'T', c: color(f, r, 0), m: at(P(u0, r), U, V) });                       // pointing up the slope
        if (i < n - r - 1) out.push({ s: 'T', c: color(f, r, 1), m: at(P(u0 + 1.5, r + 1), U.clone().negate(), V.clone().negate()) }); // pointing down
      }
    }
  }
  return y + n / Math.SQRT2;
}

// Gable roof over a w × d box: d squares a side at 60°, gables of d² triangles.
export function gableRoof(out, x0, z0, w, d, y, roofColor, gableColor) {
  for (let i = 0; i < w; i++) {
    for (let k = 0; k < d; k++) {
      // front slope
      const A = v3(x0 + i, y + k * H3, z0 - k * 0.5);
      out.push({ s: 'S', c: roofColor, m: at(A, v3(1, 0, 0), v3(0, H3, -0.5)) });
      // back slope
      const B = v3(x0 + i + 1, y + k * H3, z0 - d + k * 0.5);
      out.push({ s: 'S', c: roofColor, m: at(B, v3(-1, 0, 0), v3(0, H3, 0.5)) });
    }
  }
  // gables: equilateral triangle of side d at each end, tiled with d² triangles
  for (const xx of [x0, x0 + w]) {
    const A = v3(xx, y, z0), U = v3(0, 0, -1), V = UP;
    const P = (u, r) => A.clone().addScaledVector(U, u).addScaledVector(V, r * H3);
    for (let r = 0; r < d; r++) {
      for (let i = 0; i < d - r; i++) {
        const u0 = i + r / 2;
        out.push({ s: 'T', c: gableColor, m: at(P(u0, r), U, V) });
        if (i < d - r - 1) out.push({ s: 'T', c: gableColor, m: at(P(u0 + 1.5, r + 1), U.clone().negate(), V.clone().negate()) });
      }
    }
  }
}


export function polyFloor(P) {
  // a regular polygon tile lying on the floor, its first edge on P[0]→P[1]
  return at(P[0], P[1].clone().sub(P[0]), P[2].clone().sub(P[1]).projectOnPlane(P[1].clone().sub(P[0]).normalize()).normalize().setY(0));
}
