'use client';

import React, { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Database, CheckCircle2, ShieldAlert, Plus, Trash2, Sparkles, Clock } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { getAvailableProviders } from '@/lib/ai-providers/ai-models';

export default function SettingsPage() {
  const [formData, setFormData] = useState<Record<string, string>>({
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    NEXTAUTH_URL: '',
    META_INSTAGRAM_ID: '',
    META_APP_ID: '',
    META_APP_SECRET: '',
    META_WEBHOOK_VERIFY_TOKEN: ''
  });
  const [metaTokens, setMetaTokens] = useState<{id: string, name: string, token: string}[]>([
    { id: '1', name: 'デフォルトグループ', token: '' }
  ]);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [connStatus, setConnStatus] = useState<'untested' | 'testing' | 'success' | 'failed'>('untested');
  const [connMessage, setConnMessage] = useState('');
  const [metaStatus, setMetaStatus] = useState<'untested' | 'testing' | 'success' | 'failed'>('untested');
  const [metaMessage, setMetaMessage] = useState('');
  const [saveErrorMsg, setSaveErrorMsg] = useState('');
  const [insightAutoCollect, setInsightAutoCollect] = useState(true);
  const [insightHour, setInsightHour] = useState('03');
  const [insightMinute, setInsightMinute] = useState('00');

  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { status: 'success' | 'error', msg?: string }>>({});

  const handleTestKey = async (provider: string, envKey: string) => {
    const apiKey = formData[envKey as keyof typeof formData] as string;
    if (!apiKey) {
      setTestResults(prev => ({ ...prev, [envKey]: { status: 'error', msg: 'キーが未入力です' } }));
      return;
    }
    if (apiKey.includes('••••••••')) {
      setTestResults(prev => ({ ...prev, [envKey]: { status: 'error', msg: '保存済みのキーです。再入力してください' } }));
      return;
    }
    setTestingKey(envKey);
    setTestResults(prev => { const copy = { ...prev }; delete copy[envKey]; return copy; });
    try {
      const vertexParams = provider === 'google_vertex' ? { projectId: formData.GOOGLE_VERTEX_PROJECT_ID, location: formData.GOOGLE_VERTEX_LOCATION } : undefined;
      const res = await fetch(`${BASE_PATH}/api/settings/test-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey, vertexParams })
      });
      const data = await res.json();
      if (data.success) {
        setTestResults(prev => ({ ...prev, [envKey]: { status: 'success' } }));
      } else {
        setTestResults(prev => ({ ...prev, [envKey]: { status: 'error', msg: data.error || 'エラー' } }));
      }
    } catch {
      setTestResults(prev => ({ ...prev, [envKey]: { status: 'error', msg: '通信エラーが発生しました' } }));
    } finally {
      setTestingKey(null);
    }
  };

  async function loadTestConnection(url: string, key: string) {
    setConnStatus('testing');
    try {
      const res = await fetch(`${BASE_PATH}/api/supabase-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, key })
      });
      const data = await res.json();
      if (data.success) {
        setConnStatus('success');
        setConnMessage(data.message);
      } else {
        setConnStatus('failed');
        setConnMessage(data.error);
      }
    } catch (e: unknown) {
      setConnStatus('failed');
      setConnMessage('API通信失敗: ' + (e instanceof Error ? e.message : 'Unknown Error'));
    }
  }

  async function loadTestMetaConnection(token: string, accountId: string) {
    setMetaStatus('testing');
    try {
      const res = await fetch(`${BASE_PATH}/api/meta-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, accountId })
      });
      const data = await res.json();
      if (data.success) {
        setMetaStatus('success');
        setMetaMessage(data.message);
      } else {
        setMetaStatus('failed');
        setMetaMessage(data.error);
      }
    } catch (e: unknown) {
      setMetaStatus('failed');
      setMetaMessage('Meta API通信失敗: ' + (e instanceof Error ? e.message : 'Unknown Error'));
    }
  }

  // マウント時に現在の設定を読み込む
  useEffect(() => {
    fetch(`${BASE_PATH}/api/settings`)
      .then(res => res.json())
      .then(res => {
        if (res.success && res.data) {
          setFormData(prev => ({ ...prev, ...res.data }));

          setMetaTokens([]);

          // インサイト自動収集設定の読み込み
          if (res.data.INSIGHT_AUTO_COLLECT_ENABLED !== undefined) {
            setInsightAutoCollect(res.data.INSIGHT_AUTO_COLLECT_ENABLED !== 'false');
          }
          if (res.data.INSIGHT_COLLECT_HOUR_JST) setInsightHour(res.data.INSIGHT_COLLECT_HOUR_JST);
          if (res.data.INSIGHT_COLLECT_MINUTE_JST) setInsightMinute(res.data.INSIGHT_COLLECT_MINUTE_JST);

          // DB設定があればテスト実行
          if (res.data.NEXT_PUBLIC_SUPABASE_URL && res.data.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
            loadTestConnection(res.data.NEXT_PUBLIC_SUPABASE_URL, res.data.NEXT_PUBLIC_SUPABASE_ANON_KEY);
          }
          // Meta API設定があれば最初のトークンでテスト実行（マスク値はスキップ）
        }
      });
  }, []);

  async function testConnection(url: string, key: string) {
    setConnStatus('testing');
    try {
      const res = await fetch(`${BASE_PATH}/api/supabase-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, key })
      });
      const data = await res.json();
      if (data.success) {
        setConnStatus('success');
        setConnMessage(data.message);
      } else {
        setConnStatus('failed');
        setConnMessage(data.error);
      }
    } catch {
      setConnStatus('failed');
      setConnMessage('テストAPIとの通信に失敗しました');
    }
  }

  async function testMetaConnection(token: string, accountId: string) {
    setMetaStatus('testing');
    try {
      const res = await fetch(`${BASE_PATH}/api/meta-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, accountId })
      });
      const data = await res.json();
      if (data.success) {
        setMetaStatus('success');
        setMetaMessage(data.message);
      } else {
        setMetaStatus('failed');
        setMetaMessage(data.error);
      }
    } catch {
      setMetaStatus('failed');
      setMetaMessage('Meta APIテストに失敗しました');
    }
  }

  const handleSaveSupabase = async () => {
    setStatus('saving');
    try {
      const payload = {
        NEXT_PUBLIC_SUPABASE_URL: formData.NEXT_PUBLIC_SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: formData.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: formData.SUPABASE_SERVICE_ROLE_KEY,
        NEXTAUTH_URL: formData.NEXTAUTH_URL
      };
      const res = await fetch(`${BASE_PATH}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setStatus('saved');
        if (formData.NEXT_PUBLIC_SUPABASE_URL && formData.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
          testConnection(formData.NEXT_PUBLIC_SUPABASE_URL, formData.NEXT_PUBLIC_SUPABASE_ANON_KEY);
        }
      } else {
        setSaveErrorMsg("API 保存失敗: " + data.error);
        setStatus('error');
      }
    } catch (e: unknown) {
      if (e instanceof Error) {
        setSaveErrorMsg("通信エラー: " + e.message);
      } else {
        setSaveErrorMsg("通信エラーが発生しました");
      }
      setStatus('error');
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setStatus('idle');
  };

  const handleSave = async () => {
    setStatus('saving');
    try {
      const payload = {
        ...formData,
        INSIGHT_AUTO_COLLECT_ENABLED: insightAutoCollect ? 'true' : 'false',
        INSIGHT_COLLECT_HOUR_JST: insightHour,
        INSIGHT_COLLECT_MINUTE_JST: insightMinute,
      };
      const res = await fetch(`${BASE_PATH}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setStatus('saved');
        // 保存直後に接続テストを再実行
        if (formData.NEXT_PUBLIC_SUPABASE_URL && formData.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
          testConnection(formData.NEXT_PUBLIC_SUPABASE_URL, formData.NEXT_PUBLIC_SUPABASE_ANON_KEY);
        }
        if (metaTokens.length > 0 && metaTokens[0].token && formData.META_INSTAGRAM_ID) {
          testMetaConnection(metaTokens[0].token, formData.META_INSTAGRAM_ID);
        }
      } else {
        setSaveErrorMsg("API 保存失敗: " + data.error);
        setStatus('error');
      }
    } catch (e: unknown) {
      if (e instanceof Error) {
        setSaveErrorMsg("通信エラー: " + e.message);
      } else {
        setSaveErrorMsg("通信エラーが発生しました");
      }
      setStatus('error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto pb-16">
      <Header
        title="システム環境設定"
        subtitle="複雑なGitHub Secretsやサーバー操作なしで、WEB上から直接キーを設定できます"
      />

      <div className="mt-8 space-y-6">
        <Card className="p-8 border-t-4 border-t-purple-500">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600">
              <Database className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">データベース (Supabase) 接続設定</h2>
          </div>

          <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-sm mb-6 flex gap-3 border border-blue-100">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <p>
              ここで入力した内容は自動的にサーバー内部（system-config.json）に安全に保存されます。<br/>
              面倒な黒い画面でのコマンド操作や、GitHub画面へのコピペ移動は一切不要です。
            </p>
          </div>

          {/* 接続ステータス表示パネル */}
          <div className={`p-4 rounded-xl border mb-8 flex items-center justify-between transition-colors ${
            connStatus === 'success' ? 'bg-emerald-50 border-emerald-200' :
            connStatus === 'failed' ? 'bg-red-50 border-red-200' :
            'bg-slate-100 border-slate-200'
          }`}>
            <div className="flex items-center gap-3">
              <div className="flex flex-col">
                <span className={`text-xs font-bold ${
                  connStatus === 'success' ? 'text-emerald-700' :
                  connStatus === 'failed' ? 'text-red-700' : 'text-slate-500'
                }`}>Supabase 接続ステータス</span>
                <span className={`text-sm ${
                  connStatus === 'success' ? 'text-emerald-600' :
                  connStatus === 'failed' ? 'text-red-600' : 'text-slate-600'
                }`}>
                  {connStatus === 'untested' ? '未テスト (未設定か保存されていません)' :
                   connStatus === 'testing' ? '通信テスト実行中...' :
                   connMessage}
                </span>
              </div>
            </div>
            {connStatus === 'success' && (
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            )}
            {connStatus === 'failed' && (
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center text-red-600">
                <ShieldAlert className="w-5 h-5" />
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div>
              <label htmlFor="NEXT_PUBLIC_SUPABASE_URL" className="block text-sm font-bold text-slate-700 mb-2">Supabase Project URL</label>
              <input
                id="NEXT_PUBLIC_SUPABASE_URL"
                type="text"
                name="NEXT_PUBLIC_SUPABASE_URL"
                value={formData.NEXT_PUBLIC_SUPABASE_URL}
                onChange={handleChange}
                placeholder="https://xxxxxx.supabase.co"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
              />
            </div>

            <div>
              <label htmlFor="NEXT_PUBLIC_SUPABASE_ANON_KEY" className="block text-sm font-bold text-slate-700 mb-2">Supabase Anon Key (Public)</label>
              <input
                id="NEXT_PUBLIC_SUPABASE_ANON_KEY"
                type="text"
                name="NEXT_PUBLIC_SUPABASE_ANON_KEY"
                value={formData.NEXT_PUBLIC_SUPABASE_ANON_KEY}
                onChange={handleChange}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
              />
            </div>

            <div>
              <label htmlFor="SUPABASE_SERVICE_ROLE_KEY" className="block text-sm font-bold text-slate-700 mb-2">Supabase Service Role Key (連携用管理者キー)</label>
              <input
                id="SUPABASE_SERVICE_ROLE_KEY"
                type="password"
                name="SUPABASE_SERVICE_ROLE_KEY"
                value={formData.SUPABASE_SERVICE_ROLE_KEY}
                onChange={handleChange}
                placeholder="※超機密情報です。サーバー内部でのみ使用されます"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
              />
            </div>

            <div>
              <label htmlFor="NEXTAUTH_URL" className="block text-sm font-bold text-slate-700 mb-2">システム公開URL (NEXTAUTH_URL)</label>
              <input
                id="NEXTAUTH_URL"
                type="text"
                name="NEXTAUTH_URL"
                value={formData.NEXTAUTH_URL}
                onChange={handleChange}
                placeholder="https://your-domain.example.com/insta-manager"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
              />
            </div>
          </div>

          {status === 'error' && saveErrorMsg && (
            <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm font-mono break-all selection:bg-red-200">
              {saveErrorMsg}
            </div>
          )}

          <div className="mt-8 flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              variant="secondary"
              onClick={() => testConnection(formData.NEXT_PUBLIC_SUPABASE_URL, formData.NEXT_PUBLIC_SUPABASE_ANON_KEY)}
              disabled={status === 'saving' || connStatus === 'testing'}
            >
              接続テストのみ実行
            </Button>
            <Button
              variant="primary"
              onClick={handleSaveSupabase}
              disabled={status === 'saving'}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {status === 'saving' ? '保存中...' : 'Supabase設定だけ保存'}
            </Button>
          </div>
        </Card>

        {/* ----------------- 追加：Meta APIセクション ----------------- */}
        <Card className="p-8 border-t-4 border-t-pink-500">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-pink-100 flex items-center justify-center text-pink-600">
              <Database className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Instagram API (Meta) 接続設定</h2>
          </div>

          {/* 接続ステータス表示パネル（Meta） */}
          <div className={`p-4 rounded-xl border mb-8 flex items-center justify-between transition-colors ${
            metaStatus === 'success' ? 'bg-emerald-50 border-emerald-200' :
            metaStatus === 'failed' ? 'bg-red-50 border-red-200' :
            'bg-slate-100 border-slate-200'
          }`}>
            <div className="flex items-center gap-3">
              <div className="flex flex-col">
                <span className={`text-xs font-bold ${
                  metaStatus === 'success' ? 'text-emerald-700' :
                  metaStatus === 'failed' ? 'text-red-700' : 'text-slate-500'
                }`}>Instagram API 接続ステータス</span>
                <span className={`text-sm ${
                  metaStatus === 'success' ? 'text-emerald-600' :
                  metaStatus === 'failed' ? 'text-red-600' : 'text-slate-600'
                }`}>
                  {metaStatus === 'untested' ? '未テスト (未設定か保存されていません)' :
                   metaStatus === 'testing' ? '通信テスト実行中...' :
                   metaMessage}
                </span>
              </div>
            </div>
            {metaStatus === 'success' && (
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            )}
            {metaStatus === 'failed' && (
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center text-red-600">
                <ShieldAlert className="w-5 h-5" />
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-pink-50 text-pink-800 p-4 rounded-xl text-sm flex gap-3 border border-pink-100">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold mb-1">🔑 リスク分散型 (1:n) マスターキー管理</p>
                <p>
                  顧客の管轄ごとに異なる「共通マスターキー」を複数グループ登録できます。<br/>
                  ここで登録したキーの中から、アカウント連携時にどのグループへ所属させるかを選択できるようになります。
                </p>
              </div>
            </div>

            {/* Phase A: Meta ログイン（OAuth 自動連携）導線 */}
            <div className="mb-6 p-6 rounded-2xl bg-gradient-to-r from-pink-50 via-purple-50 to-indigo-50 border-2 border-pink-200 shadow-sm">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-pink-600 flex items-center justify-center text-white shrink-0 shadow">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-slate-900 text-base mb-1">
                    🚀 Metaでログインしてアカウント自動連携（推奨）
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    手動でトークンを貼り付ける必要はありません。下のボタンから Meta (Facebook) にログインすると、
                    ページ専用アクセストークンと必要権限が自動で取得・暗号化保存され、DM / Webhook / 投稿がすぐ使えます。
                  </p>

                  {/* 事前設定チェックリスト */}
                  <details className="mb-4 bg-white border border-amber-200 rounded-xl text-xs [&_summary]:cursor-pointer">
                    <summary className="px-4 py-3 font-bold text-amber-700 hover:text-amber-800 flex items-center gap-2">
                      ⚠️ ログイン前に必要な Meta App Dashboard の設定（クリックして確認）
                    </summary>
                    <div className="px-4 pb-4 space-y-4 text-slate-700">
                      <p className="text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-2 text-[11px]">
                        以下3点が未設定の場合、ログインボタンを押してもエラーになります。初回のみ設定が必要です。
                      </p>

                      {/* 1. アプリドメイン */}
                      <div>
                        <p className="font-bold text-slate-800 mb-1">① アプリドメインを追加する</p>
                        <ol className="list-decimal list-inside space-y-1 text-slate-600 ml-1">
                          <li><a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer" className="text-blue-600 underline font-bold">Meta App Dashboard</a> → 対象アプリを開く</li>
                          <li>左メニュー「<strong>設定</strong>」→「<strong>ベーシック</strong>」を開く</li>
                          <li>「<strong>アプリドメイン</strong>」欄にあなたのアプリのドメインを入力して「<strong>変更を保存</strong>」（例）：<br/>
                            <code className="bg-slate-100 px-2 py-0.5 rounded text-[11px] mt-1 inline-block">your-domain.example.com</code>
                          </li>
                        </ol>
                      </div>

                      {/* 2. リダイレクトURI */}
                      <div>
                        <p className="font-bold text-slate-800 mb-1">② 有効な OAuth リダイレクト URI を追加する</p>
                        <ol className="list-decimal list-inside space-y-1 text-slate-600 ml-1">
                          <li>
                            <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer" className="text-blue-600 underline font-bold">Meta App Dashboard</a> → 対象アプリ → 「Facebook ログイン」→「設定」を開く
                          </li>
                          <li>「<strong>有効な OAuth リダイレクト URI</strong>」に以下を追加して「<strong>変更を保存</strong>」：<br/>
                            <code className="bg-slate-100 px-2 py-0.5 rounded text-[11px] mt-1 inline-block break-all">https://your-domain.example.com/insta-manager/api/auth/meta/callback</code>
                          </li>
                        </ol>
                      </div>

                      {/* 3. テスター権限 */}
                      <div>
                        <p className="font-bold text-slate-800 mb-1">③ テスター権限を確認する（開発モードのみ）</p>
                        <ol className="list-decimal list-inside space-y-1 text-slate-600 ml-1">
                          <li>左メニュー「<strong>ロール</strong>」→「<strong>テスター</strong>」を開く</li>
                          <li>ログインするFacebookアカウントが一覧に表示されているか確認する</li>
                          <li>表示されていない場合は「<strong>テスターを追加</strong>」でFacebookユーザー名を入力して招待する</li>
                        </ol>
                      </div>
                    </div>
                  </details>

                  <a
                    href={`${BASE_PATH}/api/auth/meta/login`}
                    className="inline-flex items-center gap-2 font-bold text-white bg-pink-600 hover:bg-pink-700 shadow-md px-6 py-3 rounded-xl transition-all hover:scale-[1.02] text-sm"
                  >
                    Metaでログインしてアカウント連携する →
                  </a>
                </div>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
                <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Database className="w-4 h-4" /> Facebook OAuth連携・自動取得設定
                </h3>
                <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                  システム内での「Facebookでログイン」機能を通じた自動アカウント取得を行うために必要です。<br/>
                  Meta for Developersダッシュボードから取得したApp IDとSecretを入力してください。
                </p>

                <details className="mb-6 bg-white p-4 rounded-lg border border-pink-100 text-sm [&_summary]:cursor-pointer shadow-sm">
                  <summary className="font-bold text-pink-700 hover:text-pink-800 transition-colors flex items-center gap-2">
                    📝 Meta App ID と Secret の取得手順（クリックして開く）
                  </summary>
                  <div className="mt-4 text-slate-600 space-y-3 leading-relaxed text-xs">
                    <p><span className="inline-block w-5 h-5 bg-slate-100 rounded-full text-center leading-5 font-bold mr-1">1</span> <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer" className="text-blue-600 hover:text-blue-800 underline font-bold">Meta for Developers (マイアプリ)</a> にアクセスしてログインします。</p>
                    <p><span className="inline-block w-5 h-5 bg-slate-100 rounded-full text-center leading-5 font-bold mr-1">2</span> 対象のアプリを開きます（アプリがない場合は、ユースケース「その他」または「ビジネス」で新規作成してください）。</p>
                    <p><span className="inline-block w-5 h-5 bg-slate-100 rounded-full text-center leading-5 font-bold mr-1">3</span> 左側の画面メニューから <strong>「アプリ設定」 ＞ 「ベーシック」</strong> を開きます。</p>
                    <p><span className="inline-block w-5 h-5 bg-slate-100 rounded-full text-center leading-5 font-bold mr-1">4</span> 画面上部にある <strong>「アプリID」</strong> と <strong>「app secret」</strong>（「表示」ボタンを押してコピー）を、以下の入力欄に貼り付けます。</p>
                  </div>
                </details>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Meta App ID (Client ID)</label>
                    <input
                      type="text"
                      name="META_APP_ID"
                      value={formData.META_APP_ID || ''}
                      onChange={handleChange}
                      placeholder="例: 108xxxxxx"
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Meta App Secret (Client Secret)</label>
                    <input
                      type="password"
                      name="META_APP_SECRET"
                      value={formData.META_APP_SECRET || ''}
                      onChange={handleChange}
                      placeholder="※機密情報 (OAuth通信時のみサーバー内部で使用)"
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
                    />
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Webhook Verify Token (認証用合言葉)</label>
                    <input
                      type="text"
                      name="META_WEBHOOK_VERIFY_TOKEN"
                      value={formData.META_WEBHOOK_VERIFY_TOKEN || ''}
                      onChange={handleChange}
                      placeholder="任意のランダムな文字列（Webhook 検証に使用。必ず設定してください）"
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
                    />
                    <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 mt-3 text-[11px] text-blue-800 space-y-2">
                      <p className="font-bold border-b border-blue-200 pb-1">💡 Meta Webhook 設定時の入力値</p>
                      <ul className="list-disc pl-4 space-y-1">
                        <li>
                          <span className="font-semibold text-slate-700">コールバックURL:</span><br/>
                          <code className="text-blue-900 bg-blue-100 px-1 py-0.5 rounded select-all">https://your-domain.example.com/insta-manager/api/webhook/instagram</code>
                        </li>
                        <li>
                          <span className="font-semibold text-slate-700">確認トークン (Verify Token):</span><br/>
                          <code className="text-blue-900 bg-blue-100 px-1 py-0.5 rounded select-all">{formData.META_WEBHOOK_VERIFY_TOKEN || '（上の欄で設定した合言葉）'}</code>
                        </li>
                      </ul>
                      <p className="text-slate-600 mt-1">※設定が終わったら必ず購読フィールドの「<b>messages</b>」をオンにしてください。</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col gap-4 mb-2 mt-4">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-bold text-slate-700">登録済みマスターキー一覧</label>
                </div>
                <button
                  onClick={() => {
                    setMetaTokens([...metaTokens, { id: crypto.randomUUID(), name: `新規グループ ${metaTokens.length + 1}`, token: '' }]);
                    setStatus('idle');
                  }}
                  className="w-full flex items-center justify-center gap-2 text-sm font-bold text-white bg-pink-600 hover:bg-pink-700 shadow-md px-6 py-4 rounded-xl transition-all cursor-pointer hover:scale-[1.02]"
                >
                  <Plus className="w-5 h-5" />
                  【ここをクリック】2個目のマスターキー（新規グループ）を追加する
                </button>
              </div>

              {metaTokens.map((mt, index) => (
                <div key={mt.id} className="p-5 border border-slate-200 rounded-xl bg-slate-50 relative group">
                  {metaTokens.length > 1 && (
                    <button
                      onClick={() => {
                        setMetaTokens(metaTokens.filter(t => t.id !== mt.id));
                        setStatus('idle');
                      }}
                      className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                      title="このキーを削除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <div className="space-y-4 pr-10">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">管理グループ名 (識別用)</label>
                      <input
                        type="text"
                        value={mt.name}
                        onChange={(e) => {
                          const newer = [...metaTokens];
                          newer[index] = { ...newer[index], name: e.target.value };
                          setMetaTokens(newer);
                          setStatus('idle');
                        }}
                        placeholder="例: A社管轄アカウント群"
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 font-medium text-sm text-slate-900 placeholder-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">グループ共通アクセストークン</label>
                      <input
                        type="password"
                        value={mt.token}
                        onChange={(e) => {
                          const newer = [...metaTokens];
                          newer[index] = { ...newer[index], token: e.target.value };
                          setMetaTokens(newer);
                          setStatus('idle');
                        }}
                        placeholder="EAAXXX... (無期限システムユーザートークン)"
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="relative mt-8 p-6 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              <div className="absolute -top-3 left-4 bg-white px-2 text-xs font-bold text-slate-500">
                初期通信テスト用
              </div>
              <label className="block text-sm font-bold text-slate-700 mb-2">代表のInstagramビジネスアカウントID</label>
              <p className="text-xs text-slate-500 mb-3">
                マスターキーが正しく機能するかテストするため、まずは代表として<strong>1つだけ</strong>アカウントIDを入力してください。
              </p>
              <input
                type="text"
                name="META_INSTAGRAM_ID"
                value={formData.META_INSTAGRAM_ID}
                onChange={handleChange}
                placeholder="178414xxxxxx"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-200 transition-all font-mono text-sm text-slate-900 placeholder-slate-400"
              />
            </div>
          </div>
        </Card>

        {/* ----------------- AI設定セクション ----------------- */}
        <Card className="p-8 border-t-4 border-t-indigo-500">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600">
              <Sparkles className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">AI投稿生成設定</h2>
          </div>

          <div className="bg-indigo-50 text-indigo-800 p-4 rounded-xl text-sm mb-6 flex gap-3 border border-indigo-100">
            <Sparkles className="w-5 h-5 shrink-0 mt-0.5" />
            <p>
              AI投稿生成機能で使用するプロバイダー・モデル・各種APIキーを設定します。<br/>
              使用したいプロバイダーのAPIキーだけ入力すれば、自動的に有効化されます。
            </p>
          </div>

          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">AIプロバイダー</label>
                <select
                  value={formData.AI_PROVIDER || 'anthropic'}
                  onChange={(e) => { setFormData({ ...formData, AI_PROVIDER: e.target.value }); setStatus('idle'); }}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all text-sm text-slate-900"
                >
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="google_ai_studio">Google AI Studio</option>
                  <option value="google_vertex">Google Vertex AI</option>
                  <option value="openai">OpenAI</option>
                  <option value="deepseek">DeepSeek</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">モデル</label>
                <select
                  value={formData.AI_MODEL || ''}
                  onChange={(e) => { setFormData({ ...formData, AI_MODEL: e.target.value }); setStatus('idle'); }}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all text-sm text-slate-900"
                >
                  {getAvailableProviders()
                    .find(p => p.id === (formData.AI_PROVIDER || 'anthropic'))
                    ?.models.map(model => (
                      <option key={model.id} value={model.id}>{model.label}</option>
                    ))
                  }
                </select>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-6">
              <h3 className="text-sm font-bold text-slate-700 mb-4">APIキー設定（使用するプロバイダーのキーのみ入力）</h3>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold text-slate-500">Anthropic API Key</label>
                    <button type="button" onClick={() => handleTestKey('anthropic', 'ANTHROPIC_API_KEY')} disabled={testingKey === 'ANTHROPIC_API_KEY'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                      {testingKey === 'ANTHROPIC_API_KEY' ? 'テスト中...' : '接続テスト'}
                    </button>
                  </div>
                  <input
                    type="password"
                    name="ANTHROPIC_API_KEY"
                    value={formData.ANTHROPIC_API_KEY || ''}
                    onChange={handleChange}
                    placeholder="sk-ant-api03-..."
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                  />
                  <ApiKeyGuide>
                    <p><span className="font-bold text-slate-700">①</span> <a href="https://console.anthropic.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">https://console.anthropic.com/</a> にアクセスしてアカウントを作成（Googleログイン可）</p>
                    <p><span className="font-bold text-slate-700">②</span> ログイン後、左メニュー「API Keys」をクリック</p>
                    <p><span className="font-bold text-slate-700">③</span>「Create Key」ボタンを押して名前を入力して作成</p>
                    <p><span className="font-bold text-slate-700">④</span> 表示された <code className="bg-indigo-100 px-1 rounded">sk-ant-api03-...</code> のキーをすべてコピーして上の欄に貼り付け</p>
                    <p className="pt-1 border-t border-indigo-200 mt-1 text-amber-700 font-bold">⚠️ キーは作成直後にしか全文表示されません。必ずすぐコピーしてください。</p>
                  </ApiKeyGuide>
                  {testResults['ANTHROPIC_API_KEY']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なキーです）</p>}
                  {testResults['ANTHROPIC_API_KEY']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['ANTHROPIC_API_KEY'].msg}</span></p>}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold text-slate-500">OpenAI API Key</label>
                    <button type="button" onClick={() => handleTestKey('openai', 'OPENAI_API_KEY')} disabled={testingKey === 'OPENAI_API_KEY'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                      {testingKey === 'OPENAI_API_KEY' ? 'テスト中...' : '接続テスト'}
                    </button>
                  </div>
                  <input
                    type="password"
                    name="OPENAI_API_KEY"
                    value={formData.OPENAI_API_KEY || ''}
                    onChange={handleChange}
                    placeholder="sk-..."
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                  />
                  <ApiKeyGuide>
                    <p><span className="font-bold text-slate-700">①</span> <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">https://platform.openai.com/api-keys</a> にアクセスしてアカウントを作成</p>
                    <p><span className="font-bold text-slate-700">②</span> ログイン後、「Create new secret key」ボタンをクリック</p>
                    <p><span className="font-bold text-slate-700">③</span> キーに名前をつけて「Create secret key」を押す</p>
                    <p><span className="font-bold text-slate-700">④</span> 表示された <code className="bg-indigo-100 px-1 rounded">sk-...</code> のキーをコピーして上の欄に貼り付け</p>
                    <p className="pt-1 border-t border-indigo-200 mt-1 text-amber-700 font-bold">⚠️ キーは一度しか表示されません。必ずすぐコピーしてください。</p>
                  </ApiKeyGuide>
                  {testResults['OPENAI_API_KEY']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なキーです）</p>}
                  {testResults['OPENAI_API_KEY']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['OPENAI_API_KEY'].msg}</span></p>}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold text-slate-500">DeepSeek API Key</label>
                    <button type="button" onClick={() => handleTestKey('deepseek', 'DEEPSEEK_API_KEY')} disabled={testingKey === 'DEEPSEEK_API_KEY'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                      {testingKey === 'DEEPSEEK_API_KEY' ? 'テスト中...' : '接続テスト'}
                    </button>
                  </div>
                  <input
                    type="password"
                    name="DEEPSEEK_API_KEY"
                    value={formData.DEEPSEEK_API_KEY || ''}
                    onChange={handleChange}
                    placeholder="sk-..."
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                  />
                  <ApiKeyGuide>
                    <p><span className="font-bold text-slate-700">①</span> <a href="https://platform.deepseek.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">https://platform.deepseek.com/</a> にアクセスしてアカウントを作成</p>
                    <p><span className="font-bold text-slate-700">②</span> ログイン後、左メニューの「API Keys」をクリック</p>
                    <p><span className="font-bold text-slate-700">③</span> 「Create new API key」ボタンを押して名前をつけ作成</p>
                    <p><span className="font-bold text-slate-700">④</span> 表示されたキーをコピーして上の欄に貼り付け</p>
                  </ApiKeyGuide>
                  {testResults['DEEPSEEK_API_KEY']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なキーです）</p>}
                  {testResults['DEEPSEEK_API_KEY']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['DEEPSEEK_API_KEY'].msg}</span></p>}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold text-slate-500">Google AI Studio API Key</label>
                    <button type="button" onClick={() => handleTestKey('google_ai_studio', 'GOOGLE_AI_STUDIO_API_KEY')} disabled={testingKey === 'GOOGLE_AI_STUDIO_API_KEY'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                      {testingKey === 'GOOGLE_AI_STUDIO_API_KEY' ? 'テスト中...' : '接続テスト'}
                    </button>
                  </div>
                  <input
                    type="password"
                    name="GOOGLE_AI_STUDIO_API_KEY"
                    value={formData.GOOGLE_AI_STUDIO_API_KEY || ''}
                    onChange={handleChange}
                    placeholder="AIza..."
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                  />
                  <ApiKeyGuide>
                    <p><span className="font-bold text-slate-700">①</span> <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">https://aistudio.google.com/</a> にGoogleアカウントでアクセス</p>
                    <p><span className="font-bold text-slate-700">②</span> 画面の「Get API Key」→「Create API Key」をクリック</p>
                    <p><span className="font-bold text-slate-700">③</span> プロジェクト選択画面は「Create API key in new project」でOK</p>
                    <p><span className="font-bold text-slate-700">④</span> 表示された <code className="bg-indigo-100 px-1 rounded">AIza...</code> のキーをコピーして上の欄に貼り付け</p>
                    <p className="pt-1 border-t border-indigo-200 mt-1 text-blue-700 font-bold">無料枠あり（月15リクエスト/分まで無料）。初心者に最もおすすめ！</p>
                  </ApiKeyGuide>
                  {testResults['GOOGLE_AI_STUDIO_API_KEY']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なキーです）</p>}
                  {testResults['GOOGLE_AI_STUDIO_API_KEY']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['GOOGLE_AI_STUDIO_API_KEY'].msg}</span></p>}
                </div>

                <details className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                  <summary className="font-bold text-sm text-slate-700 cursor-pointer">Google Vertex AI 設定（クリックで展開）</summary>
                  <div className="mt-4 space-y-4">
                    <div className="mb-4 p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800">
                      <p className="font-bold mb-1">⚠️ 上級者向け設定です</p>
                      <p>個人・少人数チームには Google AI Studio（上記）の方が簡単でおすすめです。<br/>
                      GCPプロジェクトを既にお持ちの場合のみ設定してください。</p>
                      <p className="mt-1"><a href={`${BASE_PATH.replace(/\/$/, '')}/ai-guide#api-keys`} className="text-amber-700 font-bold hover:underline">→ 詳しい設定手順はこちら</a></p>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">GCPプロジェクトID</label>
                      <input
                        type="text"
                        name="GOOGLE_VERTEX_PROJECT_ID"
                        value={formData.GOOGLE_VERTEX_PROJECT_ID || ''}
                        onChange={handleChange}
                        placeholder="my-project-12345"
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">ロケーション</label>
                      <input
                        type="text"
                        name="GOOGLE_VERTEX_LOCATION"
                        value={formData.GOOGLE_VERTEX_LOCATION || 'us-central1'}
                        onChange={handleChange}
                        placeholder="us-central1"
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-xs font-bold text-slate-500">サービスアカウントJSON</label>
                        <button type="button" onClick={() => handleTestKey('google_vertex', 'GOOGLE_VERTEX_CREDENTIALS')} disabled={testingKey === 'GOOGLE_VERTEX_CREDENTIALS'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                          {testingKey === 'GOOGLE_VERTEX_CREDENTIALS' ? 'テスト中...' : '接続テスト'}
                        </button>
                      </div>
                      <textarea
                        name="GOOGLE_VERTEX_CREDENTIALS"
                        value={formData.GOOGLE_VERTEX_CREDENTIALS || ''}
                        onChange={(e) => { setFormData({ ...formData, GOOGLE_VERTEX_CREDENTIALS: e.target.value }); setStatus('idle'); }}
                        placeholder='{"type":"service_account","project_id":"...","private_key":"..."}'
                        rows={4}
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-xs text-slate-900 placeholder-slate-400"
                      />
                      {testResults['GOOGLE_VERTEX_CREDENTIALS']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なJSONです）</p>}
                      {testResults['GOOGLE_VERTEX_CREDENTIALS']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['GOOGLE_VERTEX_CREDENTIALS'].msg}</span></p>}
                    </div>
                  </div>
                </details>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-6">
              <h3 className="text-sm font-bold text-slate-700 mb-4">Web検索API（Webトレンドリサーチ用）</h3>
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-slate-500">Tavily API Key</label>
                  <button type="button" onClick={() => handleTestKey('tavily', 'TAVILY_API_KEY')} disabled={testingKey === 'TAVILY_API_KEY'} className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2.5 py-1 rounded transition-colors disabled:opacity-50 font-bold border border-indigo-200">
                    {testingKey === 'TAVILY_API_KEY' ? 'テスト中...' : '接続テスト'}
                  </button>
                </div>
                <input
                  type="password"
                  name="TAVILY_API_KEY"
                  value={formData.TAVILY_API_KEY || ''}
                  onChange={handleChange}
                  placeholder="tvly-..."
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 font-mono text-sm text-slate-900 placeholder-slate-400"
                />
                <p className="text-xs text-slate-500 mt-1">入力するとWebトレンドリサーチ機能が自動有効化されます</p>
                <ApiKeyGuide>
                  <p><span className="font-bold text-slate-700">①</span> <a href="https://tavily.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">https://tavily.com/</a> にアクセスして「Get Started」からアカウントを作成</p>
                  <p><span className="font-bold text-slate-700">②</span> ログイン後、ダッシュボードにAPIキー（<code className="bg-indigo-100 px-1 rounded">tvly-...</code>）が表示されます</p>
                  <p><span className="font-bold text-slate-700">③</span>「Copy」ボタンでコピーして上の欄に貼り付け</p>
                  <p className="pt-1 border-t border-indigo-200 mt-1 text-green-700 font-bold">無料枠あり（1,000回/月まで無料）。設定するだけでWebトレンドリサーチが自動で有効になります！</p>
                </ApiKeyGuide>
                {testResults['TAVILY_API_KEY']?.status === 'success' && <p className="text-[11px] text-emerald-600 mt-2 font-bold flex items-center gap-1"><span className="text-sm">✅</span> 接続テスト成功（有効なキーです）</p>}
                {testResults['TAVILY_API_KEY']?.status === 'error' && <p className="text-[11px] text-red-500 mt-2 font-bold flex gap-1"><span className="text-sm">❌</span> <span>{testResults['TAVILY_API_KEY'].msg}</span></p>}
              </div>
            </div>
          </div>
        </Card>

        {/* ----------------- インサイト自動収集セクション ----------------- */}
        <Card className="p-8 border-t-4 border-t-teal-500">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-600">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">インサイト自動収集</h2>
              <p className="text-xs text-slate-500 mt-0.5">毎日指定した時刻に全アカウントのインサイトデータを自動収集します</p>
            </div>
          </div>

          <div className="space-y-5">
            {/* ON/OFF トグル */}
            <div className="flex items-center justify-between p-4 bg-teal-50 rounded-xl border border-teal-100">
              <div>
                <h4 className="text-sm font-bold text-teal-900 mb-1">自動収集</h4>
                <p className="text-[10px] text-teal-600">
                  {insightAutoCollect ? 'ON — 毎日自動でインサイトを収集します' : 'OFF — 自動収集は停止中です'}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={insightAutoCollect}
                  onChange={(e) => { setInsightAutoCollect(e.target.checked); setStatus('idle'); }}
                />
                <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* 時刻設定（ONの時のみ表示） */}
            {insightAutoCollect && (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center gap-4">
                  <span className="text-sm font-bold text-slate-700 whitespace-nowrap">収集時刻 (JST)</span>
                  <select
                    value={insightHour}
                    onChange={(e) => { setInsightHour(e.target.value); setStatus('idle'); }}
                    className="px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-200 text-sm text-slate-900 bg-white"
                  >
                    {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map(h => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                  <span className="text-slate-400 font-bold">:</span>
                  <select
                    value={insightMinute}
                    onChange={(e) => { setInsightMinute(e.target.value); setStatus('idle'); }}
                    className="px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-200 text-sm text-slate-900 bg-white"
                  >
                    {['00', '15', '30', '45'].map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <span className="text-xs text-slate-500">※ API負荷軽減のため深夜帯を推奨</span>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* ----------------- セーブボタンセクション ----------------- */}
        <Card className="p-6 bg-slate-50 border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500 font-medium">※設定は「保存」後に自動で通信テストが行われます</span>
            <div className="flex items-center gap-4">
              {status === 'saved' && (
                <span className="flex items-center gap-2 text-emerald-600 text-sm font-bold animate-in fade-in zoom-in duration-300">
                  <CheckCircle2 className="w-5 h-5" />
                  保存・テスト完了
                </span>
              )}
              {status === 'error' && (
                <div className="flex flex-col items-end gap-1">
                  <span className="text-red-500 text-sm font-bold">保存に失敗しました</span>
                  {saveErrorMsg && <span className="text-xs text-red-600 font-mono max-w-[300px] break-all">{saveErrorMsg}</span>}
                </div>
              )}
              <Button
                variant="primary"
                size="lg"
                onClick={handleSave}
                className="min-w-[150px]"
              >
                {status === 'saving' ? '保存中...' : 'すべての設定を保存'}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ApiKeyGuide({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-2">
      <summary className="text-xs text-indigo-600 cursor-pointer hover:text-indigo-800 font-medium list-none [&::-webkit-details-marker]:hidden">
        ▶ 取得方法を見る
      </summary>
      <div className="mt-2 p-3 bg-indigo-50 rounded-lg text-xs text-slate-600 space-y-1 border border-indigo-100 leading-relaxed">
        {children}
        <p className="pt-1 border-t border-indigo-200 mt-1">
          <a href={`${BASE_PATH}/ai-guide#api-keys`} className="text-indigo-600 font-bold hover:underline">→ 詳しいガイドはこちら</a>
        </p>
      </div>
    </details>
  );
}
