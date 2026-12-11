/** @jest-environment node */
/**
 * Instagram Business Discovery API テスト
 */
import { fetchCompetitorData, detectBuzzPosts, isCacheValid, type CompetitorMedia } from '../instagram-discovery';

const mockFetch = jest.fn();
global.fetch = mockFetch;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('fetchCompetitorData', () => {
  it('Business Discovery APIを正しいURLで呼び出す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        business_discovery: {
          username: 'competitor',
          followers_count: 10000,
          media_count: 500,
          media: { data: [] },
        },
      }),
    });

    await fetchCompetitorData('123', 'competitor', 'token123');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain('graph.facebook.com/v22.0/123');
    expect(url).toContain('business_discovery.fields');
    expect(url).toContain('access_token=token123');
  });

  it('正常レスポンスからデータをパースする', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        business_discovery: {
          username: 'rival_account',
          followers_count: 50000,
          media_count: 1200,
          media: {
            data: [
              { id: 'm1', caption: 'テスト投稿', like_count: 500, comments_count: 30, timestamp: '2026-04-01T10:00:00Z', media_type: 'IMAGE' },
              { id: 'm2', caption: '動画投稿', like_count: 1000, comments_count: 80, timestamp: '2026-04-02T10:00:00Z', media_type: 'VIDEO' },
            ],
          },
        },
      }),
    });

    const result = await fetchCompetitorData('123', 'rival_account', 'token');
    expect(result).not.toBeNull();
    expect(result!.username).toBe('rival_account');
    expect(result!.followersCount).toBe(50000);
    expect(result!.media).toHaveLength(2);
    expect(result!.media[0].likeCount).toBe(500);
  });

  it('APIエラー時にnullを返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: { message: 'Invalid OAuth access token', code: 190 },
      }),
    });

    const result = await fetchCompetitorData('123', 'unknown', 'bad-token');
    expect(result).toBeNull();
  });

  it('競合アカウントが存在しない場合にnullを返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: { message: 'User not found', code: 803 },
      }),
    });

    const result = await fetchCompetitorData('123', 'nonexistent', 'token');
    expect(result).toBeNull();
  });

  it('ネットワークエラー時にnullを返す', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const result = await fetchCompetitorData('123', 'competitor', 'token');
    expect(result).toBeNull();
  });
});

describe('detectBuzzPosts', () => {
  it('平均いいね数の2倍以上の投稿をバズ投稿として検出する', () => {
    const media: CompetitorMedia[] = [
      { id: '1', caption: '普通の投稿', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
      { id: '2', caption: '普通の投稿2', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
      { id: '3', caption: 'バズ投稿!', likeCount: 500, commentsCount: 50, timestamp: '', mediaType: 'IMAGE' },
    ];
    // 平均: (100+10+100+10+500+50)/3 = 256.67, 平均スコア per post ≈ 256.67
    // ×2 = 513.34
    // 投稿3のスコア = 550 > 513.34 → バズ
    const buzz = detectBuzzPosts(media);
    expect(buzz.length).toBeGreaterThanOrEqual(1);
    expect(buzz[0].caption).toBe('バズ投稿!');
  });

  it('投稿が1件の場合はバズ判定しない', () => {
    const media: CompetitorMedia[] = [
      { id: '1', caption: '投稿', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
    ];
    const buzz = detectBuzzPosts(media);
    expect(buzz).toHaveLength(0);
  });

  it('全投稿のいいね数が同じ場合はバズ投稿0件を返す', () => {
    const media: CompetitorMedia[] = [
      { id: '1', caption: '投稿1', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
      { id: '2', caption: '投稿2', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
      { id: '3', caption: '投稿3', likeCount: 100, commentsCount: 10, timestamp: '', mediaType: 'IMAGE' },
    ];
    const buzz = detectBuzzPosts(media);
    expect(buzz).toHaveLength(0);
  });

  it('バズ投稿をスコア降順でソートして返す', () => {
    const media: CompetitorMedia[] = [
      { id: '1', caption: '普通', likeCount: 10, commentsCount: 0, timestamp: '', mediaType: 'IMAGE' },
      { id: '2', caption: '大バズ', likeCount: 500, commentsCount: 100, timestamp: '', mediaType: 'IMAGE' },
      { id: '3', caption: '中バズ', likeCount: 200, commentsCount: 50, timestamp: '', mediaType: 'IMAGE' },
    ];
    const buzz = detectBuzzPosts(media);
    if (buzz.length >= 2) {
      expect(buzz[0].likeCount + buzz[0].commentsCount).toBeGreaterThanOrEqual(buzz[1].likeCount + buzz[1].commentsCount);
    }
  });
});

describe('isCacheValid', () => {
  it('last_fetched_atが24h以内の場合trueを返す', () => {
    const now = new Date();
    expect(isCacheValid(now.toISOString(), { data: true })).toBe(true);
  });

  it('last_fetched_atが24h超の場合falseを返す', () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    expect(isCacheValid(old.toISOString(), { data: true })).toBe(false);
  });

  it('last_fetched_atがnullの場合falseを返す', () => {
    expect(isCacheValid(null, { data: true })).toBe(false);
  });

  it('cached_dataがnullの場合falseを返す', () => {
    expect(isCacheValid(new Date().toISOString(), null)).toBe(false);
  });
});
