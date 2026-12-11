/**
 * アカウント別 DM 自動返信設定ページ
 * パス: /accounts/[id]/dm  (id = accounts.id)
 */
'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BASE_PATH } from '@/lib/constants';

interface DmSettings {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
  dm_auto_reply_enabled: boolean;
  dm_system_prompt: string | null;
  dm_goal: string | null;
  dm_delay_min_minutes: number;
  dm_delay_max_minutes: number;
  dm_max_replies_per_thread: number;
  comment_auto_reply_enabled: boolean;
  comment_reply_keywords: string[];
  comment_dm_template: string | null;
}

interface DiagnoseCheck {
  id: number;
  label: string;
  status: 'ok' | 'ng' | 'warn' | 'unknown';
  detail: string;
  hint?: string;
}

interface DiagnoseResponse {
  success: boolean;
  error?: string;
  checks?: DiagnoseCheck[];
  queue_stats_24h?: { pending: number; processing: number; sent: number; failed: number; skipped: number };
  recent_failures?: Array<{ created_at: string; error_reason: string; attempt_count: number }>;
  recent_inbound?: Array<{ created_at: string; text: string; participant_username: string | null }>;
}

function DiagnosticsPanel({ accountId }: { accountId: string }) {
  const [data, setData] = useState<DiagnoseResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [webhookErr, setWebhookErr] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [tokenSaving, setTokenSaving] = useState(false);
  const [tokenSaveResult, setTokenSaveResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const run = useCallback(async () => {
    setRunning(true);
    setErr(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/dm/diagnose?account_id=${encodeURIComponent(accountId)}`);
      
      let json: DiagnoseResponse | null = null;
      try {
        json = await res.json();
      } catch {
        // もしJSONじゃなかった（HTMLのエラー画面等が返ってきた）場合
        throw new Error(`サーバーから不正な応答がありました (ステータス: ${res.status})。環境変数の設定等でAPIがクラッシュしている可能性があります。サーバーログを確認してください。`);
      }

      if (!res.ok) {
        throw new Error(json?.error || `サーバーエラー (ステータス: ${res.status})`);
      }

      if (!json?.success) {
        throw new Error(json?.error || '診断に失敗しました');
      }
      
      setData(json);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'unknown');
    } finally {
      setRunning(false);
    }
  }, [accountId]);

  const statusIcon = (s: DiagnoseCheck['status']) => {
    if (s === 'ok') return <span className="text-emerald-600 font-bold">✅</span>;
    if (s === 'ng') return <span className="text-red-600 font-bold">❌</span>;
    if (s === 'warn') return <span className="text-amber-600 font-bold">⚠️</span>;
    return <span className="text-slate-400 font-bold">・</span>;
  };

  const statusLabel = (s: DiagnoseCheck['status']) => {
    if (s === 'ok') return 'OK';
    if (s === 'ng') return 'NG';
    if (s === 'warn') return '要確認';
    return '不明';
  };

  const rowBg = (s: DiagnoseCheck['status']) => {
    if (s === 'ng') return 'bg-red-50 border-red-200';
    if (s === 'warn') return 'bg-amber-50 border-amber-200';
    if (s === 'ok') return 'bg-emerald-50 border-emerald-200';
    return 'bg-slate-50 border-slate-200';
  };

  const saveToken = useCallback(async () => {
    if (!tokenInput.trim()) return;
    setTokenSaving(true);
    setTokenSaveResult(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts/${accountId}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenInput.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        setTokenSaveResult({ ok: true, msg: '保存しました。再診断して確認してください。' });
        setTokenInput('');
        setTimeout(() => run(), 1500);
      } else {
        setTokenSaveResult({ ok: false, msg: json.error || '保存失敗' });
      }
    } catch (e) {
      setTokenSaveResult({ ok: false, msg: e instanceof Error ? e.message : '通信エラー' });
    } finally {
      setTokenSaving(false);
    }
  }, [accountId, tokenInput, run]);

  const renderHintDetail = (c: DiagnoseCheck) => {
    if (c.status === 'ok') return null;

    if (c.id === 4 || c.id === 5) {
      const isTokenExpired = c.id === 4;

      return (
        <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg space-y-3">
          <div>
            <p className="text-xs font-bold text-red-700 mb-1">
              {isTokenExpired ? '【対応手順】トークン有効期限切れ / 失効' : '【対応手順】権限不足'}
            </p>
            <p className="text-xs text-red-700">
              {isTokenExpired
                ? 'トークンの有効期限が切れているか、Meta側で無効化されています。'
                : `現在のトークンに instagram_manage_messages 権限がありません。`}
            </p>
          </div>

          {/* Graph API Explorer 手順 */}
          <div className="bg-white border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-1.5">
            <p className="font-bold">📋 Graph API Explorer でトークンを取得する手順</p>
            <ol className="space-y-1.5 ml-1">
              <li className="flex gap-2">
                <span className="shrink-0 font-bold w-4">①</span>
                <span>
                  <a href="https://developers.facebook.com/tools/explorer" target="_blank" rel="noopener noreferrer" className="underline font-bold text-red-900">Graph API Explorer</a> を開く
                </span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-bold w-4">②</span>
                <span>右上の「Metaアプリ」で <strong>BatchJob</strong> を選択</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-bold w-4">③</span>
                <span>「ユーザーまたはページ」ドロップダウンで <strong>「ページアクセストークン」</strong> から管理するInstagramアカウントに対応するFacebookページを選択（例: Ig管理・Ig管理ra など）</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-bold w-4">④</span>
                <span>「Generate Access Token」を押してトークンをコピー</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-bold w-4">⑤</span>
                <span>下のフォームに貼り付けて「保存する」を押す</span>
              </li>
            </ol>
          </div>

          {/* トークン入力フォーム */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-red-700">⑤ ページアクセストークンを貼り付け</p>
            <textarea
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="EAAxxxxxxxx... （ページアクセストークンを貼り付け）"
              rows={3}
              className="w-full text-xs font-mono border border-red-300 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-red-400 bg-white"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!tokenInput.trim() || tokenSaving}
                onClick={saveToken}
                className="inline-flex items-center gap-1 font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-1.5 rounded-lg text-xs transition-all"
              >
                {tokenSaving ? '保存中...' : '保存する →'}
              </button>
              {tokenSaveResult && (
                <span className={`text-xs font-medium ${tokenSaveResult.ok ? 'text-green-700' : 'text-red-700'}`}>
                  {tokenSaveResult.ok ? '✓ ' : '✗ '}{tokenSaveResult.msg}
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }
    if (c.id === 6) {
      return (
        <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <p className="text-xs font-bold text-amber-700 mb-1">【確認】pages_messaging 権限</p>
          <p className="text-xs text-amber-700">Instagram ビジネスログイン方式（OAuthで「Metaでログイン」）を使用している場合は不要です。Facebook ページ直接連携の場合のみ必要です。</p>
        </div>
      );
    }
    if (c.id === 9) {
      return (
        <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <p className="text-xs text-amber-800">
            ⬇️ まず下の <strong>「9.5 Webhook 自動購読」</strong> の状態を確認し、そちらの手順に従ってください。
            項目 9.5 が ✅ になっても24時間以内に受信がない場合は、Instagram から実際に DM を送ってテストしてください。
          </p>
        </div>
      );
    }
    if (c.id === 95) {
      // OAuth未連携（warn）: 連携手順を丁寧に案内
      if (c.status === 'warn') {
        return (
          <div className="mt-2 p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
            <p className="text-xs font-bold text-amber-900">【対応手順】「Metaでログイン」で OAuth 連携が必要です</p>

            <div className="text-xs text-amber-800 bg-amber-100 border border-amber-200 rounded p-2">
              <strong>なぜ必要？</strong><br/>
              このアカウントはまだ「Metaでログイン」を通じた OAuth 連携が完了していません。
              OAuth 連携をすることで、このシステムが Facebook ページのアクセストークンを安全に保管し、
              Webhook の購読登録を自動で行えるようになります。
            </div>

            <div>
              <p className="text-xs font-bold text-amber-900 mb-2">📋 連携手順（所要時間: 約2分）</p>
              <ol className="text-xs text-amber-800 space-y-2 ml-1">
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-amber-900 w-5">①</span>
                  <span>
                    このページ左のサイドメニューから「<strong>設定</strong>」を開く
                    （または下の「設定画面を開く」ボタンをクリック）
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-amber-900 w-5">②</span>
                  <span>
                    設定画面の「Meta API 連携」セクションにある
                    <span className="inline-block mx-1 px-2 py-0.5 bg-blue-600 text-white rounded text-[10px] font-bold">Metaでログイン</span>
                    ボタンをクリックする
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-amber-900 w-5">③</span>
                  <span>
                    Facebook のログイン画面が開くので、Instagram アカウントを管理しているFacebookアカウントでログインし、
                    表示される権限の許可ダイアログで「<strong>続行</strong>」または「<strong>許可</strong>」を押す
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-amber-900 w-5">④</span>
                  <span>
                    アカウント選択画面に自動で戻るので、一覧の中からこのアカウントを探し
                    「<strong>登録する</strong>」ボタンを押す
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-amber-900 w-5">⑤</span>
                  <span>
                    登録完了後、この DM設定画面に戻り「<strong>今すぐチェック</strong>」を押して再診断する。
                    項目 9.5 が「購読済」または「Webhookを自動購読する」ボタン付きに変われば成功
                  </span>
                </li>
              </ol>
            </div>

            <div className="text-xs text-amber-700 bg-white border border-amber-200 rounded p-2">
              <strong>⚠️ うまくいかない場合</strong><br/>
              ・「アカウントが見つかりません」→ Instagram アカウントが Facebook ページと連携されていない可能性があります。
              Instagram アプリ → 設定 → アカウントの種類とツール → 「プロアカウントに切り替え」を行い、Facebook ページとリンクしてからやり直してください。<br/>
              ・権限エラーが出る → Meta App がテスターとして登録されているアカウントのみ連携できます。
            </div>

            <a
              href={`${BASE_PATH}/settings`}
              className="inline-flex items-center gap-1 font-bold text-white bg-amber-500 hover:bg-amber-600 px-4 py-2 rounded-lg text-xs transition-all"
            >
              設定画面を開く（①②から始める）→
            </a>
          </div>
        );
      }

      // OAuth連携済みだが未購読（ng）: 自動購読ボタン
      return (
        <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-xs font-bold text-red-700 mb-1">【対応手順】Webhook 自動購読</p>
          <p className="text-xs text-red-700 mb-3">
            Meta に対する messages / messaging_postbacks / message_reactions の購読を自動登録します。
            下のボタンを押してください。
          </p>
          {webhookErr && (
            <div className="mb-3 p-2 bg-red-100 border border-red-300 rounded-lg text-xs text-red-800">
              <p className="font-bold mb-1">❌ 購読に失敗しました</p>
              <p className="break-all">{webhookErr}</p>
              <p className="mt-1 text-red-700">
                解決しない場合は、設定画面から「Metaでログイン」で再連携すると権限が更新されます。
              </p>
              <a
                href={`${BASE_PATH}/settings`}
                className="inline-block mt-2 font-bold text-red-800 underline text-xs"
              >
                設定画面で再連携する →
              </a>
            </div>
          )}
          <button
            type="button"
            disabled={webhookLoading}
            onClick={async () => {
              setWebhookErr(null);
              setWebhookLoading(true);
              try {
                const res = await fetch(`${BASE_PATH}/api/webhook/subscribe`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ accountId }),
                });
                const json = await res.json();
                if (json.success) {
                  run();
                } else {
                  setWebhookErr(json.error ?? '不明なエラーが発生しました');
                }
              } catch (e) {
                setWebhookErr(e instanceof Error ? e.message : '通信エラーが発生しました');
              } finally {
                setWebhookLoading(false);
              }
            }}
            className="inline-flex items-center gap-2 font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 shadow-md px-4 py-2 rounded-lg transition-all text-xs"
          >
            {webhookLoading ? '購読中...' : 'Webhookを自動購読する →'}
          </button>
          {c.hint && !webhookErr && <p className="text-xs text-red-700 mt-2">{c.hint}</p>}
        </div>
      );
    }

    if (c.hint) {
      return <p className="text-xs text-red-700 mt-1 font-bold">→ {c.hint}</p>;
    }
    return null;
  };

  return (
    <Card className="p-6 mb-4 bg-white border border-slate-200">
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-sm font-bold text-slate-800">DM 疎通チェック</p>
          <p className="text-xs text-slate-500">
            トークン権限・Webhook 受信・キュー処理など 11 項目を確認します。どこで詰まっているか一目で分かります。
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={run} disabled={running}>
          {running ? '診断中...' : '今すぐチェック'}
        </Button>
      </div>

      {err && (
        <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs font-bold">
          {err}
        </div>
      )}

      {data && data.checks && (
        <div className="space-y-2">
          {data.checks.map((c) => (
            <div key={c.id} className={`p-3 rounded-lg border ${rowBg(c.status)}`}>
              <div className="flex items-start gap-2">
                <div className="w-6 text-center">{statusIcon(c.status)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-800">
                      {c.id}. {c.label}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-600">
                      {statusLabel(c.status)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 break-all">{c.detail}</p>
                  {renderHintDetail(c)}
                </div>
              </div>
            </div>
          ))}

          {data.queue_stats_24h && (
            <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-bold text-slate-700 mb-2">直近24hのキュー状態</p>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2 py-1 rounded bg-white border border-slate-300">pending: {data.queue_stats_24h.pending}</span>
                <span className="px-2 py-1 rounded bg-white border border-slate-300">processing: {data.queue_stats_24h.processing}</span>
                <span className="px-2 py-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-700">sent: {data.queue_stats_24h.sent}</span>
                <span className="px-2 py-1 rounded bg-red-100 border border-red-300 text-red-700">failed: {data.queue_stats_24h.failed}</span>
                <span className="px-2 py-1 rounded bg-amber-100 border border-amber-300 text-amber-700">skipped: {data.queue_stats_24h.skipped}</span>
              </div>
            </div>
          )}

          {data.recent_failures && data.recent_failures.length > 0 && (
            <div className="mt-2 p-3 rounded-lg bg-red-50 border border-red-200">
              <p className="text-xs font-bold text-red-700 mb-2">直近の失敗（最大5件）</p>
              <ul className="space-y-1">
                {data.recent_failures.map((f, i) => (
                  <li key={i} className="text-xs text-red-800 break-all">
                    <span className="text-red-500">[{new Date(f.created_at).toLocaleString()}]</span>
                    <span className="ml-1">試行{f.attempt_count}回</span>
                    <span className="ml-1 font-mono">: {f.error_reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.recent_inbound && data.recent_inbound.length > 0 && (
            <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-bold text-slate-700 mb-2">直近の受信メッセージ（最大3件）</p>
              <ul className="space-y-1">
                {data.recent_inbound.map((m, i) => (
                  <li key={i} className="text-xs text-slate-700 break-all">
                    <span className="text-slate-400">[{new Date(m.created_at).toLocaleString()}]</span>
                    {m.participant_username && <span className="ml-1">@{m.participant_username}</span>}
                    <span className="ml-1">: {m.text.slice(0, 100)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!data && !err && !running && (
        <p className="text-xs text-slate-400">「今すぐチェック」を押すと診断を開始します。</p>
      )}
    </Card>
  );
}

export default function AccountDmSettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const accountId = params?.id;

  const [settings, setSettings] = useState<DmSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // コメントキーワードをカンマ区切りの入力文字列として管理するローカル状態
  const [keywordInput, setKeywordInput] = useState<string>('');

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts/${accountId}/dm-settings`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '取得失敗');
      setSettings(json.data);
      // キーワード配列をカンマ区切り文字列に変換して入力欄を初期化
      const kws: string[] = Array.isArray(json.data?.comment_reply_keywords) ? json.data.comment_reply_keywords : [];
      setKeywordInput(kws.join(', '));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unknown');
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async () => {
    if (!settings || !accountId) return;
    setSaving(true);
    setError(null);
    // 保存前にカンマ区切りのキーワード入力を配列に変換してsettingsに反映
    const parsedKeywords = keywordInput
      .split(',')
      .map((k) => k.trim())
      .filter((k) => k.length > 0);
    const currentSettings = { ...settings, comment_reply_keywords: parsedKeywords };
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts/${accountId}/dm-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dm_auto_reply_enabled: currentSettings.dm_auto_reply_enabled,
          dm_system_prompt: currentSettings.dm_system_prompt,
          dm_goal: currentSettings.dm_goal,
          dm_delay_min_minutes: currentSettings.dm_delay_min_minutes,
          dm_delay_max_minutes: currentSettings.dm_delay_max_minutes,
          dm_max_replies_per_thread: currentSettings.dm_max_replies_per_thread,
          comment_auto_reply_enabled: currentSettings.comment_auto_reply_enabled,
          comment_reply_keywords: currentSettings.comment_reply_keywords,
          comment_dm_template: currentSettings.comment_dm_template,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '保存失敗');
      setSettings(json.data);
      // 保存後にキーワード入力欄を返ってきたデータで同期
      const savedKws: string[] = Array.isArray(json.data?.comment_reply_keywords) ? json.data.comment_reply_keywords : [];
      setKeywordInput(savedKws.join(', '));
      setSavedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unknown');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto">
        <Header title="DM自動返信設定" subtitle="読み込み中..." />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="max-w-3xl mx-auto">
        <Header title="DM自動返信設定" subtitle="アカウントが見つかりません" />
        {error && <p className="text-red-500 text-sm">{error}</p>}
      </div>
    );
  }

  const displayName = settings.display_name || settings.username || settings.instagram_id;

  return (
    <div className="max-w-3xl mx-auto">
      <Header
        title="DM自動返信設定"
        subtitle={`@${settings.username || settings.instagram_id} の自動返信キャラ・遅延・上限を管理`}
      />

      <Card className="p-6 mb-4 bg-white border border-slate-200">
        <div className="flex items-center justify-between mb-1">
          <div>
            <p className="text-xs text-slate-500">対象アカウント</p>
            <p className="text-lg font-bold text-slate-900">{displayName}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => router.push('/accounts')}>
            一覧に戻る
          </Button>
        </div>
      </Card>

      <DiagnosticsPanel accountId={settings.id} />

      <Card className="p-6 mb-4 bg-white border border-slate-200">
        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <p className="text-sm font-bold text-slate-800">自動返信を有効化</p>
            <p className="text-xs text-slate-500">OFFの場合、受信DMは保存のみ行い返信しません。</p>
          </div>
          <input
            type="checkbox"
            className="w-5 h-5 accent-purple-600"
            checked={settings.dm_auto_reply_enabled}
            onChange={(e) => setSettings({ ...settings, dm_auto_reply_enabled: e.target.checked })}
          />
        </label>
      </Card>

      <Card className="p-6 mb-4 bg-white border border-slate-200 space-y-5">
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            キャラクター・システムプロンプト
          </label>
          <textarea
            rows={6}
            value={settings.dm_system_prompt || ''}
            onChange={(e) => setSettings({ ...settings, dm_system_prompt: e.target.value })}
            placeholder="例: 親しみやすい20代女性のコスメ紹介アカウントとして、フレンドリーかつ丁寧な口調で返信してください。"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm text-slate-900"
          />
          <p className="text-xs text-slate-500 mt-1">このアカウント固有のキャラ・口調・禁止事項を記述します。</p>
        </div>

        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            会話のゴール
          </label>
          <textarea
            rows={3}
            value={settings.dm_goal || ''}
            onChange={(e) => setSettings({ ...settings, dm_goal: e.target.value })}
            placeholder="例: 相手の興味を引き出しつつ、最終的にプロフィールのLINE登録に誘導する。"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm text-slate-900"
          />
        </div>
      </Card>

      <Card className="p-6 mb-4 bg-white border border-slate-200">
        <p className="text-sm font-bold text-slate-800 mb-3">タイミング・上限制御</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">最小遅延（分）</label>
            <input
              type="number"
              min={1}
              value={settings.dm_delay_min_minutes}
              onChange={(e) => setSettings({ ...settings, dm_delay_min_minutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">最大遅延（分）</label>
            <input
              type="number"
              min={settings.dm_delay_min_minutes}
              value={settings.dm_delay_max_minutes}
              onChange={(e) => setSettings({ ...settings, dm_delay_max_minutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">スレッド返信上限</label>
            <input
              type="number"
              min={1}
              value={settings.dm_max_replies_per_thread}
              onChange={(e) => setSettings({ ...settings, dm_max_replies_per_thread: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          受信後、[最小, 最大] の範囲でランダムな分数だけ遅延して返信します。同一スレッドでの自動返信回数が上限に達すると、以降そのスレッドでは自動返信を行いません。
        </p>
      </Card>

      {/* ── コメント自動返信セクション ── */}
      <Card className="p-6 mb-4 bg-white border border-slate-200 space-y-5">
        <div>
          <p className="text-sm font-bold text-slate-800 mb-1">コメント自動返信（プライベートリプライ）</p>
          <p className="text-xs text-slate-500">
            投稿へのコメントを検知し、そのユーザーへ自動でDM（プライベートリプライ）を送信します。
            コメントから7日以内のみ送信可能です（Meta ポリシー）。
          </p>
        </div>

        {/* 有効/無効トグル */}
        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <p className="text-sm font-bold text-slate-700">コメント自動返信を有効化</p>
            <p className="text-xs text-slate-500">
              OFFの場合、コメントを受信しても自動DMは送信しません。Webhookの購読に &apos;comments&apos; フィールドが必要です。
            </p>
          </div>
          <input
            type="checkbox"
            className="w-5 h-5 accent-purple-600"
            checked={settings.comment_auto_reply_enabled}
            onChange={(e) => setSettings({ ...settings, comment_auto_reply_enabled: e.target.checked })}
          />
        </label>

        {/* キーワードフィルタ */}
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            トリガーキーワード
          </label>
          <input
            type="text"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="例: プレゼント, 詳細, 申し込み"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm text-slate-900"
          />
          <p className="text-xs text-slate-500 mt-1">
            カンマ区切りで入力してください（例: プレゼント, 詳細）。
            <strong>空欄の場合はすべてのコメントが対象</strong>になります。大文字小文字は区別しません。
          </p>
        </div>

        {/* DMテンプレート */}
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            DM固定文テンプレート
          </label>
          <textarea
            rows={4}
            value={settings.comment_dm_template || ''}
            onChange={(e) => setSettings({ ...settings, comment_dm_template: e.target.value })}
            placeholder="例: コメントありがとうございます！詳細をDMでお送りしました。プロフィールのリンクからご確認ください。"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm text-slate-900"
          />
          <p className="text-xs text-slate-500 mt-1">
            設定した場合、AIを使わずこの固定文をそのまま送信します。
            <strong>空欄の場合はAIがコメント内容から自動生成</strong>します。
          </p>
        </div>
      </Card>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs font-bold">
          エラー: {error}
        </div>
      )}
      {savedAt && !error && (
        <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-600 text-xs font-bold">
          保存しました（{new Date(savedAt).toLocaleTimeString()}）
        </div>
      )}

      <div className="flex gap-3 justify-end">
        <Button variant="secondary" onClick={load} disabled={saving}>
          変更を破棄
        </Button>
        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? '保存中...' : '保存'}
        </Button>
      </div>
    </div>
  );
}
