/** @jest-environment node */
import {
  publishThreadsPost,
  validateThreadsText,
  truncateThreadsText,
  THREADS_TEXT_MAX_LENGTH,
} from '../threads';

const mockFetch = jest.fn();
global.fetch = mockFetch;

jest.mock('@/lib/constants', () => ({
  THREADS_API_VERSION: 'v1.0',
}));

beforeAll(() => {
  jest.spyOn(global, 'setTimeout').mockImplementation(((cb: string | ((...args: unknown[]) => void)) => {
    if (typeof cb === 'function') cb();
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe('validateThreadsText', () => {
  it('必須で空ならエラー', () => {
    expect(validateThreadsText('', true)).toMatch(/必須/);
    expect(validateThreadsText(undefined, true)).toMatch(/必須/);
  });

  it('500文字超はエラー', () => {
    const long = 'あ'.repeat(THREADS_TEXT_MAX_LENGTH + 1);
    expect(validateThreadsText(long, false)).toMatch(/500/);
  });

  it('正常テキストは null', () => {
    expect(validateThreadsText('hello', true)).toBeNull();
  });
});

describe('truncateThreadsText', () => {
  it('500字以内はそのまま', () => {
    expect(truncateThreadsText('短い')).toBe('短い');
  });

  it('501字は500字に切る', () => {
    const long = 'あ'.repeat(THREADS_TEXT_MAX_LENGTH + 1);
    const cut = truncateThreadsText(long);
    expect(cut.length).toBe(THREADS_TEXT_MAX_LENGTH);
    expect(validateThreadsText(cut, true)).toBeNull();
  });
});

describe('publishThreadsPost', () => {
  const threadsUserId = 'threads-user-1';
  const accessToken = 'threads-token';

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('TEXT 投稿が成功する（コンテナ作成→公開）', async () => {
    mockFetch
      .mockResolvedValueOnce({ json: async () => ({ id: 'container-text' }) })
      .mockResolvedValueOnce({ json: async () => ({ id: 'media-text' }) });

    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'TEXT',
      text: 'CLIテスト',
    });

    expect(result.success).toBe(true);
    expect(result.threadsMediaId).toBe('media-text');
    expect(result.containerId).toBe('container-text');
    expect(result.apiCalls).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const createCall = mockFetch.mock.calls[0];
    expect(createCall[0]).toContain(`v1.0/${threadsUserId}/threads`);
    expect(createCall[1].body).toContain('media_type=TEXT');
    expect(createCall[1].body).toContain('text=');

    const publishCall = mockFetch.mock.calls[1];
    expect(publishCall[0]).toContain(`v1.0/${threadsUserId}/threads_publish`);
    expect(publishCall[1].body).toContain('creation_id=container-text');
  });

  it('IMAGE 投稿が成功する（コンテナ→status待ち→公開）', async () => {
    mockFetch
      .mockResolvedValueOnce({ json: async () => ({ id: 'container-img' }) })
      .mockResolvedValueOnce({ json: async () => ({ status: 'FINISHED', id: 'container-img' }) })
      .mockResolvedValueOnce({ json: async () => ({ id: 'media-img' }) });

    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'IMAGE',
      imageUrl: 'https://example.com/photo.jpg',
      text: '画像付き',
    });

    expect(result.success).toBe(true);
    expect(result.threadsMediaId).toBe('media-img');
    expect(result.apiCalls).toBe(3);

    const createBody = mockFetch.mock.calls[0][1].body as string;
    expect(createBody).toContain('media_type=IMAGE');
    expect(createBody).toContain('image_url=');
    expect(createBody).toContain('text=');
  });

  it('IMAGE で imageUrl 無しは失敗', async () => {
    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'IMAGE',
      text: 'no image',
    });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/imageUrl/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('TEXT で text 無しは失敗', async () => {
    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'TEXT',
    });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/text/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('コンテナ作成エラーを返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ error: { message: 'Invalid OAuth access token' } }),
    });

    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'TEXT',
      text: 'fail',
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid OAuth/);
    expect(result.apiCalls).toBe(1);
  });

  it('画像処理 ERROR で失敗する', async () => {
    mockFetch
      .mockResolvedValueOnce({ json: async () => ({ id: 'container-bad' }) })
      .mockResolvedValueOnce({
        json: async () => ({
          status: 'ERROR',
          error_message: 'FAILED_DOWNLOADING_VIDEO',
        }),
      });

    const result = await publishThreadsPost({
      threadsUserId,
      accessToken,
      mediaType: 'IMAGE',
      imageUrl: 'https://example.com/x.jpg',
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/ERROR|FAILED/);
    expect(result.containerId).toBe('container-bad');
  });
});
