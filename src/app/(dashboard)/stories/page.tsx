'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UploadCloud, Film, Image as ImageIcon, FolderOpen, AlertCircle, Trash2, ArrowUp, ArrowDown, Send, Save, Loader2, Clock, Pause, Play, Settings2, ExternalLink, Video } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { retryMediaProcessing } from '@/lib/mediaActions';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

interface Account {
  id: string;
  instagram_id: string;
  username: string | null;
  display_name: string | null;
}

interface MediaItem {
  id: string;
  file_name: string;
  file_url: string;
  content_type: string;
  sort_order: number;
  caption: string | null;
  status?: string;
}

interface ScheduleRule {
  account_id: string;
  rule_type: 'fixed' | 'random';
  fixed_times: string[];
  daily_posts: string;
  active_hours: string;
  enabled: boolean;
}

export default function StoriesPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const placement = 'story';
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [editingCaptionId, setEditingCaptionId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [savingCaption, setSavingCaption] = useState(false);
  const [scheduleRule, setScheduleRule] = useState<ScheduleRule | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [allScheduleRules, setAllScheduleRules] = useState<Record<string, ScheduleRule>>({});
  const [togglingSchedule, setTogglingSchedule] = useState(false);

  // マスタープリセット関連
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [masterTemplate, setMasterTemplate] = useState<ScheduleRule | null>(null);
  const [globalPresets, setGlobalPresets] = useState<ScheduleRule[]>([]);
  const [applyingSchedule, setApplyingSchedule] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // システム共通マスターの読み込み
  useEffect(() => {
    fetch(`${BASE_PATH}/api/schedule?accountId=MASTER_TEMPLATE&placement=feed`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data) {
          setMasterTemplate(data.data);
        }
      });
  }, []);

  const handleApplyMaster = async (selectedMasterRule: Partial<ScheduleRule>) => {
    if (!selectedFolder || !selectedMasterRule) return;
    setApplyingSchedule(true);
    try {
      // placement カラムで直接保存（仮想IDハック廃止）
      const payload = {
        accountId: selectedFolder,
        placement: 'story',
        enabled: true,
        ruleType: selectedMasterRule.rule_type,
        fixedTimes: selectedMasterRule.fixed_times || [],
        dailyPosts: selectedMasterRule.daily_posts || '1日3回',
        activeHours: selectedMasterRule.active_hours || '24時間'
      };
      
      const res = await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        const scheduleData: ScheduleRule = {
          account_id: selectedFolder,
          enabled: true,
          rule_type: selectedMasterRule.rule_type || 'fixed',
          fixed_times: selectedMasterRule.fixed_times || [],
          daily_posts: selectedMasterRule.daily_posts || '1日3回',
          active_hours: selectedMasterRule.active_hours || '24時間'
        };
        setScheduleRule(scheduleData);
        setAllScheduleRules(prev => ({ ...prev, [selectedFolder]: scheduleData }));
        setScheduleModalOpen(false);
        toast.success('スケジュールを保存しました');
      } else {
        toast.error(data.error || 'スケジュールの保存に失敗しました');
      }
    } catch {
      toast.error('エラーが発生しました');
    } finally {
      setApplyingSchedule(false);
    }
  };

  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(r => r.json())
      .then(res => {
        if (res.success && res.data) {
          setAccounts(res.data);
          if (res.data.length > 0) {
            setSelectedFolder(res.data[0].instagram_id);
          }
        }
      })
      .finally(() => setLoadingAccounts(false));
  }, []);

  // 全アカウントのスケジュールルール一括取得（サイドバー表示用）
  useEffect(() => {
    fetch(`${BASE_PATH}/api/schedule`)
      .then(r => r.json())
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const map: Record<string, ScheduleRule> = {};
          for (const rule of res.data) {
            // story を表示
            if (rule.placement === 'story' && !rule.account_id.startsWith('PRESET_') && rule.account_id !== 'MASTER_TEMPLATE') {
              map[rule.account_id] = rule;
            } else if (!map[rule.account_id] && !rule.account_id.startsWith('PRESET_') && rule.account_id !== 'MASTER_TEMPLATE') {
              map[rule.account_id] = rule;
            }
          }
          setAllScheduleRules(map);

          // カスタムプリセットの抽出
          const presets = res.data.filter((r: ScheduleRule & { account_id: string }) => r.account_id && r.account_id.startsWith('PRESET_'));
          setGlobalPresets(presets);
        }
      })
      .catch((err) => console.error('Schedule fetch error:', err));
  }, []);

  useEffect(() => {
    if (!selectedFolder) return;
    loadMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFolder, placement]);

  // スケジュールルール取得
  useEffect(() => {
    if (!selectedFolder) return;
    setLoadingSchedule(true);
    // placement パラメータで直接取得
    fetch(`${BASE_PATH}/api/schedule?accountId=${selectedFolder}&placement=story`)
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          setScheduleRule(res.data || null);
        } else {
          setScheduleRule(null);
        }
      })
      .catch(() => setScheduleRule(null))
      .finally(() => setLoadingSchedule(false));
  }, [selectedFolder]);

  const loadMedia = async () => {
    setLoadingMedia(true);
    try {
      // placement パラメータで直接絞り込み（仮想ID廃止）
      const res = await fetch(`${BASE_PATH}/api/library?accountId=${selectedFolder}&placement=${placement}`);
      if (!res.ok) {
        const text = await res.text();
        setErrorMessage(`一覧取得エラー (${res.status}): ${text.substring(0, 100)}`);
        setLoadingMedia(false);
        return;
      }
      const data = await res.json();
      if (data.success) {
        setMediaList(data.data || []);
      } else {
        setErrorMessage(`APIエラー: ${data.error}`);
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`通信エラー: ${errorMsg}`);
    }
    setLoadingMedia(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    if (!selectedFolder) {
      toast.error('アカウントを選択してください。');
      return;
    }

    setUploading(true);
    try {
      for (let i = 0; i < e.target.files.length; i++) {
        const file = e.target.files[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('accountId', selectedFolder);
        formData.append('placement', placement);

        const res = await fetch(`${BASE_PATH}/api/library/upload`, {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
           const text = await res.text();
           setErrorMessage(`HTTPエラー (${res.status}): 動画や画像が大きすぎませんか？\nサーバー応答: ${text.substring(0, 200)}`);
           break;
        }

        const data = await res.json();
        if (!data.success) {
          setErrorMessage(`アップロード失敗: ${data.error}`);
          break;
        }
      }
      await loadMedia();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`予期せぬ例外: ${errorMsg}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ message: 'このメディアを削除しますか？', variant: 'danger', confirmLabel: '削除する' });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, accountId: selectedFolder })
      });
      if (!res.ok) {
         setErrorMessage(`削除APIのHTTPエラー: ${res.status}`);
         return;
      }
      const data = await res.json();
      if (data.success) {
        loadMedia();
      } else {
        setErrorMessage(`削除エラー: ${data.error}`);
      }
    } catch (err: unknown) {
      const eMsg = err instanceof Error ? err.message : 'Unknown';
      setErrorMessage(`削除通信エラー: ${eMsg}`);
    }
  };

  const handleRetry = async (item: MediaItem) => {
    const ok = await confirm({ message: `ファイル「${item.file_name}」の変換処理を再実行しますか？`, confirmLabel: '再実行する' });
    if (!ok) return;
    try {
      await retryMediaProcessing(item.id, selectedFolder);
      loadMedia();
    } catch (err: unknown) {
      const eMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`再処理エラー: ${eMsg}`);
    }
  };

  const moveOrder = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === mediaList.length - 1) return;

    const newList = [...mediaList];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    const temp = newList[index];
    newList[index] = newList[targetIndex];
    newList[targetIndex] = temp;

    const itemsToUpdate = newList.map((item, idx) => ({ id: item.id, sort_order: idx }));
    setMediaList(newList);

    fetch(`${BASE_PATH}/api/library`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: itemsToUpdate })
    }).catch((err: unknown) => {
      const eMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`順序の保存エラー: ${eMsg}`);
      loadMedia();
    });
  };

  // 今すぐ投稿
  const handlePublishNow = async (mediaId: string) => {
    const ok = await confirm({ message: 'このメディアを今すぐInstagramに投稿しますか？', confirmLabel: '投稿する' });
    if (!ok) return;
    setPublishingId(mediaId);
    try {
      const res = await fetch(`${BASE_PATH}/api/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mediaId }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('投稿が完了しました！');
        loadMedia();
      } else {
        setErrorMessage(`投稿エラー: ${data.error}`);
      }
    } catch {
      setErrorMessage('投稿通信エラー');
    } finally {
      setPublishingId(null);
    }
  };

  // キャプション編集開始
  const startEditCaption = (item: MediaItem) => {
    setEditingCaptionId(item.id);
    setCaptionDraft(item.caption || '');
  };

  // キャプション保存
  const saveCaption = async (mediaId: string) => {
    setSavingCaption(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ id: mediaId, caption: captionDraft }] }),
      });
      const data = await res.json();
      if (data.success) {
        setMediaList(prev => prev.map(m => m.id === mediaId ? { ...m, caption: captionDraft } : m));
        setEditingCaptionId(null);
      } else {
        setErrorMessage(`キャプション保存エラー: ${data.error}`);
      }
    } catch {
      setErrorMessage('キャプション保存通信エラー');
    } finally {
      setSavingCaption(false);
    }
  };

  // 次回配信時間の算出
  const getNextDeliveryInfo = (): string => {
    if (!scheduleRule || !scheduleRule.enabled) return '';

    if (scheduleRule.rule_type === 'fixed') {
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const timeStrings = ((scheduleRule.fixed_times || []) as (string | {time: string})[]).map(t => typeof t === 'string' ? t : t.time).filter(Boolean);
      const times = [...timeStrings].sort();

      for (const t of times) {
        if (!t || !t.includes(':')) continue;
        const [h, m] = t.split(':').map(Number);
        if (h * 60 + m > currentMinutes) {
          return `次回: 本日 ${t}`;
        }
      }
      if (times.length > 0) {
        return `次回: 明日 ${times[0]}`;
      }
      return '配信時間未設定';
    }

    if (scheduleRule.rule_type === 'random') {
      const hoursLabel = scheduleRule.active_hours === '24時間' ? '24時間'
        : scheduleRule.active_hours === '日中のみ (08:00 - 22:00)' ? '日中'
        : scheduleRule.active_hours === '夜間のみ (20:00 - 02:00)' ? '夜間'
        : scheduleRule.active_hours;
      return `次回: ランダム (${hoursLabel})`;
    }

    return '';
  };

  // スケジュールの稼働/停止をワンクリック切替
  const toggleScheduleEnabled = async () => {
    if (!scheduleRule || togglingSchedule) return;
    setTogglingSchedule(true);
    const newEnabled = !scheduleRule.enabled;
    try {
      const res = await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedFolder,
          placement: 'story',
          ruleType: scheduleRule.rule_type,
          fixedTimes: scheduleRule.fixed_times,
          dailyPosts: scheduleRule.daily_posts,
          activeHours: scheduleRule.active_hours,
          enabled: newEnabled,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const updatedRule = { ...scheduleRule, enabled: newEnabled };
        setScheduleRule(updatedRule);
        setAllScheduleRules(prev => ({ ...prev, [selectedFolder]: updatedRule }));
      } else {
        setErrorMessage(`スケジュールの更新に失敗しました: ${data.error}`);
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`通信エラーが発生しました: ${errorMsg}`);
    } finally {
      setTogglingSchedule(false);
    }
  };

  const activeAccount = accounts.find(a => a.instagram_id === selectedFolder);

  return (
    <div className="max-w-7xl mx-auto flex gap-6">
      {/* 左サイド: アカウント一覧 */}
      <div className="w-1/4 shrink-0 space-y-4">
        <h2 className="text-sm font-bold text-slate-700 mb-4 px-2">ストックフォルダ</h2>
        {loadingAccounts ? (
          <p className="text-sm text-slate-400 px-2">読み込み中...</p>
        ) : accounts.length === 0 ? (
          <p className="text-sm text-slate-400 px-2">アカウントがありません。<br/>設定から追加してください。</p>
        ) : (
          accounts.map(folder => {
            const isSelected = selectedFolder === folder.instagram_id;
            return (
              <button
                key={folder.instagram_id}
                onClick={() => setSelectedFolder(folder.instagram_id)}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                  isSelected
                    ? 'bg-purple-50 border-purple-200 shadow-sm text-slate-900 font-bold'
                    : 'bg-white border-slate-100 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <FolderOpen className={`w-4 h-4 shrink-0 ${isSelected ? 'text-purple-600' : 'text-slate-400'}`} />
                  <div className="overflow-hidden">
                    <p className="text-sm truncate">{folder.display_name || folder.username || folder.instagram_id}</p>
                    {folder.username && <p className="text-[10px] text-slate-400 font-normal">@{folder.username}</p>}
                    {/* スケジュール状態ドット */}
                    {allScheduleRules[folder.instagram_id] ? (
                      <p className="flex items-center gap-1 mt-0.5">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${allScheduleRules[folder.instagram_id].enabled ? 'bg-emerald-400' : 'bg-slate-300'}`} />
                        <span className={`text-[10px] font-normal ${allScheduleRules[folder.instagram_id].enabled ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {allScheduleRules[folder.instagram_id].enabled ? '稼働中' : '停止中'}
                        </span>
                      </p>
                    ) : (
                      <p className="flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-slate-200" />
                        <span className="text-[10px] font-normal text-slate-300">未設定</span>
                      </p>
                    )}
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>

      {/* 右サイド: キュー管理 */}
      <div className="w-3/4 flex-1">
        <Header
          title={`ストーリーズ管理: ${activeAccount ? (activeAccount.display_name || activeAccount.username) : '未選択'}`}
          subtitle="ここに入れた順番（上から）でストーリーズとして自動投稿されます"
        />

        {errorMessage && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-xl relative">
            <h3 className="text-sm font-bold text-red-800 mb-2">システムエラーが発生しました</h3>
            <pre className="text-[11px] text-red-900 bg-white p-3 border border-red-100 rounded overflow-x-auto whitespace-pre-wrap select-all font-mono">
              {errorMessage}
            </pre>
            <p className="text-xs text-red-600 mt-2">
              ※このボックスのテキストを選択してコピーし、AIにそのまま貼り付けてください。
            </p>
            {errorMessage.includes('タイムアウト') && (
              <p className="text-xs text-orange-600 font-bold mt-2">
                💡 ヒント: 動画処理タイムアウトが発生した場合、対象メディアの「再生成」ボタン（<Video className="inline w-3 h-3 mx-0.5" />）を押して動画を再変換してから再度投稿をお試しください。
              </p>
            )}
            <button onClick={() => setErrorMessage(null)} className="absolute top-4 right-4 text-red-400 hover:text-red-700 font-bold">
              ✕
            </button>
          </div>
        )}

        {activeAccount && (
          <>
            {/* アップロードボタン */}
            <div className="flex justify-end mb-4">
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                />
                <Button variant="primary" size="md" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  <UploadCloud className="w-4 h-4" />
                  {uploading ? 'アップロード中...' : 'ファイルを追加'}
                </Button>
              </div>
            </div>

            {/* スケジュール専用カード */}
            <Card className="p-4 mb-4">
              {loadingSchedule ? (
                <div className="text-sm text-slate-400 text-center py-2">スケジュール読み込み中...</div>
              ) : scheduleRule ? (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Clock className="w-4 h-4 text-purple-500" />
                    <h3 className="text-sm font-bold text-slate-800">自動配信スケジュール</h3>
                  </div>
                  <div className="grid grid-cols-3 gap-3 mb-3">
                    <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-medium mb-1">ステータス</p>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        scheduleRule.enabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {scheduleRule.enabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                        {scheduleRule.enabled ? '稼働中' : '停止中'}
                      </span>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-medium mb-1">ルール</p>
                      <p className="text-xs text-slate-700 font-medium">
                        {scheduleRule.rule_type === 'fixed'
                          ? `固定: ${((scheduleRule.fixed_times || []) as (string | {time: string})[]).map(t => typeof t === 'string' ? t : t.time).filter(Boolean).join(', ') || '未設定'}`
                          : `ランダム: ${scheduleRule.daily_posts}`}
                      </p>
                      {scheduleRule.rule_type === 'random' && (
                        <p className="text-[10px] text-slate-400 mt-0.5">{scheduleRule.active_hours}</p>
                      )}
                    </div>
                    <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-medium mb-1">次回配信</p>
                      <p className="text-xs text-slate-700 font-medium">
                        {scheduleRule.enabled ? (getNextDeliveryInfo() || '計算中...') : '—'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <button
                      onClick={toggleScheduleEnabled}
                      disabled={togglingSchedule}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                        togglingSchedule
                          ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-wait'
                          : scheduleRule.enabled
                            ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {togglingSchedule ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : scheduleRule.enabled ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      {togglingSchedule ? '処理中...' : scheduleRule.enabled ? '一時停止' : '再開する'}
                    </button>
                    
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setScheduleModalOpen(true)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-700 hover:bg-purple-100 transition-all font-semibold"
                      >
                       <Clock className="w-3.5 h-3.5" />
                       マスターから適用
                      </button>
                      <Link
                        href={`/schedule?account=${selectedFolder}`}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 transition-all font-medium"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        詳細設定を開く
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center">
                      <Clock className="w-4 h-4 text-slate-400" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-700">スケジュール未設定</p>
                      <p className="text-[11px] text-slate-400">自動配信のルールを設定すると、ストックの上から順に自動投稿されます</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setScheduleModalOpen(true)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-700 hover:bg-purple-100 transition-all font-bold shrink-0"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    マスターから適用
                  </button>
                </div>
              )}
            </Card>

            {/* ご利用ガイド */}
            <div className="mb-6 p-4 rounded-xl bg-blue-50 border border-blue-100">
               <h3 className="text-sm font-bold text-blue-900 mb-1">BGM・音源について</h3>
               <p className="text-xs text-blue-800 leading-relaxed">
                 Instagram APIの仕様上、外部から流行りの音楽をつけることはできません。
                 音源が必要な場合は、あらかじめ編集ソフト等で<strong>フリー音源を合成した状態のメディア</strong>をアップロードしてください。
               </p>
            </div>

            {/* リスト */}
            <div className="space-y-3">
              {loadingMedia ? (
                <div className="text-center py-10 text-slate-400">読み込み中...</div>
              ) : mediaList.length === 0 ? (
                <Card className="p-12 text-center border-dashed border-2 shadow-none">
                  <AlertCircle className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-600 font-bold mb-1">ストックが空です</p>
                  <p className="text-xs text-slate-400 mb-4">メディアをアップロードして投稿キューを準備してください。</p>
                  <Button variant="secondary" size="md" onClick={() => fileInputRef.current?.click()}>
                    ファイルを選択
                  </Button>
                </Card>
              ) : (
                <>
                  {mediaList.map((item, index) => {
                    const isVideo = item.content_type?.startsWith('video') || false;
                    const isPublishing = publishingId === item.id;
                    const isEditingCaption = editingCaptionId === item.id;
                    return (
                      <Card key={item.id} className="overflow-hidden bg-white hover:bg-slate-50 transition-colors group">
                        <div className="flex items-stretch">
                          {/* 順番制御 */}
                          <div className="w-10 flex flex-col items-center justify-center bg-slate-100 border-r border-slate-200">
                            <button onClick={() => moveOrder(index, 'up')} disabled={index === 0} className={`p-1 ${index === 0 ? 'opacity-20' : 'text-slate-400 hover:text-slate-800'}`}>
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <div className="text-[10px] font-bold text-slate-400 my-1">
                              {index === 0 ? <span className="bg-purple-100 text-purple-600 px-1 py-0.5 rounded">NEXT</span> : `#${index + 1}`}
                            </div>
                            <button onClick={() => moveOrder(index, 'down')} disabled={index === mediaList.length - 1} className={`p-1 ${index === mediaList.length - 1 ? 'opacity-20' : 'text-slate-400 hover:text-slate-800'}`}>
                              <ArrowDown className="w-4 h-4" />
                            </button>
                          </div>

                          {/* メディアプレビュー */}
                          <div className="w-24 bg-slate-900 relative flex items-center justify-center overflow-hidden border-r border-slate-200 shrink-0">
                            {isVideo ? (
                               <video src={item.file_url} className="w-full h-full object-cover opacity-80" />
                            ) : (
                               <>
                                 {/* eslint-disable-next-line @next/next/no-img-element */}
                                 <img src={item.file_url} alt={item.file_name} className="w-full h-full object-cover opacity-80" />
                               </>
                            )}
                            <div className="absolute inset-0 flex items-center justify-center">
                              {isVideo ? <Film className="w-6 h-6 text-white/50" /> : <ImageIcon className="w-6 h-6 text-white/50" />}
                            </div>
                          </div>

                          {/* 詳細 */}
                          <div className="flex-1 p-4 flex flex-col justify-center min-w-0">
                            <h3 className="text-sm font-bold text-slate-800 truncate mb-1" title={item.file_name}>{item.file_name}</h3>
                            <div className="flex gap-2 mb-2 items-center">
                               <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                 {isVideo ? '動画 (Reels対応)' : '画像'}
                               </span>
                               {isVideo && item.status !== 'processing' && (
                                 <button
                                   onClick={() => handleRetry(item)}
                                   className="text-[10px] text-orange-600 font-bold bg-orange-50 hover:bg-orange-100 px-2 py-0.5 rounded border border-orange-200 flex items-center gap-1 transition-colors ml-2"
                                   title="再生成"
                                 >
                                   <Video className="w-3 h-3" />
                                   再生成
                                 </button>
                               )}
                            </div>
                            {/* キャプション表示/編集 */}
                            {isEditingCaption ? (
                              <div className="flex gap-2 items-end">
                                <textarea
                                  value={captionDraft}
                                  onChange={(e) => setCaptionDraft(e.target.value)}
                                  placeholder="キャプション（投稿文）を入力... #ハッシュタグ も可"
                                  rows={2}
                                  className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-200 resize-none text-slate-800"
                                  autoFocus
                                />
                                <button
                                  onClick={() => saveCaption(item.id)}
                                  disabled={savingCaption}
                                  className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                                  title="保存"
                                >
                                  <Save className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setEditingCaptionId(null)}
                                  className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors text-xs"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => startEditCaption(item)}
                                className="text-left text-xs text-slate-400 hover:text-slate-600 transition-colors truncate"
                              >
                                {item.caption || 'キャプションを追加...'}
                              </button>
                            )}
                          </div>

                          {/* アクション */}
                          <div className="w-28 flex flex-col items-center justify-center gap-2 border-l border-slate-100 px-2">
                            <button
                              onClick={() => handlePublishNow(item.id)}
                              disabled={isPublishing}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                isPublishing
                                  ? 'bg-slate-100 text-slate-400 cursor-wait'
                                  : 'bg-purple-50 text-purple-600 hover:bg-purple-100 border border-purple-200'
                              }`}
                              title="今すぐInstagramに投稿"
                            >
                              {isPublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                              {isPublishing ? '投稿中' : '投稿'}
                            </button>
                            <button
                              onClick={() => handleDelete(item.id)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* スケジュール適用モーダル */}
      {scheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Clock className="w-5 h-5 text-purple-500" />
                マスターパターンの呼び出し（適用）
              </h3>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <p className="text-xs text-slate-500 mb-2">このアカウントに適用するマスター（配信ルール）を選択してください。</p>
              
              <div className="grid grid-cols-1 gap-3">
                {masterTemplate && (
                  <button 
                    onClick={() => handleApplyMaster(masterTemplate)}
                    disabled={applyingSchedule}
                    className="text-left p-4 rounded-xl border-2 text-sm font-bold flex items-center justify-between transition-all border-amber-200 hover:border-amber-400 text-slate-700 hover:bg-amber-50"
                  >
                    <span>システム共通マスター（カスタマイズ済み）</span>
                  </button>
                )}
                {[
                  { id: 'master_random_3', name: 'デフォルト : 1日3回ランダム', rule: { rule_type: 'random' as const, daily_posts: '1日3回', fixed_times: [] } },
                  { id: 'master_random_24', name: 'デフォルト : 1日24回ランダム', rule: { rule_type: 'random' as const, daily_posts: '1日に24回 (1時間おき)', fixed_times: [] } },
                  { id: 'master_fixed_mn', name: 'デフォルト : 朝・夜 固定配信 (08:00, 20:00)', rule: { rule_type: 'fixed' as const, daily_posts: '', fixed_times: ['08:00', '20:00'] } }
                ].map(master => (
                  <button 
                    key={master.id}
                    onClick={() => handleApplyMaster(master.rule)}
                    disabled={applyingSchedule}
                    className="text-left p-4 rounded-xl border-2 text-sm font-bold flex items-center justify-between transition-all border-slate-100 hover:border-slate-300 text-slate-700 hover:bg-slate-50"
                  >
                    {master.name}
                  </button>
                ))}

                {/* ユーザーが作成したカスタムマスター */}
                {globalPresets.filter(p => p.enabled !== false).map(preset => {
                  const presetName = preset.account_id.replace('PRESET_', '');
                  return (
                    <button 
                      key={preset.account_id}
                      onClick={() => handleApplyMaster(preset)}
                      disabled={applyingSchedule}
                      className="text-left p-4 rounded-xl border-2 text-sm font-bold flex items-center justify-between transition-all border-purple-200 hover:border-purple-400 text-purple-700 hover:bg-purple-50"
                    >
                      ✨ カスタム作成：{presetName}
                    </button>
                  );
                })}
              </div>
            </div>
            
            <div className="p-4 border-t border-slate-100 flex justify-end gap-3 bg-slate-50">
              <Button variant="secondary" onClick={() => setScheduleModalOpen(false)}>キャンセル</Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
