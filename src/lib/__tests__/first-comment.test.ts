/** @jest-environment node */
/**
 * postFirstComment ユニットテスト
 *
 * 正常系: Meta API がコメントIDを返す → { success: true }
 * エラー系1: Meta API がエラーオブジェクトを返す → { success: false, error }
 * エラー系2: fetch 自体が例外を投げる → { success: false, error }（throwしない）
 */
import { postFirstComment } from '../instagram';

// fetch モック
const mockFetch = jest.fn();
global.fetch = mockFetch;

// constants モック（INSTAGRAM_API_VERSION を固定）
jest.mock('@/lib/constants', () => ({
  INSTAGRAM_API_VERSION: 'v22.0',
}));

// fs モック（instagram.ts が getConfig で利用）
jest.mock('fs', () => ({
  existsSync: jest.fn().mockReturnValue(false),
  readFileSync: jest.fn(),
}));

describe('postFirstComment', () => {
  const mediaId = 'test-media-123';
  const message = '#テストハッシュタグ #インスタ';
  const accessToken = 'test-access-token';

  beforeEach(() => {
    mockFetch.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── 正常系: コメント投稿成功 ──
  it('コメント投稿成功時は { success: true } を返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'comment-456' }),
    });

    const result = await postFirstComment(mediaId, message, accessToken);

    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();

    // 正しいエンドポイントへ POST されていること
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain(`v22.0/${mediaId}/comments`);
    expect(options.method).toBe('POST');

    // message と access_token がリクエストボディに含まれること
    const body = options.body as string;
    expect(body).toContain('message=');
    expect(body).toContain('access_token=');
  });

  // ── エラー系1: Meta API がエラーオブジェクトを返す ──
  it('Meta API がエラーを返した場合は { success: false, error } を返す（throwしない）', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: {
          code: 200,
          message: 'Permissions error',
        },
      }),
    });

    const result = await postFirstComment(mediaId, message, accessToken);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.error).toContain('Permissions error');
    // エラーコードも含まれること
    expect(result.error).toContain('200');
  });

  // ── エラー系2: fetch 自体が例外を投げる ──
  it('fetch が例外を投げた場合も { success: false, error } を返す（throwしない）', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    // throwしないこと: rejectsではなくresolvedとしてテスト
    const result = await postFirstComment(mediaId, message, accessToken);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.error).toContain('Network error');
  });

  // ── エラー系3: Meta API がエラーコードなしでエラーを返す ──
  it('Meta API がエラーコードなしでエラーを返した場合も { success: false } を返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: {
          message: 'Unknown error from Meta',
        },
      }),
    });

    const result = await postFirstComment(mediaId, message, accessToken);

    expect(result.success).toBe(false);
    expect(result.error).toContain('Unknown error from Meta');
    // コード部分は 'unknown' として処理されること
    expect(result.error).toContain('unknown');
  });

  // ── 正常系: メッセージ内容がURLエンコードされてリクエストに含まれること ──
  it('message の内容がリクエストボディに URLエンコードされて含まれること', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'comment-789' }),
    });

    const hashtagMessage = '#日本語ハッシュタグ #test';
    await postFirstComment(mediaId, hashtagMessage, accessToken);

    const body = mockFetch.mock.calls[0][1].body as string;
    // URLSearchParams は自動でエンコードするため、デコード後のテキストを確認する
    const params = new URLSearchParams(body);
    expect(params.get('message')).toBe(hashtagMessage);
    expect(params.get('access_token')).toBe(accessToken);
  });
});
