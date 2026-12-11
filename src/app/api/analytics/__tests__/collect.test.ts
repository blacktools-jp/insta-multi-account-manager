/** @jest-environment node */
/**
 * /api/analytics/collect ルートのテスト（キュー登録版）
 * collect/route.ts は直接収集せず insight_job_queue にジョブを登録する
 */
import { POST } from '@/app/api/analytics/collect/route';
import { getConfig, getSupabase } from '@/lib/instagram';

jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn().mockReturnValue({}),
  getSupabase: jest.fn(),
  getMetaToken: jest.fn(),
}));

/**
 * Supabase モック生成（キュー登録版）
 * accounts テーブルの SELECT と insight_job_queue テーブルの SELECT/INSERT に対応
 */
function createMockSupabase(accounts: Array<{ instagram_id: string; token_group_id: string | null }>) {
  const insertMock = jest.fn().mockResolvedValue({ error: null });
  const accountsResult = { data: accounts, error: null };

  // SELECT チェーン: from().select().eq().in().limit() → thenable
  function makeSelectChain(result: { data: unknown; error: unknown }) {
    const chain = {
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnValue({
        ...result,
        then: (resolve: (v: unknown) => void) => { resolve(result); return Promise.resolve(result); },
      }),
      then: (resolve: (v: unknown) => void) => { resolve(result); return Promise.resolve(result); },
      ...result,
    };
    return chain;
  }

  return {
    from: jest.fn((table: string) => {
      if (table === 'accounts') {
        return {
          select: jest.fn().mockReturnValue(makeSelectChain(accountsResult)),
        };
      }
      if (table === 'insight_job_queue') {
        return {
          select: jest.fn().mockReturnValue(makeSelectChain({ data: [], error: null })),
          insert: insertMock,
        };
      }
      return {
        insert: insertMock,
      };
    }),
    _insertMock: insertMock,
  };
}

describe('Analytics Collect API - POST (キュー登録版)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test-secret' });
  });

  it('CRON_SECRET設定時に認証なしリクエストは401を返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'my-secret' });
    (getSupabase as jest.Mock).mockReturnValue({});

    const request = new Request('http://external-host:3000/insta-manager/api/analytics/collect', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.1' },
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('CRON_SECRET設定時にx-app-secretヘッダーで認証通過すること', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'my-secret' });
    const mockSupabase = createMockSupabase([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://external-host:3000/insta-manager/api/analytics/collect', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: {
        'Content-Type': 'application/json',
        'x-app-secret': 'my-secret',
        'x-forwarded-for': '203.0.113.1',
      },
    });
    const response = await POST(request);
    const json = await response.json();
    expect(json.success).toBe(true);
  });

  it('CRON_SECRET設定時にx-forwarded-forなしでもシークレット必須であること', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'my-secret' });
    const mockSupabase = createMockSupabase([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    // x-forwarded-forなしでもCRON_SECRETによる認証が必要（偽装防止のためIP判定を廃止）
    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('CRON_SECRET未設定時のキュー登録を拒否すること', async () => {
    (getConfig as jest.Mock).mockReturnValue({});
    delete process.env.CRON_SECRET;
    const mockSupabase = createMockSupabase([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://external-host:3000/insta-manager/api/analytics/collect', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json', host: 'external-host:3000' },
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('DB未設定の場合は500エラーを返すこと', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);
    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    expect(response.status).toBe(500);
  });

  it('対象アカウントがない場合は queued=0 で返すこと', async () => {
    const mockSupabase = createMockSupabase([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.queued).toBe(0);
  });

  it('アカウントのジョブがキューに登録されること', async () => {
    const mockSupabase = createMockSupabase([
      { instagram_id: '111', token_group_id: 'g1' },
    ]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.queued).toBe(1);
    expect(json.skipped).toBe(0);
    expect(json.collectDays).toBe(3);
    // insight_job_queue にバルクINSERT（配列）されたことを確認
    expect(mockSupabase._insertMock).toHaveBeenCalledWith([
      expect.objectContaining({
        account_id: '111',
        token_group_id: 'g1',
        triggered_by: 'manual',
        priority: 1,
        collect_days: 3,
      }),
    ]);
  });

  it('collectDays パラメータが反映されること', async () => {
    const mockSupabase = createMockSupabase([
      { instagram_id: '222', token_group_id: 'g1' },
    ]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({ collectDays: 7 }),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.collectDays).toBe(7);
    expect(mockSupabase._insertMock).toHaveBeenCalledWith([
      expect.objectContaining({
        collect_days: 7,
      }),
    ]);
  });

  it('既にpendingジョブがあるアカウントはスキップされること', async () => {
    const insertMock = jest.fn().mockResolvedValue({ error: null });

    // insight_job_queue の SELECT で既存ジョブが返るモック
    const mockSupabase = {
      from: jest.fn((table: string) => {
        if (table === 'accounts') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                data: [{ instagram_id: '111', token_group_id: 'g1' }],
                error: null,
                then: (resolve: (v: unknown) => void) => {
                  resolve({ data: [{ instagram_id: '111', token_group_id: 'g1' }], error: null });
                  return Promise.resolve({ data: [{ instagram_id: '111', token_group_id: 'g1' }], error: null });
                },
              }),
            }),
          };
        }
        if (table === 'insight_job_queue') {
          // 新パターン: select('account_id').in('account_id', ids).in('status', [...]) の
          // 一括取得で、対象アカウント(111)に既存pendingジョブがある想定のモック
          const existingJobsResult = { data: [{ account_id: '111' }], error: null };
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                in: jest.fn().mockReturnValue({
                  ...existingJobsResult,
                  then: (resolve: (v: unknown) => void) => {
                    resolve(existingJobsResult);
                    return Promise.resolve(existingJobsResult);
                  },
                }),
              }),
            }),
            insert: insertMock,
          };
        }
        return { insert: insertMock };
      }),
      _insertMock: insertMock,
    };
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.queued).toBe(0);
    expect(json.skipped).toBe(1);
    // INSERTが呼ばれないこと
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('cronトリガーの場合はpriority=0で登録されること', async () => {
    const mockSupabase = createMockSupabase([
      { instagram_id: '333', token_group_id: 'g2' },
    ]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics/collect?secret=test-secret', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: {
        'Content-Type': 'application/json',
        'x-triggered-by': 'cron',
        host: 'localhost:3000',
      },
    });
    const response = await POST(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(mockSupabase._insertMock).toHaveBeenCalledWith([
      expect.objectContaining({
        triggered_by: 'cron',
        priority: 0,
      }),
    ]);
  });
});
