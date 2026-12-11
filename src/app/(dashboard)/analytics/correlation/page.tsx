/**
 * 相関分析ビュー
 * 4ブロックで Instagram 運用の相関関係を可視化する。
 *
 * 1. 投稿タイプ × 投稿翌7日のフォロワー純増 (PostTypeScatter)
 * 2. 投稿本数/週 × 平均ER + 回帰直線      (WeeklyCadenceCorrelation)
 * 3. 投稿時間帯 × リーチ/ER (切替)         (CorrelationHeatmap)
 * 4. ハッシュタグ × バズ率ランキング        (HashtagBuzzRanking)
 */
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { AccountSelector } from '@/components/analytics/AccountSelector';
import { DateRangePicker } from '@/components/analytics/DateRangePicker';
import { PostTypeScatter } from '@/components/analytics/PostTypeScatter';
import { WeeklyCadenceCorrelation } from '@/components/analytics/WeeklyCadenceCorrelation';
import { CorrelationHeatmap } from '@/components/analytics/CorrelationHeatmap';
import { HashtagBuzzRanking } from '@/components/analytics/HashtagBuzzRanking';
import { Download, GitCompare, RefreshCw } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface CorrelationResponse {
  period: { start: string; end: string };
  postTypeScatter: Array<{
    mediaType: string;
    igMediaId: string;
    postedAt: string;
    followerDelta: number;
    reach: number;
    engagementRate: number;
  }>;
  weeklyCadence: {
    points: Array<{ weekStart: string; postCount: number; avgER: number }>;
    r: number;
    slope: number;
    intercept: number;
    r2: number;
  };
  heatmap: Array<{ dayOfWeek: number; hour: number; avgER: number; avgReach: number; count: number }>;
  hashtagBuzz: Array<{ hashtag: string; postCount: number; buzzCount: number; buzzRate: number; avgER: number }>;
}

export default function CorrelationPage() {
  const defaultEnd = new Date();
  const defaultStart = new Date();
  defaultStart.setDate(defaultStart.getDate() - 30);

  const [startDate, setStartDate] = useState(formatDate(defaultStart));
  const [endDate, setEndDate] = useState(formatDate(defaultEnd));
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Array<{ instagram_id: string; username: string; display_name: string }>>([]);
  const [data, setData] = useState<CorrelationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [heatmapMetric, setHeatmapMetric] = useState<'avgER' | 'avgReach'>('avgReach');

  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(d => { if (d.success && d.data) setAccounts(d.data); })
      .catch(() => { /* silent */ });
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ startDate, endDate });
      if (selectedAccountId) q.set('accountId', selectedAccountId);
      const res = await fetch(`${BASE_PATH}/api/analytics/correlation?${q}`);
      const d = await res.json();
      if (d.success) setData(d.data as CorrelationResponse);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId, startDate, endDate]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleExportCsv = () => {
    const q = new URLSearchParams({ startDate, endDate, format: 'csv' });
    if (selectedAccountId) q.set('accountId', selectedAccountId);
    window.location.href = `${BASE_PATH}/api/analytics/correlation?${q}`;
  };

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="相関分析"
        subtitle="投稿タイプ・投稿頻度・時間帯・ハッシュタグがパフォーマンスに与える相関を可視化"
      />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <AccountSelector accounts={accounts} selectedId={selectedAccountId} onChange={setSelectedAccountId} />
          <DateRangePicker startDate={startDate} endDate={endDate} onChange={(s, e) => { setStartDate(s); setEndDate(e); }} />
        </div>
        <button
          onClick={handleExportCsv}
          className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-purple-600 to-blue-500 rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition-all"
        >
          <Download className="w-3.5 h-3.5" />
          CSVエクスポート
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin mr-2" />
          データを読み込み中...
        </div>
      ) : !data ? (
        <Card className="p-6">
          <p className="text-xs text-slate-400">データを取得できませんでした。</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* (1) 投稿タイプ × フォロワー増減 */}
          <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <GitCompare className="w-4 h-4 text-purple-500" />
              <h3 className="text-sm font-semibold text-slate-900">投稿タイプ × 投稿翌7日のフォロワー純増</h3>
            </div>
            <PostTypeScatter data={data.postTypeScatter} />
            <p className="text-[11px] text-slate-400 mt-3">
              各投稿の直前フォロワー数と7日後の差分をプロット。投稿タイプ別にどのフォーマットがフォロワー増に寄与しているか確認できます。
            </p>
          </Card>

          {/* (2) 投稿本数/週 × 平均ER */}
          <Card className="p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">投稿本数/週 × 平均エンゲージメント率（回帰分析）</h3>
            <WeeklyCadenceCorrelation
              points={data.weeklyCadence.points}
              r={data.weeklyCadence.r}
              slope={data.weeklyCadence.slope}
              intercept={data.weeklyCadence.intercept}
              r2={data.weeklyCadence.r2}
            />
            <p className="text-[11px] text-slate-400 mt-3">
              週次で「投稿本数」と「平均ER」の散布図 + Pearson 相関係数・線形回帰直線を表示します。
            </p>
          </Card>

          {/* (3) 投稿時間帯 × リーチ/ER */}
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-900">投稿時間帯 ヒートマップ</h3>
              <div className="flex gap-1">
                <button
                  onClick={() => setHeatmapMetric('avgReach')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    heatmapMetric === 'avgReach' ? 'bg-purple-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  リーチ
                </button>
                <button
                  onClick={() => setHeatmapMetric('avgER')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    heatmapMetric === 'avgER' ? 'bg-purple-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  ER
                </button>
              </div>
            </div>
            <CorrelationHeatmap data={data.heatmap} metric={heatmapMetric} />
          </Card>

          {/* (4) ハッシュタグ バズ率ランキング */}
          <Card className="p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">ハッシュタグ バズ率ランキング（TOP30）</h3>
            <HashtagBuzzRanking data={data.hashtagBuzz} />
            <p className="text-[11px] text-slate-400 mt-3">
              「バズ率 = バズ判定された投稿数 / 使用数」。バズ判定は ER が全体平均の2倍を超える投稿を対象としています。
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
