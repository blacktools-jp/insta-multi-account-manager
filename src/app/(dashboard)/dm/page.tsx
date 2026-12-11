/**
 * DM スレッド一覧ページ
 * /dm
 *   - すべてのアカウントの最近の DM 会話を一覧表示
 *   - クリックで会話履歴モーダルを開く
 *   - 自動返信の停止/再開をスレッド単位で切り替え可能
 */
'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { RefreshCw, Pause, Play, X } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface Thread {
  id: string;
  account_id: string;
  ig_thread_id: string;
  participant_ig_id: string;
  participant_username: string | null;
  last_message_at: string | null;
  ai_reply_count: number;
  is_stopped: boolean;
  updated_at: string;
  accounts: { instagram_id: string; username: string | null; display_name: string | null } | null;
}

interface Message {
  id: string;
  direction: 'in' | 'out';
  text: string | null;
  is_ai_generated: boolean;
  created_at: string;
  sent_at: string | null;
}

export default function DmListPage() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_PATH}/api/dm/threads?limit=100`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '取得失敗');
      setThreads(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unknown');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadThreads(); }, [loadThreads]);

  const openThread = async (t: Thread) => {
    setSelected(t);
    setMessages([]);
    setMessagesLoading(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/dm/threads/${t.id}/messages?limit=100`);
      const json = await res.json();
      if (json.success) setMessages(json.data);
    } finally {
      setMessagesLoading(false);
    }
  };

  const toggleStop = async (t: Thread, stop: boolean) => {
    const res = await fetch(`${BASE_PATH}/api/dm/threads/${t.id}/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stop }),
    });
    const json = await res.json();
    if (json.success) {
      setThreads(prev => prev.map(p => p.id === t.id ? { ...p, is_stopped: json.data.is_stopped } : p));
      if (selected?.id === t.id) setSelected({ ...t, is_stopped: json.data.is_stopped });
      setError(null);
    } else {
      setError(json.error || '更新失敗');
    }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <Header title="DM 会話一覧" subtitle={`${threads.length} 件のスレッド`} />

      <div className="mb-4 flex justify-end">
        <Button variant="secondary" size="sm" onClick={loadThreads} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          更新
        </Button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs font-bold">
          エラー: {error}
        </div>
      )}

      {loading ? (
        <div className="text-center py-20 text-slate-500">読み込み中...</div>
      ) : threads.length === 0 ? (
        <Card className="p-12 text-center bg-white border border-slate-200">
          <p className="text-slate-500">まだDMスレッドはありません。Webhookが設定され、DMを受信すると一覧に表示されます。</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => {
            const acc = t.accounts;
            return (
              <Card key={t.id} className="p-4 bg-white border border-slate-200 hover:border-purple-300 transition-colors">
                <div className="flex items-center justify-between gap-4">
                  <button
                    onClick={() => openThread(t)}
                    className="flex-1 text-left flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-100 to-pink-100 flex items-center justify-center text-sm font-bold text-purple-600">
                      {(t.participant_username || t.participant_ig_id).charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        @{t.participant_username || t.participant_ig_id}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        via @{acc?.username || acc?.instagram_id || '?'} ・ 最終 {t.last_message_at ? new Date(t.last_message_at).toLocaleString() : '-'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={t.is_stopped ? 'danger' : 'success'}>
                      {t.is_stopped ? '停止中' : '稼働中'}
                    </Badge>
                    <span className="text-[11px] text-slate-500">AI {t.ai_reply_count}回</span>
                    <Button
                      variant={t.is_stopped ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => toggleStop(t, !t.is_stopped)}
                    >
                      {t.is_stopped ? (
                        <><Play className="w-3 h-3" />再開</>
                      ) : (
                        <><Pause className="w-3 h-3" />停止</>
                      )}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-2xl">
              <div>
                <p className="text-xs text-slate-500">会話履歴</p>
                <p className="text-base font-bold text-slate-900">
                  @{selected.participant_username || selected.participant_ig_id}
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-2 bg-slate-50/40">
              {messagesLoading ? (
                <p className="text-center text-slate-400 text-sm">読み込み中...</p>
              ) : messages.length === 0 ? (
                <p className="text-center text-slate-400 text-sm">メッセージがありません</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${m.direction === 'out' ? 'bg-purple-600 text-white' : 'bg-white border border-slate-200 text-slate-900'}`}>
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      <p className={`text-[10px] mt-1 ${m.direction === 'out' ? 'text-purple-200' : 'text-slate-400'}`}>
                        {new Date(m.created_at).toLocaleString()}
                        {m.is_ai_generated && ' ・ AI'}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
