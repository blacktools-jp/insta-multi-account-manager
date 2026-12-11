/**
 * Remotion Worker API 統合テスト
 * テストマトリクス: T1〜T12
 * 実行方法: npx jest src/lib/__tests__/remotion-jobs.test.ts
 * 前提条件: ローカルサーバーが port 3000 で起動していること
 */
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const HAS_ENV = SUPABASE_URL.length > 0 && SUPABASE_KEY.length > 0;

// CI環境等で環境変数がない場合はテスト全体をスキップ
const describeIfEnv = HAS_ENV ? describe : describe.skip;

let supabase: SupabaseClient;
if (HAS_ENV) {
  supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
}
const BASE = 'http://localhost:3000/insta-manager/api/library';

describeIfEnv('Remotion Worker API Integration', () => {
  const VALID_KEY = 'sk_hook_test_remotion_v3';
  const BAD_KEY = 'sk_hook_invalid_xxx';
  const ACCOUNT_ID = '8888888888';
  const OTHER_ACCOUNT = '7777777777';
  let insertedMediaId: string;
  let deleteTargetId: string;

  beforeAll(async () => {
    // テスト用アカウントの投入
    await supabase.from('accounts').upsert({
      instagram_id: ACCOUNT_ID,
      username: 'test_remotion',
      webhook_api_key: VALID_KEY,
    });

    // テスト用テキストドラフトの投入
    const { data: m1 } = await supabase
      .from('media_library')
      .insert({
        account_id: ACCOUNT_ID,
        status: 'queued',
        content_type: 'text/plain',
        caption: 'Remotion test caption',
        video_parameters: {},
        sort_order: 0,
        placement: 'reels',
        file_name: 'text_draft.txt',
        file_url: '',
      })
      .select('id')
      .single();
    insertedMediaId = m1!.id;

    // 削除テスト用
    const { data: m2 } = await supabase
      .from('media_library')
      .insert({
        account_id: ACCOUNT_ID,
        status: 'queued',
        content_type: 'text/plain',
        caption: 'Delete target',
        video_parameters: {},
        sort_order: 1,
        placement: 'reels',
        file_name: 'text_draft.txt',
        file_url: '',
      })
      .select('id')
      .single();
    deleteTargetId = m2!.id;
  });

  afterAll(async () => {
    await supabase.from('media_library').delete().eq('account_id', ACCOUNT_ID);
    await supabase.from('accounts').delete().eq('instagram_id', ACCOUNT_ID);
  });

  // --- T1: 認証なし ---
  it('T1: GET /jobs without X-API-KEY returns 401', async () => {
    const res = await fetch(`${BASE}/jobs`);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  // --- T2: 不正キー ---
  it('T2: GET /jobs with invalid key returns 401', async () => {
    const res = await fetch(`${BASE}/jobs`, {
      headers: { 'X-API-KEY': BAD_KEY },
    });
    expect(res.status).toBe(401);
  });

  // --- T3: 正常取得 ---
  it('T3: GET /jobs with valid key returns queued jobs', async () => {
    const res = await fetch(`${BASE}/jobs`, {
      headers: { 'X-API-KEY': VALID_KEY },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.jobs.length).toBeGreaterThan(0);
    expect(body.jobs[0]).toHaveProperty('id');
    expect(body.jobs[0]).toHaveProperty('caption');
    expect(body.jobs[0]).toHaveProperty('video_parameters');
    expect(body.jobs[0]).toHaveProperty('created_at');
  });

  // --- T4: ジョブ0件 ---
  it('T4: GET /jobs returns empty array when no queued jobs', async () => {
    // 一時的に全ジョブをprocessingに変更
    await supabase.from('media_library')
      .update({ status: 'processing' })
      .eq('account_id', ACCOUNT_ID);

    const res = await fetch(`${BASE}/jobs`, {
      headers: { 'X-API-KEY': VALID_KEY },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.jobs).toEqual([]);

    // 元に戻す
    await supabase.from('media_library')
      .update({ status: 'queued' })
      .eq('account_id', ACCOUNT_ID);
  });

  // --- T5: パラメータ更新 ---
  it('T5: PATCH saves video_parameters to DB', async () => {
    const testParams = { template_id: 'news', bg_color: '#FF0000', font_size: 32 };
    const res = await fetch(BASE, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': VALID_KEY },
      body: JSON.stringify({
        accountId: ACCOUNT_ID,
        items: [{ id: insertedMediaId, video_parameters: testParams }],
      }),
    });
    expect(res.status).toBe(200);

    const { data } = await supabase
      .from('media_library')
      .select('video_parameters')
      .eq('id', insertedMediaId)
      .single();
    expect(data!.video_parameters.template_id).toBe('news');
    expect(data!.video_parameters.bg_color).toBe('#FF0000');
    expect(data!.video_parameters.font_size).toBe(32);
  });

  // --- T6: 他アカウント不正更新 ---
  it('T6: PATCH with mismatched accountId returns 401', async () => {
    const res = await fetch(BASE, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': VALID_KEY },
      body: JSON.stringify({
        accountId: OTHER_ACCOUNT,
        items: [{ id: insertedMediaId, video_parameters: { template_id: 'hack' } }],
      }),
    });
    expect(res.status).toBe(401);
  });

  // --- T7: 削除の認証チェック ---
  it('T7: DELETE without key returns 401', async () => {
    const res = await fetch(BASE, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: deleteTargetId, accountId: ACCOUNT_ID }),
    });
    expect(res.status).toBe(401);
  });

  // --- T8: 正常削除 ---
  it('T8: DELETE with valid key succeeds', async () => {
    const res = await fetch(BASE, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': VALID_KEY },
      body: JSON.stringify({ id: deleteTargetId, accountId: ACCOUNT_ID }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // DB確認: 行が消えている
    const { data } = await supabase
      .from('media_library')
      .select('id')
      .eq('id', deleteTargetId)
      .single();
    expect(data).toBeNull();
  });

  // --- T9: status遷移 ---
  it('T9: PATCH updates status to processing', async () => {
    const res = await fetch(BASE, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': VALID_KEY },
      body: JSON.stringify({
        accountId: ACCOUNT_ID,
        items: [{ id: insertedMediaId, status: 'processing' }],
      }),
    });
    expect(res.status).toBe(200);

    const { data } = await supabase
      .from('media_library')
      .select('status')
      .eq('id', insertedMediaId)
      .single();
    expect(data!.status).toBe('processing');

    // 後続テスト用に戻す
    await supabase.from('media_library')
      .update({ status: 'queued' })
      .eq('id', insertedMediaId);
  });

  // --- T12: 10KB超過バリデーション ---
  it('T12: PATCH rejects video_parameters exceeding 10KB', async () => {
    const hugeParams: Record<string, string> = {};
    for (let i = 0; i < 500; i++) {
      hugeParams[`key_${i}`] = 'x'.repeat(100);
    }

    const res = await fetch(BASE, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': VALID_KEY },
      body: JSON.stringify({
        accountId: ACCOUNT_ID,
        items: [{ id: insertedMediaId, video_parameters: hugeParams }],
      }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('10KB limit');
  });
});
