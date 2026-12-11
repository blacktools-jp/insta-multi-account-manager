'use client';

import React, { useState, useEffect } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Building2, ArrowRight, Loader2, Plus } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { setActiveTenantId } from '@/lib/tenant-fetch';

interface Membership {
  tenantId: string;
  role: string;
  tenantName: string;
}

/**
 * テナント選択画面
 * ログイン時に複数テナントに所属している場合に表示される。
 */
export default function SelectTenantPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchMemberships();
  }, []);

  /** 所属テナント一覧をAPIから取得 */
  async function fetchMemberships() {
    try {
      // getAuthContext を通じて memberships を取得するために
      // ログインセッション経由で再取得
      await fetch(`${BASE_PATH}/api/auth/session/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ _refreshMemberships: true }),
      });

      // ログイン済みの場合、accounts APIなど認証付きエンドポイントから取得
      // 代替: 専用のメンバーシップ取得APIを使用
      // ここではシンプルに sessionStorage に保存されたデータを使用
      const stored = sessionStorage.getItem('login_memberships');
      if (stored) {
        setMemberships(JSON.parse(stored));
      }
    } catch {
      setError('所属情報の取得に失敗しました');
    } finally {
      setLoading(false);
    }
  }

  /** テナントを選択して切り替え */
  async function handleSelect(tenantId: string) {
    setSwitching(tenantId);
    setError('');

    try {
      const res = await fetch(`${BASE_PATH}/api/auth/tenant/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.error || '切り替えに失敗しました');
        setSwitching(null);
        return;
      }

      // localStorage に保存
      setActiveTenantId(tenantId);

      // ダッシュボードへ遷移
      window.location.href = `${BASE_PATH}/`;
    } catch {
      setError('ネットワークエラーが発生しました');
      setSwitching(null);
    }
  }

  const roleLabels: Record<string, string> = {
    owner: 'オーナー',
    admin: '管理者',
    member: 'メンバー',
    viewer: '閲覧者',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-600 to-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-blue-500/20">
            <Building2 className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">ワークスペースを選択</h1>
          <p className="text-slate-500 mt-2 text-sm">使用するワークスペースを選んでください</p>
        </div>

        <Card className="p-6 shadow-xl shadow-slate-200/50 border border-slate-200/60">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <span className="ml-2 text-slate-500">読み込み中...</span>
            </div>
          ) : (
            <div className="space-y-3">
              {error && (
                <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm border border-red-100">
                  {error}
                </div>
              )}

              {memberships.length === 0 ? (
                <div className="text-center py-6 text-slate-500">
                  <p className="mb-4">所属しているワークスペースがありません</p>
                  <Button
                    variant="primary"
                    onClick={() => { window.location.href = `${BASE_PATH}/create-tenant`; }}
                  >
                    <Plus className="w-4 h-4 mr-1" />
                    新しいワークスペースを作成
                  </Button>
                </div>
              ) : (
                <>
                  {memberships.map((m) => (
                    <button
                      key={m.tenantId}
                      onClick={() => handleSelect(m.tenantId)}
                      disabled={switching !== null}
                      className="w-full flex items-center justify-between p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 transition-all group disabled:opacity-50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-lg flex items-center justify-center">
                          <Building2 className="w-5 h-5 text-blue-600" />
                        </div>
                        <div className="text-left">
                          <p className="font-semibold text-slate-900">{m.tenantName}</p>
                          <p className="text-xs text-slate-500">{roleLabels[m.role] || m.role}</p>
                        </div>
                      </div>
                      {switching === m.tenantId ? (
                        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                      ) : (
                        <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-blue-500 group-hover:translate-x-1 transition-all" />
                      )}
                    </button>
                  ))}

                  <div className="pt-3 border-t border-slate-100">
                    <button
                      onClick={() => { window.location.href = `${BASE_PATH}/create-tenant`; }}
                      className="w-full flex items-center justify-center gap-2 p-3 rounded-xl text-sm text-slate-500 hover:text-blue-600 hover:bg-blue-50/50 transition-all"
                    >
                      <Plus className="w-4 h-4" />
                      新しいワークスペースを作成
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
