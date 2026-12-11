'use client';

import React, { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { RefreshCw, Activity, Terminal, Database, Clock, ListChecks, Send } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

export default function SystemLogsPage() {
  const [loading, setLoading] = useState(true);
  const [apiLogs, setApiLogs] = useState<Record<string, unknown>[]>([]);
  const [publishLogs, setPublishLogs] = useState<Record<string, unknown>[]>([]);
  const [cronLogs, setCronLogs] = useState<string>('');
  const [cronStatus, setCronStatus] = useState<Record<string, unknown> | null>(null);
  const [queueStatus, setQueueStatus] = useState<Record<string, number>>({});
  const [recentJobs, setRecentJobs] = useState<Record<string, unknown>[]>([]);
  const [tokenUsage, setTokenUsage] = useState<Array<{ token_group_id: string; total_calls: number }>>([]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      // API履歴 & 生ログ
      const resLogs = await fetch(`${BASE_PATH}/api/logs`);
      const logsData = await resLogs.json();
      if (logsData.success) {
        setApiLogs(logsData.apiLogs);
        setPublishLogs(logsData.publishLogs || []);
        setCronLogs(logsData.cronLogs);
        if (logsData.queueStatus) setQueueStatus(logsData.queueStatus);
        if (logsData.recentJobs) setRecentJobs(logsData.recentJobs);
        if (logsData.tokenUsage) setTokenUsage(logsData.tokenUsage);
      }

      // ヘルスチェック状態
      const resStatus = await fetch(`${BASE_PATH}/api/cron-status`);
      const statusData = await resStatus.json();
      setCronStatus(statusData);

    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  return (
    <div className="max-w-6xl mx-auto pb-10">
      <Header
        title="システムログ"
        subtitle="Cronの実行状態、APIリクエスト履歴、システム動作ログの確認"
      />

      <div className="flex justify-end mb-4">
        <Button variant="secondary" onClick={fetchLogs} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          更新
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* 左側: Cron Health & 生ログ */}
        <div className="space-y-6">
          <Card className="p-6 border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Activity className="w-5 h-5 text-indigo-500" />
              Cron ヘルスステータス
            </h2>
            {cronStatus ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
                  <span className="text-sm font-bold text-slate-600">実行状態</span>
                  <Badge variant={cronStatus.healthy ? 'success' : 'danger'}>
                    {cronStatus.healthy ? '正常稼働中' : '停止または異常'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
                  <span className="text-sm font-bold text-slate-600">最終実行</span>
                  <span className="text-sm text-slate-800 font-mono">
                    {cronStatus.last_run ? new Date(cronStatus.last_run as string).toLocaleString('ja-JP') : '-'}
                  </span>
                </div>
                {!(cronStatus.healthy as boolean) && (
                  <div className="p-3 bg-red-50 text-red-600 rounded-xl text-xs font-bold">
                    ⚠️ {cronStatus.warning ? (cronStatus.warning as string) : (cronStatus.message as string)}<br/>
                    <span className="text-slate-500 font-normal">{cronStatus.hint as string}</span>
                    {!!cronStatus.db_error && (
                      <div className="mt-2 p-2 bg-red-100 rounded text-[10px] font-mono text-red-800 break-all">
                        DB Reason: {cronStatus.db_error as string}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-slate-400">読み込み中...</div>
            )}
          </Card>

          {/* インサイト収集キュー状態 */}
          <Card className="p-6 border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
              <ListChecks className="w-5 h-5 text-amber-500" />
              インサイト収集キュー
            </h2>
            <div className="space-y-3">
              {/* キュー状態サマリー */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-amber-50 p-3 rounded-xl text-center border border-amber-100">
                  <div className="text-[10px] text-amber-600 mb-1">待機中</div>
                  <div className="font-bold text-amber-700 text-lg">{queueStatus.pending || 0}</div>
                </div>
                <div className="bg-blue-50 p-3 rounded-xl text-center border border-blue-100">
                  <div className="text-[10px] text-blue-600 mb-1">処理中</div>
                  <div className="font-bold text-blue-700 text-lg">{queueStatus.processing || 0}</div>
                </div>
                <div className="bg-emerald-50 p-3 rounded-xl text-center border border-emerald-100">
                  <div className="text-[10px] text-emerald-600 mb-1">完了(1h)</div>
                  <div className="font-bold text-emerald-700 text-lg">{queueStatus.completed || 0}</div>
                </div>
              </div>

              {/* トークングループ別Rate Limit消費 */}
              {tokenUsage.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-600">トークン別API消費 (直近1時間)</div>
                  {tokenUsage.map((t) => (
                    <div key={t.token_group_id} className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-500 w-20 truncate">{t.token_group_id || 'default'}</span>
                      <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${t.total_calls > 160 ? 'bg-red-500' : t.total_calls > 120 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${Math.min(100, (t.total_calls / 200) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 w-16 text-right">{t.total_calls}/200</span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10px] text-slate-400">
                自動収集: 毎日 03:00 JST にキュー登録 → 毎分1アカウントずつ処理
              </p>

              {/* 直近ジョブ履歴 */}
              {recentJobs.length > 0 && (
                <div className="space-y-1 max-h-[300px] overflow-y-auto">
                  <div className="text-xs font-bold text-slate-600 mb-2">直近ジョブ履歴</div>
                  {recentJobs.map((job) => (
                    <div key={job.id as string} className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg text-[10px]">
                      <span className="font-mono text-slate-600 w-24 truncate">{(job.account_id as string)?.slice(-8)}</span>
                      <Badge variant={
                        job.status === 'completed' ? 'success' :
                        job.status === 'failed' ? 'danger' :
                        job.status === 'processing' ? 'info' : 'default'
                      }>
                        {job.status === 'pending' ? '待機' :
                         job.status === 'processing' ? '処理中' :
                         job.status === 'completed' ? '完了' : '失敗'}
                      </Badge>
                      <span className="text-slate-400">{job.collect_days as number}日</span>
                      <span className="text-purple-600 font-mono">{job.api_calls_used as number || '-'}回</span>
                      <span className="text-slate-400 ml-auto">
                        {job.created_at ? new Date(job.created_at as string).toLocaleString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6 border border-slate-200 flex flex-col h-[500px]">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Terminal className="w-5 h-5 text-slate-700" />
              Cron 生ログ (直近200行)
            </h2>
            <div className="bg-slate-900 rounded-xl p-4 flex-1 overflow-y-auto">
              {loading ? (
                <div className="text-slate-500 text-sm animate-pulse">Loading logs...</div>
              ) : (
                <pre className="text-xs text-emerald-400 font-mono whitespace-pre-wrap break-all">
                  {cronLogs || 'ログがありません。'}
                </pre>
              )}
            </div>
          </Card>
        </div>

        {/* 右側: API Request Logs */}
        <div className="space-y-6">
          <Card className="p-6 border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Database className="w-5 h-5 text-purple-500" />
              APIインサイト収集履歴
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              定期自動収集: 毎日 03:00 (JST) に1回実行されます。（※API混雑を未然に防ぐための深夜帯指定設定です）
            </p>
            <div className="space-y-3 max-h-[700px] overflow-y-auto pr-2">
              {loading ? (
                <div className="text-center text-sm text-slate-400 py-10">読み込み中...</div>
              ) : apiLogs.length === 0 ? (
                <div className="text-center text-sm text-slate-400 py-10">履歴がありません</div>
              ) : (
                apiLogs.map((log) => (
                  <div key={log.id as string} className="p-4 bg-white border border-slate-100 rounded-xl shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-bold text-slate-500">
                          {new Date(log.created_at as string).toLocaleString('ja-JP')}
                        </span>
                      </div>
                      <Badge variant={log.triggered_by === 'cron' ? 'info' : 'default'}>
                        {log.triggered_by as string}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      <div className="bg-slate-50 p-2 rounded-lg text-center">
                        <div className="text-[10px] text-slate-500 mb-1">対象垢数</div>
                        <div className="font-bold text-slate-800 text-sm">{log.accounts_processed as number}</div>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg text-center">
                        <div className="text-[10px] text-slate-500 mb-1">成功垢数</div>
                        <div className={`font-bold text-sm ${log.accounts_succeeded === log.accounts_processed ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {log.accounts_succeeded as number}
                        </div>
                      </div>
                      <div className="bg-purple-50 p-2 rounded-lg text-center border border-purple-100">
                        <div className="text-[10px] text-purple-600 mb-1">APIコール</div>
                        <div className="font-bold text-purple-700 text-sm">{log.request_count as number}</div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* 投稿API利用履歴 */}
          <Card className="p-6 border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Send className="w-5 h-5 text-blue-500" />
              投稿API利用履歴
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Cronスケジュールによる自動投稿時のAPIコール記録 (画像: 2回 / 動画: 4回)
            </p>
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
              {loading ? (
                <div className="text-center text-sm text-slate-400 py-10">読み込み中...</div>
              ) : publishLogs.length === 0 ? (
                <div className="text-center text-sm text-slate-400 py-10">投稿API履歴がありません</div>
              ) : (
                publishLogs.map((log) => (
                  <div key={log.id as string} className="p-3 bg-white border border-slate-100 rounded-xl shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-bold text-slate-500">
                          {new Date(log.created_at as string).toLocaleString('ja-JP')}
                        </span>
                      </div>
                      <Badge variant="info">投稿</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      <div className="bg-slate-50 p-2 rounded-lg text-center">
                        <div className="text-[10px] text-slate-500 mb-1">対象垢数</div>
                        <div className="font-bold text-slate-800 text-sm">{log.accounts_processed as number}</div>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg text-center">
                        <div className="text-[10px] text-slate-500 mb-1">投稿結果</div>
                        <div className={`font-bold text-sm ${(log.accounts_succeeded as number) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {(log.accounts_succeeded as number) > 0 ? '成功' : '失敗'}
                        </div>
                      </div>
                      <div className="bg-blue-50 p-2 rounded-lg text-center border border-blue-100">
                        <div className="text-[10px] text-blue-600 mb-1">APIコール</div>
                        <div className="font-bold text-blue-700 text-sm">{log.request_count as number}</div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

      </div>
    </div>
  );
}
