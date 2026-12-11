/**
 * レポート詳細ページ
 * KPI・要約・トップ投稿・CSV ダウンロードボタンを表示。
 */
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { StatsCard } from '@/components/ui/StatsCard';
import { TopPostsRanking } from '@/components/analytics/TopPostsRanking';
import { ArrowLeft, Download, RefreshCw, FileText } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import type { DashboardKPI } from '@/types';

interface ReportDetail {
  id: string;
  tenant_id: string | null;
  account_id: string | null;
  report_type: 'weekly' | 'monthly';
  period_start: string;
  period_end: string;
  status: 'pending' | 'ready' | 'failed';
  kpi: {
    totalFollowers?: number;
    prevTotalFollowers?: number;
    followerDelta?: number;
    followerDeltaPct?: number;
    avgEngagementRate?: number;
    totalReach?: number;
    totalPosts?: number;
    accountCount?: number;
  } | null;
  top_posts: Array<{
    igMediaId: string;
    accountId: string;
    mediaType: string;
    caption: string;
    permalink: string;
    thumbnailUrl: string;
    postedAt: string;
    reach: number;
    likes: number;
    comments: number;
    engagementRate: number;
  }> | null;
  summary: string | null;
  error_message: string | null;
  generated_at: string | null;
  created_at: string;
}

export default function ReportDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/reports/${id}`);
      const d = await res.json();
      if (d.success && d.data) setReport(d.data as ReportDetail);
      else setNotFound(true);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleExport = () => {
    if (!id) return;
    window.location.href = `${BASE_PATH}/api/reports/${id}/export`;
  };

  const kpis: DashboardKPI[] = report?.kpi ? [
    {
      label: '総フォロワー',
      value: (report.kpi.totalFollowers ?? 0).toLocaleString(),
      change: report.kpi.followerDeltaPct ?? 0,
      trend: (report.kpi.followerDelta ?? 0) > 0 ? 'up' : (report.kpi.followerDelta ?? 0) < 0 ? 'down' : 'flat',
      icon: 'Users',
    },
    {
      label: '平均エンゲージメント率',
      value: `${report.kpi.avgEngagementRate ?? 0}%`,
      change: 0,
      trend: 'flat',
      icon: 'TrendingUp',
    },
    {
      label: '総リーチ',
      value: (report.kpi.totalReach ?? 0).toLocaleString(),
      change: 0,
      trend: 'flat',
      icon: 'Users',
    },
    {
      label: '期間内投稿数',
      value: `${report.kpi.totalPosts ?? 0}件`,
      change: 0,
      trend: 'flat',
      icon: 'ImagePlus',
    },
  ] : [];

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-4">
        <Link href="/reports" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-purple-600 transition-colors">
          <ArrowLeft className="w-3 h-3" />
          レポート一覧に戻る
        </Link>
      </div>

      <Header
        title={report ? `${report.report_type === 'weekly' ? '週次' : '月次'}レポート詳細` : 'レポート詳細'}
        subtitle={report ? `${report.period_start} 〜 ${report.period_end}` : undefined}
      />

      {loading ? (
        <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin mr-2" />
          読み込み中...
        </div>
      ) : notFound || !report ? (
        <Card className="p-6">
          <p className="text-xs text-slate-400">レポートが見つかりません。</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* アクションバー */}
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-500">
              {report.generated_at
                ? `生成日時: ${new Date(report.generated_at).toLocaleString('ja-JP')}`
                : `作成日時: ${new Date(report.created_at).toLocaleString('ja-JP')}`}
              {report.account_id ? ` / 対象: ${report.account_id}` : ' / 対象: 全アカウント'}
            </div>
            <button
              onClick={handleExport}
              disabled={report.status !== 'ready'}
              className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-purple-600 to-blue-500 rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition-all disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              CSVダウンロード
            </button>
          </div>

          {report.status === 'failed' && (
            <Card className="p-4 bg-red-50 border-red-200">
              <p className="text-xs text-red-700 font-medium">生成失敗</p>
              <p className="text-[11px] text-red-600 mt-1">{report.error_message || '不明なエラー'}</p>
            </Card>
          )}

          {report.status === 'pending' && (
            <Card className="p-4 bg-slate-50">
              <p className="text-xs text-slate-600">まだ生成中、または未生成です。</p>
            </Card>
          )}

          {report.status === 'ready' && (
            <>
              {/* 要約 */}
              {report.summary && (
                <Card className="p-6 bg-gradient-to-br from-purple-50 to-blue-50 border-purple-200">
                  <div className="flex items-center gap-2 mb-2">
                    <FileText className="w-4 h-4 text-purple-500" />
                    <h3 className="text-sm font-semibold text-slate-900">サマリー</h3>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{report.summary}</p>
                </Card>
              )}

              {/* KPI */}
              {kpis.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {kpis.map(kpi => <StatsCard key={kpi.label} kpi={kpi} />)}
                </div>
              )}

              {/* トップ投稿 */}
              {report.top_posts && report.top_posts.length > 0 && (
                <Card className="p-6">
                  <h3 className="text-sm font-semibold text-slate-900 mb-4">トップ投稿（ER順）</h3>
                  <TopPostsRanking data={report.top_posts.map(p => ({
                    igMediaId: p.igMediaId,
                    username: undefined,
                    mediaType: p.mediaType,
                    caption: p.caption,
                    permalink: p.permalink,
                    thumbnailUrl: p.thumbnailUrl,
                    postedAt: p.postedAt,
                    reach: p.reach,
                    likes: p.likes,
                    comments: p.comments,
                    saves: 0,
                    shares: 0,
                    engagementRate: p.engagementRate,
                  }))} />
                </Card>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
