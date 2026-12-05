const encoder = new TextEncoder();
const keyFor = secret => crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign','verify']);
const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2,'0')).join('');

export async function createExamUsageProof(userId, sessionId, secret, now = Date.now()) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
  const payload = `${userId}:${sessionId}:${now + 2 * 60 * 60 * 1000}`;
  const signature = await crypto.subtle.sign('HMAC', await keyFor(secret), encoder.encode(payload));
  return `${payload}:${hex(signature)}`;
}

export async function verifyExamUsageProof(proof, secret, now = Date.now()) {
  const parts = String(proof || '').split(':');
  if (parts.length !== 4 || !/^[0-9a-f-]{36}$/i.test(parts[0]) || !/^[0-9a-f-]{36}$/i.test(parts[1]) || !/^\d{13}$/.test(parts[2]) || !/^[0-9a-f]{64}$/i.test(parts[3])) return null;
  const expires = Number(parts[2]);
  if (expires <= now || expires > now + 2 * 60 * 60 * 1000) return null;
  const payload = parts.slice(0, 3).join(':');
  const signature = new Uint8Array(parts[3].match(/../g).map(value => parseInt(value, 16)));
  const valid = await crypto.subtle.verify('HMAC', await keyFor(secret), signature, encoder.encode(payload));
  return valid ? {userId:parts[0],sessionId:parts[1]} : null;
}
