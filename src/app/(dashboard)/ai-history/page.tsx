'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Calculator, Copy, FolderDown, Clock, MoveRight, Loader2, Sparkles, Trash2, Filter } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { BASE_PATH } from '@/lib/constants';

interface Account {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface GenerationPattern {
  label?: string;
  caption?: string;
  hashtags?: string[];
}

interface GenerationHistory {
  id: string;
  account_id: string;
  theme: string;
  post_type: string;
  tone: string | null;
  ai_provider: string;
  ai_model: string;
  generated_patterns: {
    patterns?: Array<GenerationPattern | string>;
    meta?: {
      estimatedCostJpy?: number;
    }
  };
  created_at: string;
}

interface FlattenedPattern {
  itemInfo: GenerationHistory;
  pattern: GenerationPattern | string;
  idx: number;
}

export default function AiHistoryPage() {
  const router = useRouter();
  const [history, setHistory] = useState<GenerationHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingLoading, setSavingLoading] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<string>('');

  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) {
          setAccounts(d.data);
        }
      });
  }, []);

  useEffect(() => {
    setLoading(true);
    const url = selectedAccount
      ? `${BASE_PATH}/api/generate/history?accountId=${selectedAccount}`
      : `${BASE_PATH}/api/generate/history`;

    fetch(url)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) {
          setHistory(d.data);
        }
      })
      .finally(() => setLoading(false));
  }, [selectedAccount]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('クリップボードにコピーしました');
    } catch {
      toast.error('コピーに失敗しました');
    }
  };

  const handleSaveToLibraryAndTranslate = async (
    item: GenerationHistory,
    pattern: GenerationPattern | string,
    patternIndex: number
  ) => {
    const btnId = `${item.id}-${patternIndex}`;
    setSavingLoading(btnId);
    
    const isString = typeof pattern === 'string';
    const baseText = isString ? pattern : (pattern.caption || '');
    const hashtags = isString ? [] : (pattern.hashtags || []);
    
    const finalCaption = hashtags.length > 0 
      ? `${baseText}\n\n${hashtags.join(' ')}` 
      : baseText;

    try {
      const placement = item.post_type === 'feed' ? 'feed' : (item.post_type === 'story' ? 'stories' : 'reels');
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: item.account_id,
          caption: finalCaption,
          placement,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      // 保存完了後、対象のライブラリに移動
      router.push('/library');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '失敗しました';
      toast.error('保存エラー: ' + msg);
      setSavingLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ message: 'この生成履歴を削除しますか？', variant: 'danger', confirmLabel: '削除する' });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/generate/history`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setHistory(prev => prev.filter(h => h.id !== id));
    } catch (err: unknown) {
      toast.error('削除エラー: ' + (err instanceof Error ? err.message : '失敗しました'));
    }
  };

  const totalCost = history.reduce((sum, item) => sum + (item.generated_patterns?.meta?.estimatedCostJpy || 0), 0);

  // パターンをすべてフラットに展開する
  const flattenedPatterns: FlattenedPattern[] = history.flatMap(item => {
    if (!item.generated_patterns?.patterns) return [];
    return item.generated_patterns.patterns.map((pattern, idx) => ({
      itemInfo: item,
      pattern: pattern,
      idx: idx
    }));
  });

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <Header title="AI利用履歴 / アイデアギャラリー" subtitle="AIが生成した全てのアイデアから、最適なものを即座にライブラリへ送信して投稿できます" />

      {/* コストサマリー */}
      <Card className="p-5 bg-gradient-to-br from-purple-50 to-white border-purple-100 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center">
            <Calculator className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-500 mb-1">直近50生成分の推計API利用コスト</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-purple-700">約 {Math.round(totalCost * 100) / 100}</span>
              <span className="text-sm font-bold text-slate-600">円</span>
            </div>
          </div>
        </div>
        <div className="text-right hidden sm:block text-xs text-slate-400 font-medium">
          <p>生成した文章はここにストックされます。</p>
          <p>良いものを発掘して「すぐにライブラリへ送る」から画像を追加しましょう。</p>
        </div>
      </Card>

      {/* フィルター */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-600 bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-sm shrink-0">
          <Filter className="w-4 h-4 text-purple-500" />
          アカウント絞り込み
        </div>
        <select
          value={selectedAccount}
          onChange={(e) => setSelectedAccount(e.target.value)}
          className="flex-1 max-w-sm px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 text-sm font-bold text-slate-700 bg-white shadow-sm"
        >
          <option value="">すべてのアカウント（絞り込み解除）</option>
          {accounts.map(acc => (
            <option key={acc.instagram_id} value={acc.instagram_id}>
              @{acc.username || acc.instagram_id} {acc.display_name ? `(${acc.display_name})` : ''}
            </option>
          ))}
        </select>
      </div>

      {/* 履歴リスト */}
      {loading ? (
        <div className="text-center py-20 text-slate-400 font-bold flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-slate-300" />
          パターンを展開中...
        </div>
      ) : flattenedPatterns.length === 0 ? (
        <Card className="p-16 text-center">
          <Sparkles className="w-12 h-12 text-slate-200 mx-auto mb-4" />
          <p className="text-slate-500 font-bold text-lg">まだAI生成の履歴がありません</p>
          <p className="text-slate-400 text-sm mt-2">AI投稿生成画面からアイデアを作成してください。</p>
        </Card>
      ) : (
        <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
          {flattenedPatterns.map(({ itemInfo, pattern, idx }) => {
            const btnId = `${itemInfo.id}-${idx}`;
            const isStrPat = typeof pattern === 'string';
            const patternText = isStrPat ? pattern : (pattern.caption || '');
            const hashtags = isStrPat ? [] : (pattern.hashtags || []);
            
            const account = accounts.find(a => a.instagram_id === itemInfo.account_id);
            const accountName = account?.username || account?.display_name || itemInfo.account_id;
            
            return (
              <Card key={btnId} className="break-inside-avoid overflow-hidden flex flex-col group border-slate-200 shadow-sm hover:shadow-md hover:border-purple-200 transition-all">
                {/* ヘッダー: メタ情報 */}
                <div className="p-4 bg-slate-50 border-b border-slate-100 flex flex-col gap-2 relative">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" size="sm">{itemInfo.post_type}</Badge>
                      <div className="flex items-center gap-1.5 bg-white px-2 py-0.5 rounded shadow-sm border border-slate-100">
                        {account?.avatar_url && (
                          <div className="w-4 h-4 rounded-full overflow-hidden shrink-0">
                            <Image src={account.avatar_url} alt="" width={16} height={16} className="w-full h-full object-cover" />
                          </div>
                        )}
                        <span className="text-xs font-bold text-slate-700 truncate max-w-[150px]">
                          @{accountName}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-purple-600 bg-purple-100 px-1.5 py-0.5 rounded">
                          PT {idx + 1}
                        </span>
                        {idx === 0 && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDelete(itemInfo.id); }}
                            className="text-slate-400 hover:text-red-500 transition-colors p-1 rounded-full hover:bg-red-50"
                            title="この生成履歴を削除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium">
                        <Clock className="w-3 h-3" />
                        {new Date(itemInfo.created_at).toLocaleString('ja-JP', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                  
                  <h3 className="text-sm font-black text-slate-800 leading-snug mt-2">{itemInfo.theme}</h3>
                </div>

                {/* ボディ: テキスト内容 */}
                <div className="p-5 flex-1 relative">
                  {/* 装飾用クオートアイコンの代わり */}
                  <div className="absolute top-4 left-4 w-1 h-12 bg-purple-100 rounded-full"></div>
                  
                  <div className="pl-3 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto pr-1 stylish-scrollbar">
                    {patternText}
                  </div>
                  
                  {hashtags.length > 0 && (
                     <div className="mt-4 pl-3 flex flex-wrap gap-1.5 pt-4 border-t border-slate-100">
                       {hashtags.map((tag: string) => (
                         <span key={tag} className="text-[11px] text-blue-600 font-medium bg-blue-50 px-2 py-1 rounded-md">
                           {tag}
                         </span>
                       ))}
                     </div>
                  )}
                </div>

                {/* フッター: 強いコールトゥアクション */}
                <div className="p-4 bg-white border-t border-slate-100 flex flex-col gap-2">
                  <button 
                    onClick={() => handleSaveToLibraryAndTranslate(itemInfo, pattern, idx)}
                    disabled={savingLoading === btnId}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-3 rounded-xl font-bold transition-all shadow-sm shadow-purple-200 disabled:opacity-70 disabled:cursor-wait"
                  >
                    {savingLoading === btnId ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> 送信中...</>
                    ) : (
                      <><FolderDown className="w-4 h-4" /> ライブラリへ送り、画像をつける <MoveRight className="w-4 h-4" /></>
                    )}
                  </button>
                  <button 
                     onClick={() => handleCopy(patternText + (hashtags.length > 0 ? `\n\n${hashtags.join(' ')}` : ''))}
                     className="w-full flex items-center justify-center gap-2 bg-slate-50 hover:bg-slate-100 text-slate-600 px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                  >
                     <Copy className="w-3.5 h-3.5" />
                     クリップボードにコピー
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
