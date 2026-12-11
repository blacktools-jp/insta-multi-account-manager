/** @jest-environment node */
/**
 * P1-2: checkPublishRateLimit のユニットテスト
 */
import { checkPublishRateLimit, RATE_LIMIT_THRESHOLD_PER_HOUR } from '@/lib/instagram';

function makeSupabase(rows: { request_count: number | null }[], error: unknown = null) {
  const gteMock = jest.fn().mockReturnThis();
  const isMock = jest.fn().mockReturnThis();
  const eqMock = jest.fn().mockReturnThis();
  const select = jest.fn().mockReturnValue({
    gte: gteMock,
    eq: eqMock,
    is: isMock,
    then: (resolve: (v: { data: unknown; error: unknown }) => void) =>
      resolve({ data: rows, error }),
  });
  // chain: select -> gte -> eq/is -> (thenable)
  gteMock.mockImplementation(() => ({
    eq: eqMock,
    is: isMock,
    then: (resolve: (v: { data: unknown; error: unknown }) => void) =>
      resolve({ data: rows, error }),
  }));
  eqMock.mockImplementation(() => ({
    then: (resolve: (v: { data: unknown; error: unknown }) => void) =>
      resolve({ data: rows, error }),
  }));
  isMock.mockImplementation(() => ({
    then: (resolve: (v: { data: unknown; error: unknown }) => void) =>
      resolve({ data: rows, error }),
  }));
  return {
    from: jest.fn().mockReturnValue({ select }),
  };
}

describe('checkPublishRateLimit', () => {
  it('閾値を超えない場合は allowed=true を返す', async () => {
    const supabase = makeSupabase([{ request_count: 10 }, { request_count: 20 }]);
    const res = await checkPublishRateLimit(supabase, 'tok-1', 14);
    expect(res.allowed).toBe(true);
    expect(res.used).toBe(30);
    expect(res.threshold).toBe(RATE_LIMIT_THRESHOLD_PER_HOUR);
  });

  it('閾値を超える想定なら allowed=false を返す', async () => {
    const supabase = makeSupabase([{ request_count: 170 }]);
    const res = await checkPublishRateLimit(supabase, 'tok-1', 14);
    expect(res.allowed).toBe(false);
    expect(res.used).toBe(170);
    expect(res.reason).toContain('Rate Limit');
  });

  it('ちょうど閾値の場合は allowed=true (超えた時点で false)', async () => {
    const supabase = makeSupabase([{ request_count: RATE_LIMIT_THRESHOLD_PER_HOUR - 14 }]);
    const res = await checkPublishRateLimit(supabase, 'tok-1', 14);
    expect(res.allowed).toBe(true);
  });

  it('DB エラー時は安全側で allowed=true を返す (既存挙動維持)', async () => {
    const supabase = makeSupabase([], new Error('db down'));
    const res = await checkPublishRateLimit(supabase, 'tok-1', 14);
    expect(res.allowed).toBe(true);
    expect(res.used).toBe(0);
  });

  it('request_count が null の行は 0 として扱う', async () => {
    const supabase = makeSupabase([{ request_count: null }, { request_count: 50 }]);
    const res = await checkPublishRateLimit(supabase, 'tok-1', 14);
    expect(res.used).toBe(50);
    expect(res.allowed).toBe(true);
  });

  it('tokenGroupId が null のときは is(null) ブランチで動作する', async () => {
    const supabase = makeSupabase([{ request_count: 5 }]);
    const res = await checkPublishRateLimit(supabase, null, 14);
    expect(res.allowed).toBe(true);
  });
});
