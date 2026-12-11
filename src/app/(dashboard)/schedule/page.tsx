/**
 * 配信ルール設定・予約管理ページ
 * アカウントごとの自動消化ルール（時間・頻度）と予約済み・下書き投稿の管理
 */
'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Clock, Settings2, Play, Pause, Save, Shuffle, Plus, Trash2, BookmarkPlus, CheckCircle2, AlertCircle, CalendarClock, Sparkles, TrendingUp } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface CustomPreset {
  id: string;
  name: string;
  times: { id: string; time: string }[];
}

/** おすすめ投稿時間スロット */
interface BestTimeSlot {
  dayOfWeek: number;
  dayLabel: string;
  hour: number;
  label: string;
  avgER: number;
  avgReach: number;
  count: number;
  score: number;
}

interface TimeSlot {
  id: string;
  time: string;
}

// HTTP環境でも動作するID生成（crypto.randomUUIDはHTTPS必須のため）
function generateId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function SchedulePageContent() {
  const searchParams = useSearchParams();
  const rawParam = searchParams.get('account');
  const router = useRouter();
  const toast = useToast();

  // URLパラメーターがなければ、デフォルトでマスターを開く
  const [selectedAccount, setSelectedAccount] = useState<string>(rawParam || 'MASTER_TEMPLATE');

  // isMaster は選択中のアカウントが MASTER_TEMPLATE か PRESET_ から始まるマスタールールかどうか
  const isMaster = selectedAccount === 'MASTER_TEMPLATE' || (typeof selectedAccount === 'string' && selectedAccount.startsWith('PRESET_'));

  // ============== ルール設定用ステート ==============
  const [activeRuleTab, setActiveRuleTab] = useState<'fixed' | 'random'>('fixed');
  const [times, setTimes] = useState<TimeSlot[]>([{ id: generateId(), time: '19:00' }]);
  const [globalPresets, setGlobalPresets] = useState<{account_id: string; enabled: boolean; rule_type: string; fixed_times: (string | {time: string})[]; daily_posts: string; active_hours: string}[]>([]); // DBの "PRESET_xxx" なルール一覧
  const [dailyPosts, setDailyPosts] = useState('1日3回');
  const [activeHours, setActiveHours] = useState('24時間');
  
  // 保存通知用ステート
  const [showSavedToast, setShowSavedToast] = useState(false);

  const [promptDialog, setPromptDialog] = useState({ isOpen: false });
  const [presetNameInput, setPresetNameInput] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<{ isOpen: boolean; targetId: string | null }>({ isOpen: false, targetId: null });

  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingRule, setLoadingRule] = useState(false);

  // ストックと本日の投稿状況
  const [stats, setStats] = useState({ publishedToday: 0, queuedCount: 0 });
  // プレイスメント(Feed or Story or Reels)
  const [placement] = useState<'feed' | 'reels' | 'story'>('feed');

  // おすすめ投稿時間ステート
  const [bestTimes, setBestTimes] = useState<BestTimeSlot[]>([]);
  const [bestTimesLoading, setBestTimesLoading] = useState(false);
  const [bestTimesInsufficient, setBestTimesInsufficient] = useState(false);
  const [bestTimesMessage, setBestTimesMessage] = useState('');


  // アカウント一覧と全マスタールールの取得
  useEffect(() => {
    // 全ルール（マスタープリセットの抽出）
    fetch(`${BASE_PATH}/api/schedule`)
      .then(r => r.json())
      .then(res => {
        if (res.success && res.data) {
          const presets = res.data.filter((r: {account_id?: string}) => r.account_id && r.account_id.startsWith('PRESET_'));
          setGlobalPresets(presets);
        }
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });
  }, []);

  // 選択されたアカウントが変わったら DBからルール読み込み
  useEffect(() => {
    if (!selectedAccount) return;
    
    // URLも同期する
    if (selectedAccount !== rawParam) {
      router.replace(`/schedule?account=${selectedAccount}`, { scroll: false });
    }

    setLoadingRule(true);

    // placement カラムで直接検索（仮想IDハック廃止）
    const placementParam = isMaster ? 'feed' : placement;
    fetch(`${BASE_PATH}/api/schedule?accountId=${selectedAccount}&placement=${placementParam}`)
      .then(r => r.json())
      .then(res => {
        if (res.success && res.data) {
          const rule = res.data;
          setActiveRuleTab(rule.rule_type || 'fixed');
          setRuleEnabled(rule.enabled !== false);
          setDailyPosts(rule.daily_posts || '1日3回');
          setActiveHours(rule.active_hours || '24時間');
          if (rule.fixed_times && rule.fixed_times.length > 0) {
            setTimes(rule.fixed_times.map((t: string | {time: string}) => ({ id: generateId(), time: typeof t === 'string' ? t : t.time })));
          } else {
            setTimes([{ id: generateId(), time: '19:00' }]);
          }
        } else {
          // 何もない場合は初期化
          setTimes([{ id: generateId(), time: '19:00' }]);
        }
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); })
      .finally(() => setLoadingRule(false));

    // ストック状況を placement ごとに取得
    if (!isMaster) {
      fetch(`${BASE_PATH}/api/stats?accountId=${selectedAccount}&placement=${placement}`)
        .then(r => r.json())
        .then(res => {
          if (res.success) {
            setStats({ publishedToday: res.publishedToday, queuedCount: res.queuedCount });
          }
        })
        .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); });
    } else {
      setStats({ publishedToday: 0, queuedCount: 0 });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccount, placement, globalPresets]);

  // アカウント変更時におすすめ投稿時間を取得
  useEffect(() => {
    if (!selectedAccount || isMaster) {
      // マスターテンプレートやプリセット選択時はアカウント固有のデータなし
      setBestTimes([]);
      setBestTimesInsufficient(false);
      setBestTimesMessage('');
      return;
    }

    setBestTimesLoading(true);
    const accountId = selectedAccount;
    fetch(`${BASE_PATH}/api/analytics/best-times?accountId=${encodeURIComponent(accountId)}`)
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          if (res.insufficient_data) {
            setBestTimesInsufficient(true);
            setBestTimesMessage(res.message || 'データ蓄積中: 10投稿以上で表示されます');
            setBestTimes([]);
          } else {
            setBestTimesInsufficient(false);
            setBestTimesMessage('');
            setBestTimes(res.data || []);
          }
        } else {
          // API エラー時はサイレントに空表示（UXを壊さない）
          setBestTimes([]);
        }
      })
      .catch(() => { setBestTimes([]); })
      .finally(() => setBestTimesLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccount]);

  // 設定の保存（DBへ）
  const handleSaveSettings = async () => {
    if (!selectedAccount) return;
    setSaving(true);
    try {
      // placement カラムで保存（仮想IDハック廃止）
      const res = await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccount,
          placement: isMaster ? 'feed' : placement,
          ruleType: activeRuleTab,
          fixedTimes: times.map(t => t.time),
          dailyPosts,
          activeHours,
          enabled: ruleEnabled,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowSavedToast(true);
        setTimeout(() => setShowSavedToast(false), 3000);
        toast.success('スケジュールを保存しました');
      } else {
        toast.error(`保存エラー: ${data.error}`);
      }
    } catch {
      toast.error('保存通信エラーが発生しました');
    } finally {
      setSaving(false);
    }
  };

  // ============== 時間枠の操作 ==============
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleTimeChange = (id: string, newTime: string) => {
    setTimes(times.map(t => t.id === id ? { ...t, time: newTime } : t));
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const addTimeSlot = () => {
    if (times.length >= 10) return;
    setTimes([...times, { id: generateId(), time: '12:00' }]);
  };

  const removeTimeSlot = (id: string) => {
    if (times.length <= 1) return;
    setTimes(times.filter(t => t.id !== id));
  };

  // ============== グローバルプリセットの操作 ==============
  const applyPreset = (presetTimes: (string | {time: string})[]) => {
    // 互換性のため文字列配列・オブジェクト配列両対応
    const ts = presetTimes.map(t => typeof t === 'string' ? t : t.time);
    setTimes(ts.map(time => ({ id: generateId(), time })));
  };

  const handleOpenPrompt = () => {
    setPresetNameInput('');
    setPromptDialog({ isOpen: true });
  };

  // 新規グローバルマスターとして登録
  const handleSaveCustomPreset = async () => {
    if (!presetNameInput.trim()) return;
    
    // accountId を "PRESET_名前" として DBに保存
    const presetId = `PRESET_${presetNameInput}`;
    
    try {
      const res = await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: presetId,
          placement: 'feed',
          ruleType: activeRuleTab,
          fixedTimes: times.map(t => t.time),
          dailyPosts,
          activeHours,
          enabled: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        // 現在のリストに追加する
        setGlobalPresets([...globalPresets, data.data]);
        toast.success(`共通マスター「${presetNameInput}」を登録しました。`);
      } else {
        toast.error(`登録エラー: ${data.error}`);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    }

    setPromptDialog({ isOpen: false });
  };

  // 既存のプリセット削除ダイアログ
  const handleOpenConfirm = (presetId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDialog({ isOpen: true, targetId: presetId });
  };

  // プリセットの物理削除（APIがない場合はフロント側から消すかAPIを作る）
  // ※ここでは、enabled: false にして表示上消す擬似削除とします（SQL直叩き以外は既存APIを利用）
  const executeRemoveCustomPreset = async () => {
    if (!confirmDialog.targetId) return;
    
    try {
      await fetch(`${BASE_PATH}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: confirmDialog.targetId,
          placement: 'feed',
          enabled: false,  // 無効化で擬似削除
        }),
      });
      // 一覧から削除
      setGlobalPresets(globalPresets.filter(p => p.account_id !== confirmDialog.targetId));
    } catch {}

    setConfirmDialog({ isOpen: false, targetId: null });
  };

  return (
    <div className="max-w-4xl mx-auto">
      <Header
        title="システム共通 プリセット（ひな形）管理"
        subtitle="全アカウントで使い回せる「投稿時間のパターン（朝・夜など）」を作成・編集します。※個別アカウントのスケジュール設定は、サイドメニューの各投稿画面から個別に行ってください。"
      />

      <div className="mb-6 z-20 relative">
        <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">編集するプリセットの選択</label>
        <div className="relative">
          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="w-full sm:w-1/2 px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white text-sm font-medium focus:border-purple-500 focus:ring-2 focus:ring-purple-500/50 appearance-none shadow-lg cursor-pointer transition-all"
          >
            <option value="" className="text-slate-900">-- アカウントを選択してください --</option>
            <optgroup label="システム・カスタム マスター設定">
              <option value="MASTER_TEMPLATE" className="text-purple-600 font-bold border-b border-slate-200">✨ システム共通マスター（基本ひな形）</option>
              {globalPresets.filter(p => p.enabled !== false).map(preset => {
                const presetName = preset.account_id.replace('PRESET_', '');
                return (
                  <option key={preset.account_id} value={preset.account_id} className="text-purple-600 font-bold">
                    ✨ カスタム作成：{presetName}
                  </option>
                );
              })}
            </optgroup>
          </select>
          <div className="absolute right-[50%] sm:right-auto sm:left-[calc(50%-30px)] top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path fillRule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/></svg>
          </div>
        </div>

        {selectedAccount && !isMaster && (
          <div className="mt-4 p-4 bg-purple-500/10 border border-purple-500/20 rounded-xl text-center">
            <p className="text-sm font-bold text-purple-300">
              各アカウントの個別スケジュール設定は、左メニューの「メディアライブラリ（リール）」「フィード投稿」「ストーリー投稿」それぞれの画面からプレイスメントごとに個別に行えるようになりました。
            </p>
          </div>
        )}
      </div>

      {!selectedAccount ? (
        <Card className="p-12 text-center border-dashed border-white/20">
          <CalendarClock className="w-12 h-12 text-slate-500 mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-bold text-slate-300 mb-2">アカウントが選択されていません</h3>
          <p className="text-sm text-slate-500 mb-6">上のドロップダウンからスケジュールを設定したいアカウントを選ぶか、<br/>全アカウントで使い回せる「システム共通マスター」を選択してください。</p>
        </Card>
      ) : (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <Card className="p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-4">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-purple-400" />
                選択中のプリセット：{selectedAccount === 'MASTER_TEMPLATE' ? 'システム共通マスター（基本ひな形）' : selectedAccount.replace('PRESET_', '')}
              </h2>
              <div className="flex gap-2">
                <span className={`px-3 py-1 rounded text-xs font-bold flex items-center gap-1 border ${
                  ruleEnabled
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                    : 'bg-slate-700 text-slate-400 border-slate-600'
                }`}>
                  {ruleEnabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  {ruleEnabled ? '自動配信 稼働中' : '自動配信 停止中'}
                </span>
                <Button variant="secondary" size="sm" onClick={() => setRuleEnabled(!ruleEnabled)}>
                  {ruleEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {ruleEnabled ? '一時停止' : '再開'}
                </Button>
              </div>
            </div>

            {!isMaster && (
              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col">
                  <span className="text-xs text-slate-400 font-bold mb-1">本日の投稿成功数</span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-emerald-400">{stats.publishedToday}</span>
                    <span className="text-xs text-slate-500">件</span>
                  </div>
                </div>
                <div className={`border rounded-xl p-4 flex flex-col transition-all ${stats.queuedCount === 0 ? 'bg-red-500/10 border-red-500/30' : 'bg-white/5 border-white/10'}`}>
                  <span className="text-xs text-slate-400 font-bold mb-1 flex items-center gap-2">
                    待機中のストック（未投稿）
                    {stats.queuedCount === 0 && <span className="text-[10px] bg-red-500 text-white px-2 py-0.5 rounded-full font-bold">ストック切れ</span>}
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className={`text-2xl font-bold ${stats.queuedCount === 0 ? 'text-red-400' : 'text-purple-400'}`}>{stats.queuedCount}</span>
                    <span className="text-xs text-slate-500">件</span>
                  </div>
                  {stats.queuedCount === 0 && (
                    <p className="text-[10px] text-red-300 mt-2">※ストックがないため、時間が来ても投稿は実行されません</p>
                  )}
                </div>
              </div>
            )}

            {loadingRule ? (
              <div className="text-center py-10 text-slate-400">読み込み中...</div>
            ) : !isMaster ? (
              <div className="text-center py-12 px-4 border border-white/10 rounded-xl bg-white/5">
                <AlertCircle className="w-10 h-10 text-slate-400 mx-auto mb-3 opacity-50" />
                <h3 className="text-base font-bold text-slate-300 mb-2">個別設定は専用画面へ移行しました</h3>
                <p className="text-sm text-slate-400 leading-relaxed max-w-md mx-auto">
                  フィード・リール・ストーリーズそれぞれのキュー（ストック）とスケジュールを完全に独立して管理するため、
                  この画面での個別アカウントの設定機能は廃止されました。<br /><br />
                  左メニューの<strong className="text-purple-300">「メディアライブラリ（リール）」</strong><strong className="text-blue-300">「フィード投稿」</strong><strong className="text-orange-300">「ストーリー投稿」</strong>から、それぞれ個別にスケジュールを設定してください。
                </p>
              </div>
            ) : (
              <div className="animate-in fade-in space-y-6">
              {/* ルール選択タブ */}
              <div className="flex bg-white/[0.03] p-1 rounded-xl">
                <button
                  onClick={() => setActiveRuleTab('fixed')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                    activeRuleTab === 'fixed' ? 'bg-purple-500/20 text-purple-300 shadow-sm' : 'text-slate-500 hover:text-white'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  固定時間で投稿（一括）
                </button>
                <button
                  onClick={() => setActiveRuleTab('random')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                    activeRuleTab === 'random' ? 'bg-blue-500/20 text-blue-300 shadow-sm' : 'text-slate-500 hover:text-white'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                  ランダムに投稿
                </button>
              </div>

              <div className="p-6 bg-[#07071a]/50 rounded-xl border border-white/[0.05]">
                {activeRuleTab === 'fixed' ? (
                  <div className="space-y-6 animate-in fade-in">
                    <p className="text-sm text-slate-400">
                      指定した時間に毎日、ストックの上から順番にメディアを自動投稿します。（1日 {times.length} 投稿）
                    </p>

                    {/* プリセット選択・登録 */}
                    <div className="bg-black/20 p-4 rounded-xl border border-white/[0.05]">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-xs font-semibold text-slate-400 flex items-center gap-1">✨ プリセット</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => applyPreset(['19:00', '21:00'])} className="px-3 py-1.5 bg-white/[0.05] hover:bg-purple-500/20 hover:text-purple-300 text-xs text-slate-300 rounded-md border border-white/[0.05] transition-all cursor-pointer">
                          夜のゴールデンタイム (2回)
                        </button>
                        <button onClick={() => applyPreset(['07:00', '12:00', '19:00'])} className="px-3 py-1.5 bg-white/[0.05] hover:bg-blue-500/20 hover:text-blue-300 text-xs text-slate-300 rounded-md border border-white/[0.05] transition-all border-l-2 border-l-blue-500 cursor-pointer">
                          1日3回 (朝・昼・晩)
                        </button>
                        <button onClick={() => applyPreset(['11:30'])} className="px-3 py-1.5 bg-white/[0.05] hover:bg-amber-500/20 hover:text-amber-300 text-xs text-slate-300 rounded-md border border-white/[0.05] transition-all cursor-pointer">
                          ランチ前 (1回)
                        </button>
                        
                        {/* マイプリセット一覧（DB保存されているマスター） */}
                        {globalPresets.filter(p => p.enabled !== false).map((preset) => {
                          const presetName = preset.account_id.replace('PRESET_', '');
                          // 互換性（文字列配列・オブジェクト配列）
                          const presetTimes = ((preset.fixed_times || []) as (string | {time: string})[]).map((t: string | {time: string}) => typeof t === 'string' ? t : t.time);

                          return (
                            <div key={preset.account_id} className="group relative flex items-center">
                              <button 
                                onClick={() => applyPreset(preset.fixed_times)} 
                                className="px-3 py-1.5 bg-purple-500/10 hover:bg-purple-500/30 text-purple-300 text-xs rounded-md border border-purple-500/30 transition-all flex items-center gap-1 pr-6 cursor-pointer font-bold"
                              >
                                <BookmarkPlus className="w-3 h-3 opacity-50" />
                                {presetName} ({presetTimes.length}回)
                              </button>
                              <button 
                                onClick={(e) => handleOpenConfirm(preset.account_id, e)}
                                className="absolute right-1 w-5 h-5 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-red-500/80 hover:text-white text-slate-400 rounded-full transition-all cursor-pointer"
                                title="マスタープリセットを削除"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}

                        {/* 直感的に追加できるボタン */}
                        <button 
                          onClick={handleOpenPrompt}
                          className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-md border border-white/20 transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          新しくパターンを追加
                        </button>
                      </div>
                    </div>

                    {/* 設定済みの配信時間一覧 (Pill形式) */}
                    <div className="mb-6">
                      <label className="block text-xs font-bold text-slate-400 mb-3 flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        確定済みの配信スケジュール ({times.length}枠) / 1日最大10枠
                      </label>
                      <div className="flex flex-wrap gap-3">
                        {times.map((timeSlot) => (
                          <div key={timeSlot.id} className="flex items-center gap-2 bg-gradient-to-r from-purple-500/10 to-blue-500/10 border border-purple-500/20 px-3 py-2 rounded-xl group transition-all hover:bg-purple-500/20 shadow-sm backdrop-blur-sm">
                            <span className="text-purple-300 font-mono text-sm font-bold tracking-wider">{timeSlot.time}</span>
                            <button 
                              onClick={() => removeTimeSlot(timeSlot.id)}
                              disabled={times.length === 1}
                              className={`p-1 rounded-md transition-colors ${times.length === 1 ? 'opacity-20 cursor-not-allowed' : 'text-slate-400 hover:bg-red-500/20 hover:text-red-400 cursor-pointer'}`}
                              title={times.length === 1 ? "最低1つは必要です" : "削除"}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 新規時間の追加 */}
                    {times.length < 10 && (
                      <div className="flex items-center gap-3 bg-white/[0.02] p-4 rounded-xl border border-white/[0.05] shadow-inner">
                        <div className="flex-1">
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">配信時間を追加</label>
                          <input 
                            type="time" 
                            id="new-time-input"
                            defaultValue="12:00"
                            className="w-full sm:w-auto px-4 py-2 rounded-lg bg-white/5 border border-white/[0.1] text-white focus:border-purple-500 focus:bg-white/10 transition-all font-mono" 
                          />
                        </div>
                        <button 
                          onClick={() => {
                            const input = document.getElementById('new-time-input') as HTMLInputElement;
                            if (input && input.value) {
                               const newTimes = [...times, { id: generateId(), time: input.value }];
                               // 時間順にソートして美しく並べる（文字列長依存の不具合防止）
                               newTimes.sort((a,b) => {
                                 const aTime = a.time.padStart(5, '0');
                                 const bTime = b.time.padStart(5, '0');
                                 return aTime.localeCompare(bTime);
                               });
                               setTimes(newTimes);
                            }
                          }}
                          className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white rounded-lg text-sm font-bold flex items-center gap-2 transition-all cursor-pointer shadow-lg mt-4"
                        >
                          <Plus className="w-4 h-4" /> 追加する
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5 animate-in fade-in">
                    <p className="text-sm text-slate-400 mb-4">
                      1日のうちに、指定した回数だけランダムな時間に自動投稿します。アルゴリズム対策に効果的です。
                    </p>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-500 mb-2">1日の投稿回数</label>
                        <select 
                          value={dailyPosts}
                          onChange={(e) => setDailyPosts(e.target.value)}
                          className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 shadow-sm"
                        >
                          <option>1時間に1回 (計24回)</option>
                          <option>1日3回</option>
                          <option>1日1回</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-500 mb-2">稼働時間帯</label>
                        <select 
                          value={activeHours}
                          onChange={(e) => setActiveHours(e.target.value)}
                          className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 shadow-sm"
                        >
                          <option>24時間</option>
                          <option>日中のみ (08:00 - 22:00)</option>
                          <option>夜間のみ (20:00 - 02:00)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 mt-6 items-center">
                {showSavedToast && (
                  <span className="text-emerald-400 text-xs font-bold flex items-center gap-1 animate-in fade-in">
                    <CheckCircle2 className="w-4 h-4" />
                    保存しました
                  </span>
                )}
                <Button variant="primary" size="md" onClick={handleSaveSettings} disabled={saving}>
                  <Save className="w-4 h-4" />
                  {saving ? '保存中...' : 'システム共通マスターとして保存する'}
                </Button>
              </div>
            </div>
          )}

        </Card>

        {/* おすすめ投稿時間パネル（個別アカウント選択時のみ表示） */}
        {!isMaster && selectedAccount && (
          <Card className="p-6 mt-6">
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-amber-400" />
              <h2 className="text-base font-bold text-white">おすすめ投稿時間</h2>
              <span className="text-[10px] text-slate-400 ml-auto">過去180日の投稿インサイトより算出</span>
            </div>

            {bestTimesLoading ? (
              <div className="text-sm text-slate-400 text-center py-4">分析中...</div>
            ) : bestTimesInsufficient ? (
              <div className="flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-200">{bestTimesMessage}</p>
              </div>
            ) : bestTimes.length === 0 ? (
              <div className="text-sm text-slate-500 text-center py-4">データがありません</div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-400 mb-3">エンゲージメント率が高い時間帯（上位{bestTimes.length}枠）</p>
                <div className="flex flex-wrap gap-2">
                  {bestTimes.map((slot, idx) => (
                    <div
                      key={`${slot.dayOfWeek}-${slot.hour}`}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-bold transition-all ${
                        idx === 0
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-white/5 border-white/10 text-slate-300'
                      }`}
                    >
                      {idx === 0 && <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      <span>{slot.label}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                        idx === 0 ? 'bg-amber-400/30 text-amber-300' : 'bg-white/10 text-slate-400'
                      }`}>
                        スコア {slot.score}
                      </span>
                      <span className="text-[10px] text-slate-500">{slot.count}件</span>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 mt-3">
                  ※スコアは最高値を100とした相対値です。サンプル数が少ない場合は参考程度にご利用ください。
                </p>
              </div>
            )}
          </Card>
        )}
      </div>
      )}

      {/* カスタムプロンプトダイアログ */}
      {promptDialog.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 backdrop-blur-sm p-4">
          <Card className="w-full max-w-sm p-6 border border-white/[0.1] shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-4">プリセットを登録</h3>
            <p className="text-xs text-slate-400 mb-4">この時間パターンの名前を入力してください（例：土日スペシャル）</p>
            <input
              type="text"
              autoFocus
              value={presetNameInput}
              onChange={(e) => setPresetNameInput(e.target.value)}
              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 mb-6 focus:border-purple-500 focus:ring-2 focus:ring-purple-200 outline-none shadow-sm"
              placeholder="プリセット名"
            />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setPromptDialog({ isOpen: false })}>キャンセル</Button>
              <Button variant="primary" onClick={handleSaveCustomPreset}>保存</Button>
            </div>
          </Card>
        </div>
      )}

      {/* カスタム確認ダイアログ */}
      {confirmDialog.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preset-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 backdrop-blur-sm p-4"
        >
          <Card className="w-full max-w-sm p-6 border border-red-500/20 shadow-2xl">
            <h3 id="preset-delete-title" className="text-lg font-bold text-white mb-4">プリセットの削除</h3>
            <p className="text-sm text-slate-300 mb-6">このプリセットを削除してよろしいですか？</p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirmDialog({ isOpen: false, targetId: null })}>キャンセル</Button>
              <Button className="bg-red-500 hover:bg-red-600 text-white border-transparent" onClick={executeRemoveCustomPreset}>削除する</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function SchedulePage() {
  return (
    <Suspense fallback={<div className="text-white text-center p-10">Loading...</div>}>
      <SchedulePageContent />
    </Suspense>
  );
}
