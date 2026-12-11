/** @jest-environment node */
import { publishMedia, publishCarousel, invalidateConfigCache } from '../instagram';
import fs from 'fs';

// fetchモック
const mockFetch = jest.fn();
global.fetch = mockFetch;

// constants モック
jest.mock('@/lib/constants', () => ({
  INSTAGRAM_API_VERSION: 'v22.0',
}));

// getConfig / fs / supabase 等の副作用を抑制
jest.mock('fs', () => ({
  existsSync: jest.fn().mockReturnValue(false),
  readFileSync: jest.fn(),
}));

// ポーリングの待機時間（setTimeout）をスキップしてテストを高速化
beforeAll(() => {
  jest.spyOn(global, 'setTimeout').mockImplementation(((cb: string | ((...args: unknown[]) => void)) => {
    if (typeof cb === 'function') cb();
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe('publishMedia', () => {
  const igUserId = '123456';
  const token = 'test-token';
  const caption = 'テスト投稿';

  beforeEach(() => {
    mockFetch.mockReset();
  });

  // ─── 1. 画像投稿が成功する ───
  it('画像投稿が成功する（コンテナ作成→公開の2 API呼び出し）', async () => {
    // コンテナ作成
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-1' }),
    });
    // 公開
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'media-1' }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      caption,
      'feed'
    );

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('media-1');
    expect(result.apiCalls).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // コンテナ作成URLに image_url が含まれること
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).toContain(`v22.0/${igUserId}/media`);
    expect(containerUrl).toContain('image_url=');

    // 公開URLに media_publish が含まれること
    const publishUrl = mockFetch.mock.calls[1][0] as string;
    expect(publishUrl).toContain(`v22.0/${igUserId}/media_publish`);
    expect(publishUrl).toContain('creation_id=container-1');
  });

  // ─── 2. 動画/リール投稿が成功する ───
  it('動画/リール投稿が成功する（コンテナ作成→ポーリング→公開）', async () => {
    // コンテナ作成
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-video-1' }),
    });
    // ポーリング1回目: PROCESSING
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ status_code: 'PROCESSING' }),
    });
    // ポーリング2回目: FINISHED
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ status_code: 'FINISHED' }),
    });
    // 公開
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'media-video-1' }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/video.mp4',
      'video/mp4',
      caption,
      'reels'
    );

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('media-video-1');
    // コンテナ作成(1) + ポーリング(2) + 公開(1) = 4
    expect(result.apiCalls).toBe(4);

    // コンテナ作成URLに video_url と REELS が含まれること
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).toContain('video_url=');
    expect(containerUrl).toContain('media_type=REELS');
  }, 30000);

  // ─── 3. 動画処理タイムアウト ───
  it('動画処理タイムアウト（ポーリングが全てPROCESSING → エラー）', async () => {
    // コンテナ作成
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-timeout' }),
    });
    // ポーリング: 全てPROCESSING（maxRetries=20回分）
    for (let i = 0; i < 20; i++) {
      mockFetch.mockResolvedValueOnce({
        json: async () => ({ status_code: 'PROCESSING' }),
      });
    }

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/video.mp4',
      'video/mp4',
      caption,
      'feed'
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('タイムアウト');
    // コンテナ作成(1) + ポーリング(20) = 21
    expect(result.apiCalls).toBe(21);
  }, 300000);

  // ─── 4. コンテナ作成時のAPIエラー ───
  it('コンテナ作成時のAPIエラー', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: { message: 'Invalid access token' },
      }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      caption,
      'feed'
    );

    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid access token');
    expect(result.apiCalls).toBe(1);
    // 公開APIは呼ばれない
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  // ─── 5. 公開時のAPIエラー ───
  it('公開時のAPIエラー', async () => {
    // コンテナ作成OK
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-ok' }),
    });
    // 公開エラー
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: { message: 'Media publish failed' },
      }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      caption,
      'feed'
    );

    expect(result.success).toBe(false);
    expect(result.error).toBe('Media publish failed');
    expect(result.apiCalls).toBe(2);
  });

  // ─── 6. ストーリー投稿（画像） ───
  it('ストーリー投稿（画像）', async () => {
    // コンテナ作成
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-story' }),
    });
    // 公開
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'media-story' }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/story.jpg',
      'image/jpeg',
      caption,
      'story'
    );

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('media-story');
    expect(result.apiCalls).toBe(2);

    // ストーリー用パラメータの確認
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).toContain('media_type=STORIES');
    expect(containerUrl).toContain('image_url=');
  });

  // ─── 7. リール指定だが画像 → フィードフォールバック ───
  it('リール指定だが画像 → フィードフォールバック', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();

    // コンテナ作成
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'container-fallback' }),
    });
    // 公開
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ id: 'media-fallback' }),
    });

    const result = await publishMedia(
      igUserId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      caption,
      'reels'
    );

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('media-fallback');
    expect(result.apiCalls).toBe(2);

    // フォールバック警告が出ること
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('フィード投稿にフォールバック')
    );

    // image_url が設定され、media_type=REELS は含まれないこと
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).toContain('image_url=');
    expect(containerUrl).not.toContain('media_type=REELS');

    warnSpy.mockRestore();
  });
});

describe('publishCarousel', () => {
  const igUserId = '123456';
  const token = 'test-token';
  const caption = 'カルーセルテスト';

  beforeEach(() => {
    mockFetch.mockReset();
  });

  // ─── 1. 画像のみカルーセルが成功する ───
  it('画像のみカルーセル投稿が成功する', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img2.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img3.jpg', contentType: 'image/png' },
    ];

    // 子コンテナ3つ（並列だが順番にモック）
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-1' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-2' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-3' }) });
    // 親コンテナ作成
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-container' }) });
    // 親コンテナポーリング → FINISHED
    mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'FINISHED' }) });
    // 公開
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-media-1' }) });

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('carousel-media-1');
    // 子3 + 親1 + 親ポーリング1 + 公開1 = 6
    expect(result.apiCalls).toBe(6);

    // 子コンテナに is_carousel_item が含まれること
    const childUrl = mockFetch.mock.calls[0][0] as string;
    expect(childUrl).toContain('is_carousel_item=true');
    expect(childUrl).toContain('image_url=');

    // 親コンテナに media_type=CAROUSEL と children が含まれること
    const carouselUrl = mockFetch.mock.calls[3][0] as string;
    expect(carouselUrl).toContain('media_type=CAROUSEL');
    expect(carouselUrl).toContain('children=child-1');
  });

  // ─── 2. 画像+動画の混合カルーセルが成功する ───
  it('画像+動画の混合カルーセルが成功する', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/video.mp4', contentType: 'video/mp4' },
    ];

    // 子コンテナ2つ
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-img' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-vid' }) });
    // 動画子のポーリング → FINISHED
    mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'FINISHED' }) });
    // 親コンテナ作成
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-container' }) });
    // 親コンテナポーリング → FINISHED
    mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'FINISHED' }) });
    // 公開
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-mixed' }) });

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(true);
    expect(result.igMediaId).toBe('carousel-mixed');
    // 子2 + 動画ポーリング1 + 親1 + 親ポーリング1 + 公開1 = 6
    expect(result.apiCalls).toBe(6);

    // 動画の子コンテナに media_type が含まれないこと
    const videoChildUrl = mockFetch.mock.calls[1][0] as string;
    expect(videoChildUrl).toContain('video_url=');
    expect(videoChildUrl).toContain('is_carousel_item=true');
    expect(videoChildUrl).not.toContain('media_type=');
  }, 30000);

  // ─── 3. 枚数バリデーション: 1枚はエラー ───
  it('1枚でカルーセル投稿はエラーになる', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
    ];

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('2〜10枚');
    expect(result.apiCalls).toBe(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── 4. 枚数バリデーション: 11枚はエラー ───
  it('11枚でカルーセル投稿はエラーになる', async () => {
    const items = Array.from({ length: 11 }, (_, i) => ({
      fileUrl: `https://example.com/img${i}.jpg`,
      contentType: 'image/jpeg',
    }));

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('2〜10枚');
    expect(result.apiCalls).toBe(0);
  });

  // ─── 5. 空URLアイテムがあればエラー ───
  it('file_urlが空のアイテムがあればエラーになる', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: '', contentType: 'image/jpeg' },
    ];

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('メディアURL');
    expect(result.apiCalls).toBe(0);
  });

  // ─── 6. 子コンテナ作成エラー ───
  it('子コンテナ作成時のAPIエラー', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img2.jpg', contentType: 'image/jpeg' },
    ];

    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-1' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ error: { message: 'URL not accessible' } }) });

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('2番目');
    expect(result.error).toContain('URL not accessible');
  });

  // ─── 7. 親コンテナ作成エラー ───
  it('親コンテナ作成時のAPIエラー', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img2.jpg', contentType: 'image/jpeg' },
    ];

    // 子コンテナ成功
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-1' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-2' }) });
    // 親コンテナエラー
    mockFetch.mockResolvedValueOnce({ json: async () => ({ error: { message: 'Carousel creation failed' } }) });

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('カルーセルコンテナ作成失敗');
  });

  // ─── 8. 動画子の処理タイムアウト ───
  it('動画子コンテナの処理タイムアウト', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/video.mp4', contentType: 'video/mp4' },
    ];

    // 子コンテナ
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-img' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-vid' }) });
    // 動画ポーリング: 全てIN_PROGRESS（20回）
    for (let i = 0; i < 20; i++) {
      mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'IN_PROGRESS' }) });
    }

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('動画処理がタイムアウト');
  }, 300000);

  // ─── 9. 公開時エラー ───
  it('カルーセル公開時のAPIエラー', async () => {
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img2.jpg', contentType: 'image/jpeg' },
    ];

    // 子コンテナ成功
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-1' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-2' }) });
    // 親コンテナ成功
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-container' }) });
    // 親ポーリング成功
    mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'FINISHED' }) });
    // 公開エラー
    mockFetch.mockResolvedValueOnce({ json: async () => ({ error: { message: 'Publish failed' } }) });

    const result = await publishCarousel(igUserId, token, items, caption);

    expect(result.success).toBe(false);
    expect(result.error).toContain('カルーセル公開失敗');
  });
});

describe('AI生成ラベル (is_ai_generated)', () => {
  const labeledId = '999001';
  const unlabeledId = '999002';
  const token = 'test-token';

  const setConfigIds = (ids: string) => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readFileSync as jest.Mock).mockReturnValue(
      JSON.stringify({ AI_LABEL_IG_USER_IDS: ids })
    );
    invalidateConfigCache();
  };

  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    (fs.readFileSync as jest.Mock).mockReset();
    invalidateConfigCache();
  });

  it('対象アカウントの単体投稿ではコンテナに is_ai_generated=true が付く', async () => {
    setConfigIds(labeledId);
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'container-ai' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'media-ai' }) });

    const result = await publishMedia(
      labeledId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      'cap',
      'feed'
    );

    expect(result.success).toBe(true);
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).toContain('is_ai_generated=true');
  });

  it('対象外アカウントの単体投稿では is_ai_generated が付かない', async () => {
    setConfigIds(labeledId);
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'container-x' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'media-x' }) });

    const result = await publishMedia(
      unlabeledId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      'cap',
      'feed'
    );

    expect(result.success).toBe(true);
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).not.toContain('is_ai_generated');
  });

  it('設定が無い場合は is_ai_generated が付かない', async () => {
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'container-y' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'media-y' }) });

    const result = await publishMedia(
      labeledId,
      token,
      'https://example.com/image.jpg',
      'image/jpeg',
      'cap',
      'feed'
    );

    expect(result.success).toBe(true);
    const containerUrl = mockFetch.mock.calls[0][0] as string;
    expect(containerUrl).not.toContain('is_ai_generated');
  });

  it('カルーセルでは親コンテナにのみ is_ai_generated が付き、子には付かない', async () => {
    setConfigIds(labeledId);
    const items = [
      { fileUrl: 'https://example.com/img1.jpg', contentType: 'image/jpeg' },
      { fileUrl: 'https://example.com/img2.jpg', contentType: 'image/jpeg' },
    ];
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-1' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'child-2' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-container' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ status_code: 'FINISHED' }) });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ id: 'carousel-media' }) });

    const result = await publishCarousel(labeledId, token, items, 'cap');

    expect(result.success).toBe(true);
    const childUrl = mockFetch.mock.calls[0][0] as string;
    expect(childUrl).not.toContain('is_ai_generated');
    const parentUrl = mockFetch.mock.calls[2][0] as string;
    expect(parentUrl).toContain('media_type=CAROUSEL');
    expect(parentUrl).toContain('is_ai_generated=true');
  });
});
