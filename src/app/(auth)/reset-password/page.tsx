/**
 * /reset-password
 * ---------------------------------------------------------------
 * Supabase resetPasswordForEmail から飛んでくるリンクの着地ページ。
 * URL fragment (#access_token=...&refresh_token=...&type=recovery) を
 * パースして一時的に setSession → updateUser({ password }) を実行する。
 *
 * 完了後は HttpOnly Cookie には反映されないため、/login で再認証してもらう。
 */
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { KeyRound, ArrowRight, AlertCircle, CheckCircle2, Camera } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface InitialState {
  tokens: { access_token: string; refresh_token: string } | null;
  tokenError: string;
  isInvite: boolean;
}

function parseHashTokens(): InitialState {
  if (typeof window === 'undefined') {
    return { tokens: null, tokenError: '', isInvite: false };
  }
  const hash = window.location.hash.startsWith('#') ? window.location.hash.substring(1) : '';
  const params = new URLSearchParams(hash);
  const at = params.get('access_token');
  const rt = params.get('refresh_token');
  const type = params.get('type');
  const isInvite = type === 'invite';
  if (!at || !rt || (type !== 'recovery' && type !== 'invite')) {
    return {
      tokens: null,
      isInvite,
      tokenError: isInvite
        ? '招待リンクが無効、または期限切れです。管理者に再招待を依頼してください。'
        : 'リンクが無効、または期限切れです。お手数ですがもう一度パスワード再設定リクエストをしてください。',
    };
  }
  return { tokens: { access_token: at, refresh_token: rt }, tokenError: '', isInvite };
}

export default function ResetPasswordPage() {
  // SSR では window が存在しないため、必ず mount 後に hash を解析して state を更新する
  // (lazy useState initializer で window を読むとハイドレーション不一致になる)
  const [tokens, setTokens] = useState<{ access_token: string; refresh_token: string } | null>(null);
  const [isInvite, setIsInvite] = useState(false);
  const [tokenError, setTokenError] = useState('');

  useEffect(() => {
    // window.location.hash は SSR 不可の外部状態。マウント後の同期化として setState する。
    const res = parseHashTokens();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTokens(res.tokens);
    setIsInvite(res.isInvite);
    setTokenError(res.tokenError);
  }, []);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (password.length < 8) {
      setErrorMsg('パスワードは 8 文字以上で指定してください');
      setStatus('error');
      return;
    }
    if (password !== confirm) {
      setErrorMsg('確認用パスワードが一致しません');
      setStatus('error');
      return;
    }
    if (!tokens) {
      setErrorMsg('トークンが見つかりません');
      setStatus('error');
      return;
    }
    setStatus('loading');
    try {
      const res = await fetch(`${BASE_PATH}/api/auth/password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokens, password }),
      });
      const json = await res.json();

      if (!json.success) {
        setErrorMsg(json.error || 'パスワードの設定に失敗しました');
        setStatus('error');
        return;
      }

      // セッションは破棄して /login へ。URL fragment に残っているトークンも消す
      if (typeof window !== 'undefined' && window.location.hash) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // 履歴 API 不可の環境は無視
        }
      }
      setStatus('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ネットワークエラー');
      setStatus('error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-br from-purple-600 to-pink-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-purple-500/20">
            <Camera className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{isInvite ? '初期パスワード設定' : '新しいパスワード'}</h1>
          <p className="text-slate-500 mt-2 text-sm">{isInvite ? '招待を受け付けました。ログイン用のパスワードを設定してください（8文字以上）' : '8 文字以上の新しいパスワードを設定してください'}</p>
        </div>

        <Card className="p-8 shadow-xl shadow-slate-200/50 border border-slate-200/60">
          {tokenError ? (
            <div className="space-y-4">
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <p>{tokenError}</p>
              </div>
              {isInvite ? (
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                >
                  ログイン画面へ戻る
                </Link>
              ) : (
                <Link
                  href="/forgot-password"
                  className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                >
                  再設定リクエストへ
                </Link>
              )}
            </div>
          ) : status === 'done' ? (
            <div className="space-y-6">
              <div className="bg-emerald-50 text-emerald-700 p-4 rounded-xl text-sm flex gap-3 border border-emerald-100">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <p>{isInvite ? 'パスワードを設定しました。以下からログインしてください。' : 'パスワードを更新しました。新しいパスワードでログインしてください。'}</p>
              </div>
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 rounded-xl bg-purple-600 text-white font-medium hover:bg-purple-700 transition-colors"
              >
                ログイン画面へ
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {status === 'error' && errorMsg && (
                <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <p>{errorMsg}</p>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">{isInvite ? 'パスワード' : '新しいパスワード'}</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">確認のためもう一度</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-slate-900"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full h-12 text-base shadow-lg shadow-purple-500/25 group"
                disabled={status === 'loading'}
              >
                {status === 'loading' ? (isInvite ? '設定中...' : '更新中...') : (
                  <span className="flex items-center gap-2">
                    {isInvite ? 'パスワードを設定' : 'パスワードを更新'}
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </span>
                )}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
