import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, canManageMembers, isSystemAdmin } from '@/lib/auth';
import fs from 'fs';
import { maskSecrets } from '@/lib/security-utils';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    if (!(await isSystemAdmin(auth, supabase))) return NextResponse.json({ success: false, error: '権限がありません' }, { status: 403 });

    // 1. APIリクエスト履歴 (直近50件) - インサイト収集
    const { data: insightLogs, error: insightErr } = await supabase
      .from('api_request_log')
      .select('*')
      .eq('tenant_id', auth.tenantId)
      .neq('triggered_by', 'cron-publish')
      .order('created_at', { ascending: false })
      .limit(50);

    if (insightErr) {
      console.error('Failed to fetch insight api_request_log:', insightErr);
    }

    // 1b. APIリクエスト履歴 (直近50件) - 投稿
    const { data: publishLogs, error: publishErr } = await supabase
      .from('api_request_log')
      .select('*')
      .eq('tenant_id', auth.tenantId)
      .eq('triggered_by', 'cron-publish')
      .order('created_at', { ascending: false })
      .limit(50);

    if (publishErr) {
      console.error('Failed to fetch publish api_request_log:', publishErr);
    }

    // 2. Cron生ログ取得 (サーバー上にある場合)
    // サーバーの生ログファイルは全テナント分の情報を含み得るため owner/admin 限定とする
    let cronLogs = '';
    if (canManageMembers(auth.tenantRole)) {
      const logPath = process.env.CRON_LOG_PATH || 'insta-cron.log';
      try {
        if (fs.existsSync(logPath)) {
          // ログファイルは運用が長いと肥大化するため、全読み込みによるOOMを避けて
          // 末尾の最大 100KB のみをシークして読み取る。
          const MAX_READ_BYTES = 100 * 1024;
          const stats = fs.statSync(logPath);
          let content: string;
          if (stats.size > MAX_READ_BYTES) {
            const fd = fs.openSync(logPath, 'r');
            try {
              const buffer = Buffer.alloc(MAX_READ_BYTES);
              const bytesRead = fs.readSync(fd, buffer, 0, MAX_READ_BYTES, stats.size - MAX_READ_BYTES);
              content = buffer.toString('utf8', 0, bytesRead);
            } finally {
              fs.closeSync(fd);
            }
          } else {
            content = fs.readFileSync(logPath, 'utf8');
          }
          const lines = content.split('\n').filter(Boolean);
          cronLogs = lines.slice(-200).join('\n'); // 直近200行
        } else {
          cronLogs = 'Cronログファイルが見つかりません（CRON_LOG_PATH で場所を指定できます）。\n(ローカル環境の場合は正常です)';
        }
      } catch (e) {
        cronLogs = 'ログファイルの読み込みエラー: ' + (e instanceof Error ? e.message : 'Unknown error');
      }
    } else {
      cronLogs = 'サーバーログの閲覧には owner/admin 権限が必要です。';
    }

    // 3. インサイト収集キュー状態
    let queueStatus: Record<string, number> = {};
    let recentJobs: Record<string, unknown>[] = [];
    let tokenUsage: Array<{ token_group_id: string; total_calls: number }> = [];

    try {
      // ステータス別件数（completedは直近1時間のみ）
      const { data: statusCounts } = await supabase
        .from('insight_job_queue')
        .select('status')
        .eq('tenant_id', auth.tenantId)
        .in('status', ['pending', 'processing']);

      const pendingCount = (statusCounts || []).filter(r => r.status === 'pending').length;
      const processingCount = (statusCounts || []).filter(r => r.status === 'processing').length;

      // 直近1時間の完了件数
      const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
      const { data: completedRecent } = await supabase
        .from('insight_job_queue')
        .select('id')
        .eq('tenant_id', auth.tenantId)
        .eq('status', 'completed')
        .gte('completed_at', oneHourAgo);

      queueStatus = {
        pending: pendingCount,
        processing: processingCount,
        completed: (completedRecent || []).length,
      };

      // 直近20件のジョブ履歴
      const { data: jobs } = await supabase
        .from('insight_job_queue')
        .select('id, account_id, token_group_id, status, priority, triggered_by, collect_days, error_message, api_calls_used, created_at, started_at, completed_at')
        .eq('tenant_id', auth.tenantId)
        .order('created_at', { ascending: false })
        .limit(20);

      recentJobs = jobs || [];

      // トークングループ別の直近1時間API消費量
      const { data: completedJobs } = await supabase
        .from('insight_job_queue')
        .select('token_group_id, api_calls_used')
        .eq('tenant_id', auth.tenantId)
        .eq('status', 'completed')
        .gte('completed_at', oneHourAgo);

      if (completedJobs && completedJobs.length > 0) {
        const usageMap = new Map<string, number>();
        for (const j of completedJobs) {
          const key = j.token_group_id || 'default';
          usageMap.set(key, (usageMap.get(key) || 0) + (j.api_calls_used || 0));
        }
        tokenUsage = Array.from(usageMap.entries()).map(([token_group_id, total_calls]) => ({
          token_group_id,
          total_calls,
        }));
      }
    } catch (queueErr) {
      // insight_job_queue テーブルが未作成の場合は無視
      console.warn('insight_job_queue query failed (table may not exist yet):', queueErr);
    }

    return NextResponse.json({
      success: true,
      apiLogs: JSON.parse(maskSecrets(insightLogs || [])),
      publishLogs: JSON.parse(maskSecrets(publishLogs || [])),
      cronLogs: maskSecrets(cronLogs),
      queueStatus,
      recentJobs: JSON.parse(maskSecrets(recentJobs)),
      tokenUsage,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown' }, { status: 500 });
  }
}
