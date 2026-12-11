/** @jest-environment node */
/**
 * Web検索クライアント（Tavily API）テスト
 */
import { searchWithTavily, buildSearchQuery } from '../web-research';

const mockFetch = jest.fn();
global.fetch = mockFetch;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('searchWithTavily', () => {
  it('正しいAPIエンドポイントを呼び出す', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    });

    await searchWithTavily('tvly-test', 'スキンケア トレンド');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.tavily.com/search');
    expect(options.method).toBe('POST');
  });

  it('API_KEYをbodyに含める', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    });

    await searchWithTavily('tvly-my-key', 'test');

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.api_key).toBe('tvly-my-key');
  });

  it('検索クエリとmax_resultsをbodyに含める', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    });

    await searchWithTavily('key', 'スキンケア', 3);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.query).toBe('スキンケア');
    expect(body.max_results).toBe(3);
  });

  it('正常レスポンスからtitle, content, urlを抽出する', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [
          { title: 'トレンド記事', content: '今年のスキンケアトレンドは...', url: 'https://example.com/trend' },
          { title: '美容ニュース', content: 'ビタミンCが注目...', url: 'https://example.com/news' },
        ],
      }),
    });

    const results = await searchWithTavily('key', 'スキンケア');
    expect(results).toHaveLength(2);
    expect(results[0].title).toBe('トレンド記事');
    expect(results[0].url).toBe('https://example.com/trend');
  });

  it('結果が0件の場合、空配列を返す', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    });

    const results = await searchWithTavily('key', 'very_obscure_topic');
    expect(results).toHaveLength(0);
  });

  it('APIエラー(401)時にエラーをスローする', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    });

    await expect(searchWithTavily('bad-key', 'test')).rejects.toThrow('Tavily API エラー');
  });

  it('APIエラー(429)時にエラーをスローする', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
    });

    await expect(searchWithTavily('key', 'test')).rejects.toThrow('Tavily API エラー');
  });

  it('ネットワークエラー時にエラーをスローする', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    await expect(searchWithTavily('key', 'test')).rejects.toThrow('Network error');
  });

  it('レスポンスのcontentが長い場合、500文字に切り詰める', async () => {
    const longContent = 'あ'.repeat(1000);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [{ title: 'Test', content: longContent, url: 'https://example.com' }],
      }),
    });

    const results = await searchWithTavily('key', 'test');
    expect(results[0].content.length).toBeLessThanOrEqual(500);
  });

  it('APIキーが空の場合にエラーをスローする', async () => {
    await expect(searchWithTavily('', 'test')).rejects.toThrow('APIキーが設定されていません');
  });
});

describe('buildSearchQuery', () => {
  it('テーマからInstagram向け検索クエリを生成する', () => {
    const query = buildSearchQuery('スキンケア');
    expect(query).toContain('スキンケア');
    expect(query).toContain('Instagram');
  });

  it('テーマが空の場合にエラーをスローする', () => {
    expect(() => buildSearchQuery('')).toThrow('テーマが空です');
  });
});
