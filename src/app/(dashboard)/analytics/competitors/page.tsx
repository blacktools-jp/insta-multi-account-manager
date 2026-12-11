/**
 * 競合ベンチマーク画面
 * 自社アカウント+登録済み競合アカウントを横並びで比較する。
 *
 * タブ構成:
 *   1. フォロワー推移 (FollowerChart 共有)
 *   2. 投稿頻度     (PostingCadenceChart)
 *   3. ER 比較      (テーブル)
 *   4. ハッシュタグ (HashtagOverlapTable)
 *
 * データは /api/competitors/compare から 1 リクエストで取得。
 */
'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { AccountSelector } from '@/components/analytics/AccountSelector';
import { DateRangePicker } from '@/components/analytics/DateRangePicker';
import { FollowerChart } from '@/components/analytics/FollowerChart';
import { PostingCadenceChart } from '@/components/analytics/PostingCadenceChart';
import { HashtagOverlapTable } from '@/components/analytics/HashtagOverlapTable';
import { Download, Plus, Target, Trash2, Users, BarChart3, Hash, RefreshCw } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Competitor {
  id: string;
  account_id: string;
  competitor_username: string;
  nickname: string | null;
  cached_data: { followers_count?: number; media_count?: number } | null;
  last_fetched_at: string | null;
}

interface CompareResponse {
  period: { start: string; end: string; periodDays: number };
  followerSeries: Array<Record<string, unknown>>;
  cadenceBars: Array<{ username: string; postsPerWeek: number; postCount: number; periodDays: number }>;
  engagementRows: Array<{ username: string; followers: number; avgER: number; avgLikes: number; postCount: number }>;
  hashtagOverlap: Array<{ username: string; top: Array<{ hashtag: string; count: number }> }>;
}

type Tab = 'followers' | 'cadence' | 'engagement' | 'hashtags';

export default function CompetitorsBenchmarkPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const defaultEnd = new Date();
  const defaultStart = new Date();
  defaultStart.setDate(defaultStart.getDate() - 30);

  const [startDate, setStartDate] = useState(formatDate(defaultStart));
  const [endDate, setEndDate] = useState(formatDate(defaultEnd));
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Array<{ instagram_id: string; username: string; display_name: string }>>([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [selectedCompIds, setSelectedCompIds] = useState<Set<string>>(new Set());
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('followers');

  // 登録フォーム
  const [showAddForm, setShowAddForm] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newNickname, setNewNickname] = useState('');
  const [registering, setRegistering] = useState(false);

  // アカウント一覧
  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) {
          setAccounts(d.data);
          if (d.data.length > 0 && !selectedAccountId) setSelectedAccountId(d.data[0].instagram_id);
        }
      })
      .catch(() => { /* silent */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 競合一覧
  const loadCompetitors = useCallback(async () => {
    if (!selectedAccountId) { setCompetitors([]); return; }
    try {
      const res = await fetch(`${BASE_PATH}/api/competitors?accountId=${selectedAccountId}`);
      const d = await res.json();
      if (d.success && Array.isArray(d.data)) {
        setCompetitors(d.data);
        setSelectedCompIds(new Set(d.data.map((c: Competitor) => c.id)));
      }
    } catch {
      /* silent */
    }
  }, [selectedAccountId]);

  useEffect(() => { loadCompetitors(); }, [loadCompetitors]);

  // 比較データ取得
  const fetchCompare = useCallback(async () => {
    if (!selectedAccountId) return;
    setLoading(true);
    try {
      const ids = Array.from(selectedCompIds).join(',');
      const q = new URLSearchParams({ accountId: selectedAccountId, startDate, endDate });
      if (ids) q.set('ids', ids);
      const res = await fetch(`${BASE_PATH}/api/competitors/compare?${q}`);
      const d = await res.json();
      if (d.success) setCompareData(d.data as CompareResponse);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId, selectedCompIds, startDate, endDate]);

  useEffect(() => { fetchCompare(); }, [fetchCompare]);

  const followerKeys = useMemo(() => {
    const rows = compareData?.followerSeries || [];
    if (rows.length === 0) return [];
    const keys = new Set<string>();
    for (const r of rows) Object.keys(r).forEach(k => { if (k !== 'date') keys.add(k); });
    return Array.from(keys);
  }, [compareData]);

  const ownUsername = useMemo(() => {
    const acc = accounts.find(a => a.instagram_id === selectedAccountId);
    return acc?.username || '';
  }, [accounts, selectedAccountId]);

  const handleAdd = async () => {
    if (!selectedAccountId || !newUsername.trim()) {
      toast.error('競合のユーザー名を入力してください');
      return;
    }
    setRegistering(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/competitors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: selectedAccountId,
          competitor_username: newUsername.trim().replace(/^@/, ''),
          nickname: newNickname.trim() || null,
        }),
      });
      const d = await res.json();
      if (!d.success) {
        toast.error(`登録失敗: ${d.error || '不明なエラー'}`);
      } else {
        setNewUsername('');
        setNewNickname('');
        setShowAddForm(false);
        await loadCompetitors();
        toast.success('競合アカウントを登録しました');
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ message: 'この競合アカウントを削除しますか？', variant: 'danger', confirmLabel: '削除する' });
    if (!ok) return;
    const res = await fetch(`${BASE_PATH}/api/competitors?id=${id}`, { method: 'DELETE' });
    const d = await res.json();
    if (d.success) { await loadCompetitors(); toast.success('削除しました'); }
    else toast.error(`削除失敗: ${d.error || '不明なエラー'}`);
  };

  const handleExportCsv = () => {
    if (!selectedAccountId) return;
    const ids = Array.from(selectedCompIds).join(',');
    const q = new URLSearchParams({ accountId: selectedAccountId, startDate, endDate, format: 'csv' });
    if (ids) q.set('ids', ids);
    window.location.href = `${BASE_PATH}/api/competitors/compare?${q}`;
  };

  const toggleCompetitor = (id: string) => {
    const next = new Set(selectedCompIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelectedCompIds(next);
  };

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="競合ベンチマーク"
        subtitle="自社アカウントと競合アカウントを 4 つの軸で比較"
      />

      {/* フィルターバー */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <AccountSelector accounts={accounts} selectedId={selectedAccountId} onChange={setSelectedAccountId} />
          <DateRangePicker startDate={startDate} endDate={endDate} onChange={(s, e) => { setStartDate(s); setEndDate(e); }} />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddForm(v => !v)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-xl hover:bg-purple-100 transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            競合追加
          </button>
          <button
            onClick={handleExportCsv}
            disabled={!selectedAccountId}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-purple-600 to-blue-500 rounded-xl hover:shadow-lg hover:shadow-purple-500/25 transition-all disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            CSVエクスポート
          </button>
        </div>
      </div>

      {/* 競合追加フォーム */}
      {showAddForm && (
        <Card className="p-4 mb-6 bg-purple-50/50 border-purple-200">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">ユーザー名 (必須)</label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="competitor_account"
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-purple-400 w-56"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">ニックネーム (任意)</label>
              <input
                type="text"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder="A社"
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-purple-400 w-40"
              />
            </div>
            <button
              onClick={handleAdd}
              disabled={registering}
              className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-purple-600 rounded-xl hover:bg-purple-700 transition-all disabled:opacity-50"
            >
              {registering ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              登録
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            ※ 登録後、cron (03:30 JST) で日次スナップショットが収集されます。初回データ取得は最大数時間かかる場合があります。
          </p>
        </Card>
      )}

      {/* 競合リスト (選択/削除) */}
      <Card className="p-4 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Target className="w-4 h-4 text-purple-500" />
          <h3 className="text-sm font-semibold text-slate-900">登録済み競合 ({competitors.length})</h3>
        </div>
        {competitors.length === 0 ? (
          <p className="text-xs text-slate-400">競合アカウントは未登録です。右上「競合追加」から登録してください。</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {competitors.map(c => {
              const active = selectedCompIds.has(c.id);
              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all ${
                    active ? 'bg-purple-50 border-purple-300' : 'bg-white border-slate-200'
                  }`}
                >
                  <button
                    onClick={() => toggleCompetitor(c.id)}
                    className="flex items-center gap-1.5"
                  >
                    <input type="checkbox" checked={active} onChange={() => {}} className="accent-purple-600" />
                    <span className="text-xs font-medium text-slate-700">
                      @{c.competitor_username}
                      {c.nickname && <span className="text-slate-400 ml-1">({c.nickname})</span>}
                    </span>
                  </button>
                  <button
                    onClick={() => handleDelete(c.id)}
                    className="p-0.5 text-slate-400 hover:text-red-500 transition-colors"
                    aria-label="削除"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* タブ切り替え */}
      <div className="flex flex-wrap gap-2 mb-6">
        {([
          { id: 'followers', label: 'フォロワー推移', icon: Users },
          { id: 'cadence', label: '投稿頻度', icon: BarChart3 },
          { id: 'engagement', label: 'ER 比較', icon: Target },
          { id: 'hashtags', label: 'ハッシュタグ', icon: Hash },
        ] as const).map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl transition-all ${
                activeTab === t.id
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin mr-2" />
          データを読み込み中...
        </div>
      ) : !compareData ? (
        <Card className="p-6">
          <p className="text-xs text-slate-400">アカウントを選択してください。</p>
        </Card>
      ) : activeTab === 'followers' ? (
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">フォロワー推移 (自社 vs 競合)</h3>
          <FollowerChart data={compareData.followerSeries} accountKeys={followerKeys} />
          <p className="text-[11px] text-slate-400 mt-3">
            自社はDBの日次集計、競合は日次スナップショットを forward-fill して描画しています。
          </p>
        </Card>
      ) : activeTab === 'cadence' ? (
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">投稿頻度（本/週）</h3>
          <PostingCadenceChart data={compareData.cadenceBars} ownUsername={ownUsername} />
        </Card>
      ) : activeTab === 'engagement' ? (
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">エンゲージメント率比較</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-2 px-3 text-xs font-medium text-slate-500">アカウント</th>
                  <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">フォロワー</th>
                  <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">平均ER</th>
                  <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">平均いいね</th>
                  <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">投稿数</th>
                </tr>
              </thead>
              <tbody>
                {compareData.engagementRows.map(r => (
                  <tr key={r.username} className={`border-b border-slate-100 ${r.username === ownUsername ? 'bg-purple-50/30' : ''}`}>
                    <td className="py-2 px-3 text-xs font-medium text-slate-800">
                      @{r.username}
                      {r.username === ownUsername && (
                        <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">自社</span>
                      )}
                    </td>
                    <td className="text-right py-2 px-3 text-xs text-slate-600">{r.followers.toLocaleString()}</td>
                    <td className="text-right py-2 px-3 text-xs font-medium text-purple-600">{r.avgER}%</td>
                    <td className="text-right py-2 px-3 text-xs text-slate-600">{r.avgLikes.toLocaleString()}</td>
                    <td className="text-right py-2 px-3 text-xs text-slate-600">{r.postCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11px] text-slate-400 mt-3">
              ※ 競合 ER は Business Discovery API で reach を取得できないため、(likes + comments) / followers × 100 で近似しています。
            </p>
          </div>
        </Card>
      ) : (
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">ハッシュタグ重ね合わせ</h3>
          <HashtagOverlapTable data={compareData.hashtagOverlap} ownUsername={ownUsername} />
          <p className="text-[11px] text-slate-400 mt-3">
            自社で使っているタグと共通のものは競合カラムでエメラルド色にハイライトされます。
          </p>
        </Card>
      )}
    </div>
  );
}
