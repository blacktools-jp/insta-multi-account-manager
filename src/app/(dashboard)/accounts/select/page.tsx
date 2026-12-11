'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Users,
} from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

type InstagramAccount = {
  id: string;
  username: string;
  name?: string;
  profile_picture_url?: string;
  page_id: string;
  page_name: string;
  registered: boolean;
};

type RegStatus = 'idle' | 'pending' | 'success' | 'error';

export default function AccountSelectPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [accounts, setAccounts] = useState<InstagramAccount[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [regStatus, setRegStatus] = useState<Record<string, RegStatus>>({});
  const [regError, setRegError] = useState<Record<string, string>>({});
  const [registering, setRegistering] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [allDone, setAllDone] = useState(false);
  const [successCount, setSuccessCount] = useState(0);

  useEffect(() => {
    const fetchAccounts = async () => {
      try {
        const res = await fetch(`${BASE_PATH}/api/auth/meta/accounts`);

        if (res.status === 401) {
          setErrorMsg('認証トークンが見つかりません。もう一度やり直してください。');
          setLoading(false);
          return;
        }

        const data = await res.json();

        if (data.error) {
          setErrorMsg(`連携情報の取得に失敗しました: ${data.error.message}`);
          setLoading(false);
          return;
        }

        const validAccounts: InstagramAccount[] = [];

        if (data.data && Array.isArray(data.data)) {
          (data.data as Record<string, unknown>[]).forEach((page) => {
            if (page.instagram_business_account) {
              const ig = page.instagram_business_account as Record<string, string>;
              validAccounts.push({
                id: ig.id,
                username: ig.username,
                name: ig.name,
                profile_picture_url: ig.profile_picture_url,
                page_id: String(page.id || ''),
                page_name: String(page.name || ''),
                registered: Boolean(page.registered),
              });
            }
          });
        }

        // 未登録のものをデフォルト選択
        const defaultSelected = new Set(
          validAccounts.filter((a) => !a.registered).map((a) => a.id),
        );
        setSelected(defaultSelected);
        setAccounts(validAccounts);
        setLoading(false);
      } catch (err: unknown) {
        console.error('Fetch error:', err);
        setErrorMsg('ネットワーク通信エラーが発生しました');
        setLoading(false);
      }
    };

    fetchAccounts();
  }, []);

  const toggleSelect = (id: string) => {
    if (registering) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleAll = () => {
    if (registering) return;
    if (selected.size === accounts.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(accounts.map((a) => a.id)));
    }
  };

  const handleRegisterAll = async () => {
    const targets = accounts.filter((a) => selected.has(a.id));
    if (targets.length === 0) return;

    setRegistering(true);
    setDoneCount(0);
    setSuccessCount(0);

    const initStatus: Record<string, RegStatus> = {};
    targets.forEach((t) => {
      initStatus[t.id] = 'pending';
    });
    setRegStatus(initStatus);

    let ok = 0;
    for (let i = 0; i < targets.length; i++) {
      const acc = targets[i];
      const isLast = i === targets.length - 1;
      try {
        const res = await fetch(`${BASE_PATH}/api/auth/meta/select-account`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pageId: acc.page_id, instagramId: acc.id, isLast }),
        });
        const data = await res.json();

        if (data.success) {
          setRegStatus((prev) => ({ ...prev, [acc.id]: 'success' }));
          ok++;
          setSuccessCount(ok);
        } else {
          setRegStatus((prev) => ({ ...prev, [acc.id]: 'error' }));
          setRegError((prev) => ({ ...prev, [acc.id]: data.error || '不明なエラー' }));
        }
      } catch {
        setRegStatus((prev) => ({ ...prev, [acc.id]: 'error' }));
        setRegError((prev) => ({ ...prev, [acc.id]: '通信エラー' }));
      }
      setDoneCount(i + 1);
    }

    setRegistering(false);
    setAllDone(true);

    if (ok > 0) {
      setTimeout(() => router.push('/accounts'), 2500);
    }
  };

  const selectedCount = selected.size;
  const registeredCount = accounts.filter((a) => a.registered).length;
  const unregisteredCount = accounts.length - registeredCount;

  return (
    <div className="max-w-4xl mx-auto pb-16">
      <Header
        title="Instagram連携の選択"
        subtitle="取得した情報の中から、システムに登録するアカウントを選んでください"
      />

      <div className="mt-8">
        <Card className="p-8 border-t-4 border-t-pink-500 min-h-[400px]">
          {/* ローディング */}
          {loading ? (
            <div className="flex flex-col items-center justify-center h-64 opacity-50">
              <Loader2 className="w-12 h-12 text-pink-500 animate-spin mb-4" />
              <p className="text-slate-600 font-bold">アカウント情報を検索中...</p>
            </div>

          /* エラー */
          ) : errorMsg ? (
            <div className="bg-red-50 border border-red-200 text-red-700 p-6 rounded-xl flex items-start gap-3">
              <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-lg mb-2">取得エラー</h3>
                <p>{errorMsg}</p>
                <Button
                  onClick={() => router.push('/accounts')}
                  variant="secondary"
                  className="mt-4"
                >
                  戻る
                </Button>
              </div>
            </div>

          /* 該当なし */
          ) : accounts.length === 0 ? (
            <div className="bg-orange-50 border border-orange-200 text-orange-800 p-8 rounded-xl text-center">
              <div className="font-bold text-orange-400 text-4xl mx-auto mb-4">!</div>
              <h3 className="font-bold text-xl mb-4">連携可能なInstagramアカウントが見つかりません</h3>
              <p className="text-sm leading-relaxed mb-6">
                選択したFacebookアカウントに紐付いている
                「プロアカウント（ビジネス/クリエイター）」のInstagramアカウントが存在しません。<br />
                スマートフォンのInstagramアプリでプロアカウントに切り替えてFacebookページとリンクしてから再度お試しください。
              </p>
              <Button
                onClick={() => router.push('/accounts')}
                variant="primary"
                className="bg-orange-500 hover:bg-orange-600"
              >
                アカウント管理に戻る
              </Button>
            </div>

          /* メインコンテンツ */
          ) : (
            <div>
              {/* サマリーバー */}
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3 text-sm text-slate-600">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>
                    <span className="font-bold text-slate-800">{accounts.length}件</span>見つかりました
                  </span>
                  {registeredCount > 0 && (
                    <span className="inline-flex items-center gap-1 bg-green-50 border border-green-200 text-green-700 rounded-full px-3 py-0.5 text-xs font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      登録済み {registeredCount}件
                    </span>
                  )}
                  {unregisteredCount > 0 && (
                    <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-700 rounded-full px-3 py-0.5 text-xs font-medium">
                      未登録 {unregisteredCount}件
                    </span>
                  )}
                </div>
                <button
                  onClick={handleToggleAll}
                  disabled={registering}
                  className="text-sm text-pink-600 hover:text-pink-800 font-medium disabled:opacity-40 transition-colors"
                >
                  {selected.size === accounts.length ? '全て解除' : '全て選択'}
                </button>
              </div>

              {/* アカウントカード */}
              <div className="grid gap-4 md:grid-cols-2">
                {accounts.map((acc) => {
                  const status = regStatus[acc.id] ?? 'idle';
                  const isSelected = selected.has(acc.id);

                  let cardClass = 'relative border-2 rounded-xl p-4 transition-all ';
                  if (status === 'success') {
                    cardClass += 'border-green-400 bg-green-50';
                  } else if (status === 'error') {
                    cardClass += 'border-red-300 bg-red-50';
                  } else if (status === 'pending') {
                    cardClass += 'border-pink-300 bg-pink-50 animate-pulse';
                  } else if (isSelected) {
                    cardClass += 'border-pink-400 bg-pink-50 shadow-md cursor-pointer';
                  } else {
                    cardClass += 'border-slate-200 bg-white hover:border-slate-300 cursor-pointer';
                  }

                  return (
                    <div
                      key={acc.id}
                      className={cardClass}
                      onClick={() => status === 'idle' && toggleSelect(acc.id)}
                    >
                      {/* 右上ステータス表示 */}
                      <div className="absolute top-3 right-3 flex items-center gap-1">
                        {status === 'pending' && (
                          <Loader2 className="w-4 h-4 text-pink-500 animate-spin" />
                        )}
                        {status === 'success' && (
                          <CheckCircle2 className="w-5 h-5 text-green-500" />
                        )}
                        {status === 'error' && (
                          <XCircle className="w-5 h-5 text-red-400" />
                        )}
                        {status === 'idle' && acc.registered && (
                          <span className="text-[10px] bg-green-100 text-green-700 border border-green-200 rounded-full px-2 py-0.5 font-semibold">
                            登録済み
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 pr-16">
                        {/* チェックボックス */}
                        {status === 'idle' && (
                          <div
                            className={`w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
                              isSelected
                                ? 'bg-pink-500 border-pink-500'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && (
                              <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none">
                                <path
                                  d="M2 6l3 3 5-5"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </div>
                        )}

                        {/* アバター */}
                        {acc.profile_picture_url ? (
                          <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-100 shrink-0 relative">
                            <Image
                              src={acc.profile_picture_url}
                              alt={acc.username}
                              sizes="48px"
                              fill
                              className="object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                            <span className="font-bold text-slate-400 text-sm">Ig</span>
                          </div>
                        )}

                        {/* テキスト情報 */}
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-800 text-sm truncate">
                            {acc.name || acc.username}
                          </h4>
                          <p className="text-xs text-slate-500 font-medium">@{acc.username}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5 bg-slate-100 inline-block px-2 rounded truncate max-w-full">
                            {acc.page_name}
                          </p>
                        </div>
                      </div>

                      {/* カード下部メッセージ */}
                      {status === 'idle' && acc.registered && isSelected && (
                        <p className="text-[11px] text-amber-600 mt-2 ml-8 flex items-center gap-1">
                          <RefreshCw className="w-3 h-3" />
                          トークンを更新して再登録します
                        </p>
                      )}
                      {status === 'success' && (
                        <p className="text-xs text-green-700 font-semibold mt-2 ml-8">✓ 登録完了</p>
                      )}
                      {status === 'error' && (
                        <p className="text-xs text-red-600 mt-2 ml-8 truncate">
                          ✗ {regError[acc.id] || '登録失敗'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* アクションバー */}
              {allDone ? (
                <div className="mt-8 pt-6 border-t border-slate-100">
                  <div className="bg-green-50 border border-green-200 rounded-xl p-6 text-center">
                    <CheckCircle2 className="w-10 h-10 text-green-500 mx-auto mb-3" />
                    <p className="font-bold text-green-800 text-lg">
                      {successCount}件の登録が完了しました
                    </p>
                    <p className="text-sm text-green-600 mt-1">
                      アカウント管理画面へ移動します...
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-8 pt-6 border-t border-slate-100 flex items-center justify-between gap-4">
                  <Button
                    onClick={() => router.push('/accounts')}
                    variant="secondary"
                    disabled={registering}
                  >
                    キャンセルして戻る
                  </Button>

                  <Button
                    variant="primary"
                    className="bg-pink-600 hover:bg-pink-700 font-bold px-8 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                    disabled={selectedCount === 0 || registering}
                    onClick={handleRegisterAll}
                  >
                    {registering ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        登録中... ({doneCount}/{selectedCount})
                      </>
                    ) : (
                      <>
                        選択した {selectedCount} 件を登録
                        <ArrowRight className="w-4 h-4 ml-2" />
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
