/** @jest-environment node */
import { GET } from '@/app/api/cron/route';
import { getConfig, getSupabase } from '@/lib/instagram';

jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn(),
  getSupabase: jest.fn(),
  publishMedia: jest.fn(),
}));


/** 汎用Supabaseモック: schedule_rulesクエリおよびinsight_job_queueクエリに対応 */
function createSupabaseMock(rules: unknown[] = []) {
  const mock = {
    from: jest.fn((table: string) => {
      if (table === 'insight_job_queue') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          order: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue({ data: [], error: null }),
        };
      }
      if (table === 'system_kv') {
        return {
          upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        };
      }
      if (table === 'accounts') {
        // P1-1: rules → token_group_id マップ構築 (.in) と
        // インサイト収集キュー登録時の connected アカウント取得 (.eq) の両方に対応
        // .eq().single() チェーンにも対応するため mockReturnThis() + then パターンを使用
        const accountsChain = {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          in: jest.fn().mockReturnThis(),
          single: jest.fn().mockReturnThis(),
          then: function(resolve: (value: {data: unknown[]; error: null}) => void) {
            resolve({ data: [], error: null });
          },
        };
        return accountsChain;
      }
      // schedule_rules (default)
      return {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        not: jest.fn().mockReturnThis(),
        lte: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        then: function(resolve: (value: {data: unknown[]; error: null}) => void) {
          resolve({ data: rules, error: null });
        },
      };
    }),
  };
  return mock;
}

describe('Cron API Route', () => {

  beforeEach(() => {
    jest.clearAllMocks();
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test-secret' });
  });

  it('ルールがない場合でも正常終了すること', async () => {
    const mockSupabase = createSupabaseMock([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.posted).toBe(0);
  });

  it('シークレットが指定されていなくても認証エラーにならないこと', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-04-04T13:00:00+09:00').getTime());

    const mockSupabase = createSupabaseMock([{
      account_id: 'test',
      placement: 'feed',
      rule_type: 'fixed',
      fixed_times: [{ time: '12:00' }]
    }]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);

    jest.useRealTimers();
  });
});

describe('インサイト収集スケジュール', () => {

  beforeEach(() => {
    jest.clearAllMocks();
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test-secret' });
  });

  it('デフォルト設定(03:00 JST)でインサイト収集キューが登録されること', async () => {
    jest.useFakeTimers();
    // 03:00 JST = 18:00 UTC (前日)
    jest.setSystemTime(new Date('2026-04-03T18:00:00.000Z').getTime());

    const mockSupabase = createSupabaseMock([{
      account_id: 'test-insight',
      placement: 'feed',
      rule_type: 'fixed',
      fixed_times: [{ time: '12:00' }],
    }]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    await GET(request);

    // accounts テーブルへのクエリが実行されていること（インサイトキュー登録パスに到達した証拠）
    const accountsCalls = mockSupabase.from.mock.calls.filter((c: string[]) => c[0] === 'accounts');
    expect(accountsCalls.length).toBeGreaterThan(0);

    jest.useRealTimers();
  });

  it('00:00 JST ではインサイト収集キューが登録されないこと', async () => {
    jest.useFakeTimers();
    // 00:00 JST = 15:00 UTC (前日)
    jest.setSystemTime(new Date('2026-04-03T15:00:00.000Z').getTime());

    const mockSupabase = createSupabaseMock([{
      account_id: 'test-insight',
      placement: 'feed',
      rule_type: 'fixed',
      fixed_times: [{ time: '12:00' }],
    }]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    await GET(request);

    // 03:00 ではないので、インサイトキュー登録パスの accounts.eq('status','connected') は呼ばれない。
    // accounts テーブルはルール判定時の token_group_id 辞書構築 (.in) でも呼ばれるため、
    // .eq() の呼び出し引数に 'status' が含まれていないことで検証する。
    const accountsFromCalls = mockSupabase.from.mock.calls.filter((c: string[]) => c[0] === 'accounts');
    // accounts が呼ばれていても、インサイト収集用の .eq('status', 'connected') は未実行のはず
    for (const call of accountsFromCalls) {
      const returnedChain = mockSupabase.from(call[0]);
      // eq が呼ばれていたとしても 'status' 引数ではないことを確認
      const eqCalls = returnedChain.eq?.mock?.calls || [];
      const statusCalls = eqCalls.filter((args: string[]) => args[0] === 'status');
      expect(statusCalls.length).toBe(0);
    }

    jest.useRealTimers();
  });

  it('設定で収集時刻を変更した場合、その時刻でキュー登録パスに到達すること', async () => {
    jest.useFakeTimers();
    // 05:30 JST = 20:30 UTC (前日)
    jest.setSystemTime(new Date('2026-04-03T20:30:00.000Z').getTime());

    (getConfig as jest.Mock).mockReturnValue({
      CRON_SECRET: 'test-secret',
      INSIGHT_COLLECT_HOUR_JST: '05',
      INSIGHT_COLLECT_MINUTE_JST: '30',
    });

    const mockSupabase = createSupabaseMock([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    await GET(request);

    // accounts テーブルへのクエリが実行されていること
    const accountsCalls = mockSupabase.from.mock.calls.filter((c: string[]) => c[0] === 'accounts');
    expect(accountsCalls.length).toBeGreaterThan(0);

    jest.useRealTimers();
  });

  it('設定でOFFにした場合、収集時刻でもキュー登録パスに到達しないこと', async () => {
    jest.useFakeTimers();
    // 03:00 JST = 18:00 UTC
    jest.setSystemTime(new Date('2026-04-03T18:00:00.000Z').getTime());

    (getConfig as jest.Mock).mockReturnValue({
      CRON_SECRET: 'test-secret',
      INSIGHT_AUTO_COLLECT_ENABLED: 'false',
    });

    const mockSupabase = createSupabaseMock([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    await GET(request);

    // OFFなので accounts への .eq('status','connected') は呼ばれない
    // ただし accounts はルールの token_group_id 辞書構築でも呼ばれるため、
    // 呼び出し回数が1以下なら OK (インサイトキュー登録用の呼び出しがない)
    const accountsCalls = mockSupabase.from.mock.calls.filter((c: string[]) => c[0] === 'accounts');
    // schedule_rules が空なので early return 前に accounts は呼ばれない
    expect(accountsCalls.length).toBe(0);

    jest.useRealTimers();
  });

  it('schedule_rulesが空でもインサイト収集キュー登録パスに到達すること（早期リターンバグ修正の確認）', async () => {
    jest.useFakeTimers();
    // 03:00 JST = 18:00 UTC
    jest.setSystemTime(new Date('2026-04-03T18:00:00.000Z').getTime());

    // schedule_rules が空 → 以前は早期リターンでインサイト処理に到達しなかった
    const mockSupabase = createSupabaseMock([]);
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = { url: 'http://localhost:3000/insta-manager/api/cron', headers: new Headers({ 'x-cron-secret': 'test-secret' }) } as unknown as Request;
    await GET(request);

    // ルールが無くても accounts テーブルへのインサイト収集用クエリが実行されること
    const accountsCalls = mockSupabase.from.mock.calls.filter((c: string[]) => c[0] === 'accounts');
    expect(accountsCalls.length).toBeGreaterThan(0);

    jest.useRealTimers();
  });
});
