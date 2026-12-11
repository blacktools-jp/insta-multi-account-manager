/**
 * 分析ダッシュボードページ
 * Instagram インサイトの包括的な可視化
 */
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { StatsCard } from '@/components/ui/StatsCard';
import { DateRangePicker } from '@/components/analytics/DateRangePicker';
import { AccountSelector } from '@/components/analytics/AccountSelector';
import { FollowerChart } from '@/components/analytics/FollowerChart';
import { EngagementChart } from '@/components/analytics/EngagementChart';
import { PostTypeChart } from '@/components/analytics/PostTypeChart';
import { MetricsBreakdown } from '@/components/analytics/MetricsBreakdown';
import { PostingHeatmap } from '@/components/analytics/PostingHeatmap';
import { TopPostsRanking } from '@/components/analytics/TopPostsRanking';
import { AccountComparison } from '@/components/analytics/AccountComparison';
import type { AnalyticsOverview, DashboardKPI } from '@/types';
import {
  RefreshCw, Users, TrendingUp, Eye, BarChart3,
} from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function AnalyticsPage() {
  const toast = useToast();

  // フィルター
  const defaultEnd = new Date();
  const defaultStart = new Date();
  defaultStart.setDate(defaultStart.getDate() - 30);

  const [startDate, setStartDate] = useState(formatDate(defaultStart));
  const [endDate, setEndDate] = useState(formatDate(defaultEnd));
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Array<{ instagram_id: string; username: string; display_name: string }>>([]);

  // データ
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [followerData, setFollowerData] = useState<Record<string, unknown>[]>([]);
  const followerKeys = useMemo(() => {
    if (!followerData || followerData.length === 0) return [];
    const keySet = new Set<string>();
    followerData.forEach((d: Record<string, unknown>) => {
      Object.keys(d).forEach(k => { if (k !== 'date') keySet.add(k); });
    });
    return Array.from(keySet);
  }, [followerData]);
  const [engagementData, setEngagementData] = useState<Array<{ date: string; reach: number; profileViews: number }>>([]);
  const [mediaData, setMediaData] = useState<Array<Record<string, unknown>>>([]);
  const [heatmapData, setHeatmapData] = useState<Array<{ dayOfWeek: number; hour: number; avgER: number; avgReach: number; count: number }>>([]);
  const [comparisonData, setComparisonData] = useState<Array<Record<string, unknown>>>([]);

  // UI状態
  const [loading, setLoading] = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [collectDays, setCollectDays] = useState(3);
  const [activeTab, setActiveTab] = useState<'overview' | 'comparison'>('overview');

  // アカウント一覧取得
  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) setAccounts(d.data);
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });
  }, []);

  // データ取得
  const fetchData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ startDate, endDate });
    if (selectedAccountId) params.set('accountId', selectedAccountId);

    try {
      // Promise.allSettled: 1つのAPI失敗でも他のデータは表示する
      const results = await Promise.allSettled([
        fetch(`${BASE_PATH}/api/analytics?type=overview&${params}`).then(r => r.json()),
        fetch(`${BASE_PATH}/api/analytics?type=followers&${params}`).then(r => r.json()),
        fetch(`${BASE_PATH}/api/analytics?type=engagement&${params}`).then(r => r.json()),
        fetch(`${BASE_PATH}/api/analytics?type=media&${params}`).then(r => r.json()),
        fetch(`${BASE_PATH}/api/analytics?type=posting-times&${params}`).then(r => r.json()),
        fetch(`${BASE_PATH}/api/analytics?type=comparison`).then(r => r.json()),
      ]);

      const getData = (r: PromiseSettledResult<{ success: boolean; data: unknown }>) =>
        r.status === 'fulfilled' && r.value.success ? r.value.data : null;

      const ov = getData(results[0]); if (ov) setOverview(ov as AnalyticsOverview);
      const fl = getData(results[1]); if (fl) setFollowerData(fl as Record<string, unknown>[]);
      const eg = getData(results[2]); if (eg) setEngagementData(eg as Array<{ date: string; reach: number; profileViews: number }>);
      const md = getData(results[3]); if (md) setMediaData(md as Array<Record<string, unknown>>);
      const ht = getData(results[4]); if (ht) setHeatmapData(ht as Array<{ dayOfWeek: number; hour: number; avgER: number; avgReach: number; count: number }>);
      const cp = getData(results[5]); if (cp) setComparisonData(cp as Array<Record<string, unknown>>);

      // 失敗したリクエストをログ
      results.forEach((r, i) => {
        if (r.status === 'rejected') console.error(`分析データ取得エラー[${i}]:`, r.reason);
      });
    } catch (err) {
      console.error('分析データ取得エラー:', err);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, selectedAccountId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // 手動インサイト即時収集
  const handleCollect = async () => {
    const ok = confirm(`インサイトを即時収集します。\n対象: ${selectedAccountId ? '選択中のアカウント' : '全アカウント'}\n期間: 直近${collectDays}日間\n\n※ アカウント数が多い場合は数分かかることがあります。\nよろしいですか？`);
    if (!ok) return;

    setCollecting(true);
    try {
      const body: Record<string, unknown> = { collectDays, immediate: true };
      if (selectedAccountId) body.accountId = selectedAccountId;
      const res = await fetch(`${BASE_PATH}/api/analytics/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`即時収集が完了しました。${data.totalMedia || 0}件のメディアインサイトを更新しました。`);
        fetchData();
      } else {
        toast.error(data.message || data.error || '収集に失敗しました');
      }
    } catch {
      toast.error('インサイト収集に失敗しました');
    } finally {
      setCollecting(false);
    }
  };

  // KPIカードデータ
  const kpis: DashboardKPI[] = overview ? [
    {
      label: '総フォロワー',
      value: overview.totalFollowers.toLocaleString(),
      change: overview.totalFollowersChange,
      trend: overview.totalFollowersChange > 0 ? 'up' : overview.totalFollowersChange < 0 ? 'down' : 'flat',
      icon: 'Users',
    },
    {
      label: '平均エンゲージメント率',
      value: `${overview.avgEngagementRate}%`,
      change: overview.avgEngagementRateChange,
      trend: overview.avgEngagementRateChange > 0 ? 'up' : overview.avgEngagementRateChange < 0 ? 'down' : 'flat',
      icon: 'TrendingUp',
    },
    {
      label: '総リーチ',
      value: overview.totalReach.toLocaleString(),
      change: overview.totalReachChange,
      trend: overview.totalReachChange > 0 ? 'up' : overview.totalReachChange < 0 ? 'down' : 'flat',
      icon: 'Users',
    },
  ] : [];

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="分析ダッシュボード"
        subtitle="Instagram インサイトの包括的な分析"
      />

      {/* フィルターバー */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <AccountSelector
            accounts={accounts}
            selectedId={selectedAccountId}
            onChange={setSelectedAccountId}
          />
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onChange={(s, e) => { setStartDate(s); setEndDate(e); }}
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={collectDays}
            onChange={(e) => setCollectDays(Number(e.target.value))}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-300"
          >
            <option value={1}>1日間</option>
            <option value={3}>3日間</option>
            <option value={7}>7日間</option>
            <option value={14}>14日間</option>
            <option value={30}>30日間</option>
          </select>
          <button
            onClick={handleCollect}
            disabled={collecting}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-purple-600 to-blue-500 rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${collecting ? 'animate-spin' : ''}`} />
            {collecting ? '収集中...' : 'インサイト即時収集'}
          </button>
        </div>
      </div>
      <p className="text-[11px] text-slate-400 -mt-4 mb-4">
        収集基準: 直近{collectDays}日間の投稿を対象 | 自動収集: 毎日 03:00 JST | ボタン押下で即時収集を実行します
      </p>

      {/* タブ切り替え */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl transition-all ${
            activeTab === 'overview'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          分析概要
        </button>
        <button
          onClick={() => setActiveTab('comparison')}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl transition-all ${
            activeTab === 'comparison'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
          }`}
        >
          <Users className="w-4 h-4" />
          アカウント比較
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="flex items-center gap-3 text-slate-400">
            <RefreshCw className="w-5 h-5 animate-spin" />
            <span>データを読み込み中...</span>
          </div>
        </div>
      ) : activeTab === 'overview' ? (
        <div className="space-y-6">
          {/* KPIサマリー */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.map((kpi) => (
              <StatsCard key={kpi.label} kpi={kpi} />
            ))}
          </div>

          {/* フォロワー推移 */}
          <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-4 h-4 text-purple-500" />
              <h3 className="text-sm font-semibold text-slate-900">フォロワー推移</h3>
            </div>
            <FollowerChart data={followerData} accountKeys={followerKeys} />
          </Card>

          {/* エンゲージメント推移 */}
          <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <Eye className="w-4 h-4 text-blue-500" />
              <h3 className="text-sm font-semibold text-slate-900">リーチ・インプレッション推移</h3>
            </div>
            <EngagementChart data={engagementData} />
          </Card>

          {/* エンゲージメント内訳 */}
          <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-4 h-4 text-pink-500" />
              <h3 className="text-sm font-semibold text-slate-900">エンゲージメント内訳</h3>
            </div>
            <MetricsBreakdown data={mediaData as Array<{ postedAt: string; likes: number; comments: number; saves: number; shares: number }>} />
          </Card>

          {/* コンテンツタイプ別 + ヒートマップ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">コンテンツタイプ別分析</h3>
              <PostTypeChart data={mediaData as Array<{ mediaType: string; engagementRate: number }>} />
            </Card>
            <Card className="p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">投稿時間帯パフォーマンス</h3>
              <PostingHeatmap data={heatmapData} />
            </Card>
          </div>

          {/* トップ投稿ランキング */}
          <Card className="p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">トップ投稿ランキング</h3>
            <TopPostsRanking data={mediaData as Array<{
              igMediaId: string;
              username?: string;
              mediaType: string;
              caption: string;
              permalink: string;
              thumbnailUrl: string;
              postedAt: string;
              reach: number;
              likes: number;
              comments: number;
              saves: number;
              shares: number;
              engagementRate: number;
            }>} />
          </Card>
        </div>
      ) : (
        /* アカウント比較タブ */
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">アカウント比較</h3>
          <AccountComparison data={comparisonData as Array<{
            accountId: string;
            username: string;
            displayName: string;
            status: string;
            category: string;
            followersCount: number;
            reach: number;
            profileViews: number;
            avgEngagementRate: number;
            recentPostCount: number;
          }>} />
        </Card>
      )}
    </div>
  );
}
