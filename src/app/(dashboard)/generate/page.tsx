/**
 * AI投稿生成ページ
 * キャプション・リール台本・ハッシュタグをAI生成
 */
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from '@/components/layout/Header';
import { Card, GlowCard } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  Sparkles,
  Wand2,
  Copy,
  Save,
  RefreshCw,
  Search,
  TrendingUp,
  Users,
  Globe,
  Loader2,
  Check,
  ChevronRight,
} from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';

/** 投稿タイプの日英マッピング */
const POST_TYPE_MAP: Record<string, string> = {
  'リール': 'reels',
  'ストーリー': 'story',
  'フィード': 'feed',
  'カルーセル': 'carousel',
};

/** トーン一覧 */
const TONES = ['親しみやすい', 'プロフェッショナル', '教育的', 'エモーショナル', '煽り', 'ストーリーテリング'];

/** パターンラベル */
const PATTERN_LABELS = [
  { label: 'パターンA', type: '教育型' },
  { label: 'パターンB', type: '共感型' },
  { label: 'パターンC', type: '逆張り型' },
];

/** 生成ステップ */
const GENERATION_STEPS = ['リサーチ中...', '分析中...', '生成中...'];

interface Account {
  instagram_id: string;
  username: string;
  display_name?: string;
}

interface GenerationPattern {
  caption: string;
  hashtags: string[];
  hook_type: string;
  expected_strength?: string;
}

interface ResearchSummary {
  self_analysis_count?: number;
  competitor_buzz_count?: number;
  web_trend_count?: number;
}

/**
 * AI投稿生成ページ - Anthropic API連携
 */
export default function GeneratePage() {
  const toast = useToast();

  // アカウント
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  // 入力フォーム
  const [activeType, setActiveType] = useState('リール');
  const [theme, setTheme] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [selectedTone, setSelectedTone] = useState('親しみやすい');
  const [patternCount, setPatternCount] = useState(1);
  const [enableCompetitor, setEnableCompetitor] = useState(true);
  const [enableWebTrend, setEnableWebTrend] = useState(true);

  // 生成状態
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState<GenerationPattern[] | null>(null);
  const [activePattern, setActivePattern] = useState(0);
  const [error, setError] = useState('');
  const [researchSummary, setResearchSummary] = useState<ResearchSummary | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [generationStep, setGenerationStep] = useState(0);

  // 動画台本
  const [videoPrompts, setVideoPrompts] = useState<Record<number, string>>({});
  const [isGeneratingVideoPrompt, setIsGeneratingVideoPrompt] = useState<Record<number, boolean>>({});

  // アカウント一覧取得
  useEffect(() => {
    fetch(`${BASE_PATH}/api/accounts`)
      .then(res => res.json())
      .then(resData => {
        if (resData.success && resData.data) {
          setAccounts(resData.data);
          if (resData.data.length > 0) {
            setSelectedAccountId(resData.data[0].instagram_id);
          }
        }
      })
      .catch(err => console.error('Failed to fetch accounts:', err));
  }, []);

  // 生成処理
  const handleGenerate = useCallback(async () => {
    if (!theme.trim() || isGenerating) return;

    setIsGenerating(true);
    setError('');
    setGenerationResult(null);
    setResearchSummary(null);
    setActivePattern(0);
    setGenerationStep(0);
    setVideoPrompts({});
    setIsGeneratingVideoPrompt({});

    // 進行ステップアニメーション
    const stepInterval = setInterval(() => {
      setGenerationStep(prev => {
        if (prev < GENERATION_STEPS.length - 1) return prev + 1;
        return prev;
      });
    }, 2000);

    try {
      const res = await fetch(`${BASE_PATH}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccountId,
          theme: theme.trim(),
          postType: POST_TYPE_MAP[activeType],
          tone: selectedTone,
          targetAudience: targetAudience.trim(),
          enableCompetitor,
          enableWebTrend,
          patternCount,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || '生成に失敗しました');
      }

      setGenerationResult(data.patterns || []);
      setResearchSummary(data.researchSummary || null);
      if (window.innerWidth < 1024) {
        toast.success('生成が完了しました！画面下部で結果を確認してください。');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '生成中にエラーが発生しました';
      setError(message);
    } finally {
      clearInterval(stepInterval);
      setIsGenerating(false);
    }
  }, [theme, isGenerating, selectedAccountId, activeType, selectedTone, targetAudience, enableCompetitor, enableWebTrend, patternCount, toast]);

  // キャプションコピー
  const handleCopy = useCallback(async () => {
    if (!generationResult || !generationResult[activePattern]) return;
    const pattern = generationResult[activePattern];
    const text = pattern.caption + '\n\n' + pattern.hashtags.join(' ');
    try {
      await navigator.clipboard.writeText(text);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      console.error('コピーに失敗しました');
    }
  }, [generationResult, activePattern]);

  // 動画台本生成
  const handleGenerateVideoPrompt = useCallback(async (patternIndex: number, caption: string) => {
    setIsGeneratingVideoPrompt(prev => ({ ...prev, [patternIndex]: true }));
    try {
      const res = await fetch(`${BASE_PATH}/api/generate/video-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption, theme, accountId: selectedAccountId })
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || '生成に失敗しました');
      }
      setVideoPrompts(prev => ({ ...prev, [patternIndex]: data.prompt }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '失敗しました';
      toast.error('台本生成エラー: ' + msg);
    } finally {
      setIsGeneratingVideoPrompt(prev => ({ ...prev, [patternIndex]: false }));
    }
  }, [theme, selectedAccountId, toast]);

  // 動画台本コピー
  const handleCopyVideoPrompt = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('動画用台本をコピーしました');
    } catch {
      toast.error('コピーに失敗しました');
    }
  }, [toast]);

  // ライブラリに保存
  const handleSaveToLibrary = useCallback(async () => {
    if (!generationResult || !generationResult[activePattern]) return;
    const pattern = generationResult[activePattern];
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caption: pattern.caption + '\n\n' + pattern.hashtags.join(' '),
          accountId: selectedAccountId,
          placement: POST_TYPE_MAP[activeType] || 'feed',
        }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || '保存に失敗しました');
      }
      toast.success('ライブラリに保存しました');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '保存に失敗しました';
      toast.error(message);
    }
  }, [generationResult, activePattern, selectedAccountId, activeType, toast]);

  const currentPattern = generationResult?.[activePattern] || null;

  return (
    <div className="max-w-5xl mx-auto">
      <Header
        title="AI投稿生成"
        subtitle="キャプション・リール台本・ハッシュタグをAIが自動生成"
      />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* 左: 入力フォーム (3/5幅) */}
        <div className="lg:col-span-3 space-y-4">
          <Card className="p-6">
            <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
              <Wand2 className="w-5 h-5 text-purple-400" />
              生成設定
            </h2>

            <div className="space-y-4">
              {/* アカウント選択 */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">対象アカウント</label>
                <select
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all shadow-sm"
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                >
                  {accounts.length === 0 ? (
                    <option value="">アカウントが見つかりません</option>
                  ) : (
                    accounts.map(acc => (
                      <option key={acc.instagram_id} value={acc.instagram_id}>
                        {acc.username} {acc.display_name ? `- ${acc.display_name}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* 投稿タイプ */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">投稿タイプ</label>
                <div className="grid grid-cols-4 gap-2">
                  {['リール', 'ストーリー', 'フィード', 'カルーセル'].map((type) => {
                    const isActive = activeType === type;
                    return (
                      <button
                        key={type}
                        onClick={() => setActiveType(type)}
                        className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                          isActive
                            ? 'text-purple-300 border-purple-500/30 bg-purple-500/10'
                            : 'border-white/[0.08] text-slate-400 hover:text-white hover:border-purple-500/30 hover:bg-purple-500/10'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* テーマ */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  テーマ・トピック <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  placeholder="例: 朝のスキンケアルーティン"
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all shadow-sm"
                />
              </div>

              {/* ターゲット */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">ターゲット</label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="例: 20-30代女性、スキンケア初心者"
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all shadow-sm"
                />
              </div>

              {/* トーン */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">トーン</label>
                <div className="flex flex-wrap gap-2">
                  {TONES.map((tone) => {
                    const isActive = selectedTone === tone;
                    return (
                      <button
                        key={tone}
                        onClick={() => setSelectedTone(tone)}
                        className={`px-3 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                          isActive
                            ? 'text-purple-300 border-purple-500/30 bg-purple-500/10'
                            : 'border-white/[0.06] text-slate-500 hover:text-white hover:border-purple-500/30 hover:bg-purple-500/10'
                        }`}
                      >
                        {tone}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* リサーチオプション */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">リサーチオプション</label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setEnableCompetitor(!enableCompetitor)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                      enableCompetitor
                        ? 'text-purple-300 border-purple-500/30 bg-purple-500/10'
                        : 'border-white/[0.08] text-slate-400 hover:text-white hover:border-purple-500/30'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    競合リサーチ
                  </button>
                  <button
                    onClick={() => setEnableWebTrend(!enableWebTrend)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                      enableWebTrend
                        ? 'text-purple-300 border-purple-500/30 bg-purple-500/10'
                        : 'border-white/[0.08] text-slate-400 hover:text-white hover:border-purple-500/30'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    Webトレンド
                  </button>
                </div>
              </div>

              {/* パターン数 */}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">生成パターン数</label>
                <select
                  value={patternCount}
                  onChange={(e) => setPatternCount(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all shadow-sm"
                >
                  {[1, 2, 3, 4, 5].map(num => (
                    <option key={num} value={num}>{num} パターン</option>
                  ))}
                </select>
              </div>

              {/* エラー表示 */}
              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                  {error}
                </div>
              )}

              {/* 生成ボタン */}
              <Button
                variant="primary"
                size="lg"
                className="w-full mt-2"
                disabled={isGenerating || !theme.trim()}
                onClick={handleGenerate}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" />
                    {patternCount}パターン生成する
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>

        {/* 右: 生成結果プレビュー (2/5幅) */}
        <div className="lg:col-span-2 space-y-4">
          {/* 結果なし & 生成中でない場合：プレースホルダー */}
          {!generationResult && !isGenerating && (
            <GlowCard>
              <h2 className="text-base font-semibold text-white mb-4">生成結果</h2>
              <div className="flex items-center justify-center h-64 text-center">
                <div className="space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto">
                    <Sparkles className="w-8 h-8 text-purple-400/50" />
                  </div>
                  <p className="text-sm text-slate-500">
                    左の設定を入力して<br />「生成する」を押してください
                  </p>
                </div>
              </div>
            </GlowCard>
          )}

          {/* 生成中：ステップ表示 */}
          {isGenerating && (
            <GlowCard>
              <h2 className="text-base font-semibold text-white mb-4">生成中...</h2>
              <div className="flex items-center justify-center h-64">
                <div className="space-y-4 w-full px-4">
                  {GENERATION_STEPS.map((step, i) => {
                    const isActive = generationStep === i;
                    const isDone = generationStep > i;
                    return (
                      <div key={step} className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
                          isDone
                            ? 'bg-emerald-500/20 border border-emerald-500/30'
                            : isActive
                              ? 'bg-purple-500/20 border border-purple-500/30'
                              : 'bg-white/[0.03] border border-white/[0.08]'
                        }`}>
                          {isDone ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : isActive ? (
                            <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-600" />
                          )}
                        </div>
                        <span className={`text-sm ${
                          isDone ? 'text-emerald-400' : isActive ? 'text-purple-300' : 'text-slate-600'
                        }`}>
                          {step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </GlowCard>
          )}

          {/* 生成結果 */}
          {generationResult && generationResult.length > 0 && !isGenerating && (
            <>
              {/* リサーチサマリー */}
              {researchSummary && (
                <Card className="p-4">
                  <h3 className="text-xs font-medium text-slate-400 mb-3 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5" />
                    リサーチ結果
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                      <div className="text-lg font-bold text-purple-300">
                        {researchSummary.self_analysis_count ?? 0}
                      </div>
                      <div className="text-[10px] text-slate-500">自己分析</div>
                    </div>
                    <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                      <div className="text-lg font-bold text-purple-300">
                        {researchSummary.competitor_buzz_count ?? 0}
                      </div>
                      <div className="text-[10px] text-slate-500">競合バズ</div>
                    </div>
                    <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                      <div className="text-lg font-bold text-purple-300">
                        {researchSummary.web_trend_count ?? 0}
                      </div>
                      <div className="text-[10px] text-slate-500">Webトレンド</div>
                    </div>
                  </div>
                </Card>
              )}

              {/* パターンタブ */}
              <div className="flex gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                {generationResult.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setActivePattern(i)}
                    className={`flex-1 px-2 py-2 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                      activePattern === i
                        ? 'text-purple-300 bg-purple-500/10 border border-purple-500/30'
                        : 'text-slate-500 hover:text-white border border-transparent'
                    }`}
                  >
                    {PATTERN_LABELS[i]?.label ?? `案${i + 1}`}
                    <br />
                    <span className="text-[10px] opacity-70">
                      {PATTERN_LABELS[i]?.type ?? ''}
                    </span>
                  </button>
                ))}
              </div>

              {/* アクティブパターン表示 */}
              {currentPattern && (
                <Card className="p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <span className="text-xs font-medium text-purple-400">
                        {PATTERN_LABELS[activePattern]?.label ?? `案${activePattern + 1}`}
                      </span>
                      {currentPattern.hook_type && (
                        <span className="ml-2 text-[10px] text-slate-500">
                          {currentPattern.hook_type}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={handleCopy}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                        title="コピー"
                      >
                        {copySuccess ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={handleSaveToLibrary}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                        title="ライブラリに保存"
                      >
                        <Save className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={handleGenerate}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                        title="再生成"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* キャプション */}
                  <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {currentPattern.caption}
                  </p>

                  {/* ハッシュタグ */}
                  {currentPattern.hashtags && currentPattern.hashtags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {currentPattern.hashtags.map((tag) => (
                        <Badge key={tag} variant="info" size="sm">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {/* 予想強度 */}
                  {currentPattern.expected_strength && (
                    <div className="mt-3 pt-3 border-t border-white/[0.06]">
                      <div className="flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-[11px] text-slate-400">予想強度:</span>
                        <span className="text-[11px] text-emerald-400 font-medium">
                          {currentPattern.expected_strength}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* 動画用台本枠 */}
                  <div className="mt-4 pt-4 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between mb-2">
                       <span className="text-[11px] font-semibold text-slate-300">🎬 外部動画サービス用台本 (Vrew / Fliki 等)</span>
                       {!videoPrompts[activePattern] && (
                         <Button
                           variant="secondary"
                           size="sm"
                           onClick={() => handleGenerateVideoPrompt(activePattern, currentPattern.caption)}
                           disabled={isGeneratingVideoPrompt[activePattern]}
                           className="text-[10px] py-1 h-auto"
                         >
                           {isGeneratingVideoPrompt[activePattern] && <Loader2 className="w-3 h-3 animate-spin mr-1"/>}
                           台本を作成する
                         </Button>
                       )}
                    </div>
                    {videoPrompts[activePattern] && (
                      <div className="relative group">
                        <textarea
                          readOnly
                          value={videoPrompts[activePattern]}
                          className="w-full text-xs text-slate-300 bg-black/20 border border-slate-700 rounded-lg p-3 pr-10 min-h-[100px] focus:outline-none focus:border-purple-500/50 resize-none selection:bg-purple-500/30"
                        />
                        <button
                          onClick={() => handleCopyVideoPrompt(videoPrompts[activePattern])}
                          className="absolute right-2 top-2 p-1.5 rounded-md bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                          title="台本をコピー"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
