/**
 * 定期レポート一覧
 * 週次・月次レポートの履歴を確認し、手動生成もできる。
 */
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { FileBarChart, Plus, RefreshCw, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

type ReportType = 'weekly' | 'monthly';
type Status = 'pending' | 'ready' | 'failed';

interface ReportRow {
  id: string;
  tenant_id: string | null;
  account_id: string | null;
  report_type: ReportType;
  period_start: string;
  period_end: string;
  status: Status;
  kpi: {
    totalFollowers?: number;
    followerDelta?: number;
    followerDeltaPct?: number;
    avgEngagementRate?: number;
    totalPosts?: number;
  } | null;
  summary: string | null;
  generated_at: string | null;
  created_at: string;
  error_message: string | null;
}

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function weekBounds(today: Date) {
  const d = new Date(today);
  const dow = d.getDay();
  const diffToMon = (dow + 6) % 7;
  const start = new Date(d); start.setDate(start.getDate() - diffToMon - 7);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  return { start: fmt(start), end: fmt(end) };
}

function monthBounds(today: Date) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  return { start: fmt(start), end: fmt(end) };
}

export default function ReportsPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState<ReportType>('weekly');
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/reports?type=${activeTab}&limit=50`);
      const d = await res.json();
      if (d.success && Array.isArray(d.data)) setReports(d.data);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => { loadReports(); }, [loadReports]);

  const handleGenerate = async () => {
    const today = new Date();
    const { start, end } = activeTab === 'weekly' ? weekBounds(today) : monthBounds(today);
    const ok = await confirm({
      message: `${activeTab === 'weekly' ? '先週' : '先月'}分のレポートを生成します。\n期間: ${start} 〜 ${end}\n\nよろしいですか？`,
      confirmLabel: '生成する',
    });
    if (!ok) return;

    setGenerating(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: activeTab, periodStart: start, periodEnd: end }),
      });
      const d = await res.json();
      if (d.success) {
        toast.success('生成が完了しました');
        loadReports();
      } else {
        toast.error(`生成失敗: ${d.error || '不明なエラー'}`);
      }
    } finally {
      setGenerating(false);
    }
  };

  const statusBadge = (status: Status) => {
    if (status === 'ready') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
          <CheckCircle2 className="w-3 h-3" />
          ready
        </span>
      );
    }
    if (status === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-full">
          <XCircle className="w-3 h-3" />
          failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-50 px-2 py-0.5 rounded-full">
        <Clock className="w-3 h-3" />
        pending
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="定期レポート"
        subtitle="週次・月次で自動生成される運用レポートを閲覧・CSV出力"
      />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('weekly')}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl transition-all ${
              activeTab === 'weekly'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
            }`}
          >
            <FileBarChart className="w-4 h-4" />
            週次レポート
          </button>
          <button
            onClick={() => setActiveTab('monthly')}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl transition-all ${
              activeTab === 'monthly'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
            }`}
          >
            <FileBarChart className="w-4 h-4" />
            月次レポート
          </button>
        </div>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-purple-600 to-blue-500 rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition-all disabled:opacity-50"
        >
          {generating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          {generating ? '生成中...' : `${activeTab === 'weekly' ? '先週' : '先月'}分を手動生成`}
        </button>
      </div>

      <p className="text-[11px] text-slate-400 mb-4">
        自動生成タイミング: 週次 = 毎週月曜 04:00 JST、月次 = 毎月1日 04:00 JST
      </p>

      {loading ? (
        <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin mr-2" />
          レポートを読み込み中...
        </div>
      ) : reports.length === 0 ? (
        <Card className="p-6">
          <p className="text-xs text-slate-400 text-center">
            {activeTab === 'weekly' ? '週次' : '月次'}レポートはまだ生成されていません。
          </p>
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="text-left py-3 px-4 text-xs font-medium text-slate-500">期間</th>
                  <th className="text-left py-3 px-4 text-xs font-medium text-slate-500">対象</th>
                  <th className="text-right py-3 px-4 text-xs font-medium text-slate-500">フォロワー</th>
                  <th className="text-right py-3 px-4 text-xs font-medium text-slate-500">前期間比</th>
                  <th className="text-right py-3 px-4 text-xs font-medium text-slate-500">平均ER</th>
                  <th className="text-right py-3 px-4 text-xs font-medium text-slate-500">投稿数</th>
                  <th className="text-left py-3 px-4 text-xs font-medium text-slate-500">状態</th>
                  <th className="text-left py-3 px-4 text-xs font-medium text-slate-500"></th>
                </tr>
              </thead>
              <tbody>
                {reports.map(r => (
                  <tr key={r.id} className="border-t border-slate-100 hover:bg-purple-50/30 transition-colors">
                    <td className="py-3 px-4 text-xs text-slate-800 font-medium">
                      {r.period_start} 〜 {r.period_end}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {r.account_id ? r.account_id.slice(0, 12) + '…' : '全アカウント'}
                    </td>
                    <td className="text-right py-3 px-4 text-xs text-slate-600">
                      {r.kpi?.totalFollowers != null ? r.kpi.totalFollowers.toLocaleString() : '-'}
                    </td>
                    <td className={`text-right py-3 px-4 text-xs font-medium ${
                      (r.kpi?.followerDelta ?? 0) > 0 ? 'text-emerald-600' :
                      (r.kpi?.followerDelta ?? 0) < 0 ? 'text-red-600' : 'text-slate-500'
                    }`}>
                      {r.kpi?.followerDeltaPct != null
                        ? `${r.kpi.followerDeltaPct > 0 ? '+' : ''}${r.kpi.followerDeltaPct}%`
                        : '-'}
                    </td>
                    <td className="text-right py-3 px-4 text-xs text-purple-600 font-medium">
                      {r.kpi?.avgEngagementRate != null ? `${r.kpi.avgEngagementRate}%` : '-'}
                    </td>
                    <td className="text-right py-3 px-4 text-xs text-slate-600">
                      {r.kpi?.totalPosts ?? '-'}
                    </td>
                    <td className="py-3 px-4">{statusBadge(r.status)}</td>
                    <td className="py-3 px-4">
                      {r.status === 'ready' && (
                        <Link
                          href={`/reports/${r.id}`}
                          className="text-xs font-medium text-purple-600 hover:text-purple-700"
                        >
                          詳細 →
                        </Link>
                      )}
                      {r.status === 'failed' && r.error_message && (
                        <span className="text-[11px] text-red-500" title={r.error_message}>
                          エラー
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
