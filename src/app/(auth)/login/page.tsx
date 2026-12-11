'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { KeyRound, Mail, Camera, ArrowRight, AlertCircle } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

// URL fragment を解析して初期状態を決定する。
// - Supabase の招待/リカバリートークンが含まれていれば /reset-password へリダイレクト指示を返す。
// - 期限切れエラー等が含まれていればエラーメッセージを返す。
function parseHashOnLoad(): { redirectTo: string | null; errorMsg: string } {
  if (typeof window === 'undefined') return { redirectTo: null, errorMsg: '' };
  const hash = window.location.hash;
  if (!hash) return { redirectTo: null, errorMsg: '' };
  const params = new URLSearchParams(hash.substring(1));
  const type = params.get('type');
  if (type === 'invite' || type === 'recovery') {
    return { redirectTo: `${BASE_PATH}/reset-password${hash}`, errorMsg: '' };
  }
  const error = params.get('error_description') || params.get('error');
  if (error) {
    const decodedError = decodeURIComponent(error.replace(/\+/g, ' '));
    let msg = decodedError;
    if (decodedError.includes('invalid or has expired')) {
      msg = '招待リンクの有効期限が切れているか、無効です。管理者に再送信を依頼してください。';
    }
    return { redirectTo: null, errorMsg: msg };
  }
  return { redirectTo: null, errorMsg: '' };
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Supabase の redirectTo が Redirect URLs 許可リストに無いと Site URL (= /login) に
  // フォールバックされるため、URL fragment にトークンが含まれていれば /reset-password へ
  // 救済する。`window` 参照のため SSR 不可、必ず mount 後に実行する。
  useEffect(() => {
    const initial = parseHashOnLoad();
    if (initial.redirectTo) {
      window.location.replace(initial.redirectTo);
      return;
    }
    if (initial.errorMsg) {
      // window.location.hash は SSR 不可の外部状態。マウント後の同期化として setState する。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setErrorMsg(initial.errorMsg);
      setStatus('error');
      if (window.location.hash) {
        // ハッシュを消去してエラーメッセージだけ残す（リロード対策）
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    setErrorMsg('');

    try {
      const res = await fetch(`${BASE_PATH}/api/auth/session/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'ログインに失敗しました');
        setStatus('error');
        return;
      }

      // テナントIDをlocalStorageに保存（X-Active-Tenant ヘッダ用）
      if (json.tenantId) {
        localStorage.setItem('insta_active_tenant_id', json.tenantId);
      }

      // サーバーからのリダイレクト指示を優先
      if (json.redirect) {
        window.location.href = `${BASE_PATH}${json.redirect}`;
        return;
      }

      // クエリから ?redirect=... を取得、なければダッシュボードへ
      const params = new URLSearchParams(window.location.search);
      const redirect = params.get('redirect') || '/';
      // basePath を付与してリダイレクト
      window.location.href = `${BASE_PATH}${redirect.startsWith('/') ? redirect : '/' + redirect}`;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ネットワークエラー');
      setStatus('error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        
        {/* ロゴ部分 */}
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-br from-purple-600 to-pink-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-purple-500/20">
            <Camera className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Instagram Manager</h1>
          <p className="text-slate-500 mt-2 text-sm">システムにログインしてダッシュボードを開く</p>
        </div>

        {/* ログインフォーム */}
        <Card className="p-8 shadow-xl shadow-slate-200/50 border border-slate-200/60">
          <form onSubmit={handleLogin} className="space-y-6">
            
            {status === 'error' && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <p>{errorMsg || 'ログインに失敗しました。メールアドレスまたはパスワードを確認してください。'}</p>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">メールアドレス</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-medium text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">パスワード</label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {status === 'loading' ? '認証中...' : (
                <span className="flex items-center gap-2">
                  システムにログイン
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </span>
              )}
            </Button>

            <div className="text-center">
              <Link
                href="/forgot-password"
                className="text-xs text-slate-500 hover:text-purple-600 transition-colors"
              >
                パスワードを忘れた方はこちら
              </Link>
            </div>
          </form>
        </Card>
        
        <p className="text-center text-slate-400 text-xs mt-8">
          Secured by Supabase Authentication
        </p>
      </div>
    </div>
  );
}
