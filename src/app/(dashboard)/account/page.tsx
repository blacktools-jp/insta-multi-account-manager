/**
 * /account
 * ---------------------------------------------------------------
 * ログイン中ユーザーの個人アカウント設定。
 * - メールアドレス変更 (確認メール方式)
 * - パスワード変更 (即時反映)
 *
 * テナント全体の API キー設定は /settings、メンバー管理は /members で別管理。
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Mail, KeyRound, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface SessionData {
  user: { id: string; email: string | null } | null;
  tenantId: string | null;
  role: string | null;
}

export default function AccountPage() {
  const [session, setSession] = useState<SessionData | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [emailMsg, setEmailMsg] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [passwordMsg, setPasswordMsg] = useState('');

  useEffect(() => {
    fetch(`${BASE_PATH}/api/auth/session`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((data) => setSession({ user: data.user, tenantId: data.tenantId, role: data.role }))
      .catch(() => undefined);
  }, []);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailStatus('saving');
    setEmailMsg('');
    try {
      const res = await fetch(`${BASE_PATH}/api/account/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ newEmail }),
      });
      const json = await res.json();
      if (!json.success) {
        setEmailMsg(json.error || '送信に失敗しました');
        setEmailStatus('error');
        return;
      }
      setEmailMsg(json.message || '確認メールを送信しました');
      setEmailStatus('success');
      setNewEmail('');
    } catch (err) {
      setEmailMsg(err instanceof Error ? err.message : 'ネットワークエラー');
      setEmailStatus('error');
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg('');
    if (newPassword.length < 8) {
      setPasswordMsg('パスワードは 8 文字以上で指定してください');
      setPasswordStatus('error');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg('確認用パスワードが一致しません');
      setPasswordStatus('error');
      return;
    }
    setPasswordStatus('saving');
    try {
      const res = await fetch(`${BASE_PATH}/api/account/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ newPassword }),
      });
      const json = await res.json();
      if (!json.success) {
        setPasswordMsg(json.error || '更新に失敗しました');
        setPasswordStatus('error');
        return;
      }
      setPasswordMsg(json.message || 'パスワードを更新しました');
      setPasswordStatus('success');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMsg(err instanceof Error ? err.message : 'ネットワークエラー');
      setPasswordStatus('error');
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-16">
      <Header
        title="アカウント設定"
        subtitle="ログイン中ユーザーのメールアドレスとパスワードを変更できます"
      />

      <div className="mt-8 space-y-6">
        {/* 現在のアカウント情報 */}
        <Card className="p-6 border-t-4 border-t-purple-500">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">現在のログイン情報</h2>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex gap-2">
              <span className="text-slate-500 w-32">メールアドレス</span>
              <span className="font-medium text-slate-900">{session?.user?.email || '-'}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-slate-500 w-32">ロール</span>
              <span className="font-medium text-slate-900">
                {session?.role === 'owner' ? 'オーナー' :
                 session?.role === 'admin' ? '管理者' :
                 session?.role === 'viewer' ? '閲覧者' :
                 session?.role ? 'メンバー' : '-'}
              </span>
            </div>
          </div>
        </Card>

        {/* メールアドレス変更 */}
        <Card className="p-6 border-t-4 border-t-blue-500">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
              <Mail className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">メールアドレスを変更</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            新しいメールアドレス宛に確認メールが送信されます。リンクをクリックして初めて変更が確定します。
            確認が完了するまで現在のメールアドレスでログインしてください。
          </p>

          {emailStatus === 'success' && emailMsg && (
            <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-xs flex gap-2 border border-emerald-100 mb-4">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <p>{emailMsg}</p>
            </div>
          )}
          {emailStatus === 'error' && emailMsg && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg text-xs flex gap-2 border border-red-100 mb-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p>{emailMsg}</p>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label htmlFor="account-new-email" className="block text-xs font-bold text-slate-700 mb-1.5">新しいメールアドレス</label>
              <input
                id="account-new-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="new@example.com"
                className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 font-medium text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={emailStatus === 'saving'}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {emailStatus === 'saving' ? '送信中...' : '確認メールを送信'}
              </Button>
            </div>
          </form>
        </Card>

        {/* パスワード変更 */}
        <Card className="p-6 border-t-4 border-t-emerald-500">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
              <KeyRound className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">パスワードを変更</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            8 文字以上の新しいパスワードを設定してください。変更は即時反映されます。
          </p>

          {passwordStatus === 'success' && passwordMsg && (
            <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-xs flex gap-2 border border-emerald-100 mb-4">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <p>{passwordMsg}</p>
            </div>
          )}
          {passwordStatus === 'error' && passwordMsg && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg text-xs flex gap-2 border border-red-100 mb-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p>{passwordMsg}</p>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label htmlFor="account-new-password" className="block text-xs font-bold text-slate-700 mb-1.5">新しいパスワード</label>
              <input
                id="account-new-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="account-confirm-password" className="block text-xs font-bold text-slate-700 mb-1.5">確認のためもう一度</label>
              <input
                id="account-confirm-password"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 font-mono text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={passwordStatus === 'saving'}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                {passwordStatus === 'saving' ? '更新中...' : 'パスワードを更新'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
