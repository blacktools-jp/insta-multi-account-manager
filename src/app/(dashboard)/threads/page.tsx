/**
 * Threads 投稿 UI（単体運用向け）
 * - アカウント選択
 * - Threads 資格情報の登録 / 状態確認
 * - TEXT / IMAGE 即時投稿（Instagram には出さない）
 * - セッション内の直近結果表示
 */
'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  AtSign,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  Image as ImageIcon,
  Type,
  KeyRound,
  RefreshCw,
  ExternalLink,
  Scissors,
} from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface Account {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface CredStatus {
  configured: boolean;
  threadsUserId: string | null;
  hasAccessToken: boolean;
}

interface PublishResult {
  id: string;
  at: string;
  success: boolean;
  mediaType: 'TEXT' | 'IMAGE';
  textPreview: string;
  threadsMediaId?: string;
  error?: string;
  textTruncated?: boolean;
}

const TEXT_MAX = 500;

export default function ThreadsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState('');

  const [cred, setCred] = useState<CredStatus | null>(null);
  const [loadingCred, setLoadingCred] = useState(false);
  const [threadsUserIdInput, setThreadsUserIdInput] = useState('');
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [savingCred, setSavingCred] = useState(false);
  const [showCredForm, setShowCredForm] = useState(false);

  const [mediaType, setMediaType] = useState<'TEXT' | 'IMAGE'>('TEXT');
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [truncate, setTruncate] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [pageSuccess, setPageSuccess] = useState<string | null>(null);
  const [history, setHistory] = useState<PublishResult[]>([]);

  const textLen = text.length;
  const overLimit = textLen > TEXT_MAX;
  const selectedAccount = useMemo(
    () => accounts.find((a) => a.instagram_id === selectedAccountId) || null,
    [accounts, selectedAccountId],
  );

  // アカウント一覧
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingAccounts(true);
      try {
        const res = await fetch(`${BASE_PATH}/api/accounts`);
        const json = await res.json();
        if (cancelled) return;
        if (json.success && Array.isArray(json.data)) {
          setAccounts(json.data);
          if (json.data.length > 0) {
            setSelectedAccountId((prev) => prev || json.data[0].instagram_id);
          }
        } else {
          setPageError(json.error || 'アカウント一覧の取得に失敗しました');
        }
      } catch (e) {
        if (!cancelled) {
          setPageError(e instanceof Error ? e.message : 'アカウント取得エラー');
        }
      } finally {
        if (!cancelled) setLoadingAccounts(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadCredentials = useCallback(async (accountId: string) => {
    if (!accountId) {
      setCred(null);
      return;
    }
    setLoadingCred(true);
    setPageError(null);
    try {
      const res = await fetch(
        `${BASE_PATH}/api/threads/credentials?accountId=${encodeURIComponent(accountId)}`,
      );
      const json = await res.json();
      if (json.success) {
        setCred({
          configured: Boolean(json.configured),
          threadsUserId: json.threadsUserId || null,
          hasAccessToken: Boolean(json.hasAccessToken),
        });
        if (json.threadsUserId) {
          setThreadsUserIdInput(json.threadsUserId);
        }
        if (!json.configured) {
          setShowCredForm(true);
        }
      } else {
        setCred(null);
        setPageError(json.error || '資格情報の取得に失敗しました');
      }
    } catch (e) {
      setCred(null);
      setPageError(e instanceof Error ? e.message : '資格情報取得エラー');
    } finally {
      setLoadingCred(false);
    }
  }, []);

  useEffect(() => {
    if (selectedAccountId) {
      void loadCredentials(selectedAccountId);
    }
  }, [selectedAccountId, loadCredentials]);

  const handleSaveCredentials = async () => {
    if (!selectedAccountId) return;
    if (!threadsUserIdInput.trim() || !accessTokenInput.trim()) {
      setPageError('Threads User ID とアクセストークンの両方を入力してください');
      return;
    }
    setSavingCred(true);
    setPageError(null);
    setPageSuccess(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/threads/credentials`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccountId,
          threadsUserId: threadsUserIdInput.trim(),
          accessToken: accessTokenInput.trim(),
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setPageError(json.error || '保存に失敗しました');
        return;
      }
      setAccessTokenInput('');
      setPageSuccess('Threads 資格情報を保存しました');
      setShowCredForm(false);
      await loadCredentials(selectedAccountId);
    } catch (e) {
      setPageError(e instanceof Error ? e.message : '保存エラー');
    } finally {
      setSavingCred(false);
    }
  };

  const canPublish = useMemo(() => {
    if (!selectedAccountId || !cred?.configured || publishing) return false;
    if (mediaType === 'TEXT') {
      if (!text.trim()) return false;
      if (overLimit && !truncate) return false;
      return true;
    }
    if (!imageUrl.trim()) return false;
    if (overLimit && !truncate && text.trim()) return false;
    return true;
  }, [selectedAccountId, cred, publishing, mediaType, text, imageUrl, overLimit, truncate]);

  const handlePublish = async () => {
    if (!canPublish) return;
    setPublishing(true);
    setPageError(null);
    setPageSuccess(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/threads/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccountId,
          mediaType,
          text: text.trim() || undefined,
          imageUrl: mediaType === 'IMAGE' ? imageUrl.trim() : undefined,
          textOverflow: truncate ? 'truncate' : 'reject',
        }),
      });
      const json = await res.json();
      const entry: PublishResult = {
        id: `${Date.now()}`,
        at: new Date().toLocaleString('ja-JP'),
        success: Boolean(json.success),
        mediaType,
        textPreview: (text || imageUrl || '').slice(0, 80),
        threadsMediaId: json.threadsMediaId,
        error: json.error,
        textTruncated: json.textTruncated,
      };
      setHistory((h) => [entry, ...h].slice(0, 20));

      if (!json.success) {
        setPageError(json.error || `投稿に失敗しました (HTTP ${res.status})`);
        return;
      }
      setPageSuccess(
        `投稿成功: ${json.threadsMediaId}${json.textTruncated ? '（本文を500字に切り詰めました）' : ''}`,
      );
      setText('');
      if (mediaType === 'IMAGE') setImageUrl('');
    } catch (e) {
      setPageError(e instanceof Error ? e.message : '投稿エラー');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Header
        title="Threads 投稿"
        subtitle="テキスト・画像を Threads に即時投稿（Instagram には投稿しません）"
      />

      <div className="px-4 md:px-8 pb-16 space-y-6 max-w-5xl">
        {/* アラート */}
        {pageError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-all">{pageError}</span>
          </div>
        )}
        {pageSuccess && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-all">{pageSuccess}</span>
          </div>
        )}

        {/* 1. アカウント */}
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <AtSign className="w-5 h-5 text-purple-500" />
            <h2 className="font-semibold text-slate-900">1. 投稿アカウント</h2>
          </div>
          {loadingAccounts ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> 読み込み中...
            </div>
          ) : accounts.length === 0 ? (
            <p className="text-sm text-slate-500">
              連携アカウントがありません。先に「アカウント管理」から Instagram アカウントを追加してください。
            </p>
          ) : (
            <select
              className="w-full md:w-96 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-400"
              value={selectedAccountId}
              onChange={(e) => {
                setSelectedAccountId(e.target.value);
                setPageError(null);
                setPageSuccess(null);
              }}
            >
              {accounts.map((a) => (
                <option key={a.instagram_id} value={a.instagram_id}>
                  {a.display_name || a.username || a.instagram_id}
                  {a.username ? ` (@${a.username})` : ''}
                </option>
              ))}
            </select>
          )}
          {selectedAccount && (
            <p className="mt-2 text-xs text-slate-400">
              Instagram ID: {selectedAccount.instagram_id}
            </p>
          )}
        </Card>

        {/* 2. 資格情報 */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-purple-500" />
              <h2 className="font-semibold text-slate-900">2. Threads 連携（資格情報）</h2>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => selectedAccountId && loadCredentials(selectedAccountId)}
                disabled={loadingCred || !selectedAccountId}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loadingCred ? 'animate-spin' : ''}`} />
                再読込
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowCredForm((v) => !v)}
              >
                {showCredForm ? 'フォームを閉じる' : '設定を開く'}
              </Button>
            </div>
          </div>

          {loadingCred ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> 状態確認中...
            </div>
          ) : cred?.configured ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                連携済み
              </span>
              <span className="text-slate-600">
                Threads User ID: <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">{cred.threadsUserId}</code>
              </span>
              <span className="text-slate-500 text-xs">
                トークン: {cred.hasAccessToken ? '保存済み（非表示）' : 'なし'}
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              未連携です。下のフォームで Threads User ID とアクセストークンを登録してください。
              （Meta の <code className="text-xs">threads_content_publish</code> 権限が必要です）
            </div>
          )}

          {showCredForm && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Threads User ID</label>
                <input
                  type="text"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                  placeholder="例: 12345678901234567"
                  value={threadsUserIdInput}
                  onChange={(e) => setThreadsUserIdInput(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  アクセストークン（保存時のみ入力・再表示されません）
                </label>
                <input
                  type="password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400 font-mono"
                  placeholder="THREADS 用アクセストークン"
                  value={accessTokenInput}
                  onChange={(e) => setAccessTokenInput(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleSaveCredentials}
                  disabled={savingCred}
                >
                  {savingCred ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> 保存中...
                    </>
                  ) : (
                    '資格情報を保存'
                  )}
                </Button>
                <a
                  href="https://developers.facebook.com/docs/threads"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-purple-600 hover:underline"
                >
                  Meta Threads API ドキュメント
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </Card>

        {/* 3. 投稿作成 */}
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Send className="w-5 h-5 text-purple-500" />
            <h2 className="font-semibold text-slate-900">3. 投稿を作成</h2>
          </div>

          {/* タイプ切替 */}
          <div className="flex gap-2 mb-4">
            <button
              type="button"
              onClick={() => setMediaType('TEXT')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium border transition-colors cursor-pointer ${
                mediaType === 'TEXT'
                  ? 'bg-purple-50 border-purple-300 text-purple-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Type className="w-4 h-4" />
              テキスト
            </button>
            <button
              type="button"
              onClick={() => setMediaType('IMAGE')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium border transition-colors cursor-pointer ${
                mediaType === 'IMAGE'
                  ? 'bg-purple-50 border-purple-300 text-purple-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              画像 + キャプション
            </button>
          </div>

          {mediaType === 'IMAGE' && (
            <div className="mb-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                画像 URL（公開 HTTPS・Meta から取得可能であること）
              </label>
              <input
                type="url"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                placeholder="https://example.com/image.jpg"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
              {imageUrl.trim() && (
                // eslint-disable-next-line @next/next/no-img-element -- 外部任意URLのプレビュー
                <img
                  src={imageUrl}
                  alt="プレビュー"
                  className="mt-3 max-h-48 rounded-xl border border-slate-200 object-contain bg-slate-50"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                  onLoad={(e) => {
                    (e.target as HTMLImageElement).style.display = '';
                  }}
                />
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-600">
                {mediaType === 'TEXT' ? '本文（必須）' : 'キャプション（任意）'}
              </label>
              <span
                className={`text-xs font-mono ${
                  overLimit ? (truncate ? 'text-amber-600' : 'text-red-600 font-bold') : 'text-slate-400'
                }`}
              >
                {textLen} / {TEXT_MAX}
              </span>
            </div>
            <textarea
              className="w-full min-h-[160px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-purple-400 resize-y"
              placeholder={
                mediaType === 'TEXT'
                  ? 'Threads に投稿するテキスト（最大500文字）'
                  : '画像のキャプション（任意・最大500文字）'
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>

          <label className="mt-3 flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              className="rounded border-slate-300 text-purple-600 focus:ring-purple-400"
              checked={truncate}
              onChange={(e) => setTruncate(e.target.checked)}
            />
            <Scissors className="w-3.5 h-3.5 text-slate-400" />
            500文字を超えたら自動で切り詰める（AI 生成文向け・推奨）
          </label>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handlePublish}
              disabled={!canPublish}
            >
              {publishing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  投稿中...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  Threads に投稿
                </>
              )}
            </Button>
            {!cred?.configured && (
              <span className="text-xs text-amber-600">先に資格情報を登録してください</span>
            )}
          </div>
        </Card>

        {/* 4. 直近結果 */}
        <Card className="p-5">
          <h2 className="font-semibold text-slate-900 mb-3">4. この画面での直近結果</h2>
          {history.length === 0 ? (
            <p className="text-sm text-slate-400">まだ投稿していません</p>
          ) : (
            <ul className="space-y-2">
              {history.map((h) => (
                <li
                  key={h.id}
                  className={`rounded-xl border px-3 py-2.5 text-sm ${
                    h.success
                      ? 'border-emerald-100 bg-emerald-50/50'
                      : 'border-red-100 bg-red-50/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                    <span>{h.at}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                      {h.mediaType}
                    </span>
                    {h.textTruncated && (
                      <span className="text-amber-600">切り詰めあり</span>
                    )}
                  </div>
                  <p className="text-slate-800 break-all line-clamp-2">{h.textPreview || '（本文なし）'}</p>
                  {h.success ? (
                    <p className="mt-1 text-xs text-emerald-700 font-mono">
                      mediaId: {h.threadsMediaId}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-red-600 break-all">{h.error}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <p className="text-xs text-slate-400 leading-relaxed">
          CLI からも同じ API を利用できます。手順は{' '}
          <a href={`${BASE_PATH}/manual`} className="text-purple-600 hover:underline">
            マニュアル
          </a>
          {' / '}
          <code className="bg-slate-100 px-1 rounded">docs/manuals/user/threads-cli.md</code>
          を参照。Instagram のフィード・ストーリーズ・予約投稿とは独立しています。
        </p>
      </div>
    </div>
  );
}
