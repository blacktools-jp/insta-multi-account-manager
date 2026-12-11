/**
 * /forgot-password
 * ---------------------------------------------------------------
 * パスワードリセット用メールアドレス入力ページ。
 * 送信後はユーザー列挙対策のため、成功・失敗いずれも同じメッセージを表示する。
 */
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Mail, ArrowRight, AlertCircle, CheckCircle2, Camera } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    setErrorMsg('');

    try {
      const res = await fetch(`${BASE_PATH}/api/auth/password/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || '送信に失敗しました');
        setStatus('error');
        return;
      }
      setStatus('sent');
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
          <h1 className="text-2xl font-bold text-slate-900">パスワード再設定</h1>
          <p className="text-slate-500 mt-2 text-sm">登録メールアドレスに再設定用リンクを送信します</p>
        </div>

        <Card className="p-8 shadow-xl shadow-slate-200/50 border border-slate-200/60">
          {status === 'sent' ? (
            <div className="space-y-6">
              <div className="bg-emerald-50 text-emerald-700 p-4 rounded-xl text-sm flex gap-3 border border-emerald-100">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <p>
                  メールアドレスが登録されている場合、パスワード再設定の案内メールを送信しました。
                  受信トレイをご確認ください。リンクの有効期限は通常 1 時間です。
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition-colors"
              >
                ログイン画面に戻る
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {status === 'error' && (
                <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <p>{errorMsg}</p>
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

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full h-12 text-base shadow-lg shadow-purple-500/25 group"
                disabled={status === 'loading'}
              >
                {status === 'loading' ? '送信中...' : (
                  <span className="flex items-center gap-2">
                    再設定メールを送信
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </span>
                )}
              </Button>

              <Link
                href="/login"
                className="block text-center text-xs text-slate-500 hover:text-slate-700"
              >
                ログイン画面に戻る
              </Link>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
