/**
 * おすすめ投稿時間帯 API
 * GET /api/analytics/best-times?accountId=xxx
 *
 * 過去投稿を曜日×時間帯で集計し、平均エンゲージメントが高い
 * 上位5スロットをスコア付きで返す。
 * 投稿データが 10 件未満の場合は insufficient_data フラグを返す。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import { queryMediaInsights, aggregateHeatmap } from '@/lib/analytics-queries';

export const dynamic = 'force-dynamic';

/** 必要な最小投稿件数 */
const MIN_DATA_COUNT = 10;

/** 曜日名（日本語） */
const DOW_LABELS = ['日', '月', '火', '水', '木', '金', '土'] as const;

/** 返却するおすすめスロット型 */
export interface BestTimeSlot {
  /** 曜日インデックス (0=日, 1=月, ... 6=土) */
  dayOfWeek: number;
  /** 曜日名 (例: "水") */
  dayLabel: string;
  /** 時間帯 (0-23) */
  hour: number;
  /** 表示用ラベル (例: "水曜 21時台") */
  label: string;
  /** 平均エンゲージメント率 */
  avgER: number;
  /** 平均リーチ数 */
  avgReach: number;
  /** サンプル投稿数 */
  count: number;
  /** スコア (0-100 に正規化) */
  score: number;
}

export async function GET(request: Request) {
  try {
    // 認証チェック
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    const tenantId = auth.tenantId;

    // インサイト取得に使う対象アカウント。テナント分離のため、
    // 必ずテナントに属するアカウントの instagram_id に限定する（IDOR 防止）。
    let accountFilter: string | string[];
    if (accountId) {
      // accountId が指定されている場合、そのアカウントがテナントに属するか確認
      const { data: accs } = await supabase
        .from('accounts')
        .select('instagram_id')
        .eq('tenant_id', tenantId)
        .eq('instagram_id', accountId)
        .limit(1);
      if (!accs || accs.length === 0) {
        return NextResponse.json(
          { success: false, error: '指定されたアカウントが見つかりません' },
          { status: 404 },
        );
      }
      accountFilter = accountId;
    } else {
      // accountId 未指定時は、テナント内の全アカウントの instagram_id を対象にする。
      // queryMediaInsights に null を渡すと全テナント横断になるため、必ず ID 配列で絞る。
      const { data: accs } = await supabase
        .from('accounts')
        .select('instagram_id')
        .eq('tenant_id', tenantId);
      if (!accs || accs.length === 0) {
        return NextResponse.json({
          success: true,
          insufficient_data: true,
          message: 'アカウントが登録されていません',
          data: [],
        });
      }
      accountFilter = accs.map((a) => a.instagram_id as string).filter(Boolean);
    }

    // 過去180日分のメディアインサイトを取得（十分なサンプル数を確保）
    const now = new Date();
    const end = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 180);
    const start = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;

    const rows = await queryMediaInsights(supabase, accountFilter, start, end, 1000);

    // データ不足チェック
    if (rows.length < MIN_DATA_COUNT) {
      return NextResponse.json({
        success: true,
        insufficient_data: true,
        message: `データ蓄積中: 10投稿以上で表示されます（現在${rows.length}件）`,
        data: [],
      });
    }

    // ヒートマップ集計（既存の純関数を再利用）
    const heatmap = aggregateHeatmap(rows);

    // スロットのうち、投稿実績が1件以上あるものだけを対象にし、avgER でソート
    const ranked = heatmap
      .filter(cell => cell.count > 0)
      .sort((a, b) => b.avgER - a.avgER || b.avgReach - a.avgReach);

    // 上位5スロットを取得
    const top5 = ranked.slice(0, 5);

    // 最大 avgER で正規化してスコアを算出 (0-100)
    const maxER = top5.length > 0 ? top5[0].avgER : 1;

    const bestSlots: BestTimeSlot[] = top5.map(cell => ({
      dayOfWeek: cell.dayOfWeek,
      dayLabel: DOW_LABELS[cell.dayOfWeek],
      hour: cell.hour,
      label: `${DOW_LABELS[cell.dayOfWeek]}曜 ${cell.hour}時台`,
      avgER: cell.avgER,
      avgReach: cell.avgReach,
      count: cell.count,
      score: maxER > 0 ? Math.round((cell.avgER / maxER) * 100) : 0,
    }));

    return NextResponse.json({
      success: true,
      insufficient_data: false,
      data: bestSlots,
      meta: {
        totalSamples: rows.length,
        analyzedDays: 180,
      },
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
