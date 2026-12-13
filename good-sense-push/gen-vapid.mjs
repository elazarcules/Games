// Creates the VAPID key pair: the private key goes ONLY into a Cloudflare secret, the public key into the app.
import { webcrypto as c } from 'node:crypto';
const k = await c.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = Buffer.from(await c.subtle.exportKey('raw', k.publicKey)).toString('base64url');
const jwk = await c.subtle.exportKey('jwk', k.privateKey);
process.stdout.write(JSON.stringify({ publicKey: raw, privateJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } }));
