/** @jest-environment node */
/**
 * dm-reply-queue.ts のユニットテスト
 *
 * 検証項目:
 *   (a) ページトークンで正しい URL + Bearer ヘッダで送信される（sendDirectMessage 経由）
 *   (b) page_id または page_access_token_encrypted が未登録の場合は即 failed になる
 *   (c) isEncryptionConfigured() が false の場合は即 failed になる
 *   (d) 24h ポリシーが最新 inbound メッセージの created_at 基準で判定される
 *   (e) processDmReplyQueue のシグネチャ互換（config 引数は残す）
 */
import { processDmReplyQueue, DM_BATCH_PER_TICK } from '../dm-reply-queue';

// ─── モック ───────────────────────────────────────────────────────

// fetch モック（sendDirectMessage 内部で使用）
const mockFetch = jest.fn();
global.fetch = mockFetch;

// constants モック
jest.mock('@/lib/constants', () => ({
  INSTAGRAM_API_VERSION: 'v22.0',
}));

// crypto モック（テストごとに isEncryptionConfigured の戻り値を制御）
const mockIsEncryptionConfigured = jest.fn().mockReturnValue(true);
const mockDecryptToken = jest.fn().mockReturnValue('decrypted_page_token');
jest.mock('@/lib/crypto', () => ({
  isEncryptionConfigured: () => mockIsEncryptionConfigured(),
  decryptToken: (v: string) => mockDecryptToken(v),
}));

// AI プロバイダモック
const mockGenerateChat = jest.fn().mockResolvedValue('こんにちは！お返事ありがとうございます。');
jest.mock('@/lib/ai-client', () => ({
  getAIProvider: jest.fn().mockReturnValue({
    generateChat: (...args: unknown[]) => mockGenerateChat(...args),
  }),
}));

// ─── Supabase モックヘルパー ───────────────────────────────────────

/** Supabase クライアントの from() をテーブル名でディスパッチするモック */
function makeSupabase(tableMap: Record<string, { select?: unknown; update?: unknown; insert?: unknown }>) {
  return {
    from: (table: string) => {
      const t = tableMap[table] || {};
      return {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({ data: t.select ?? null, error: null }),
              }),
            }),
            single: jest.fn().mockResolvedValue({ data: t.select ?? null, error: null }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: t.select ?? null, error: null }),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              select: jest.fn().mockResolvedValue({ data: t.update ?? [{ id: 'job1' }], error: null }),
            }),
            select: jest.fn().mockResolvedValue({ data: t.update ?? [{ id: 'job1' }], error: null }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
        upsert: jest.fn().mockResolvedValue({ error: null }),
      };
    },
  };
}

// ─── テスト用フィクスチャ ─────────────────────────────────────────

const BASE_CONFIG = {
  AI_PROVIDER: 'anthropic' as const,
  AI_MODEL: 'claude-3-5-haiku-latest',
  ANTHROPIC_API_KEY: 'sk-ant-test',
};

/** 正常系の pending ジョブ（DM起点） */
const PENDING_JOB = {
  id: 'job1',
  thread_id: 'thread1',
  trigger_message_id: 'msg1',
  scheduled_at: new Date(Date.now() - 1000).toISOString(), // 1秒前（処理対象）
  status: 'pending',
  attempt_count: 0,
  trigger_type: 'dm' as const,
  trigger_comment_id: null,
};

/** コメント起点の pending ジョブ */
const COMMENT_PENDING_JOB = {
  id: 'job_comment1',
  thread_id: 'thread1',
  trigger_message_id: 'msg_comment1',
  scheduled_at: new Date(Date.now() - 1000).toISOString(),
  status: 'pending',
  attempt_count: 0,
  trigger_type: 'comment' as const,
  trigger_comment_id: 'ig_comment_id_001',
};

/** コメント起点の pending ジョブ（7日超過） */
const OLD_COMMENT_PENDING_JOB = {
  ...COMMENT_PENDING_JOB,
  id: 'job_old_comment1',
};

/** 正常系のスレッド */
const THREAD_ROW = {
  id: 'thread1',
  tenant_id: null,
  account_id: 'account1',
  ig_thread_id: 'ig_thread_1',
  participant_ig_id: 'participant_1',
  participant_username: 'testuser',
  last_message_at: new Date(Date.now() - 1000).toISOString(),
  ai_reply_count: 0,
  is_stopped: false,
};

/** ページトークン登録済みの正常なアカウント */
const ACCOUNT_WITH_PAGE_TOKEN = {
  id: 'account1',
  instagram_id: 'ig_123',
  tenant_id: null,
  token_group_id: null,
  dm_auto_reply_enabled: true,
  dm_system_prompt: 'テスト用プロンプト',
  dm_goal: 'テスト用ゴール',
  dm_max_replies_per_thread: 5,
  page_id: 'fb_page_456',
  page_access_token_encrypted: 'encrypted_page_token_base64',
  comment_auto_reply_enabled: true,
  comment_dm_template: null, // デフォルト: AI生成
};

/** コメント自動返信テンプレート設定済みアカウント */
const ACCOUNT_WITH_COMMENT_TEMPLATE = {
  ...ACCOUNT_WITH_PAGE_TOKEN,
  comment_dm_template: 'コメントありがとうございます！詳細をプロフィールリンクからご確認ください。',
};

/** 最新の受信メッセージ（24h 以内） */
const RECENT_INBOUND_MSG = {
  direction: 'in' as const,
  text: 'はじめまして！',
  created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(), // 30分前
};

/** 24h を超えた受信メッセージ */
const OLD_INBOUND_MSG = {
  direction: 'in' as const,
  text: '昨日のメッセージです',
  created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(), // 25時間前
};

// ─── テスト本体 ───────────────────────────────────────────────────

describe('processDmReplyQueue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockIsEncryptionConfigured.mockReturnValue(true);
    mockDecryptToken.mockReturnValue('decrypted_page_token');
    mockGenerateChat.mockResolvedValue('こんにちは！お返事ありがとうございます。');
  });

  // ─── (e) シグネチャ互換テスト ───
  it('config 引数を持つシグネチャが維持されている（呼び出し元との互換確認）', async () => {
    // pending がない状態で呼ぶ → クラッシュしないこと
    const supabase = makeSupabase({
      dm_reply_queue: { select: [] }, // pending ジョブなし
    });

    const result = await processDmReplyQueue(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      BASE_CONFIG,
    );

    expect(result).toEqual({ processed: 0, sent: 0, failed: 0, skipped: 0 });
  });

  // ─── (b) page_id 未登録で即 failed ───
  it('page_id が null の場合はリトライせず即 failed になる', async () => {
    // updateの呼び出しを追跡するためのスパイ
    const updateCalls: Array<{ status: string; error_reason?: string }> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? { ...ACCOUNT_WITH_PAGE_TOKEN, page_id: null } // page_id なし
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: [RECENT_INBOUND_MSG], error: null }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload as { status: string; error_reason?: string });
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    expect(result.failed).toBe(1);
    expect(result.sent).toBe(0);

    // failed ステータスに更新されていること
    const failedUpdate = updateCalls.find(c => c.status === 'failed');
    expect(failedUpdate).toBeDefined();
    // エラーメッセージに再連携の案内が含まれること
    expect(failedUpdate?.error_reason).toContain('再連携');

    // fetch（DM送信）は呼ばれていないこと
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── (b) page_access_token_encrypted 未登録で即 failed ───
  it('page_access_token_encrypted が null の場合はリトライせず即 failed になる', async () => {
    const updateCalls: Array<{ status: string; error_reason?: string }> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? { ...ACCOUNT_WITH_PAGE_TOKEN, page_access_token_encrypted: null }
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: [RECENT_INBOUND_MSG], error: null }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload as { status: string; error_reason?: string });
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    expect(result.failed).toBe(1);
    expect(result.sent).toBe(0);
    const failedUpdate = updateCalls.find(c => c.status === 'failed');
    expect(failedUpdate?.error_reason).toContain('再連携');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── (c) isEncryptionConfigured() が false で即 failed ───
  it('isEncryptionConfigured() が false の場合は即 failed になる', async () => {
    // 暗号化鍵が未設定のシナリオ
    mockIsEncryptionConfigured.mockReturnValue(false);

    const updateCalls: Array<{ status: string; error_reason?: string }> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? ACCOUNT_WITH_PAGE_TOKEN
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: [RECENT_INBOUND_MSG], error: null }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload as { status: string; error_reason?: string });
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    expect(result.failed).toBe(1);
    expect(result.sent).toBe(0);
    const failedUpdate = updateCalls.find(c => c.status === 'failed');
    // CONFIG_ENCRYPTION_KEY に関する案内が含まれること
    expect(failedUpdate?.error_reason).toContain('CONFIG_ENCRYPTION_KEY');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── (d) 24h ポリシー: 最新 inbound メッセージが 24h 超で skipped ───
  it('最新 inbound メッセージが 24 時間超の場合は skipped になる', async () => {
    const updateCalls: Array<{ status: string; error_reason?: string }> = [];

    // 送信済み out が最新で last_message_at が更新されているが inbound は 25h 前というシナリオ
    const messagesWithOldInbound = [
      OLD_INBOUND_MSG,                                    // 25時間前の受信
      {
        direction: 'out' as const,
        text: '先ほど返信しました',
        created_at: new Date(Date.now() - 1 * 60 * 1000).toISOString(), // 1分前の送信
      },
    ];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? { ...THREAD_ROW, last_message_at: new Date(Date.now() - 1000).toISOString() } // out で更新済み
                : table === 'accounts'
                  ? ACCOUNT_WITH_PAGE_TOKEN
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: messagesWithOldInbound, error: null }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload as { status: string; error_reason?: string });
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    // 最新 out メッセージの created_at（1分前）ではなく、最新 in の created_at（25h前）で判定されるため skipped
    expect(result.skipped).toBe(1);
    expect(result.sent).toBe(0);
    const skippedUpdate = updateCalls.find(c => c.status === 'skipped');
    expect(skippedUpdate?.error_reason).toContain('24h');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ─── (d) 24h ポリシー: 最新 inbound が 24h 以内なら通過する ───
  it('最新 inbound メッセージが 24 時間以内の場合は 24h チェックを通過して送信に進む', async () => {
    // DM 送信が成功するモック
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ recipient_id: 'participant_1', message_id: 'mid.success' }),
    });

    const messagesWithRecentInbound = [
      {
        direction: 'out' as const,
        text: '以前の返信',
        created_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(), // 26時間前の送信（古い）
      },
      RECENT_INBOUND_MSG, // 30分前の受信（最新 inbound）
    ];

    const updateCalls: Array<{ status: string; error_reason?: string }> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? ACCOUNT_WITH_PAGE_TOKEN
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({
                // DB は降順で返すため古い順（送信→受信）でモックする
                // 実装が .reverse() するため最終的に昇順になる
                data: [...messagesWithRecentInbound].reverse(),
                error: null,
              }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload as { status: string; error_reason?: string });
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    // 24h チェックを通過して送信が実行されること
    expect(result.sent).toBe(1);
    expect(result.skipped).toBe(0);
    // fetch が呼ばれていること（DM 送信が実行された）
    expect(mockFetch).toHaveBeenCalledTimes(1);
    // 送信 URL に page_id が含まれること（IG ビジネスアカウント ID ではない）
    const [calledUrl] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain(ACCOUNT_WITH_PAGE_TOKEN.page_id);
    expect(calledUrl).not.toContain(ACCOUNT_WITH_PAGE_TOKEN.instagram_id);
  });

  // ─── DM_BATCH_PER_TICK が定数としてエクスポートされている ───
  it('DM_BATCH_PER_TICK が 5 でエクスポートされている', () => {
    expect(DM_BATCH_PER_TICK).toBe(5);
  });

  // ─── (b) コメント起点: テンプレート設定済みの場合は AI を呼ばずテンプレ文で sendPrivateReply ───
  it('trigger_type=comment かつ comment_dm_template が設定されていれば AI を呼ばずテンプレ文を sendPrivateReply で送信する', async () => {
    mockFetch.mockResolvedValueOnce({
      json: async () => ({ recipient_id: 'comment_001', message_id: 'mid.private001' }),
    });

    const updateCalls: Array<Record<string, unknown>> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [COMMENT_PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? ACCOUNT_WITH_COMMENT_TEMPLATE
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              // outメッセージなし（初回送信）
              limit: jest.fn().mockResolvedValue({
                data: [{ direction: 'in', text: 'こんにちは！', created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() }],
                error: null,
              }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload);
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job_comment1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job_comment1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    // 送信成功
    expect(result.sent).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.failed).toBe(0);

    // AI generateChat は呼ばれていないこと
    expect(mockGenerateChat).not.toHaveBeenCalled();

    // fetch（sendPrivateReply）が1回呼ばれること
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // リクエストボディに recipient.comment_id が含まれること
    const [calledUrl, calledOptions] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain(ACCOUNT_WITH_COMMENT_TEMPLATE.page_id);
    const body = JSON.parse(calledOptions.body as string) as {
      recipient: { comment_id?: string };
      message: { text: string };
    };
    expect(body.recipient.comment_id).toBe(COMMENT_PENDING_JOB.trigger_comment_id);
    // テンプレ文がそのまま送信されること
    expect(body.message.text).toBe(ACCOUNT_WITH_COMMENT_TEMPLATE.comment_dm_template);
  });

  // ─── (c) コメント起点: 7日超過は skipped ───
  it('trigger_type=comment かつコメント作成から7日超過の場合は skipped になる', async () => {
    const updateCalls: Array<Record<string, unknown>> = [];

    const supabase = {
      from: (table: string) => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            lte: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: table === 'dm_reply_queue' ? [OLD_COMMENT_PENDING_JOB] : null,
                  error: null,
                }),
              }),
            }),
            single: jest.fn().mockResolvedValue({
              data: table === 'dm_threads'
                ? THREAD_ROW
                : table === 'accounts'
                  ? ACCOUNT_WITH_COMMENT_TEMPLATE
                  : null,
              error: null,
            }),
            order: jest.fn().mockReturnValue({
              // 8日前のコメント（7日超過）
              limit: jest.fn().mockResolvedValue({
                data: [{
                  direction: 'in',
                  text: '古いコメントです',
                  created_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
                }],
                error: null,
              }),
            }),
          }),
        }),
        update: jest.fn().mockImplementation((payload: Record<string, unknown>) => {
          updateCalls.push(payload);
          return {
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue({ data: [{ id: 'job_old_comment1' }], error: null }),
              }),
              select: jest.fn().mockResolvedValue({ data: [{ id: 'job_old_comment1' }], error: null }),
            }),
          };
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      }),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await processDmReplyQueue(supabase as any, BASE_CONFIG);

    expect(result.skipped).toBe(1);
    expect(result.sent).toBe(0);

    // スキップ理由に7日超過が含まれること
    const skippedUpdate = updateCalls.find(c => c.status === 'skipped');
    expect(skippedUpdate).toBeDefined();
    expect(skippedUpdate?.error_reason).toContain('7日');

    // fetch は呼ばれていないこと
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
