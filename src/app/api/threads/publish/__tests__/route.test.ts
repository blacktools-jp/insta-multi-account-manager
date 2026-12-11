/** @jest-environment node */

jest.mock('@/lib/instagram', () => ({
  getSupabase: jest.fn(),
}));
jest.mock('@/lib/api-auth', () => ({
  authenticateApiRequest: jest.fn(),
}));
jest.mock('@/lib/crypto', () => ({
  decryptToken: jest.fn(),
}));
jest.mock('@/lib/threads', () => {
  const actual = jest.requireActual('@/lib/threads');
  return {
    ...actual,
    publishThreadsPost: jest.fn(),
  };
});

import { POST } from '../route';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { decryptToken } from '@/lib/crypto';
import { publishThreadsPost, THREADS_TEXT_MAX_LENGTH } from '@/lib/threads';

function mkRequest(body: unknown, headers: Record<string, string> = { 'X-API-KEY': 'k' }) {
  return {
    json: async () => body,
    headers: {
      get: (k: string) => headers[k] || headers[k.toLowerCase()] || null,
    },
  } as unknown as Request;
}

function mkSupabaseAccount(account: unknown) {
  const chain = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data: account, error: null }),
  };
  return {
    from: jest.fn((table: string) => {
      if (table === 'api_request_log') {
        return { insert: jest.fn().mockResolvedValue({ error: null }) };
      }
      return chain;
    }),
  };
}

describe('POST /api/threads/publish', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (authenticateApiRequest as jest.Mock).mockResolvedValue({
      success: true,
      verifiedAccountId: 'ig1',
      tenantId: 't1',
      role: 'api_key',
    });
    (decryptToken as jest.Mock).mockReturnValue('token-plain');
    (getSupabase as jest.Mock).mockReturnValue(
      mkSupabaseAccount({
        instagram_id: 'ig1',
        threads_user_id: 'th1',
        threads_access_token_encrypted: 'enc',
      }),
    );
  });

  it('TEXT で text 無しは 400', async () => {
    const res = await POST(mkRequest({ accountId: 'ig1', mediaType: 'TEXT' }));
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(json.error).toMatch(/text/);
    expect(publishThreadsPost).not.toHaveBeenCalled();
  });

  it('500字超 reject は 400', async () => {
    const res = await POST(
      mkRequest({
        accountId: 'ig1',
        mediaType: 'TEXT',
        text: 'あ'.repeat(THREADS_TEXT_MAX_LENGTH + 1),
      }),
    );
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.error).toMatch(/500/);
    expect(publishThreadsPost).not.toHaveBeenCalled();
  });

  it('IMAGE で imageUrl 無しは 400', async () => {
    const res = await POST(mkRequest({ accountId: 'ig1', mediaType: 'IMAGE', text: 'x' }));
    expect(res.status).toBe(400);
    expect(publishThreadsPost).not.toHaveBeenCalled();
  });

  it('Graph 失敗は 502', async () => {
    (publishThreadsPost as jest.Mock).mockResolvedValue({
      success: false,
      error: 'Invalid OAuth',
      apiCalls: 1,
    });
    const res = await POST(
      mkRequest({ accountId: 'ig1', mediaType: 'TEXT', text: 'hello' }),
    );
    const json = await res.json();
    expect(res.status).toBe(502);
    expect(json.error).toMatch(/Invalid OAuth/);
  });

  it('成功は 200', async () => {
    (publishThreadsPost as jest.Mock).mockResolvedValue({
      success: true,
      threadsMediaId: 'm1',
      containerId: 'c1',
      apiCalls: 2,
    });
    const res = await POST(
      mkRequest({ accountId: 'ig1', mediaType: 'TEXT', text: 'hello' }),
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.threadsMediaId).toBe('m1');
  });

  it('truncate で長文を切って投稿する', async () => {
    (publishThreadsPost as jest.Mock).mockResolvedValue({
      success: true,
      threadsMediaId: 'm2',
      containerId: 'c2',
      apiCalls: 2,
    });
    const long = 'あ'.repeat(THREADS_TEXT_MAX_LENGTH + 10);
    const res = await POST(
      mkRequest({
        accountId: 'ig1',
        mediaType: 'TEXT',
        text: long,
        textOverflow: 'truncate',
      }),
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.textTruncated).toBe(true);
    expect(publishThreadsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        text: long.slice(0, THREADS_TEXT_MAX_LENGTH),
      }),
    );
  });

  it('資格情報未設定は 400', async () => {
    (getSupabase as jest.Mock).mockReturnValue(
      mkSupabaseAccount({
        instagram_id: 'ig1',
        threads_user_id: null,
        threads_access_token_encrypted: null,
      }),
    );
    const res = await POST(
      mkRequest({ accountId: 'ig1', mediaType: 'TEXT', text: 'hi' }),
    );
    expect(res.status).toBe(400);
    expect(publishThreadsPost).not.toHaveBeenCalled();
  });
});
