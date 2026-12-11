/** @jest-environment node */
/**
 * instagram-dm.ts のユニットテスト
 *
 * 検証項目:
 *   (a) ページトークンで正しい URL（PAGE_ID/messages）と Bearer ヘッダで送信される
 *   (b) ネットワーク例外が発生しても success:false で返る（throw しない）
 *   (c) Meta API がエラーレスポンスを返した場合に success:false で返る
 *   (d) 空テキストは API を呼ばず即 success:false で返る
 *   (e) 成功時は igMessageId が返る
 */
import { sendDirectMessage, sendPrivateReply, buildDmSystemPrompt, toChatMessages, pickRandomScheduledAt } from '../instagram-dm';

// global.fetch をモック
const mockFetch = jest.fn();
global.fetch = mockFetch;

// constants モック（テスト中に実際のバージョン番号に依存しないよう固定）
jest.mock('@/lib/constants', () => ({
  INSTAGRAM_API_VERSION: 'v22.0',
}));

describe('sendDirectMessage', () => {
  const PAGE_ID = 'fake_page_id_123';
  const PAGE_TOKEN = 'EAABsbCS_page_token_example';
  const RECIPIENT_IG_ID = 'recipient_scoped_id_456';
  const TEXT = 'こんにちは！ご連絡ありがとうございます。';

  beforeEach(() => {
    mockFetch.mockReset();
  });

  // ─── (a) 正しい URL と Bearer ヘッダで送信される ───
  it('ページ ID を使った正しい URL に Bearer ヘッダで POST する', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ recipient_id: RECIPIENT_IG_ID, message_id: 'mid.test001' }),
    });

    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, TEXT);

    expect(result.success).toBe(true);
    expect(result.igMessageId).toBe('mid.test001');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // URL 検証: PAGE_ID/messages の形式であること（IG ビジネスアカウント ID ではない）
    const [calledUrl, calledOptions] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(`https://graph.facebook.com/v22.0/${PAGE_ID}/messages`);

    // URL にトークンが含まれていないこと（ログ漏洩対策）
    expect(calledUrl).not.toContain(PAGE_TOKEN);
    expect(calledUrl).not.toContain('access_token');

    // Authorization: Bearer ヘッダでトークンが渡されること
    const headers = calledOptions.headers as Record<string, string>;
    expect(headers['Authorization']).toBe(`Bearer ${PAGE_TOKEN}`);

    // リクエストボディに recipient と message が含まれること
    const body = JSON.parse(calledOptions.body as string) as {
      recipient: { id: string };
      message: { text: string };
    };
    expect(body.recipient.id).toBe(RECIPIENT_IG_ID);
    expect(body.message.text).toBe(TEXT);
  });

  // ─── (b) ネットワーク例外が発生しても success:false で返る ───
  it('fetch がネットワーク例外を throw しても success:false を返す（re-throw しない）', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, TEXT);

    expect(result.success).toBe(false);
    expect(result.error).toContain('ネットワークエラー');
    expect(result.error).toContain('ECONNREFUSED');
    // 例外が外に伝播しないこと
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  // ─── (c) Meta API がエラーレスポンスを返した場合 ───
  it('Meta API がエラーオブジェクトを返した場合に success:false を返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: {
          message: 'Invalid OAuth access token.',
          type: 'OAuthException',
          code: 190,
          fbtrace_id: 'A_trace_id',
        },
      }),
    });

    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, TEXT);

    expect(result.success).toBe(false);
    expect(result.error).toContain('190');
    expect(result.error).toContain('Invalid OAuth access token.');
  });

  // ─── (d) 空テキストは API を呼ばず即 success:false ───
  it('空テキストを渡した場合は fetch を呼ばずに success:false を返す', async () => {
    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, '   ');

    expect(result.success).toBe(false);
    expect(result.error).toContain('空');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── 空文字の場合 ───
  it('空文字を渡した場合は fetch を呼ばずに success:false を返す', async () => {
    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, '');

    expect(result.success).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── (e) 成功時の igMessageId ───
  it('成功時に igMessageId が返る', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ recipient_id: RECIPIENT_IG_ID, message_id: 'mid.abc123' }),
    });

    const result = await sendDirectMessage(PAGE_ID, PAGE_TOKEN, RECIPIENT_IG_ID, 'テスト');

    expect(result.success).toBe(true);
    expect(result.igMessageId).toBe('mid.abc123');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// sendPrivateReply テスト
// ─────────────────────────────────────────────────────────────────────────────
describe('sendPrivateReply', () => {
  const PAGE_ID = 'fake_page_id_123';
  const PAGE_TOKEN = 'EAABsbCS_page_token_example';
  const COMMENT_ID = 'comment_id_789';
  const TEXT = 'コメントありがとうございます！詳細をお送りします。';

  beforeEach(() => {
    mockFetch.mockReset();
  });

  // ─── (a) URL に PAGE_ID/messages が使われ recipient.comment_id で送信される ───
  it('ページ ID の messages エンドポイントに recipient.comment_id と Bearer ヘッダで POST する', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ recipient_id: COMMENT_ID, message_id: 'mid.private001' }),
    });

    const result = await sendPrivateReply(PAGE_ID, PAGE_TOKEN, COMMENT_ID, TEXT);

    expect(result.success).toBe(true);
    expect(result.igMessageId).toBe('mid.private001');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [calledUrl, calledOptions] = mockFetch.mock.calls[0] as [string, RequestInit];

    // URL は PAGE_ID/messages 形式であること
    expect(calledUrl).toBe(`https://graph.facebook.com/v22.0/${PAGE_ID}/messages`);

    // URL にトークンが含まれていないこと
    expect(calledUrl).not.toContain(PAGE_TOKEN);
    expect(calledUrl).not.toContain('access_token');

    // Authorization: Bearer ヘッダでトークンが渡されること
    const headers = calledOptions.headers as Record<string, string>;
    expect(headers['Authorization']).toBe(`Bearer ${PAGE_TOKEN}`);

    // リクエストボディに recipient.comment_id が含まれること（DM の recipient.id とは別）
    const body = JSON.parse(calledOptions.body as string) as {
      recipient: { comment_id?: string; id?: string };
      message: { text: string };
    };
    expect(body.recipient.comment_id).toBe(COMMENT_ID);
    expect(body.recipient.id).toBeUndefined(); // DM と混同していないこと
    expect(body.message.text).toBe(TEXT);
  });

  // ─── ネットワーク例外が発生しても success:false で返る ───
  it('fetch がネットワーク例外を throw しても success:false を返す', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNRESET'));

    const result = await sendPrivateReply(PAGE_ID, PAGE_TOKEN, COMMENT_ID, TEXT);

    expect(result.success).toBe(false);
    expect(result.error).toContain('ネットワークエラー');
    expect(result.error).toContain('ECONNRESET');
  });

  // ─── Meta API がエラーレスポンスを返した場合 ───
  it('Meta API がエラーを返した場合に success:false を返す', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({
        error: {
          message: 'Comment is older than 7 days.',
          type: 'OAuthException',
          code: 10,
        },
      }),
    });

    const result = await sendPrivateReply(PAGE_ID, PAGE_TOKEN, COMMENT_ID, TEXT);

    expect(result.success).toBe(false);
    expect(result.error).toContain('10');
    expect(result.error).toContain('Comment is older than 7 days.');
  });

  // ─── 空テキストは API を呼ばず即 success:false ───
  it('空テキストを渡した場合は fetch を呼ばずに success:false を返す', async () => {
    const result = await sendPrivateReply(PAGE_ID, PAGE_TOKEN, COMMENT_ID, '   ');

    expect(result.success).toBe(false);
    expect(result.error).toContain('空');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('buildDmSystemPrompt', () => {
  it('システムプロンプト・ゴール・ユーザー名がすべて含まれる', () => {
    const prompt = buildDmSystemPrompt({
      systemPrompt: 'あなたは親切なアシスタントです。',
      goal: '商品購入につなげる',
      participantUsername: 'test_user',
    });

    expect(prompt).toContain('あなたは親切なアシスタントです。');
    expect(prompt).toContain('商品購入につなげる');
    expect(prompt).toContain('@test_user');
    expect(prompt).toContain('出力ルール');
  });

  it('null フィールドは省略される', () => {
    const prompt = buildDmSystemPrompt({
      systemPrompt: null,
      goal: null,
      participantUsername: null,
    });

    // 空でも出力ルールは含まれる
    expect(prompt).toContain('出力ルール');
    // null フィールドの代わりに空文字列が入らない
    expect(prompt).not.toContain('undefined');
    expect(prompt).not.toContain('null');
  });
});

describe('toChatMessages', () => {
  it('direction=in を role=user に変換する', () => {
    const rows = [
      { direction: 'in' as const, text: 'こんにちは' },
      { direction: 'out' as const, text: 'こんにちは！' },
    ];
    const messages = toChatMessages(rows);
    expect(messages[0].role).toBe('user');
    expect(messages[1].role).toBe('assistant');
  });

  it('text が null の行はスキップされる', () => {
    const rows = [
      { direction: 'in' as const, text: null },
      { direction: 'in' as const, text: 'テスト' },
    ];
    const messages = toChatMessages(rows);
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe('テスト');
  });
});

describe('pickRandomScheduledAt', () => {
  it('[min, max] の範囲内の ISO 文字列を返す', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const iso = pickRandomScheduledAt(now, 5, 10);
    const result = new Date(iso);
    const diffMin = (result.getTime() - now.getTime()) / 60_000;
    expect(diffMin).toBeGreaterThanOrEqual(5);
    expect(diffMin).toBeLessThanOrEqual(10);
  });

  it('min < 1 の場合は 1 にクリップする', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const iso = pickRandomScheduledAt(now, 0, 3);
    const result = new Date(iso);
    const diffMin = (result.getTime() - now.getTime()) / 60_000;
    // min=0 → safeMin=1 のため、最低1分後
    expect(diffMin).toBeGreaterThanOrEqual(1);
  });
});
