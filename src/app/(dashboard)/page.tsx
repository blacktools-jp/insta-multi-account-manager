/**
 * ダッシュボードページ
 * アカウント横断KPI（リアルデータ）、最近の投稿、クイックアクション
 */
'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { StatsCard } from '@/components/ui/StatsCard';
import { Alert } from '@/components/ui/Alert';
import { Card } from '@/components/ui/Card';
import { RecentPosts } from '@/components/dashboard/RecentPosts';
import { QuickActions } from '@/components/dashboard/QuickActions';
import type { DashboardKPI } from '@/types';
import { BASE_PATH } from '@/lib/constants';
import { Users, Settings, Sparkles, AlertTriangle, Check } from 'lucide-react';

/** オンボーディング3ステップの完了状態 */
interface OnboardingStatus {
  accountConnected: boolean;
  aiKeyConfigured: boolean;
  firstPostCreated: boolean;
  completed: boolean;
}

/**
 * ダッシュボード - メインページ
 */
export default function DashboardPage() {
  const [showAlert, setShowAlert] = useState(false);
  /** トークン期限切れ・7日以内の警告バナー表示フラグ */
  const [showTokenExpiryAlert, setShowTokenExpiryAlert] = useState(false);
  /** 期限切れまたは期限間近のアカウント情報 */
  const [tokenExpiryInfo, setTokenExpiryInfo] = useState<{ expired: number; expiringSoon: number }>({ expired: 0, expiringSoon: 0 });
  const [kpis, setKpis] = useState<DashboardKPI[]>([
    { label: '管理アカウント', value: '0', change: 0, trend: 'flat', icon: 'Users' },
    { label: '今月の投稿数', value: '0', change: 0, trend: 'flat', icon: 'ImagePlus' },
    { label: '予約中', value: '0', change: 0, trend: 'flat', icon: 'CalendarClock' },
    { label: '平均エンゲージメント', value: '0%', change: 0, trend: 'flat', icon: 'TrendingUp' },
  ]);
  const [accountStatus, setAccountStatus] = useState({ connected: 0, expired: 0, disconnected: 0 });
  /** オンボーディング3ステップの完了状態（null = 取得前） */
  const [onboarding, setOnboarding] = useState<OnboardingStatus | null>(null);
  /** セットアップ完了カードを手動で閉じたか */
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  useEffect(() => {
    // オンボーディング進捗を取得（3ステップの完了状態を既存データから算出）
    fetch(`${BASE_PATH}/api/onboarding-status`)
      .then(r => r.json())
      .then(d => {
        if (!d.success) return;
        setOnboarding({
          accountConnected: !!d.accountConnected,
          aiKeyConfigured: !!d.aiKeyConfigured,
          firstPostCreated: !!d.firstPostCreated,
          completed: !!d.completed,
        });
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });

    // アカウント一覧からKPI計算
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(d => {
        if (!d.success || !d.data) return;
        const accounts = d.data;
        const connected = accounts.filter((a: { status: string }) => a.status === 'connected').length;
        const expired = accounts.filter((a: { status: string }) => a.status === 'expired').length;
        const disconnected = accounts.filter((a: { status: string }) => a.status === 'disconnected').length;
        setAccountStatus({ connected, expired, disconnected });
        if (expired > 0) setShowAlert(true);

        // トークン期限切れ・7日以内のアカウントを検出して警告バナーを表示
        const now = Date.now();
        let tokenExpiredCount = 0;
        let tokenExpiringSoonCount = 0;
        for (const a of accounts as { token_expires_at: string | null }[]) {
          if (!a.token_expires_at) continue;
          const diffDays = Math.floor((new Date(a.token_expires_at).getTime() - now) / (1000 * 60 * 60 * 24));
          if (diffDays < 0) tokenExpiredCount++;
          else if (diffDays <= 7) tokenExpiringSoonCount++;
        }
        if (tokenExpiredCount > 0 || tokenExpiringSoonCount > 0) {
          setTokenExpiryInfo({ expired: tokenExpiredCount, expiringSoon: tokenExpiringSoonCount });
          setShowTokenExpiryAlert(true);
        }

        setKpis(prev => prev.map(k => {
          if (k.label === '管理アカウント') return { ...k, value: String(accounts.length) };
          return k;
        }));
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });

    // 分析概要からKPI取得
    fetch(`${BASE_PATH}/api/analytics?type=overview`)
      .then(r => r.json())
      .then(d => {
        if (!d.success || !d.data) return;
        const ov = d.data;
        setKpis(prev => prev.map(k => {
          if (k.label === '平均エンゲージメント') {
            return {
              ...k,
              value: `${ov.avgEngagementRate}%`,
              change: ov.avgEngagementRateChange,
              trend: ov.avgEngagementRateChange > 0 ? 'up' as const : ov.avgEngagementRateChange < 0 ? 'down' as const : 'flat' as const,
            };
          }
          return k;
        }));
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });

    // 今月の投稿数を post_history から集計 (published)
    // → media_library の published 件数で代用
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    fetch(`${BASE_PATH}/api/analytics?type=media&startDate=${monthStart}`)
      .then(r => r.json())
      .then(d => {
        if (!d.success) return;
        const postCount = d.data?.length || 0;
        setKpis(prev => prev.map(k => {
          if (k.label === '今月の投稿数') return { ...k, value: String(postCount) };
          return k;
        }));
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });
  }, []);

  return (
    <div className="max-w-7xl mx-auto">
      <Header
        title="ダッシュボード"
        subtitle="アカウントの運用状況を一覧で確認"
      />

      {/* オンボーディング・チェックリスト（3ステップの完了状態を表示） */}
      {onboarding && !onboarding.completed && (
        <div className="mb-6">
          <Card className="p-6 border-purple-100 bg-gradient-to-br from-purple-50 to-white">
            {(() => {
              const doneCount = [onboarding.accountConnected, onboarding.aiKeyConfigured, onboarding.firstPostCreated].filter(Boolean).length;
              return (
                <>
                  <h2 className="text-lg font-bold text-slate-900 mb-1">はじめましょう！</h2>
                  <p className="text-sm text-slate-500 mb-4">以下の3ステップでInstagram自動投稿を開始できます。（{doneCount} / 3 完了）</p>
                  {/* 進捗バー */}
                  <div className="w-full h-1.5 rounded-full bg-purple-100 mb-6 overflow-hidden">
                    <div
                      className="h-full bg-purple-500 transition-all"
                      style={{ width: `${(doneCount / 3) * 100}%` }}
                    />
                  </div>
                </>
              );
            })()}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  href: '/accounts',
                  step: 'STEP 1',
                  title: 'Metaアカウント連携',
                  desc: 'Instagramアカウントを追加して投稿を管理できるようにします。',
                  icon: <Users className="w-5 h-5" />,
                  done: onboarding.accountConnected,
                  color: 'purple',
                },
                {
                  href: '/settings',
                  step: 'STEP 2',
                  title: 'AI APIキー設定',
                  desc: 'AI生成機能を利用するためのAPIキーを設定します。',
                  icon: <Settings className="w-5 h-5" />,
                  done: onboarding.aiKeyConfigured,
                  color: 'blue',
                },
                {
                  href: '/generate',
                  step: 'STEP 3',
                  title: '初回投稿を作成',
                  desc: 'AIが魅力的なキャプションとハッシュタグを生成します。',
                  icon: <Sparkles className="w-5 h-5" />,
                  done: onboarding.firstPostCreated,
                  color: 'emerald',
                },
              ].map((s) => {
                // 完了ステップは緑系のスタイル、未完了は各ステップの色
                const borderCls = s.done
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : s.color === 'purple'
                    ? 'border-purple-100 hover:border-purple-300'
                    : s.color === 'blue'
                      ? 'border-blue-100 hover:border-blue-300'
                      : 'border-emerald-100 hover:border-emerald-300';
                const iconWrapCls = s.done
                  ? 'bg-emerald-100 text-emerald-600'
                  : s.color === 'purple'
                    ? 'bg-purple-100 text-purple-600 group-hover:bg-purple-200'
                    : s.color === 'blue'
                      ? 'bg-blue-100 text-blue-600 group-hover:bg-blue-200'
                      : 'bg-emerald-100 text-emerald-600 group-hover:bg-emerald-200';
                const stepLabelCls = s.done
                  ? 'text-emerald-600'
                  : s.color === 'purple'
                    ? 'text-purple-600'
                    : s.color === 'blue'
                      ? 'text-blue-600'
                      : 'text-emerald-600';
                return (
                  <Link
                    key={s.step}
                    href={s.href}
                    className={`relative flex flex-col gap-3 p-5 rounded-xl border bg-white hover:shadow-md transition-all group ${borderCls}`}
                  >
                    {/* 完了バッジ（チェックマーク） */}
                    {s.done && (
                      <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center shadow-sm" aria-label="完了">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                    )}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${iconWrapCls}`}>
                      {s.icon}
                    </div>
                    <div>
                      <p className={`text-xs font-bold mb-0.5 ${stepLabelCls}`}>{s.step}{s.done ? '・完了' : ''}</p>
                      <p className="text-sm font-bold text-slate-800">{s.title}</p>
                      <p className="text-xs text-slate-500 mt-1">{s.desc}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* セットアップ完了カード（全ステップ完了時。閉じると非表示） */}
      {onboarding && onboarding.completed && !onboardingDismissed && (
        <div className="mb-6">
          <Card className="p-5 border-emerald-100 bg-gradient-to-br from-emerald-50 to-white">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center text-white shrink-0 shadow-sm">
                <Check className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold text-slate-900">セットアップ完了！</h2>
                <p className="text-sm text-slate-500 mt-0.5">初期設定はすべて完了しています。運用を始めましょう。</p>
              </div>
              <button
                type="button"
                onClick={() => setOnboardingDismissed(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors shrink-0"
              >
                閉じる
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* アラートバナー（アカウントステータス=expired） */}
      {showAlert && (
        <div className="mb-6">
          <Alert variant="warning" dismissible onDismiss={() => setShowAlert(false)}>
            <span className="font-medium">{accountStatus.expired}アカウントのAPI接続が切れています。</span>
            {' '}アカウント管理画面から再接続してください。
          </Alert>
        </div>
      )}

      {/* トークン期限切れ・間近の警告バナー */}
      {showTokenExpiryAlert && (
        <div className="mb-6">
          <Alert variant="error" dismissible onDismiss={() => setShowTokenExpiryAlert(false)}>
            <span className="font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {tokenExpiryInfo.expired > 0 && (
                <span>{tokenExpiryInfo.expired}件のアカウントでInstagramトークンが期限切れです。</span>
              )}
              {tokenExpiryInfo.expiringSoon > 0 && (
                <span>{tokenExpiryInfo.expiringSoon}件のアカウントのトークン有効期限が7日以内に迫っています。</span>
              )}
            </span>
            {' '}
            <Link href="/accounts" className="underline font-bold hover:opacity-80 transition-opacity">
              アカウント管理画面
            </Link>
            {' '}でMetaにログインして再連携してください。
          </Alert>
        </div>
      )}

      {/* KPIカード */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {kpis.map((kpi) => (
          <StatsCard key={kpi.label} kpi={kpi} />
        ))}
      </div>

      {/* メインコンテンツ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 左: 最近の投稿一覧 (2/3幅) */}
        <Card className="lg:col-span-2 p-6">
          <RecentPosts />
        </Card>

        {/* 右: クイックアクション (1/3幅) */}
        <Card className="p-6">
          <QuickActions />
        </Card>
      </div>

      {/* アカウント概要（サマリー表） */}
      <div className="mt-6">
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">アカウントステータス概要</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div className="text-center p-4 rounded-xl bg-emerald-50 border border-emerald-100">
              <p className="text-2xl font-bold text-emerald-600">{accountStatus.connected}</p>
              <p className="text-xs text-emerald-800/70 mt-1">接続済み</p>
            </div>
            <div className="text-center p-4 rounded-xl bg-amber-50 border border-amber-100">
              <p className="text-2xl font-bold text-amber-600">{accountStatus.expired}</p>
              <p className="text-xs text-amber-800/70 mt-1">要再認証</p>
            </div>
            <div className="text-center p-4 rounded-xl bg-red-50 border border-red-100">
              <p className="text-2xl font-bold text-red-600">{accountStatus.disconnected}</p>
              <p className="text-xs text-red-800/70 mt-1">未接続</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
