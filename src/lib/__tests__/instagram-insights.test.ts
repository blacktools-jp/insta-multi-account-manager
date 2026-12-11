/** @jest-environment node */
/**
 * instagram-insights.ts のユニットテスト
 * fetch をモックして各関数のロジックを検証
 * v22.0 対応: impressions, plays, video_views(画像) は廃止/非対応
 */
import {
  fetchAccountInfo,
  fetchAccountInsights,
  fetchRecentMedia,
  fetchMediaInsights,
  calcEngagementRate,
  delay,
  getApiRequestCount,
  apiRequestContext,
  logInsightCollection,
} from '@/lib/instagram-insights';

// global.fetch をモック
const mockFetch = jest.fn();
global.fetch = mockFetch;

/** APIカウンターコンテキスト内でテスト関数を実行するヘルパー */
function runWithContext<T>(fn: () => Promise<T>): Promise<T> {
  return apiRequestContext.run({ count: 0 }, fn);
}

describe('instagram-insights', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('fetchAccountInfo', () => {
    it('アカウント情報を正しく変換して返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          id: '123',
          username: 'test_user',
          name: 'Test User',
          profile_picture_url: 'https://example.com/pic.jpg',
          followers_count: 1500,
          follows_count: 200,
          media_count: 50,
        }),
      });

      const result = await runWithContext(() => fetchAccountInfo('123', 'token'));
      expect(result).toEqual({
        id: '123',
        username: 'test_user',
        name: 'Test User',
        avatarUrl: 'https://example.com/pic.jpg',
        followersCount: 1500,
        followsCount: 200,
        mediaCount: 50,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toContain('/v22.0/123');
    });

    it('APIエラー時はnullを返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ error: { message: 'Invalid token' } }),
      });

      const result = await runWithContext(() => fetchAccountInfo('123', 'bad-token'));
      expect(result).toBeNull();
    });

    it('フォロワー数が未定義の場合は0で返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          id: '123',
          username: 'test',
          name: 'Test',
        }),
      });

      const result = await runWithContext(() => fetchAccountInfo('123', 'token'));
      expect(result?.followersCount).toBe(0);
      expect(result?.followsCount).toBe(0);
      expect(result?.mediaCount).toBe(0);
    });
  });

  describe('fetchAccountInsights', () => {
    it('v22.0メトリクスでリクエストされること (impressions/follower_countが含まれない, metric_type=total_value付き)', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          data: [
            { name: 'reach', values: [{ value: 3000 }] },
            { name: 'profile_views', values: [{ value: 100 }] },
            { name: 'website_clicks', values: [{ value: 20 }] },
          ],
        }),
      });

      const result = await runWithContext(() => fetchAccountInsights('123', 'token'));
      expect(result).toEqual({
        reach: 3000,
        profileViews: 100,
        websiteClicks: 20,
      });

      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).not.toContain('impressions');
      expect(url).not.toContain('follower_count');
      expect(url).toContain('reach');
      expect(url).toContain('metric_type=total_value');
    });

    it('APIエラー時はnullを返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ error: { message: 'Permission denied' } }),
      });

      const result = await runWithContext(() => fetchAccountInsights('123', 'token'));
      expect(result).toBeNull();
    });

    it('values配列が空の場合は0で返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          data: [
            { name: 'reach', values: [] },
          ],
        }),
      });

      const result = await runWithContext(() => fetchAccountInsights('123', 'token'));
      expect(result?.reach).toBe(0);
    });
  });

  describe('fetchRecentMedia', () => {
    it('メディア一覧を正しく変換すること', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          data: [
            {
              id: 'media1',
              caption: 'テスト投稿',
              media_type: 'IMAGE',
              permalink: 'https://instagram.com/p/xxx',
              thumbnail_url: 'https://example.com/thumb.jpg',
              timestamp: '2026-04-01T10:00:00+0000',
            },
          ],
        }),
      });

      const result = await runWithContext(() => fetchRecentMedia('123', 'token', 5));
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'media1',
        caption: 'テスト投稿',
        mediaType: 'IMAGE',
        permalink: 'https://instagram.com/p/xxx',
        thumbnailUrl: 'https://example.com/thumb.jpg',
        timestamp: '2026-04-01T10:00:00+0000',
      });
      expect(mockFetch.mock.calls[0][0]).toContain('limit=5');
    });

    it('APIエラー時は空配列を返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ error: { message: 'Error' } }),
      });

      const result = await runWithContext(() => fetchRecentMedia('123', 'token'));
      expect(result).toEqual([]);
    });
  });

  describe('fetchMediaInsights', () => {
    it('v22.0メトリクスでリクエストされること (impressions,plays,video_viewsが含まれない)', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ like_count: 150, comments_count: 20 }),
      });
      mockFetch.mockResolvedValueOnce({
        json: async () => ({
          data: [
            { name: 'reach', values: [{ value: 3000 }] },
            { name: 'saved', values: [{ value: 50 }] },
            { name: 'shares', values: [{ value: 10 }] },
          ],
        }),
      });

      const result = await runWithContext(() => fetchMediaInsights('media1', 'token'));
      expect(result).toEqual({
        reach: 3000,
        likes: 150,
        comments: 20,
        saves: 50,
        shares: 10,
        videoViews: 0,
      });

      const insightsUrl = mockFetch.mock.calls[1][0] as string;
      expect(insightsUrl).not.toContain('impressions');
      expect(insightsUrl).not.toContain('plays');
      expect(insightsUrl).not.toContain('video_views');
      expect(insightsUrl).toContain('reach');
      expect(insightsUrl).toContain('saved');
    });

    it('インサイトAPI失敗時でもいいね・コメント数は返すこと', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ like_count: 100, comments_count: 5 }),
      });
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ error: { message: 'Not available for stories' } }),
      });

      const result = await runWithContext(() => fetchMediaInsights('media1', 'token'));
      expect(result?.likes).toBe(100);
      expect(result?.comments).toBe(5);
      expect(result?.reach).toBe(0);
      expect(result).not.toHaveProperty('impressions');
      expect(result).not.toHaveProperty('plays');
    });
  });

  describe('APIリクエストカウンター', () => {
    it('fetchAccountInfoでカウントが増えること', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ id: '123', username: 'test', name: 'Test' }),
      });

      const count = await runWithContext(async () => {
        await fetchAccountInfo('123', 'token');
        return getApiRequestCount();
      });
      expect(count).toBe(1);
    });

    it('fetchAccountInsightsでカウントが増えること', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      });

      const count = await runWithContext(async () => {
        await fetchAccountInsights('123', 'token');
        return getApiRequestCount();
      });
      expect(count).toBe(1);
    });

    it('fetchMediaInsightsで2回カウントされること (基本情報 + インサイト)', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ like_count: 0, comments_count: 0 }),
      });
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      });

      const count = await runWithContext(async () => {
        await fetchMediaInsights('media1', 'token');
        return getApiRequestCount();
      });
      expect(count).toBe(2);
    });

    it('複数の呼び出しでカウントが累積すること', async () => {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ id: '123', username: 'test', name: 'Test' }),
      });
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      });
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ data: [] }),
      });

      const count = await runWithContext(async () => {
        await fetchAccountInfo('123', 'token');
        await fetchAccountInsights('123', 'token');
        await fetchRecentMedia('123', 'token');
        return getApiRequestCount();
      });
      expect(count).toBe(3);
    });

    it('コンテキスト外ではカウントが0のままであること', () => {
      expect(getApiRequestCount()).toBe(0);
    });
  });

  describe('calcEngagementRate', () => {
    it('正しいER計算を返すこと', () => {
      const er = calcEngagementRate(100, 20, 30, 10, 1000);
      expect(er).toBe(16);
    });

    it('リーチが0の場合は0を返すこと', () => {
      expect(calcEngagementRate(100, 20, 30, 10, 0)).toBe(0);
    });

    it('リーチが負の場合は0を返すこと', () => {
      expect(calcEngagementRate(100, 20, 30, 10, -1)).toBe(0);
    });

    it('小数点2桁に丸めること', () => {
      const er = calcEngagementRate(1, 1, 1, 0, 7);
      expect(er).toBe(42.86);
    });
  });

  describe('delay', () => {
    it('指定ミリ秒待機すること', async () => {
      jest.useFakeTimers();
      const promise = delay(1000);
      jest.advanceTimersByTime(1000);
      await promise;
      jest.useRealTimers();
    });
  });

  describe('logInsightCollection', () => {
    it('api_request_logにinsertされること', async () => {
      const mockInsert = jest.fn().mockResolvedValue({ data: null, error: null });
      const mockSupabase = {
        from: jest.fn().mockReturnValue({ insert: mockInsert }),
      };

      await logInsightCollection(mockSupabase as never, 'manual', 103, 2, 1);

      expect(mockSupabase.from).toHaveBeenCalledWith('api_request_log');
      expect(mockInsert).toHaveBeenCalledWith({
        triggered_by: 'manual',
        request_count: 103,
        accounts_processed: 2,
        accounts_succeeded: 1,
      });
    });

    it('cron経由のログも同じ形式で記録されること', async () => {
      const mockInsert = jest.fn().mockResolvedValue({ data: null, error: null });
      const mockSupabase = {
        from: jest.fn().mockReturnValue({ insert: mockInsert }),
      };

      await logInsightCollection(mockSupabase as never, 'cron', 50, 1, 1);

      expect(mockInsert).toHaveBeenCalledWith({
        triggered_by: 'cron',
        request_count: 50,
        accounts_processed: 1,
        accounts_succeeded: 1,
      });
    });

    it('DB書き込み失敗時でも例外を投げないこと', async () => {
      const mockInsert = jest.fn().mockRejectedValue(new Error('DB connection failed'));
      const mockSupabase = {
        from: jest.fn().mockReturnValue({ insert: mockInsert }),
      };

      // 例外が飛ばないことを確認
      await expect(logInsightCollection(mockSupabase as never, 'manual', 0, 0, 0)).resolves.toBeUndefined();
    });
  });
});
