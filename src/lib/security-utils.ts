import crypto from 'crypto';

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

const MIME_MAGIC: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  'image/webp': b => b.length >= 12 && b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP',
  'image/gif': b => b.length >= 6 && ['GIF87a','GIF89a'].includes(b.toString('ascii',0,6)),
  'video/mp4': b => b.length >= 12 && b.toString('ascii',4,8) === 'ftyp',
  'video/quicktime': b => b.length >= 12 && b.toString('ascii',4,8) === 'ftyp',
};

export function matchesMediaMagic(mime: string, bytes: Buffer): boolean {
  return MIME_MAGIC[mime]?.(bytes) ?? false;
}

export function checkRequestSize(request: Request, maxBytes = MAX_UPLOAD_BYTES): boolean {
  const raw = request.headers.get('content-length');
  if (!raw) return true; // chunked multipart is bounded by the configured request parser/runtime.
  if (!/^\d+$/.test(raw)) return false;
  return Number(raw) <= maxBytes + 1024 * 1024;
}

const buckets = new Map<string, number[]>();
export function consumeRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { allowed: boolean; retryAfter: number } {
  const recent = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= limit) { buckets.set(key, recent); return { allowed: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000)) }; }
  recent.push(now); buckets.set(key, recent); return { allowed: true, retryAfter: 0 };
}
export function resetRateLimit(key: string) { buckets.delete(key); }
export function configuredLimit(name: string, fallback: number): number {
  const value = process.env[name]?.trim(); if (!value) return fallback;
  const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function maskSecrets(value: unknown): string {
  const scrubText = (input: string) => input
    .replace(/([?&](?:access_token|api[_-]?key|client_secret|app_secret|secret|token|refresh_token)=)[^&#\s]*/gi, '$1[REDACTED]')
    .replace(/(["'](?:access[_-]?token|api[_-]?key|client[_-]?secret|app[_-]?secret|secret|refresh[_-]?token|cookie)["']\s*:\s*)"[^"\\]*(?:\\.[^"\\]*)*"/gi, '$1"[REDACTED]"')
    .replace(/((?:access[_-]?token|api[_-]?key|client[_-]?secret|app[_-]?secret|secret|refresh[_-]?token|cookie)\s*[=:]\s*)(["']?)([^\s,;"'}]+)/gi, '$1$2[REDACTED]$2');
  if (typeof value === 'string') return scrubText(value);
  const scrub = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(scrub);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, val]) => [key, /^(?:access[_-]?token|api[_-]?key|client[_-]?secret|app[_-]?secret|secret|refresh[_-]?token|cookie)$/i.test(key) ? '[REDACTED]' : scrub(val)]));
    return typeof item === 'string' ? scrubText(item) : item;
  };
  return JSON.stringify(scrub(value)) ?? String(value);
}

export function verifyOrigin(request: Request, allowedOrigins: string[]): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // Origin-less same-origin fetches and external API clients remain compatible.
  try { return allowedOrigins.some(v => new URL(v).origin === new URL(origin).origin); } catch { return false; }
}

export function timingSafeTextEqual(a: string, b: string): boolean {
  const ah = crypto.createHash('sha256').update(a).digest(); const bh = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ah, bh) && a.length === b.length;
}
