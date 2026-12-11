/**
 * アカウント管理ページ
 * Supabase + Instagram Graph API 連携
 */
'use client';

import React, { useState, useEffect } from 'react';

import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Plus, Search, RefreshCw, Trash2, ExternalLink, Clock, ShieldAlert, X, Copy, Eye, EyeOff, MessageSquare } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

interface Account {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  followers_count: number;
  posts_count: number;
  engagement_rate: number;
  status: string;
  category: string;
  token_group_id: string | null;
  /** Metaトークンの有効期限日時 (ISO 8601)。未設定の場合は null */
  token_expires_at: string | null;
  created_at: string;
  failed_count?: number;
}

/**
 * トークン残り日数を計算するユーティリティ関数
 * コンポーネント関数の外部に定義することで react-hooks/purity のルール対象外とする。
 * @param expiresAt - ISO 8601 形式の期限日時（null の場合は null を返す）
 * @param nowMs - 現在時刻のミリ秒（テスト用に外部から注入可能、省略時は Date.now()）
 */
function calcTokenDaysLeft(expiresAt: string | null, nowMs?: number): number | null {
  if (!expiresAt) return null;
  const expiresMs = new Date(expiresAt).getTime();
  // 無効な日付文字列の場合は NaN になり「残NaN日」と表示されるため null を返す
  if (Number.isNaN(expiresMs)) return null;
  const now = nowMs !== undefined ? nowMs : Date.now();
  return Math.floor((expiresMs - now) / (1000 * 60 * 60 * 24));
}

/**
 * トークン期限バッジを返すユーティリティ
 * @param expiresAt - ISO 8601 形式の期限日時（null の場合は「期限不明」）
 */
function TokenExpiryBadge({ expiresAt }: { expiresAt: string | null }) {
  // null の場合: 期限不明（グレー）
  if (!expiresAt) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200"
        title="token_expires_at が未設定です。Metaでログインして再連携してください。"
      >
        期限不明
      </span>
    );
  }

  const diffDays = calcTokenDaysLeft(expiresAt);
  if (diffDays === null) return null;

  // 期限切れ（赤）
  if (diffDays < 0) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-300 animate-pulse"
        title="トークンの有効期限が切れています。Metaでログインして再連携してください。"
      >
        トークン期限切れ
      </span>
    );
  }

  // 7日以内（黄色）
  if (diffDays <= 7) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-300"
        title="トークンの有効期限が近づいています。Metaでログインして再連携してください。"
      >
        期限間近 残{diffDays}日
      </span>
    );
  }

  // 8日以上: 表示なし
  return null;
}

interface ScheduleRule {
  account_id: string;
  enabled: boolean;
  rule_type: 'fixed' | 'random';
  fixed_times?: (string | { id: string; time: string })[];
  daily_posts?: string;
  [key: string]: unknown;
}

export default function AccountsPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tokenGroups, setTokenGroups] = useState<{id: string, name: string}[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [newInstagramId, setNewInstagramId] = useState('');
  const [addStatus, setAddStatus] = useState<'idle' | 'adding' | 'success' | 'error'>('idle');
  const [addError, setAddError] = useState('');
  const [scheduleRules, setScheduleRules] = useState<Record<string, ScheduleRule>>({});
  
  // APIキー表示・管理用ステート
  const [revealedKeys, setRevealedKeys] = useState<Record<string, string>>({});
  const [loadingKeyId, setLoadingKeyId] = useState<string | null>(null);

  const handleRevealKey = async (accountId: string) => {
    if (revealedKeys[accountId]) {
      // 既に表示されている場合は隠す
      const newKeys = { ...revealedKeys };
      delete newKeys[accountId];
      setRevealedKeys(newKeys);
      return;
    }
    setLoadingKeyId(accountId);
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts/key?accountId=${accountId}`);
      const data = await res.json();
      if (data.success) {
        setRevealedKeys(prev => ({...prev, [accountId]: data.key || (data.hasKey ? '発行済み（再表示不可）' : '未発行')}));
      } else {
        toast.error(data.error || 'キーの取得に失敗しました');
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setLoadingKeyId(null);
    }
  };

  const handleRegenerateKey = async (accountId: string) => {
    const ok = await confirm({
      title: 'APIキーを再生成しますか？',
      message: '⚠ 警告: 古いキーを使った外部システムからの接続はすべて即座に遮断され、エラーとなります。ローカルWorker等の設定も書き換える必要があります。',
      variant: 'danger',
      confirmLabel: '再生成する',
    });
    if (!ok) return;
    setLoadingKeyId(accountId);
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts/key`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId })
      });
      const data = await res.json();
      if (data.success) {
        setRevealedKeys(prev => ({...prev, [accountId]: data.key}));
        toast.success('新しいAPIキーを生成しました。外部システムの設定を更新してください。');
      } else {
        toast.error(data.error || '再生成に失敗しました');
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setLoadingKeyId(null);
    }
  };

  // スケジュール設定モーダル用ステート
  const [scheduleModalAccount, setScheduleModalAccount] = useState<Account | null>(null);
  const [editingRule, setEditingRule] = useState<ScheduleRule | null>(null);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [masterTemplate, setMasterTemplate] = useState<ScheduleRule | null>(null);

  // 失敗エラーモーダル用ステート
  const [failedErrorsAccount, setFailedErrorsAccount] = useState<Account | null>(null);
  const [failedItems, setFailedItems] = useState<{id: string, caption: string, error_message?: string}[]>([]);
  const [failedLoading, setFailedLoading] = useState(false);
  // 失敗一覧の一括操作用に選択中の投稿 ID 集合
  const [selectedFailedIds, setSelectedFailedIds] = useState<Set<string>>(new Set());
  // 失敗一覧の一括操作の実行中フラグ
  const [bulkFailedProcessing, setBulkFailedProcessing] = useState(false);

  // 失敗詳細の取得とモーダル表示
  const handleShowFailed = async (account: Account) => {
    setFailedErrorsAccount(account);
    setFailedLoading(true);
    setSelectedFailedIds(new Set());
    try {
      const res = await fetch(`${BASE_PATH}/api/library/failed?accountId=${account.instagram_id}`);
      const data = await res.json();
      setFailedItems(data.data || []);
    } catch {
      setFailedItems([]);
    } finally {
      setFailedLoading(false);
    }
  };

  /** 失敗一覧の選択チェックボックスをトグルする */
  const toggleFailedSelect = (id: string) => {
    setSelectedFailedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /**
   * 選択した失敗投稿を一括削除する。
   * 既存の単一削除API（DELETE /api/library）をフロントから Promise.allSettled で
   * 複数回呼び出す方式（サーバーAPI本体は変更しない）。
   */
  const handleBulkDeleteFailed = async () => {
    if (!failedErrorsAccount) return;
    const ids = Array.from(selectedFailedIds);
    if (ids.length === 0) return;
    const ok = await confirm({
      title: '一括削除の確認',
      message: `選択した${ids.length}件の失敗投稿を削除します。この操作は取り消せません。`,
      variant: 'danger',
      confirmLabel: `${ids.length}件を削除する`,
    });
    if (!ok) return;
    const accountId = failedErrorsAccount.instagram_id;
    setBulkFailedProcessing(true);
    try {
      const results = await Promise.allSettled(
        ids.map(async (id) => {
          const res = await fetch(`${BASE_PATH}/api/library`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, accountId }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) throw new Error(data.error || '削除に失敗');
        }),
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      const ngCount = results.length - okCount;
      if (okCount > 0) toast.success(`${okCount}件を削除しました`);
      if (ngCount > 0) toast.error(`${ngCount}件の削除に失敗しました`);
      // 一覧を再取得して最新化
      await handleShowFailed(failedErrorsAccount);
      loadAccounts();
    } finally {
      setBulkFailedProcessing(false);
    }
  };

  // 失敗アイテムの一括リセット（'reset_draft' or 'reset_queued'）
  const handleResetFailed = async (action: 'reset_draft' | 'reset_queued') => {
    if (!failedErrorsAccount) return;
    setFailedLoading(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/library/failed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: failedErrorsAccount.instagram_id, action })
      });
      const data = await res.json();
      if (data.success) {
        setFailedErrorsAccount(null);
        loadAccounts();
      } else {
        toast.error(data.error || 'エラーが発生しました');
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setFailedLoading(false);
    }
  };

  // アカウント一覧を読み込み
  const loadAccounts = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts`);
      const data = await res.json();
      if (data.success) {
        setAccounts(data.data || []);
      }
    } catch {
      // エラー時は空配列のまま
    } finally {
      setLoading(false);
    }
  };

  // 共通マスター（ひな形）の読み込み
  const loadMasterTemplate = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/schedule?accountId=MASTER_TEMPLATE&placement=feed`);
      const data = await res.json();
      if (data.success && data.data) {
        setMasterTemplate(data.data);
      }
    } catch {
      // ignore
    }
  };

  // トークングループを読み込み
  const loadTokenGroups = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/settings`);
      const data = await res.json();
    } catch {
      // ignore
    }
  };

  // スケジュール一括読み込み
  const loadScheduleRules = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/schedule`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        const rulesMap: Record<string, ScheduleRule> = {};
        for (const rule of data.data) {
          // feed を代表として表示（同一account_idで複数placementが返るため上書き防止）
          if (rule.placement === 'feed') {
            rulesMap[rule.account_id] = rule;
          } else if (!rulesMap[rule.account_id]) {
            // feedが未設定のアカウントは他のplacementで補完
            rulesMap[rule.account_id] = rule;
          }
        }
        setScheduleRules(rulesMap);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAccounts();
    loadTokenGroups();
    loadScheduleRules();
    loadMasterTemplate();

    // URLパラメータのエラーをキャッチして通知
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('oauth_error');
      if (err) {
        let msg = err;
        if (err === 'system_not_configured') msg = 'システム設定で Meta App ID と Secret が設定されていません。先に設定画面で保存してください。';
        else if (err === 'missing_app_id' || err === 'app_credentials_not_found') msg = 'アプリの認証情報が見つかりません。設定画面を確認してください。';
        setTimeout(() => toast.error(`Facebook連携エラー: ${msg}`), 500);
      }
    }
  }, [toast]);

  /**
   * 手動入力によるアカウント追加処理
   */
  const handleAddAccount = async () => {
    const id = newInstagramId.trim();
    if (!id) {
      setAddError('IDを入力してください。');
      setAddStatus('error');
      return;
    }
    if (!/^\d{10,25}$/.test(id)) {
      setAddError('IDは10〜25桁の数字のみです。@ユーザー名やURLは使えません。');
      setAddStatus('error');
      return;
    }
    setAddStatus('adding');
    setAddError('');
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instagramId: newInstagramId.trim(), tokenGroupId: selectedGroup || undefined })
      });
      const data = await res.json();
      if (data.success) {
        setAddStatus('success');
        setNewInstagramId('');
        loadAccounts();
        setTimeout(() => {
          setIsModalOpen(false);
          setAddStatus('idle');
        }, 1500);
      } else {
        setAddError(data.error || '登録に失敗しました。');
        setAddStatus('error');
      }
    } catch {
      setAddError('通信エラーが発生しました。');
      setAddStatus('error');
    }
  };


  // スケジュール保存処理
  const handleSaveSchedule = async () => {
    if (!scheduleModalAccount || !editingRule) return;
    setScheduleSaving(true);
    try {
      // placement カラムで直接保存（仮想IDハック廃止）
      const payload = {
        accountId: scheduleModalAccount.instagram_id,
        placement: 'feed',
        enabled: editingRule.enabled,
        ruleType: editingRule.rule_type,
        fixedTimes: editingRule.fixed_times || [],
        dailyPosts: editingRule.daily_posts || '1日3回',
        activeHours: editingRule.active_hours || '24時間'
      };
      
      const res = await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setScheduleRules(prev => ({
          ...prev,
          [scheduleModalAccount.instagram_id]: editingRule,
        }));
        setScheduleModalAccount(null);
        toast.success('スケジュールを保存しました');
      } else {
        toast.error(data.error || 'スケジュールの保存に失敗しました');
      }
    } catch {
      toast.error('エラーが発生しました');
    } finally {
      setScheduleSaving(false);
    }
  };

  // アカウント削除
  const handleDelete = async (id: string, username: string | null) => {
    const ok = await confirm({ message: `@${username || id} を削除しますか？`, variant: 'danger', confirmLabel: '削除する' });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        loadAccounts();
      }
    } catch {
      // ignore
    }
  };

  // 検索フィルター
  const filtered = accounts.filter(a =>
    !searchQuery ||
    (a.username && a.username.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (a.display_name && a.display_name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="アカウント管理"
        subtitle={`${accounts.length}アカウントの接続状態を管理`}
      />

      {/* ツールバー */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="アカウントを検索..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-medium shadow-sm"
          />
        </div>
        <Button variant="secondary" size="md" onClick={() => { setLoading(true); loadAccounts(); }}>
          <RefreshCw className="w-4 h-4" />
          更新
        </Button>
        <Button variant="primary" size="md" onClick={() => setIsModalOpen(true)}>
          <Plus className="w-4 h-4" />
          アカウント追加
        </Button>
      </div>

      {/* アカウント一覧 */}
      {loading ? (
        <div className="text-center py-20 text-slate-500">読み込み中...</div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-slate-500 mb-4">連携済みのアカウントがありません</p>
          <Button variant="primary" onClick={() => setIsModalOpen(true)}>
            <Plus className="w-4 h-4" />
            最初のアカウントを追加
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((account) => (
            <Card key={account.id} className="p-5 border border-slate-200 bg-white" hover>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <a href={`https://www.instagram.com/${account.username || ''}/`} target="_blank" rel="noreferrer" className="flex items-center gap-3 hover:opacity-80 transition-opacity" title="Instagramプロフィールを開く">
                    <div className="relative w-12 h-12 rounded-full bg-gradient-to-br from-purple-100 to-pink-100 border border-purple-200 flex items-center justify-center text-lg font-bold text-purple-600 overflow-hidden shrink-0">
                      <span className="absolute inset-0 flex items-center justify-center z-0">
                        {(account.display_name || account.username || account.instagram_id || '?').charAt(0)}
                      </span>
                      {account.avatar_url && (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img 
                            src={account.avatar_url} 
                            alt="" 
                            className="relative z-10 w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        </>
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900 flex items-center gap-1">
                        {account.display_name || account.username || account.instagram_id}
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </p>
                      {account.username && <p className="text-xs text-slate-500">@{account.username}</p>}
                    </div>
                  </a>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={account.status === 'connected' ? 'success' : 'danger'}>
                    {account.status === 'connected' ? '接続中' : '未接続'}
                  </Badge>
                  {account.status !== 'connected' && (
                    <span className="text-[10px] text-red-500 font-bold bg-red-50 px-2 py-0.5 rounded border border-red-100 animate-pulse">
                      認証が必要です。右上の「＋アカウント追加」から再連携してください。
                    </span>
                  )}
                  {/* トークン期限バッジ */}
                  <TokenExpiryBadge expiresAt={account.token_expires_at} />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="text-center p-2 rounded-lg bg-slate-50">
                  <p className="text-sm font-bold text-slate-800">
                    {account.followers_count >= 1000 ? `${(account.followers_count / 1000).toFixed(1)}K` : account.followers_count}
                  </p>
                  <p className="text-[10px] text-slate-500">フォロワー</p>
                </div>
                <div className="text-center p-2 rounded-lg bg-slate-50">
                  <p className="text-sm font-bold text-slate-800">{account.posts_count}</p>
                  <p className="text-[10px] text-slate-500">投稿数</p>
                </div>
                <div className="text-center p-2 rounded-lg bg-slate-50">
                  <p className="text-sm font-bold text-slate-800">{account.engagement_rate}%</p>
                  <p className="text-[10px] text-slate-500">ER</p>
                </div>
              </div>

              {/* 外部連携APIキー領域 */}
              <div className="mt-2 mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                    <ShieldAlert className="w-3" />
                    Webhook API Key
                  </span>
                  <button 
                    onClick={() => handleRegenerateKey(account.instagram_id)}
                    disabled={loadingKeyId === account.instagram_id}
                    className="text-[10px] text-red-500 hover:bg-red-50 px-1.5 py-0.5 rounded transition-colors flex items-center gap-1 font-medium"
                    title="キーを強制的に新しくする"
                  >
                    <RefreshCw className="w-3 h-3" /> 再生成
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input 
                      type={revealedKeys[account.instagram_id] ? "text" : "password"} 
                      readOnly 
                      value={revealedKeys[account.instagram_id] || '************************************'}
                      className="w-full bg-white border border-slate-200 rounded px-2 py-1.5 text-xs font-mono text-slate-600 focus:outline-none"
                    />
                    {loadingKeyId === account.instagram_id && (
                      <div className="absolute right-2 top-1/2 -translate-y-1/2">
                        <RefreshCw className="w-3 h-3 animate-spin text-slate-400" />
                      </div>
                    )}
                  </div>
                  
                  <button 
                    onClick={() => handleRevealKey(account.instagram_id)}
                    className="p-1.5 bg-white text-slate-400 hover:text-slate-600 rounded border border-slate-200 transition-colors"
                    title={revealedKeys[account.instagram_id] ? "隠す" : "表示する"}
                  >
                    {revealedKeys[account.instagram_id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    onClick={() => {
                      if (!revealedKeys[account.instagram_id]) {
                        toast.info('先に目のアイコンをクリックしてキーを表示してください');
                        return;
                      }
                      navigator.clipboard.writeText(revealedKeys[account.instagram_id]);
                      toast.success('APIキーをコピーしました。外部ワーカーの X-API-KEY に設定してください。');
                    }}
                    className="p-1.5 bg-purple-50 text-purple-600 hover:bg-purple-100 rounded border border-purple-200 transition-colors"
                    title="キーをコピー"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[9px] text-slate-400 mt-1.5 leading-tight">
                   このキーはローカルスクリプト等からAPIを利用する際の認証キーです。（外部へ公開しないでください）
                </p>
              </div>

              {/* トークン期限切れ・間近の場合の注記 */}
              {(() => {
                if (!account.token_expires_at) return null;
                const diffDays = calcTokenDaysLeft(account.token_expires_at);
                if (diffDays === null || diffDays >= 8) return null;
                return (
                  <div className={`rounded-lg p-3 mb-3 flex items-start gap-2 ${diffDays < 0 ? 'bg-red-50 border border-red-200' : 'bg-amber-50 border border-amber-200'}`}>
                    <span className={`text-xs font-bold shrink-0 ${diffDays < 0 ? 'text-red-600' : 'text-amber-700'}`}>
                      {diffDays < 0 ? 'トークンが期限切れです。' : `トークンの有効期限まで残り${diffDays}日です。`}
                    </span>
                    <span className={`text-[10px] leading-tight ${diffDays < 0 ? 'text-red-500' : 'text-amber-600'}`}>
                      Metaでログインして再連携してください。
                    </span>
                  </div>
                );
              })()}

              {/* エラー警告表示 */}
              {(account.failed_count ?? 0) > 0 && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2 animate-pulse">
                    <ShieldAlert className="w-4 h-4 text-red-500" />
                    <span className="text-xs font-bold text-red-600">投稿失敗エラーあり</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-red-600 font-bold px-2 py-0.5 bg-red-100 rounded-full">{account.failed_count} 件</span>
                    <Button variant="secondary" size="sm" onClick={() => handleShowFailed(account)}>
                      確認・リセット
                    </Button>
                  </div>
                </div>
              )}

              {/* DM自動返信設定への導線 */}
              <Link
                href={`/accounts/${account.id}/dm`}
                className="w-full text-left group block bg-gradient-to-r from-emerald-50 border border-emerald-100 hover:border-emerald-300 hover:shadow-md rounded-xl p-3 mb-3 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-emerald-100 shadow-sm flex items-center justify-center text-emerald-500 group-hover:scale-110 transition-transform">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold text-emerald-500 mb-0.5">DM自動返信</span>
                      <span className="text-xs font-bold text-slate-700">キャラ・遅延・上限を設定</span>
                    </div>
                  </div>
                  <div className="bg-white group-hover:bg-emerald-600 text-slate-500 group-hover:text-white px-3 py-1.5 rounded-lg border border-slate-200 group-hover:border-emerald-600 transition-colors text-[10px] font-bold">
                    設定を開く
                  </div>
                </div>
              </Link>

              {/* スケジュール割り当て表示 & 設定への導線（モーダル起動） */}
              <button 
                onClick={() => {
                  setScheduleModalAccount(account);
                  setEditingRule(scheduleRules[account.instagram_id] || {
                    enabled: false,
                    rule_type: 'random',
                    fixed_times: [{ id: 'init', time: '12:00' }],
                    daily_posts: '1日3回'
                  });
                }}
                className="w-full text-left group block bg-gradient-to-r from-purple-50 border border-purple-100 hover:border-purple-300 hover:shadow-md rounded-xl p-3 mb-4 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-purple-100 shadow-sm flex items-center justify-center text-purple-500 group-hover:scale-110 transition-transform">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold text-purple-400 mb-0.5">自動配信（時間割り当て）</span>
                      <div className="flex items-center gap-1.5">
                        {scheduleRules[account.instagram_id] ? (
                          <>
                            <span className={`w-1.5 h-1.5 rounded-full ${scheduleRules[account.instagram_id].enabled ? 'bg-emerald-400' : 'bg-slate-300'}`} />
                            <span className="text-xs font-bold text-slate-700">
                              {scheduleRules[account.instagram_id].rule_type === 'fixed' 
                                ? `固定予約枠 (${(scheduleRules[account.instagram_id].fixed_times || []).length}回)` 
                                : `ランダム稼働中`}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs font-bold text-slate-500">未割り当て</span>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-white group-hover:bg-purple-600 text-slate-500 group-hover:text-white px-3 py-1.5 rounded-lg border border-slate-200 group-hover:border-purple-600 transition-colors text-[10px] font-bold">
                    {scheduleRules[account.instagram_id] ? '時間枠を変更' : 'スケジュールの割当'}
                  </div>
                </div>
              </button>

              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium text-slate-600 px-2 py-1 rounded-full bg-slate-100 border border-slate-200">{account.category}</span>
                <div className="flex gap-1">
                  {account.username && (
                    <a
                      href={`https://www.instagram.com/${account.username}/`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    onClick={() => handleDelete(account.id, account.username)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* アカウント追加モーダル */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <Card className="w-full max-w-xl p-8 shadow-2xl bg-white border border-slate-200 my-8">
            <h2 className="text-xl font-bold text-slate-900 mb-6">アカウントを連携する</h2>

            <div className="space-y-6">
              {tokenGroups.length > 0 && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">管理グループ (マスターキー) の選択</label>
                  <select
                    value={selectedGroup}
                    onChange={(e) => setSelectedGroup(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all text-sm text-slate-900 bg-white"
                  >
                    {tokenGroups.map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 mt-2">
                    ※システム設定画面で登録したグループから選択します。
                  </p>
                </div>
              )}

              {/* 方法1: Facebook OAuth 自動取得 */}
              <details className="bg-blue-50 border border-blue-200 rounded-xl overflow-hidden">
                <summary className="p-5 cursor-pointer hover:bg-blue-100 transition-colors">
                  <span className="font-bold text-blue-800 text-sm">方法 ① Facebookでログインして自動取得（HTTPS環境が必要）</span>
                </summary>
                <div className="p-6 pt-2 text-center">
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    Facebookログインを行うことで、Instagramビジネスアカウントを自動でシステムへ取り込みます。<br/>
                    <span className="text-xs text-amber-600 font-bold">⚠ サーバーがHTTPS（SSL）で公開されている場合のみ使用できます。</span>
                  </p>
                  <a
                    href={`${BASE_PATH}/api/auth/meta/login`}
                    className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-xl transition-all shadow-md text-sm"
                  >
                    Facebookでログイン (自動取得)
                  </a>
                </div>
              </details>

              {/* 区切り線 */}
              <div className="flex items-center gap-3 my-2">
                <div className="flex-1 border-t border-slate-200" />
                <span className="text-xs font-bold text-slate-400">または</span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              {/* 方法2: 手動入力 */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 shadow-inner">
                <h3 className="font-bold text-slate-800 text-base mb-4">方法 ② Instagram IDを手動で入力する</h3>

                {/* Meta Business Suite 経由の追加方法 (方法3) */}
                <div className="mb-6 p-4 bg-purple-50 border border-purple-200 rounded-xl">
                  <h4 className="text-sm font-bold text-purple-900 mb-2 flex items-center gap-2">
                    <ExternalLink className="w-4 h-4" />
                    方法 ③ Meta Business Suite から取得する (推奨)
                  </h4>
                  <p className="text-xs text-purple-700 leading-relaxed mb-3">
                    Meta Business Suite の設定画面から、対象のInstagramアカウントのIDを直接確認・取得できます。
                  </p>
                  <a 
                    href="https://business.facebook.com/latest/settings/instagram_account/" 
                    target="_blank" 
                    rel="noreferrer" 
                    className="inline-flex items-center gap-2 bg-purple-100 hover:bg-purple-200 text-purple-700 font-bold py-2 px-4 rounded-lg transition-all text-xs border border-purple-300"
                  >
                    Meta Business Suite の設定を開く
                  </a>
                  <p className="text-[10px] text-purple-500 mt-2 italic">
                    ※リンク先の「Instagramアカウント設定」画面で表示される「InstagramアカウントID」をコピーして、下の入力欄に貼り付けてください。
                  </p>
                </div>

                {/* 取得手順ガイド */}
                <details className="mb-5 bg-white rounded-lg border border-slate-200 text-sm [&_summary]:cursor-pointer">
                  <summary className="p-4 font-bold text-slate-700 hover:bg-slate-50 transition-colors rounded-lg">
                    📖 InstagramビジネスアカウントIDの取得手順
                  </summary>
                  <div className="px-4 pb-4 space-y-4 text-slate-600 text-xs leading-relaxed">

                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                      <p className="font-bold text-amber-800 mb-1">⚠ よくある間違い</p>
                      <ul className="list-disc list-inside text-amber-700 space-y-1">
                        <li>普段Instagramで使う <strong>ユーザー名（@から始まる名前）は使えません</strong></li>
                        <li><strong>FacebookページのID（1000...等）も使えません</strong></li>
                        <li>必要なのは <strong>17桁程度の数字</strong>（例: 17841400xxxxxxx）です</li>
                      </ul>
                    </div>

                    <div className="space-y-4">
                      <div className="flex gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs">1</span>
                        <div className="flex-1">
                          <p className="font-bold text-slate-800 mb-2">下のボタンからMeta開発者ツールを開く</p>
                          <p className="mb-3">PCのブラウザで開いてください。Facebookにログインした状態で開くと、すぐに操作画面が表示されます。</p>
                          <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 px-5 rounded-lg transition-all shadow text-xs">
                            🔗 Graph API Explorer を開く（別タブで開きます）
                          </a>
                        </div>
                      </div>

                      <div className="flex gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs">2</span>
                        <div>
                          <p className="font-bold text-slate-800 mb-1">アプリと権限を設定する</p>
                          <p>画面の右側エリアから、対象の <strong>「Meta アプリ」</strong>（例: BatchJob）を選択します。</p>
                          <p className="mt-1">その下にある <strong>「Permissions（許可）」</strong> の入力欄に、以下の3つを <strong>1つずつ</strong> 入力して追加してください：</p>
                          <div className="bg-slate-100 rounded p-2 mt-1 font-mono text-[11px] space-y-0.5">
                            <p>instagram_basic</p>
                            <p>pages_show_list</p>
                            <p>business_management</p>
                          </div>
                          <p className="mt-2">3つとも追加したら、青い <strong>「Generate Access Token」</strong> ボタンを押してください。</p>
                          <p className="mt-1">ログイン画面が出たら、<strong>Facebookの個人アカウント</strong>でログインしてください（Instagramプロアカウントに紐付いているFacebookページを管理しているアカウント）。表示されるページへのアクセスをすべて許可してください。</p>
                        </div>
                      </div>

                      <div className="flex gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs">3</span>
                        <div className="flex-1">
                          <p className="font-bold text-slate-800 mb-1">IDを取得するコマンドを実行する</p>
                          <p className="mb-2">画面の上の方に、ブラウザのアドレスバーのような <strong>横長の入力欄</strong> があります。<br/>最初は <code className="bg-slate-200 px-1 rounded text-[10px]">me?fields=id,name</code> のような文字が入っています。</p>
                          <p className="mb-2"><strong>その中身を全部消して</strong>、代わりに下の黒い枠内の文字をコピーして貼り付けてください：</p>
                          <div className="bg-slate-800 text-emerald-300 rounded-lg p-3 font-mono text-[11px] select-all cursor-pointer border-2 border-emerald-500/30">
                            me/accounts?fields=instagram_business_account,name
                          </div>
                          <p className="mt-2">貼り付けたら、入力欄の右端にある青い <strong>「送信」</strong>（または「Submit」）ボタンを押してください。</p>
                        </div>
                      </div>

                      <div className="flex gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs">4</span>
                        <div>
                          <p className="font-bold text-slate-800 mb-1">結果からIDをコピーする</p>
                          <p>レスポンス(結果)のJSON内に <code className="bg-slate-200 px-1 rounded">&quot;instagram_business_account&quot;</code> というキーがあり、その中の <strong><code className="bg-emerald-100 px-1 rounded">&quot;id&quot;: &quot;1784...&quot;</code></strong>（17桁程度の数字）が目的のIDです。</p>
                          <p className="mt-1 font-bold text-emerald-700">✅ この数字をコピーして、下の入力欄に貼り付けてください。</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </details>

                {/* ID入力フォーム */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">InstagramビジネスアカウントID</label>
                    <input
                      type="text"
                      value={newInstagramId}
                      onChange={(e) => { setNewInstagramId(e.target.value); setAddStatus('idle'); setAddError(''); }}
                      placeholder="例: 17841400xxxxxxx（17桁程度の数字）"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
                    />
                  </div>

                  {addStatus === 'error' && addError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs font-bold">
                      ❌ {addError}
                    </div>
                  )}
                  {addStatus === 'success' && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-600 text-xs font-bold">
                      ✅ アカウントを正常に連携しました！
                    </div>
                  )}

                  <Button
                    variant="primary"
                    size="md"
                    onClick={handleAddAccount}
                    disabled={addStatus === 'adding' || !newInstagramId.trim()}
                    className="w-full"
                  >
                    {addStatus === 'adding' ? '連携中...' : 'このIDでアカウントを連携する'}
                  </Button>
                </div>
              </div>

            <div className="flex items-center justify-center mt-6 pt-6 border-t border-slate-100">
              <Button variant="secondary" size="md" onClick={() => { setIsModalOpen(false); setAddStatus('idle'); setAddError(''); setNewInstagramId(''); }}>キャンセルして閉じる</Button>
            </div>
          </div>
          </Card>
        </div>
      )}
      {/* 個別スケジュール割当モーダル */}
      {scheduleModalAccount && editingRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Clock className="w-5 h-5 text-purple-500" />
                自動配信スケジュールの割当
              </h3>
            </div>
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
              <div>
                <p className="text-xs text-slate-500 font-bold mb-2">対象アカウント</p>
                <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <span className="text-sm font-bold text-slate-800">@{scheduleModalAccount.username || scheduleModalAccount.instagram_id}</span>
                </div>
              </div>

              {/* 稼働スイッチ */}
              <div className="flex items-center justify-between p-4 bg-purple-50 rounded-xl border border-purple-100">
                <div>
                  <h4 className="text-sm font-bold text-purple-900 mb-1">自動配信機能</h4>
                  <p className="text-[10px] text-purple-600">このアカウントで自動投稿を実行するかどうか</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={editingRule.enabled} onChange={(e) => setEditingRule({...editingRule, enabled: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* ルール種別（マスター呼び出し） */}
              <div className={!editingRule.enabled ? 'opacity-50 pointer-events-none' : ''}>
                <label className="block text-xs font-bold text-slate-600 mb-3">マスターパターンの呼び出し（適用）</label>
                <div className="grid grid-cols-1 gap-3">
                  {masterTemplate && (
                    <button 
                      onClick={() => setEditingRule({...editingRule, ...masterTemplate})}
                      className={`text-left p-4 rounded-xl border-4 text-sm font-bold flex items-center justify-between transition-all ${editingRule.rule_type === masterTemplate.rule_type && (editingRule.rule_type === 'random' ? editingRule.daily_posts === masterTemplate.daily_posts : JSON.stringify(editingRule.fixed_times) === JSON.stringify(masterTemplate.fixed_times)) ? 'border-amber-400 bg-amber-50 text-amber-700' : 'border-amber-200 hover:border-amber-300 text-slate-700'}`}
                    >
                      システム共通マスター（カスタマイズ済み）
                      {editingRule.rule_type === masterTemplate.rule_type && (editingRule.rule_type === 'random' ? editingRule.daily_posts === masterTemplate.daily_posts : JSON.stringify(editingRule.fixed_times) === JSON.stringify(masterTemplate.fixed_times)) && <Badge variant="warning">適用中</Badge>}
                    </button>
                  )}
                  {[
                    { id: 'master_random_3', name: 'プリセット : 1日3回ランダム配信', rule: { rule_type: 'random' as const, daily_posts: '1日3回', fixed_times: [] as string[] } },
                    { id: 'master_random_24', name: 'プリセット : 1日24回ランダム配信', rule: { rule_type: 'random' as const, daily_posts: '1日に24回 (1時間おき)', fixed_times: [] as string[] } },
                    { id: 'master_fixed_mn', name: 'プリセット : 朝・夜 固定配信 (08:00, 20:00)', rule: { rule_type: 'fixed' as const, daily_posts: '', fixed_times: ['08:00', '20:00'] } }
                  ].map(master => {
                    const isSelected = 
                      editingRule.rule_type === master.rule.rule_type && 
                      (editingRule.rule_type === 'random' 
                        ? editingRule.daily_posts === master.rule.daily_posts 
                        : editingRule.fixed_times?.length === master.rule.fixed_times?.length);
                    
                    return (
                      <button 
                        key={master.id}
                        onClick={() => setEditingRule({...editingRule, ...master.rule})}
                        className={`text-left p-4 rounded-xl border-2 text-sm font-bold flex items-center justify-between transition-all ${isSelected ? 'border-purple-500 bg-purple-50 text-purple-700' : 'border-slate-100 hover:border-purple-200 text-slate-700'}`}
                      >
                        {master.name}
                        {isSelected && <Badge variant="info">選択中</Badge>}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 mt-3 bg-slate-100 p-2 rounded">
                  ※独自の「システム共通マスター」は、左メニューの「スケジュール設定」から自由に作成・保存しておき、対象アカウントをワンクリックで一斉追従させることができます。
                </p>
              </div>
            </div>
            
            <div className="p-4 border-t border-slate-100 flex justify-end gap-3 bg-slate-50">
              <Button variant="secondary" onClick={() => setScheduleModalAccount(null)}>キャンセル</Button>
              <Button variant="primary" onClick={handleSaveSchedule} disabled={scheduleSaving}>
                {scheduleSaving ? '保存中...' : 'このマスターを適用して保存'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 投稿失敗エラー確認・リセットモーダル */}
      {failedErrorsAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="failed-errors-title"
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-red-50 rounded-t-2xl">
              <h3 id="failed-errors-title" className="text-lg font-bold text-red-800 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5" />
                投稿失敗エラーの詳細・リセット
              </h3>
              <button onClick={() => setFailedErrorsAccount(null)} className="text-red-400 hover:text-red-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1 bg-slate-50/50">
              <p className="text-sm font-bold text-slate-700 mb-4">対象アカウント: @{failedErrorsAccount.username || failedErrorsAccount.instagram_id}</p>
              
              {failedLoading ? (
                <div className="py-10 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" /> 詳細を取得中...
                </div>
              ) : failedItems.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-sm">失敗した投稿が見つかりませんでした。</div>
              ) : (
                <div className="space-y-4">
                  {/* 一括操作ツールバー（全選択・選択削除） */}
                  <div className="flex flex-wrap items-center gap-3 pb-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={selectedFailedIds.size > 0 && selectedFailedIds.size === failedItems.length}
                        aria-label="失敗投稿をすべて選択"
                        onChange={(e) => {
                          setSelectedFailedIds(e.target.checked ? new Set(failedItems.map((i) => i.id)) : new Set());
                        }}
                        className="w-4 h-4 accent-red-600"
                      />
                      すべて選択
                    </label>
                    <span className="text-xs text-slate-500">
                      {selectedFailedIds.size > 0 ? `${selectedFailedIds.size}件を選択中` : `全${failedItems.length}件`}
                    </span>
                    <button
                      onClick={handleBulkDeleteFailed}
                      disabled={selectedFailedIds.size === 0 || bulkFailedProcessing}
                      className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-red-600 border border-red-200 hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {bulkFailedProcessing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      選択を一括削除
                    </button>
                  </div>
                  {failedItems.map(item => (
                    <div key={item.id} className="bg-white p-4 rounded-xl border border-red-100 shadow-sm flex gap-3">
                      <input
                        type="checkbox"
                        checked={selectedFailedIds.has(item.id)}
                        onChange={() => toggleFailedSelect(item.id)}
                        aria-label={`「${item.caption || 'キャプションなし'}」を選択`}
                        className="w-4 h-4 accent-red-600 mt-0.5 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-slate-500 mb-1 line-clamp-1">{item.caption || '(キャプションなし)'}</p>
                        <div className="bg-red-50 border border-red-100 text-red-600 text-xs font-mono p-3 rounded-lg flex gap-2 break-all">
                          <span className="font-bold shrink-0">Error:</span>
                          <span>{item.error_message || 'エラー原因の詳細情報がありません。'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            <div className="p-4 border-t border-slate-100 flex flex-wrap justify-between gap-3 bg-white rounded-b-2xl">
              <p className="text-[10px] text-slate-500 max-w-xs shrink-0 self-center hidden md:block">
                ※リセットすると一覧のエラー表示が消え、再度スケジュール対象とするか編集可能になります。
              </p>
              <div className="flex gap-2 w-full md:w-auto justify-end">
                <Button variant="secondary" onClick={() => handleResetFailed('reset_draft')} disabled={failedLoading}>
                  すべて下書きに戻す
                </Button>
                <Button variant="primary" onClick={() => handleResetFailed('reset_queued')} disabled={failedLoading}>
                  一括で再試行 (キューに戻す)
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
