import { checkRequestSize, consumeRateLimit, matchesMediaMagic, maskSecrets, resetRateLimit } from '@/lib/security-utils';
import { verifyWebhookToken } from '@/lib/webhook-verify';
import { isAllowedOrigin } from '@/lib/csrf';

describe('media magic and upload size', () => {
  it('accepts the currently supported file signatures and rejects mismatches', () => {
    expect(matchesMediaMagic('image/jpeg', Buffer.from([0xff,0xd8,0xff,0]))).toBe(true);
    expect(matchesMediaMagic('image/png', Buffer.from([137,80,78,71,13,10,26,10]))).toBe(true);
    expect(matchesMediaMagic('image/webp', Buffer.from('RIFF0000WEBP'))).toBe(true);
    expect(matchesMediaMagic('image/gif', Buffer.from('GIF89a'))).toBe(true);
    expect(matchesMediaMagic('video/mp4', Buffer.from('0000ftypisom'))).toBe(true);
    expect(matchesMediaMagic('video/quicktime', Buffer.from('0000ftypqt  '))).toBe(true);
    expect(matchesMediaMagic('image/jpeg', Buffer.from('not jpeg'))).toBe(false);
  });
  it('limits declared request length but accepts absent Content-Length', () => {
    expect(checkRequestSize({ headers: new Headers({ 'content-length': '100' }) } as Request)).toBe(true);
    expect(checkRequestSize({ headers: new Headers() } as Request)).toBe(true);
  });
});

describe('rate limits, webhook tokens, and secret masking', () => {
  it('allows same origin and missing Origin, and rejects cross origin', () => {
    expect(isAllowedOrigin('https://app.test', ['https://app.test'])).toBe(true);
    expect(isAllowedOrigin(null, ['https://app.test'])).toBe(true);
    expect(isAllowedOrigin('https://evil.test', ['https://app.test'])).toBe(false);
  });
  it('blocks at limit and allows after reset', () => {
    const key = 'test-security-rate'; resetRateLimit(key);
    expect(consumeRateLimit(key, 1, 10000, 1000).allowed).toBe(true);
    expect(consumeRateLimit(key, 1, 10000, 1001).allowed).toBe(false);
    resetRateLimit(key);
    expect(consumeRateLimit(key, 1, 10000, 1002).allowed).toBe(true);
  });
  it('compares verify tokens and masks URL and structured secrets', () => {
    expect(verifyWebhookToken('expected', 'expected')).toBe(true);
    expect(verifyWebhookToken('wrong', 'expected')).toBe(false);
    expect(maskSecrets('https://x.test/?access_token=secret&x=1')).not.toContain('secret');
    expect(maskSecrets({ api_key: 'secret' })).not.toContain('secret');
  });
});
