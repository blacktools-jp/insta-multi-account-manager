'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { RemotionSettingsModal } from '@/components/RemotionSettingsModal';
import { JobStatusBadge } from '@/components/JobStatusBadge';
import type { VideoParameters } from '@/types/video';
import { UploadCloud, Film, Image as ImageIcon, FolderOpen, AlertCircle, Trash2, ArrowUp, ArrowDown, Send, Save, Loader2, Clock, Pause, Play, Settings2, ExternalLink, Clapperboard, Edit2, Video, CheckCircle2, XCircle, Clock3 } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { retryMediaProcessing } from '@/lib/mediaActions';
import { Thumbnail } from '@remotion/player';
import { PreviewComposition } from '@/components/video-editor/PreviewComposition';
import { DEFAULT_VIDEO_PARAMS, VIDEO_CONSTANTS, calculateTotalDuration } from '@/types/video';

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
  video_parameters?: VideoParameters | null;
  /** 承認状態: approved / pending / rejected */
  approval_status?: string;
  /** 却下理由 */
  rejection_reason?: string | null;
}

/** ログインユーザーのセッション情報（ロール取得用） */
interface SessionInfo {
  userId: string | null;
  role: string | null;
}

interface ScheduleRule {
  account_id: string;
  rule_type: 'fixed' | 'random';
  fixed_times: string[];
  daily_posts: string;
  active_hours: string;
  enabled: boolean;
}

// --- 処理中サムネイルコンポーネント（ログ表示付き） ---
function ProcessingThumbnail({ item }: { item: MediaItem }) {
  const [logContent, setLogContent] = useState<string>('');

  useEffect(() => {
    const fetchLog = async () => {
      try {
        const res = await fetch(`${BASE_PATH}/uploads/logs/${item.id}.log?t=${Date.now()}`);
        if (res.ok) {
          const text = await res.text();
          const lines = text.split('\n').filter(Boolean);
          // FFMPEGの進行状況がわかるように最後の方の行を抽出
          setLogContent(lines.slice(-4).join('\n'));
        }
      } catch {}
    };
    
    fetchLog();
    const interval = setInterval(fetchLog, 2000);
    return () => clearInterval(interval);
  }, [item.id]);

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 relative overflow-hidden group">
      <Loader2 className="w-6 h-6 text-purple-400 animate-spin mb-1 z-10" />
      <span className="text-[10px] text-purple-300 font-medium text-center z-10 bg-slate-900/50 px-2 rounded">最適化中...</span>
      
      {logContent && (
        <div className="absolute bottom-0 left-0 w-full bg-black/80 p-1 border-t border-slate-700 h-1/2 overflow-hidden flex flex-col justify-end">
          <pre className="text-[7px] text-green-400 font-mono whitespace-pre-wrap break-all leading-[1.2]">
            {logContent}
          </pre>
        </div>
      )}
    </div>
  );
}

function ErrorThumbnail({ item, onRetry }: { item: MediaItem; onRetry?: () => void }) {
  const [logContent, setLogContent] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    const fetchLog = async () => {
      try {
        const res = await fetch(`${BASE_PATH}/uploads/logs/${item.id}.log?t=${Date.now()}`, {
          signal: controller.signal
        });
        if (res.ok) {
          const text = await res.text();
          const lines = text.split('\n').filter(Boolean);
          setLogContent(lines.slice(-6).join('\n'));
        } else {
          setLogContent('ログファイルが見つかりません');
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setLogContent('ログ取得エラー');
      }
    };
    fetchLog();
    return () => controller.abort();
  }, [item.id]);

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-red-950 relative overflow-hidden group">
      <AlertCircle className="w-6 h-6 text-red-500 mb-1 z-10" />
      <span className="text-[10px] text-red-300 font-bold text-center z-10 bg-black/50 px-2 rounded mb-2">処理失敗</span>
      
      {logContent && (
        <div className="absolute bottom-0 left-0 w-full bg-black/90 p-1.5 border-t border-red-900 h-[60%] overflow-y-auto flex flex-col">
          <pre className="text-[8px] text-red-400 font-mono whitespace-pre-wrap break-all leading-[1.2]">
            {logContent}
          </pre>
        </div>
      )}

      {onRetry && (
        <button
          onClick={(e) => { e.stopPropagation(); onRetry(); }}
          className="absolute top-2 right-2 z-20 bg-orange-600 hover:bg-orange-500 text-white p-1.5 rounded-full shadow-lg transition-colors"
          title="再処理を実行"
        >
          <Video className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function MediaThumbnail({ item, onRetry }: { item: MediaItem; onRetry?: () => void }) {
  if (item.status === 'processing') {
    return <ProcessingThumbnail item={item} />;
  }
  if (item.status === 'failed') {
    return <ErrorThumbnail item={item} onRetry={onRetry} />;
  }

  const isVideo = item.content_type?.startsWith('video') || false;

  if (isVideo) {
    const params = item.video_parameters || DEFAULT_VIDEO_PARAMS;
    const totalDuration = calculateTotalDuration(params);

    return (
      <div className="w-full h-full relative pointer-events-none overflow-hidden">
        <Thumbnail
          component={PreviewComposition}
          compositionWidth={270}
          compositionHeight={480}
          frameToDisplay={Math.max(0, Math.min(15, totalDuration - 1))} // 0.5秒目（尺が短い場合は末尾）
          durationInFrames={totalDuration}
          fps={VIDEO_CONSTANTS.FPS}
          inputProps={{
            params: params,
            mediaUrl: item.file_url,
            mediaType: 'video'
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </div>
    );
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={item.file_url} alt={item.file_name} className="w-full h-full object-cover" />;
}

export default function ReelsPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const placement = 'reels';
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [uploading, setUploading] = useState(false);

  // ログインユーザーのセッション情報（ロール判定用）
  const [session, setSession] = useState<SessionInfo>({ userId: null, role: null });
  // 承認操作中の投稿 ID
  const [approvingId, setApprovingId] = useState<string | null>(null);
  // 一括操作用に選択中の承認待ち投稿 ID 集合
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<Set<string>>(new Set());
  // 一括操作の実行中フラグ
  const [bulkProcessing, setBulkProcessing] = useState(false);
  /** ファイル名→進捗(0〜100)のマップ */
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [editingCaptionId, setEditingCaptionId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [savingCaption, setSavingCaption] = useState(false);
  const [scheduleRule, setScheduleRule] = useState<ScheduleRule | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [allScheduleRules, setAllScheduleRules] = useState<Record<string, ScheduleRule>>({});
  const [togglingSchedule, setTogglingSchedule] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null);

  useEffect(() => {
    if (!previewMedia) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewMedia(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [previewMedia]);

  // マスタープリセット関連
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [masterTemplate, setMasterTemplate] = useState<ScheduleRule | null>(null);
  const [globalPresets, setGlobalPresets] = useState<ScheduleRule[]>([]);
  const [applyingSchedule, setApplyingSchedule] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  // Remotion動画パラメータ関連
  const [editingVideoParamsId, setEditingVideoParamsId] = useState<string | null>(null);
  const [editingVideoParams, setEditingVideoParams] = useState<VideoParameters | null>(null);

  const [ffmpegMode, setFfmpegMode] = useState('balanced');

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
        placement: 'reels',
        enabled: true,
        ruleType: selectedMasterRule.rule_type || 'fixed',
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

  // ログインセッション（ロール取得）
  useEffect(() => {
    fetch(`${BASE_PATH}/api/auth/session`, { credentials: 'same-origin' })
      .then(r => r.json())
      .then(data => {
        setSession({ userId: data.user?.id ?? null, role: data.role ?? null });
      })
      .catch(() => undefined);
  }, []);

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
            // reels を表示
            if (rule.placement === 'reels' && !rule.account_id.startsWith('PRESET_') && rule.account_id !== 'MASTER_TEMPLATE') {
              map[rule.account_id] = rule;
            } else if (!map[rule.account_id] && !rule.account_id.startsWith('PRESET_') && rule.account_id !== 'MASTER_TEMPLATE') {
              map[rule.account_id] = rule;
            }
          }
          setAllScheduleRules(map);

          // カスタムプリセットの抽出
          const presets = res.data.filter((r: ScheduleRule) => r.account_id && r.account_id.startsWith('PRESET_'));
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
    fetch(`${BASE_PATH}/api/schedule?accountId=${selectedFolder}&placement=reels`)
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

  // 処理中のアイテムがある場合は自動ポーリング
  useEffect(() => {
    const hasProcessing = mediaList.some(item => item.status === 'processing');
    if (!hasProcessing) return;
    
    const timer = setInterval(() => {
      loadMedia();
    }, 3000);
    
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaList, selectedFolder]);


  /**
   * XHR ベースのアップロード処理（進捗表示対応）
   * ページ離脱警告も追加
   */
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    if (!selectedFolder) {
      toast.error('アカウントを選択してください。');
      return;
    }

    const files = Array.from(e.target.files);
    setUploading(true);
    setUploadProgress({});

    // 離脱警告を追加
    const handleBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('accountId', selectedFolder);
        formData.append('placement', placement);
        formData.append('ffmpegMode', ffmpegMode);

        // XHR で進捗を取得
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();

          xhr.upload.addEventListener('progress', (event) => {
            if (event.lengthComputable) {
              const pct = Math.round((event.loaded / event.total) * 100);
              setUploadProgress(prev => ({ ...prev, [file.name]: pct }));
            }
          });

          xhr.addEventListener('load', () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                const data = JSON.parse(xhr.responseText);
                if (!data.success) {
                  reject(new Error(data.error || 'アップロード失敗'));
                } else {
                  setUploadProgress(prev => ({ ...prev, [file.name]: 100 }));
                  resolve();
                }
              } catch {
                reject(new Error('レスポンスのパースに失敗しました'));
              }
            } else {
              reject(new Error(`HTTPエラー (${xhr.status}): 動画や画像が大きすぎませんか？`));
            }
          });

          xhr.addEventListener('error', () => reject(new Error('通信エラーが発生しました')));
          xhr.addEventListener('abort', () => reject(new Error('アップロードがキャンセルされました')));

          xhr.open('POST', `${BASE_PATH}/api/library/upload`);
          xhr.send(formData);
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : '不明なエラー';
          setErrorMessage(`アップロード失敗（${file.name}）: ${msg}`);
        });
      }
      await loadMedia();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : '不明なエラー';
      setErrorMessage(`予期せぬ例外: ${errorMsg}`);
    } finally {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploading(false);
      setUploadProgress({});
    }
  };

  const handleReplaceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !replaceTargetId) return;
    
    setUploading(true);
    try {
      const file = e.target.files[0];
      const formData = new FormData();
      formData.append('file', file);
      formData.append('accountId', selectedFolder);
      formData.append('placement', placement);
      formData.append('replaceId', replaceTargetId);
      formData.append('ffmpegMode', ffmpegMode);

      const res = await fetch(`${BASE_PATH}/api/library/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        throw new Error(`Upload failed: ${res.status}`);
      }
      
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error);
      }

      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
      setReplaceTargetId(null);
      await loadMedia();
    } catch (err: unknown) {
      toast.error('エラー: ' + (err instanceof Error ? err.message : '添付に失敗しました'));
    } finally {
      setUploading(false);
    }
  };

  /** 投稿を承認する（admin/owner のみ） */
  const handleApprove = async (item: MediaItem) => {
    const ok = await confirm({
      title: '投稿を承認しますか？',
      message: `「${item.file_name}」を承認します。承認すると自動投稿キューに追加されます。`,
      confirmLabel: '承認する',
    });
    if (!ok) return;

    setApprovingId(item.id);
    try {
      const res = await fetch(`${BASE_PATH}/api/library/approval`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, action: 'approve' }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('投稿を承認しました');
        loadMedia();
      } else {
        toast.error(data.error || '承認に失敗しました');
      }
    } catch {
      toast.error('承認の通信エラーが発生しました');
    } finally {
      setApprovingId(null);
    }
  };

  /** 投稿を却下する（admin/owner のみ）— 理由入力ダイアログ */
  const handleReject = async (item: MediaItem) => {
    // 却下理由を prompt で取得（ConfirmDialog に input がないため）
    const reason = window.prompt(
      `「${item.file_name}」を却下します。\n\n却下理由を入力してください（必須）:`,
    );
    if (reason === null) return; // キャンセル
    if (reason.trim() === '') {
      toast.error('却下理由を入力してください');
      return;
    }

    setApprovingId(item.id);
    try {
      const res = await fetch(`${BASE_PATH}/api/library/approval`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, action: 'reject', reason }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('投稿を却下しました');
        loadMedia();
      } else {
        toast.error(data.error || '却下に失敗しました');
      }
    } catch {
      toast.error('却下の通信エラーが発生しました');
    } finally {
      setApprovingId(null);
    }
  };

  /** 承認待ち投稿の選択チェックボックスをトグルする */
  const toggleApprovalSelect = (id: string) => {
    setSelectedApprovalIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /**
   * 一括操作の共通ヘルパー。
   * 選択中IDに対して単一操作の非同期関数を Promise.allSettled で並列実行し、
   * 成功/失敗件数を Toast で通知する。サーバーAPI本体は変更せず、既存の
   * 単一操作APIをフロントから複数回呼び出す方式（禁止ファイル回避）。
   */
  const runBulk = async (
    ids: string[],
    action: (id: string) => Promise<void>,
    labels: { successUnit: string; failUnit: string },
  ) => {
    setBulkProcessing(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => action(id)));
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      const ngCount = results.length - okCount;
      if (okCount > 0) toast.success(`${okCount}件を${labels.successUnit}しました`);
      if (ngCount > 0) toast.error(`${ngCount}件の${labels.failUnit}に失敗しました`);
      setSelectedApprovalIds(new Set());
      await loadMedia();
    } finally {
      setBulkProcessing(false);
    }
  };

  /** 単一投稿の承認API呼び出し（一括処理の1単位）。失敗時は例外を投げる。 */
  const approveOne = async (id: string) => {
    const res = await fetch(`${BASE_PATH}/api/library/approval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'approve' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || '承認に失敗');
  };

  /** 選択した承認待ち投稿を一括承認する */
  const handleBulkApprove = async () => {
    const ids = Array.from(selectedApprovalIds);
    if (ids.length === 0) return;
    const ok = await confirm({
      title: '一括承認の確認',
      message: `選択した${ids.length}件の投稿を承認します。承認すると自動投稿キューに追加されます。`,
      confirmLabel: `${ids.length}件を承認する`,
    });
    if (!ok) return;
    await runBulk(ids, approveOne, { successUnit: '承認', failUnit: '承認' });
  };

  /** 選択した承認待ち投稿を一括却下する（共通の却下理由を入力） */
  const handleBulkReject = async () => {
    const ids = Array.from(selectedApprovalIds);
    if (ids.length === 0) return;
    const reason = window.prompt(
      `選択した${ids.length}件の投稿を却下します。\n\n共通の却下理由を入力してください（必須）:`,
    );
    if (reason === null) return;
    if (reason.trim() === '') {
      toast.error('却下理由を入力してください');
      return;
    }
    await runBulk(
      ids,
      async (id) => {
        const res = await fetch(`${BASE_PATH}/api/library/approval`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'reject', reason }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || '却下に失敗');
      },
      { successUnit: '却下', failUnit: '却下' },
    );
  };

  /** 選択した承認待ち投稿を一括削除する */
  const handleBulkDelete = async () => {
    const ids = Array.from(selectedApprovalIds);
    if (ids.length === 0) return;
    const ok = await confirm({
      title: '一括削除の確認',
      message: `選択した${ids.length}件の投稿を削除します。この操作は取り消せません。`,
      variant: 'danger',
      confirmLabel: `${ids.length}件を削除する`,
    });
    if (!ok) return;
    await runBulk(
      ids,
      async (id) => {
        const res = await fetch(`${BASE_PATH}/api/library`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, accountId: selectedFolder }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || '削除に失敗');
      },
      { successUnit: '削除', failUnit: '削除' },
    );
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ message: 'このメディアを削除しますか？', variant: 'danger', confirmLabel: '削除する' });
    if (!ok) return;
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id, accountId: selectedFolder }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTPエラー: ${res.status}`);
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

    (async () => {
      try {
        await fetch(`${BASE_PATH}/api/library`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ items: itemsToUpdate, accountId: selectedFolder }),
        });
      } catch (err: unknown) {
        const eMsg = err instanceof Error ? err.message : '不明なエラー';
        setErrorMessage(`順序の保存エラー: ${eMsg}`);
        loadMedia();
      }
    })();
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
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: [{ id: mediaId, caption: captionDraft }], accountId: selectedFolder }),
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

  /** video_parameters 保存（JITキーフェッチ） */
  const saveVideoParams = async (mediaId: string, params: VideoParameters) => {
    const res = await fetch(`${BASE_PATH}/api/library`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [{ id: mediaId, video_parameters: params }],
        accountId: selectedFolder,
      }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || '保存に失敗しました');

    setEditingVideoParamsId(null);
    loadMedia();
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
          placement: 'reels',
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
    <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6">
      {/* 左サイド: アカウント一覧（モバイルでは上段に表示） */}
      <div className="w-full lg:w-1/4 shrink-0 space-y-4">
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

      {/* 右サイド: キュー管理（モバイルでは下段に表示） */}
      <div className="w-full lg:w-3/4 flex-1">
        <Header
          title={`リール管理: ${activeAccount ? (activeAccount.display_name || activeAccount.username) : '未選択'}`}
          subtitle="ここに入れた順番（上から）でリールとして自動投稿されます"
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
            <div className="flex justify-end items-center gap-3 mb-4">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 shadow-sm">
                <span className="text-[10px] text-slate-500 font-medium">動画アップロード設定:</span>
                <select
                  value={ffmpegMode}
                  onChange={(e) => setFfmpegMode(e.target.value)}
                  className="text-xs bg-transparent text-slate-700 font-medium outline-none cursor-pointer"
                >
                  <option value="fast">高速 (低画質)</option>
                  <option value="balanced">標準 (推奨)</option>
                  <option value="high-quality">高品質 (時間がかかります)</option>
                </select>
              </div>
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

            {/* ファイルごとのアップロード進捗表示 */}
            {uploading && Object.keys(uploadProgress).length > 0 && (
              <div className="mb-4 p-4 bg-purple-50 border border-purple-100 rounded-xl space-y-2">
                <p className="text-xs font-bold text-purple-700 mb-2">アップロード中... ページを閉じないでください</p>
                {Object.entries(uploadProgress).map(([fileName, pct]) => (
                  <div key={fileName}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-slate-600 truncate max-w-[80%]">{fileName}</span>
                      <span className="text-xs font-bold text-purple-700">{pct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-1.5">
                      <div
                        className="bg-purple-500 h-1.5 rounded-full transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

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

            {/* 承認待ち一括操作ツールバー（admin/owner かつ承認待ちが存在する場合のみ） */}
            {(() => {
              const canApprove = session.role === 'owner' || session.role === 'admin';
              const pendingIds = mediaList.filter((m) => m.approval_status === 'pending').map((m) => m.id);
              if (!canApprove || pendingIds.length === 0) return null;
              // 現在のリストに存在する承認待ちIDのうち選択されている件数
              const selectedCount = pendingIds.filter((id) => selectedApprovalIds.has(id)).length;
              const allSelected = selectedCount > 0 && selectedCount === pendingIds.length;
              return (
                <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-bold text-amber-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      aria-label="承認待ちをすべて選択"
                      onChange={(e) => {
                        setSelectedApprovalIds(e.target.checked ? new Set(pendingIds) : new Set());
                      }}
                      className="w-4 h-4 accent-amber-600"
                    />
                    承認待ちをすべて選択
                  </label>
                  <span className="text-xs text-amber-700">
                    {selectedCount > 0 ? `${selectedCount}件を選択中` : `承認待ち ${pendingIds.length}件`}
                  </span>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      onClick={handleBulkApprove}
                      disabled={selectedCount === 0 || bulkProcessing}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {bulkProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      一括承認
                    </button>
                    <button
                      onClick={handleBulkReject}
                      disabled={selectedCount === 0 || bulkProcessing}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-red-600 border border-red-200 hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      一括却下
                    </button>
                    <button
                      onClick={handleBulkDelete}
                      disabled={selectedCount === 0 || bulkProcessing}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      一括削除
                    </button>
                  </div>
                </div>
              );
            })()}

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
                    const isPreviewable = !!item.file_url && item.file_name !== 'text_draft.txt';
                    const isPending = item.approval_status === 'pending';
                    const isRejected = item.approval_status === 'rejected';
                    const isApproving = approvingId === item.id;
                    const canApprove = session.role === 'owner' || session.role === 'admin';
                    return (
                      <Card key={item.id} className={`overflow-hidden bg-white hover:bg-slate-50 transition-colors group ${isPending ? 'border-amber-200' : isRejected ? 'border-red-200' : ''}`}>
                        <div className="flex items-stretch h-32">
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
                          <div
                            className={`w-32 bg-slate-900 relative flex items-center justify-center overflow-hidden border-r border-slate-200 shrink-0 ${isPreviewable ? 'cursor-pointer group/preview' : ''}`}
                            onClick={() => {
                              if (isPreviewable) {
                                setPreviewMedia(item);
                              }
                            }}
                            title={isPreviewable ? 'クリックでプレビュー' : ''}
                          >
                            {item.file_name === 'text_draft.txt' || !item.file_url ? (
                               <div className="flex flex-col items-center justify-center w-full h-full bg-slate-800 p-2">
                                  <ImageIcon className="w-6 h-6 text-slate-400 mb-1" />
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation(); // プレビューを開かないようにする
                                      setReplaceTargetId(item.id);
                                      replaceFileInputRef.current?.click();
                                    }}
                                    className="text-[10px] bg-purple-600 hover:bg-purple-500 text-white px-2 py-1 rounded w-full text-center leading-tight font-bold shadow-sm"
                                  >
                                    画像添付
                                  </button>
                               </div>
                            ) : (
                                <MediaThumbnail item={item} onRetry={() => handleRetry(item)} />
                            )}

                            {isPreviewable && (
                              <>
                                <div className="absolute top-1 right-1 bg-black/50 rounded p-0.5 pointer-events-none">
                                  {isVideo ? <Film className="w-3 h-3 text-white" /> : <ImageIcon className="w-3 h-3 text-white" />}
                                </div>
                                <div className="absolute inset-0 bg-black/0 group-hover/preview:bg-black/30 transition-colors flex items-center justify-center pointer-events-none">
                                  <Play className="w-6 h-6 text-white opacity-0 group-hover/preview:opacity-100 transition-opacity drop-shadow-lg" />
                                </div>
                              </>
                            )}
                          </div>

                          {/* 詳細 */}
                          <div className="flex-1 p-4 flex flex-col justify-center min-w-0">
                            <h3 className="text-sm font-bold text-slate-800 break-all line-clamp-2 mb-1" title={item.file_name}>{item.file_name}</h3>
                            <div className="flex gap-2 mb-2 items-center flex-wrap">
                               <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                 {isVideo ? '動画 (Reels対応)' : item.content_type === 'text/plain' ? 'テキスト' : '画像'}
                               </span>
                               <JobStatusBadge status={item.status || 'queued'} />

                               {/* 承認待ちバッジ */}
                               {isPending && (
                                 <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200">
                                   <Clock3 className="w-3 h-3" />
                                   承認待ち
                                 </span>
                               )}

                               {/* 却下バッジ */}
                               {isRejected && (
                                 <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-200" title={item.rejection_reason || ''}>
                                   <XCircle className="w-3 h-3" />
                                   却下
                                 </span>
                               )}

                               {/* 動画の再生成ボタン */}
                               {item.status !== 'processing' && isVideo && (
                                 <button
                                   onClick={(e) => { e.stopPropagation(); handleRetry(item); }}
                                   className="text-[10px] text-orange-600 font-bold bg-orange-50 hover:bg-orange-100 px-2 py-0.5 rounded border border-orange-200 flex items-center gap-1 transition-colors ml-2"
                                   title="動画の再生成（FFMPEG処理）を実行します"
                                 >
                                   <Video className="w-3 h-3" />
                                   再生成
                                 </button>
                               )}
                            </div>
                            {/* 却下理由の表示 */}
                            {isRejected && item.rejection_reason && (
                              <div className="mb-2 px-3 py-2 bg-red-50 border border-red-100 rounded-lg">
                                <p className="text-[11px] text-red-700 font-semibold">却下理由:</p>
                                <p className="text-[11px] text-red-600 leading-relaxed">{item.rejection_reason}</p>
                              </div>
                            )}
                            {/* キャプション表示/編集 */}
                            {isEditingCaption ? (
                              <div className="flex gap-2 items-end">
                                <textarea
                                  value={captionDraft}
                                  onChange={(e) => setCaptionDraft(e.target.value)}
                                  placeholder="キャプション（投稿文）を入力... #ハッシュタグ も可"
                                  rows={3}
                                  className="flex-1 text-xs px-3 py-2 border border-purple-300 rounded-lg focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 resize-none text-slate-800 bg-purple-50/30"
                                  autoFocus
                                />
                                <button
                                  onClick={() => saveCaption(item.id)}
                                  disabled={savingCaption}
                                  className="p-2 bg-purple-600 text-white hover:bg-purple-700 rounded-lg transition-colors font-bold flex items-center justify-center w-10 h-10 shadow-sm"
                                  title="保存"
                                >
                                  <Save className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setEditingCaptionId(null)}
                                  className="p-2 text-slate-500 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-xs font-bold h-10 px-3"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <div className="group relative pr-8">
                                {item.caption ? (
                                  <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap leading-relaxed">
                                    {item.caption}
                                  </p>
                                ) : (
                                  <button
                                    onClick={() => startEditCaption(item)}
                                    className="text-xs text-purple-600 font-semibold flex items-center gap-1 bg-purple-50 px-3 py-1.5 rounded-lg border border-purple-100 hover:bg-purple-100 transition-colors"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    キャプションを追加する
                                  </button>
                                )}
                                
                                {item.caption && (
                                  <button
                                    onClick={() => startEditCaption(item)}
                                    className="absolute top-0 right-0 p-1.5 bg-white border border-slate-200 rounded-lg text-slate-400 opacity-0 group-hover:opacity-100 transition-all hover:text-purple-600 hover:border-purple-300 shadow-sm h-7 w-7 flex items-center justify-center transform translate-x-2 -translate-y-2 group-hover:translate-x-0 group-hover:translate-y-0"
                                    title="キャプションを編集"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* アクション */}
                          <div className="w-28 flex flex-col items-center justify-center gap-2 border-l border-slate-100 px-2">
                            {/* 承認待ちの場合は承認/却下ボタンを表示（admin/owner のみ） */}
                            {isPending && canApprove ? (
                              <>
                                {/* 一括操作用の選択チェックボックス */}
                                <label className="flex items-center gap-1.5 text-[10px] font-bold text-amber-700 cursor-pointer select-none w-full justify-center">
                                  <input
                                    type="checkbox"
                                    checked={selectedApprovalIds.has(item.id)}
                                    onChange={() => toggleApprovalSelect(item.id)}
                                    aria-label={`「${item.file_name}」を一括操作の対象に選択`}
                                    className="w-4 h-4 accent-amber-600"
                                  />
                                  選択
                                </label>
                                <button
                                  onClick={() => handleApprove(item)}
                                  disabled={isApproving}
                                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors w-full justify-center ${
                                    isApproving
                                      ? 'bg-slate-100 text-slate-400 cursor-wait'
                                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                                  }`}
                                  title="この投稿を承認してキューに追加"
                                >
                                  {isApproving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                  {isApproving ? '処理中' : '承認'}
                                </button>
                                <button
                                  onClick={() => handleReject(item)}
                                  disabled={isApproving}
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors w-full justify-center bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 disabled:opacity-50"
                                  title="この投稿を却下する"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  却下
                                </button>
                                <button
                                  onClick={() => handleDelete(item.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <>
                                {/* 通常の投稿ボタン（承認済み・承認不要の場合） */}
                                {!isPending && (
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
                                )}
                                {item.content_type === 'text/plain' && item.status === 'queued' && (
                                  <button
                                    onClick={() => {
                                      setEditingVideoParams(item.video_parameters || null);
                                      setEditingVideoParamsId(item.id);
                                    }}
                                    className="flex items-center justify-center gap-1.5 px-3 py-1.5 w-full text-xs bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-bold shadow-sm"
                                  >
                                    <Clapperboard className="w-3.5 h-3.5" />
                                    動画を作成・編集
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDelete(item.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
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
                {([
                  { id: 'master_random_3', name: 'デフォルト : 1日3回ランダム', rule: { rule_type: 'random' as const, daily_posts: '1日3回', fixed_times: [] as string[] } },
                  { id: 'master_random_24', name: 'デフォルト : 1日24回ランダム', rule: { rule_type: 'random' as const, daily_posts: '1日に24回 (1時間おき)', fixed_times: [] as string[] } },
                  { id: 'master_fixed_mn', name: 'デフォルト : 朝・夜 固定配信 (08:00, 20:00)', rule: { rule_type: 'fixed' as const, daily_posts: '', fixed_times: ['08:00', '20:00'] } }
                ]).map(master => (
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

      {/* Hidden File Inputs */}
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,video/mp4"
        ref={fileInputRef}
        className="hidden"
        style={{ display: 'none' }}
        onChange={handleFileUpload}
      />
      <input
        type="file"
        accept="image/jpeg,image/png,video/mp4"
        ref={replaceFileInputRef}
        className="hidden"
        style={{ display: 'none' }}
        onChange={handleReplaceFileUpload}
      />

      {/* Remotion動画パラメータ設定モーダル */}
      <RemotionSettingsModal
        isOpen={editingVideoParamsId !== null}
        mediaId={editingVideoParamsId || ''}
        initialParams={editingVideoParams}
        onClose={() => setEditingVideoParamsId(null)}
        onSave={saveVideoParams}
      />

      {/* メディアプレビューモーダル */}
      {previewMedia && previewMedia.file_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="メディアプレビュー"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPreviewMedia(null)}
              className="absolute -top-10 right-0 text-white/80 hover:text-white text-sm font-bold flex items-center gap-1"
            >
              閉じる ✕
            </button>
            {previewMedia.content_type?.startsWith('video') ? (
              <video
                src={previewMedia.file_url}
                controls
                autoPlay
                playsInline
                className="max-w-full max-h-[80vh] rounded-lg shadow-2xl bg-black"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewMedia.file_url}
                alt={previewMedia.file_name}
                className="max-w-full max-h-[80vh] rounded-lg shadow-2xl object-contain"
              />
            )}
            <div className="mt-4 flex flex-col items-center gap-2 max-w-full px-4">
              <div className="text-white/80 text-xs truncate w-full text-center">
                {previewMedia.file_name}
              </div>
              <a
                href={previewMedia.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-purple-400 hover:text-purple-300 text-xs font-medium flex items-center gap-1 transition-colors"
                title={previewMedia.file_url}
              >
                <ExternalLink className="w-3 h-3" />
                再生できない場合は別タブで直接開く（URLは正常です）
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
