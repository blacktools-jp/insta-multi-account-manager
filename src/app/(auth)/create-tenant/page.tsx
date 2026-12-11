'use client';

import React, { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Building2, Plus, Loader2, AlertCircle } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { setActiveTenantId } from '@/lib/tenant-fetch';

/**
 * テナント作成画面
 * どのテナントにも所属していないユーザーが初回ログイン時に遷移する。
 */
export default function CreateTenantPage() {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setStatus('loading');
    setErrorMsg('');

    try {
      const res = await fetch(`${BASE_PATH}/api/auth/tenant/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'ワークスペースの作成に失敗しました');
        setStatus('error');
        return;
      }

      // テナントIDを保存
      setActiveTenantId(json.tenantId);

      // ダッシュボードへ遷移
      window.location.href = `${BASE_PATH}/`;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ネットワークエラー');
      setStatus('error');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-br from-emerald-600 to-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-500/20">
            <Building2 className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">ワークスペースを作成</h1>
          <p className="text-slate-500 mt-2 text-sm">チームや組織のワークスペースを作成してください</p>
        </div>

        <Card className="p-8 shadow-xl shadow-slate-200/50 border border-slate-200/60">
          <form onSubmit={handleCreate} className="space-y-6">

            {status === 'error' && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <p>{errorMsg}</p>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">ワークスペース名</label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例: 株式会社◯◯"
                  maxLength={100}
                  className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 transition-all font-medium text-slate-900"
                />
              </div>
              <p className="text-xs text-slate-400 mt-2">
                後から設定画面で変更できます
              </p>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full h-12 text-base shadow-lg shadow-emerald-500/25 group bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600"
              disabled={status === 'loading' || !name.trim()}
            >
              {status === 'loading' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <span className="flex items-center gap-2">
                  <Plus className="w-4 h-4" />
                  ワークスペースを作成
                </span>
              )}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
