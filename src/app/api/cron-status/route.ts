import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';

export const dynamic = 'force-dynamic';

/**
 * GET: cronジョブのヘルスチェック
 * 最終実行時刻と健全性を返す。cronが3分以上発火していなければ異常と判定。
 * 使い方: curl http://localhost:3000/insta-manager/api/cron-status
 */
export async function GET() {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ healthy: false }, { status: 503 });
    }

    const { data, error } = await supabase
      .from('system_kv')
      .select('*')
      .eq('key', 'cron_last_run')
      .single();

    if (error || !data) {
      return NextResponse.json({ healthy: false });
    }

    const val = data.value || {};
    const lastRunTime = new Date(val.time || 0);
    const ageMs = Date.now() - lastRunTime.getTime();
    const ageSeconds = Math.max(0, Math.round(ageMs / 1000));
    // 3分以内かつ、'started'状態が2分以上続いていないことを確認（ハング検知）
    const isStuck = val.status === 'started' && ageSeconds > 120;
    const healthy = !!val.time && ageMs < 3 * 60 * 1000 && !isStuck;

    return NextResponse.json({ healthy });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron-status] health check failed:', errorMsg);
    return NextResponse.json({ healthy: false }, { status: 503 });
  }
}
