/** @jest-environment node */
import { withRetry } from '../retry';

describe('withRetry', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    // setTimeoutをモックして遅延をスキップ
    jest.spyOn(global, 'setTimeout').mockImplementation((fn: TimerHandler) => {
      if (typeof fn === 'function') fn();
      return 0 as unknown as NodeJS.Timeout;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ─── 1. 初回成功 → すぐに値を返す ───
  it('初回成功 → すぐに値を返す', async () => {
    const fn = jest.fn().mockResolvedValue('success');

    const result = await withRetry(fn);

    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  // ─── 2. 429エラーでリトライし、2回目で成功 ───
  it('429エラーでリトライし、2回目で成功', async () => {
    const rateLimitError = Object.assign(new Error('Rate limit'), { status: 429 });
    const fn = jest.fn()
      .mockRejectedValueOnce(rateLimitError)
      .mockResolvedValueOnce('ok');

    const result = await withRetry(fn);

    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  // ─── 3. 500エラーでリトライ ───
  it('500エラーでリトライし成功', async () => {
    const serverError = Object.assign(new Error('Internal Server Error'), { status: 500 });
    const fn = jest.fn()
      .mockRejectedValueOnce(serverError)
      .mockResolvedValueOnce('recovered');

    const result = await withRetry(fn);

    expect(result).toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  // ─── 4. 400エラーは即座にthrow（リトライしない） ───
  it('400エラーは即座にthrow（リトライしない）', async () => {
    const badRequest = Object.assign(new Error('Bad Request'), { status: 400 });
    const fn = jest.fn().mockRejectedValue(badRequest);

    await expect(withRetry(fn)).rejects.toThrow('Bad Request');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  // ─── 5. MAX_RETRIES超過で最後のエラーをthrow ───
  it('MAX_RETRIES超過で最後のエラーをthrow', async () => {
    const serverError = Object.assign(new Error('Server Error'), { status: 500 });
    const fn = jest.fn().mockRejectedValue(serverError);

    await expect(withRetry(fn)).rejects.toThrow('Server Error');
    // 初回(1) + リトライ3回 = 4回
    expect(fn).toHaveBeenCalledTimes(4);
  });

  // ─── 6. ネットワークエラー(ECONNRESET)でリトライ ───
  it('ネットワークエラー(ECONNRESET)でリトライ', async () => {
    const networkError = Object.assign(new Error('Connection reset'), { code: 'ECONNRESET' });
    const fn = jest.fn()
      .mockRejectedValueOnce(networkError)
      .mockResolvedValueOnce('reconnected');

    const result = await withRetry(fn);

    expect(result).toBe('reconnected');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  // ─── 7. ジッターが範囲内（0.5x〜1.0x）であること ───
  it('ジッターが範囲内（0.5x〜1.0x）であること', async () => {
    // setTimeoutモックを一旦解除して遅延値を記録する
    jest.restoreAllMocks();

    const delays: number[] = [];
    jest.spyOn(global, 'setTimeout').mockImplementation((fn: TimerHandler, ms?: number) => {
      if (ms !== undefined) delays.push(ms);
      if (typeof fn === 'function') fn();
      return 0 as unknown as NodeJS.Timeout;
    });

    const serverError = Object.assign(new Error('Server Error'), { status: 500 });
    const fn = jest.fn()
      .mockRejectedValueOnce(serverError) // attempt 0 失敗 → delay = 2^0 * 1000 * jitter
      .mockRejectedValueOnce(serverError) // attempt 1 失敗 → delay = 2^1 * 1000 * jitter
      .mockRejectedValueOnce(serverError) // attempt 2 失敗 → delay = 2^2 * 1000 * jitter
      .mockRejectedValue(serverError);    // attempt 3 失敗 → throw

    await expect(withRetry(fn)).rejects.toThrow();

    // 3回のリトライ分のdelayが記録されるはず
    expect(delays).toHaveLength(3);

    // attempt 0: baseDelay=1000, jitter 0.5〜1.0 → 500〜1000
    expect(delays[0]).toBeGreaterThanOrEqual(500);
    expect(delays[0]).toBeLessThanOrEqual(1000);

    // attempt 1: baseDelay=2000, jitter 0.5〜1.0 → 1000〜2000
    expect(delays[1]).toBeGreaterThanOrEqual(1000);
    expect(delays[1]).toBeLessThanOrEqual(2000);

    // attempt 2: baseDelay=4000, jitter 0.5〜1.0 → 2000〜4000
    expect(delays[2]).toBeGreaterThanOrEqual(2000);
    expect(delays[2]).toBeLessThanOrEqual(4000);
  });
});
