'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { BASE_PATH } from '@/lib/constants';
import { Loader2, ExternalLink, Trash2, Video, FileText, Image as ImageIcon, AlertCircle, ChevronDown, ChevronUp, Film } from 'lucide-react';
import { JobStatusBadge } from '@/components/JobStatusBadge';
import type { VideoParameters } from '@/types/video';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

interface MediaItem {
  id: string;
  account_id: string;
  placement: string;
  file_name: string;
  file_url: string;
  content_type: string;
  status: string;
  created_at: string;
  video_parameters?: VideoParameters | null;
}

interface Account {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
}

function FfmpegLogViewer({ mediaId }: { mediaId: string }) {
  const [log, setLog] = useState<string>('読み込み中...');
  
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const fetchLog = async () => {
      try {
        const res = await fetch(`${BASE_PATH}/uploads/logs/${mediaId}.log?t=${Date.now()}`, {
          signal: controller.signal
        });
        if (res.ok) {
          const text = await res.text();
          if (active) setLog(text);
        } else {
          if (active) setLog('ログが見つかりません');
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (active) setLog('通信エラー');
      }
    };
    fetchLog();
    const interval = setInterval(fetchLog, 3000);
    return () => { 
      active = false; 
      clearInterval(interval); 
      controller.abort();
    };
  }, [mediaId]);

  return (
    <div className="mt-2 p-2 bg-slate-900 rounded border border-slate-700">
      <pre className="text-[10px] text-green-400 font-mono whitespace-pre-wrap max-h-32 overflow-y-auto">
        {log}
      </pre>
    </div>
  );
}

export default function AllMediaPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchAccounts();
    fetchMedia();
  }, []);

  const fetchAccounts = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts`);
      const data = await res.json();
      if (data.success) {
        setAccounts(data.data || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchMedia = async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/media-explorer`);
      if (!res.ok) throw new Error('通信エラー');
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setMedia(data.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '不明なエラー');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (item: MediaItem) => {
    const ok = await confirm({
      message: `ファイル「${item.file_name}」を完全に削除しますか？\n(ライブラリや投稿キューからも消えます)`,
      variant: 'danger',
      confirmLabel: '削除する',
    });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: item.id, accountId: item.account_id }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTPエラー: ${res.status}`);
      }
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      fetchMedia();
    } catch (err: unknown) {
      toast.error(`削除エラー: ${err instanceof Error ? err.message : '不明なエラー'}`);
    }
  };

  const handleRetry = async (item: MediaItem) => {
    const ok = await confirm({ message: `ファイル「${item.file_name}」の変換処理を再実行しますか？`, confirmLabel: '再実行する' });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/library/retry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ mediaId: item.id, accountId: item.account_id }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTPエラー: ${res.status}`);
      }
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      toast.success('再処理を開始しました。ステータスが「処理中」に変わります。');
      fetchMedia();
    } catch (err: unknown) {
      toast.error(`再処理エラー: ${err instanceof Error ? err.message : '不明なエラー'}`);
    }
  };

  const toggleLog = (id: string) => {
    setExpandedLogs(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderIcon = (contentType: string) => {
    if (contentType?.startsWith('video')) return <Video className="w-4 h-4 text-purple-500" />;
    if (contentType === 'text/plain') return <FileText className="w-4 h-4 text-slate-400" />;
    return <ImageIcon className="w-4 h-4 text-green-500" />;
  };

  const filteredMedia = selectedAccount === 'all' 
    ? media 
    : media.filter(m => m.account_id === selectedAccount);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <Header
        title="全ファイル一覧 (Media Explorer)"
        subtitle="システム上にアップロードされたすべてのメディアやプレースホルダーを無条件で一覧表示します。"
      />

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-600 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          <span className="font-bold">エラー: {error}</span>
        </div>
      )}

      <Card className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-sm font-medium text-slate-700">アカウント絞り込み:</span>
          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="flex-1 sm:flex-none text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 outline-none focus:border-purple-400 transition-colors"
          >
            <option value="all">すべてのアカウント</option>
            {accounts.map(acc => (
              <option key={acc.id} value={acc.id}>
                {acc.display_name || acc.username || acc.id}
              </option>
            ))}
          </select>
        </div>
        <div className="text-sm text-slate-500">
          表示件数: {filteredMedia.length} 件
        </div>
      </Card>

      <Card className="p-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-10 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mb-2" />
            <p>読み込み中...</p>
          </div>
        ) : filteredMedia.length === 0 ? (
          <div className="text-center p-10 text-slate-500">
            <p>該当するファイルがありません。</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 bg-slate-50 border-b border-slate-200 uppercase">
                <tr>
                  <th className="px-4 py-3">種類 / ファイル名</th>
                  <th className="px-4 py-3">アカウント</th>
                  <th className="px-4 py-3">配置 (Placement)</th>
                  <th className="px-4 py-3">ステータス</th>
                  <th className="px-4 py-3">登録日時</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredMedia.map((item) => {
                  const account = accounts.find(a => a.id === item.account_id);
                  const accountName = account?.display_name || account?.username || item.account_id;
                  const isProcessingOrFailed = item.status === 'processing' || item.status === 'failed';
                  const isExpanded = expandedLogs.has(item.id);

                  return (
                    <React.Fragment key={item.id}>
                      <tr className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${isExpanded ? 'bg-slate-50' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              {renderIcon(item.content_type)}
                              <span className="font-medium text-slate-800 break-all text-sm" title={item.file_name || '名称未設定'}>
                                {item.file_name || '名称未設定'}
                              </span>
                              {item.video_parameters && (
                                <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 text-[10px] font-bold rounded flex items-center gap-1 shrink-0">
                                  <Film className="w-3 h-3" /> 編
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 break-all mt-1 leading-tight" title={item.file_url}>
                              {item.file_url}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 text-xs truncate max-w-[150px]" title={accountName}>
                          <Link href={`/library?accountId=${item.account_id}`} className="hover:text-purple-600 hover:underline flex items-center gap-1 transition-colors" title="このアカウントの投稿管理画面へ">
                            {accountName}
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <span className="bg-slate-100 text-slate-600 px-2 py-1 rounded text-xs font-bold">
                            {item.placement}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <JobStatusBadge status={item.status || 'queued'} />
                            {isProcessingOrFailed && item.content_type.startsWith('video') && (
                              <button 
                                onClick={() => toggleLog(item.id)}
                                className="text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-700 px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors"
                              >
                                ログ
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs">
                          {new Date(item.created_at).toLocaleString('ja-JP')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            {item.file_url && (
                              <a
                                href={item.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 text-blue-500 hover:bg-blue-50 rounded transition-colors"
                                title="別タブでファイルを開く"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                            {item.status !== 'processing' && item.content_type.startsWith('video') && (
                              <button
                                onClick={() => handleRetry(item)}
                                className="p-1.5 text-orange-500 hover:bg-orange-50 rounded transition-colors"
                                title="FFMPEGの再処理（再生成）を実行"
                              >
                                <Video className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => handleDelete(item)}
                              className="p-1.5 text-red-400 hover:bg-red-50 rounded transition-colors"
                              title="強制削除"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50 border-b border-slate-100">
                          <td colSpan={6} className="px-4 py-2 pb-4">
                            <FfmpegLogViewer mediaId={item.id} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
