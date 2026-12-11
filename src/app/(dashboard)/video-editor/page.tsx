'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Video, Save, Film, Music, Type, Scissors, Loader2, UploadCloud, Grid, ExternalLink } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import type { VideoParameters } from '@/types/video';
import { DEFAULT_VIDEO_PARAMS, VIDEO_CONSTANTS, calculateTotalDuration } from '@/types/video';
import { Player } from '@remotion/player';
import { PreviewComposition } from '@/components/video-editor/PreviewComposition';

interface Account {
  instagram_id: string;
  username: string;
  display_name?: string;
}

interface MediaItem {
  id: string;
  file_name: string;
  file_url: string;
  content_type: string;
  status?: string;
  video_parameters?: VideoParameters;
  created_at?: string;
}

const generateId = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2, 11);

const calculatePointerPosition = (e: React.PointerEvent<HTMLDivElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
};

export default function VideoEditorPage() {
  const toast = useToast();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);

  const [params, setParams] = useState<VideoParameters>(DEFAULT_VIDEO_PARAMS);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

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
      .catch(err => {
        console.error(err);
        setError('アカウント一覧の取得に失敗しました。');
      });
  }, []);

  // ライブラリアイテム取得
  useEffect(() => {
    if (!selectedAccountId) return;
    fetch(`${BASE_PATH}/api/library?accountId=${selectedAccountId}&placement=reels`)
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          setMediaList(resData.data);
        }
      })
      .catch(() => setError('メディア一覧の取得に失敗しました。'));
  }, [selectedAccountId]);

  // メディア選択時の初期化
  const handleSelectMedia = (media: MediaItem) => {
    setSelectedMedia(media);
    if (media.video_parameters) {
      setParams({ ...DEFAULT_VIDEO_PARAMS, ...media.video_parameters });
    } else {
      setParams(DEFAULT_VIDEO_PARAMS);
    }
    setError(null);
  };

  // ファイルアップロード (新規素材の追加) -> 省略せずに残す
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !selectedAccountId) return;
    setIsUploading(true);
    try {
      const file = e.target.files[0];
      const formData = new FormData();
      formData.append('file', file);
      formData.append('accountId', selectedAccountId);
      formData.append('placement', 'reels');

      const res = await fetch(`${BASE_PATH}/api/library/upload`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || `HTTP Error ${res.status}`);
      }
      toast.success('アップロード完了！一覧を更新します。');

      // 再取得
      const refresh = await fetch(`${BASE_PATH}/api/library?accountId=${selectedAccountId}&placement=reels`).then(r => r.json());
      if (refresh.success) setMediaList(refresh.data);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: unknown) {
      console.error(err);
      const msg = (err as Error).message;
      setError('【素材アップロードエラー】 ' + msg);
      toast.error('アップロードに失敗しました: ' + msg);
    } finally {
      setIsUploading(false);
    }
  };

  // サブクリップ（連結クリップ）へのアイテム追加
  const handleAddSubClip = (media: MediaItem) => {
    if (!selectedMedia) {
      setError('【注意】先にベース素材（右側のプレビューエリアに出るメイン動画）を選択してください');
      return;
    }
    const isVid = media.content_type?.startsWith('video');
    setParams(prev => ({
      ...prev,
      sub_clips: [
        ...(prev.sub_clips || []),
        {
          id: generateId(),
          url: media.file_url,
          type: isVid ? 'video' : 'image'
        }
      ]
    }));
  };

  // PATCHで上書き保存
  const handleSave = async () => {
    setError(null);
    if (!selectedMedia) {
      setError('編集する対象メディアを選択してください。');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/library`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          accountId: selectedAccountId,
          items: [
            { id: selectedMedia.id, video_parameters: params }
          ]
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      toast.success('ライブラリに動画編集パラメータを保存しました');
      // Update local state
      setSelectedMedia({ ...selectedMedia, video_parameters: params });
      setMediaList(prev => prev.map(m => m.id === selectedMedia.id ? { ...m, video_parameters: params } : m));
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  // プレビュー用のメディア種別判定
  const getMediaType = (file_url: string, content_type: string) => {
    if (content_type === 'text/plain' && !file_url) return 'text/plain';
    if (content_type.startsWith('video')) return 'video';
    return 'image';
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <Header
        title="リッチ動画エディター (Beta)"
        subtitle="音入れ、文字入れ、トリミングとリアルタイムプレビュー"
      />

      {error && (
        <div className="p-3 bg-red-100 border border-red-300 text-red-800 rounded-lg flex items-center justify-between">
          <span className="font-bold">{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-bold">×</button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6">
        
        {/* 左ペイン: 素材ピッカー */}
        <div className="lg:w-1/3 flex flex-col gap-4">
          <Card className="p-4 flex flex-col min-h-[500px]">
            <h2 className="text-sm font-bold text-slate-700 mb-3">1. 動画のベース素材を選択</h2>
            
            <div className="mb-4">
               <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded p-2"
              >
                {accounts.map(acc => (
                  <option key={acc.instagram_id} value={acc.instagram_id}>
                    {acc.display_name || acc.username}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 mb-4 bg-slate-50 p-2 rounded border border-slate-200">
              {mediaList.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">ライブラリにメディアがありません</p>
              ) : (
                mediaList.map(media => {
                  const isVid = media.content_type?.startsWith('video');
                  const isSelected = selectedMedia?.id === media.id;
                  return (
                    <div
                      key={media.id}
                      draggable={true}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/json', JSON.stringify(media));
                      }}
                      className={`w-full flex items-center gap-2 p-2 rounded text-left transition-colors ${
                        media.status === 'processing'
                          ? 'bg-slate-50 border-slate-200 border opacity-70 cursor-not-allowed'
                          : isSelected ? 'bg-purple-100 border-purple-300 border' : 'bg-white border-slate-200 border hover:bg-purple-50'
                      }`}
                    >
                      <div 
                        onClick={() => {
                          if (media.status !== 'processing') handleSelectMedia(media);
                        }}
                        className={`flex-1 flex items-center gap-3 overflow-hidden ${media.status === 'processing' ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                        title={media.status === 'processing' ? '最適化処理中です' : 'クリックでベース素材に設定（ドラッグも可能）'}
                      >
                        <div className="w-10 h-10 bg-slate-200 rounded flex items-center justify-center shrink-0 overflow-hidden relative pointer-events-none">
                          {media.status === 'processing' ? (
                            <Loader2 className="w-5 h-5 text-purple-400 animate-spin" />
                          ) : media.content_type === 'text/plain' ? <Type className="w-4 h-4 text-slate-400" /> :
                           isVid ? <video src={media.file_url} preload="metadata" className="w-full h-full object-cover" /> :
                           // eslint-disable-next-line @next/next/no-img-element
                           <img src={media.file_url} alt="" className="w-full h-full object-cover" />}
                          {media.video_parameters && (
                            <span className="absolute bottom-0 right-0 bg-purple-500 w-2 h-2 rounded-full m-1" />
                          )}
                        </div>
                        <div className="overflow-hidden pointer-events-none">
                          <p className="text-xs font-bold text-slate-700 break-all line-clamp-2" title={media.file_name}>
                            {media.file_name}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {isVid ? '動画' : media.content_type === 'text/plain' ? 'テキスト背景' : '静止画'}
                            {media.video_parameters ? ' • 編集済' : ''}
                          </p>
                          {media.created_at && (
                            <p className="text-[9px] text-slate-400">
                              {new Date(media.created_at).toLocaleString('ja-JP', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </p>
                          )}
                        </div>
                      </div>
                      
                      {media.status !== 'processing' && (
                        <div className="flex flex-col gap-1 shrink-0">
                          {/* 明示的なサブクリップ追加ボタン */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddSubClip(media);
                            }}
                            className="w-8 h-8 bg-white hover:bg-purple-600 hover:border-purple-600 border border-slate-200 text-slate-400 hover:text-white rounded shadow-sm flex items-center justify-center transition-all font-bold text-lg leading-none"
                            title="ドラッグせず、ここをクリックして直接結合クリップへ追加"
                          >
                            +
                          </button>
                          {/* 別タブプレビューボタン */}
                          <a
                            href={media.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="w-8 h-8 bg-white hover:bg-slate-100 border border-slate-200 text-slate-400 hover:text-slate-600 rounded shadow-sm flex items-center justify-center transition-all"
                            title="別タブで元ファイルを確認"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-auto">
              <input type="file" ref={fileInputRef} className="hidden" accept="video/mp4,image/jpeg,image/png" onChange={handleFileUpload} />
              <Button variant="secondary" className="w-full text-xs py-2" disabled={isUploading} onClick={() => fileInputRef.current?.click()}>
                {isUploading ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <UploadCloud className="w-3 h-3 mr-1" />}
                新規素材をアップロード
              </Button>
            </div>
          </Card>
        </div>

        {/* 右ペイン: プレビュー & パラメータ設定 */}
        <div className="lg:w-2/3 flex flex-col gap-6">
          {!selectedMedia ? (
            <Card className="flex-1 flex flex-col items-center justify-center min-h-[500px] text-slate-500 p-8 text-center">
              <Video className="w-16 h-16 mb-4 opacity-30" />
              <p className="text-lg font-bold mb-3 text-slate-600">ベース素材を選択してください</p>
              <div className="bg-purple-50 text-purple-700 px-6 py-4 rounded-lg border border-purple-100 text-sm leading-relaxed">
                リストに表示されている<br/>
                <strong>動画の名前やアイコンがある広い領域</strong>を<br/>
                どこでも良いのでクリックしてください。
              </div>
            </Card>
          ) : (
            <>
              {/* === Remotion Preview Player & ビジュアルコントローラー === */}
              <div className="rounded-xl overflow-hidden bg-slate-50 border border-slate-200 shadow flex flex-col md:flex-row items-center justify-center p-6 gap-8 mx-auto w-full max-w-[500px]">
                {/* プレビュー本体と別タブルート */}
                <div className="flex flex-col items-center gap-3">
                  <div className="aspect-[9/16] max-h-[500px] w-full max-w-[280px] bg-black border border-slate-800 rounded-lg overflow-hidden shadow-xl shrink-0">
                    <Player
                      component={PreviewComposition}
                      inputProps={{
                        params: params,
                        mediaUrl: selectedMedia.file_url,
                        mediaType: getMediaType(selectedMedia.file_url, selectedMedia.content_type)
                      }}
                      durationInFrames={calculateTotalDuration(params)}
                      fps={VIDEO_CONSTANTS.FPS}
                      compositionWidth={VIDEO_CONSTANTS.WIDTH}
                      compositionHeight={VIDEO_CONSTANTS.HEIGHT}
                      style={{ width: '100%', height: '100%' }}
                      controls
                      autoPlay
                      loop
                    />
                  </div>
                  
                  <a 
                    href={selectedMedia.file_url} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="flex items-center justify-center gap-1.5 text-[10px] font-bold text-slate-500 bg-white border border-slate-200 shadow-sm px-3 py-2 rounded-full hover:bg-slate-50 hover:text-purple-600 transition-colors w-full"
                  >
                    <ExternalLink className="w-3 h-3" />
                    真っ黒で再生できない場合は別タブで開く
                  </a>
                </div>

                {/* ビジュアルコントローラー (右横) */}
                <div className="shrink-0 flex flex-col items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                    <Grid className="w-3 h-3"/> テキスト位置調整
                  </span>
                  <div 
                    className="w-[120px] h-[213px] bg-white border-2 border-slate-300 rounded cursor-crosshair relative shadow-inner overflow-hidden focus:outline-none focus:ring-2 focus:ring-purple-500"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      const step = 2;
                      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                        e.preventDefault();
                        setParams(prev => {
                          let nx = typeof prev.text_position_x === 'number' ? prev.text_position_x : 50;
                          let ny = typeof prev.text_position_y === 'number' ? prev.text_position_y : 50;
                          if (e.key === 'ArrowUp') ny = Math.max(0, ny - step);
                          else if (e.key === 'ArrowDown') ny = Math.min(100, ny + step);
                          else if (e.key === 'ArrowLeft') nx = Math.max(0, nx - step);
                          else if (e.key === 'ArrowRight') nx = Math.min(100, nx + step);
                          return { ...prev, text_position_x: Number(nx.toFixed(1)), text_position_y: Number(ny.toFixed(1)) };
                        });
                      }
                    }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const { x, y } = calculatePointerPosition(e);
                      setParams(prev => ({ ...prev, text_position_x: x, text_position_y: y }));
                    }}
                    onPointerMove={(e) => {
                      if (e.buttons === 1) {
                        const { x, y } = calculatePointerPosition(e);
                        setParams(prev => ({ ...prev, text_position_x: x, text_position_y: y }));
                      }
                    }}
                  >
                    {/* グリッドガイド線 (3x3) */}
                    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between">
                      <div className="w-full h-[1px] border-b border-slate-300 border-dashed opacity-50 mt-[33.33%]"></div>
                      <div className="w-full h-[1px] border-b border-slate-300 border-dashed opacity-50 mb-[33.33%]"></div>
                    </div>
                    <div className="absolute inset-0 pointer-events-none flex justify-between">
                      <div className="h-full w-[1px] border-r border-slate-300 border-dashed opacity-50 ml-[33.33%]"></div>
                      <div className="h-full w-[1px] border-r border-slate-300 border-dashed opacity-50 mr-[33.33%]"></div>
                    </div>
                    
                    {/* ポインターアイコン */}
                    <div 
                      className="absolute w-5 h-5 -ml-2.5 -mt-2.5 bg-purple-600 rounded-full shadow-lg border-2 border-white pointer-events-none flex items-center justify-center transition-transform hover:scale-110"
                      style={{
                        left: typeof params.text_position_x === 'number' ? `${params.text_position_x}%` : params.text_position_x === 'flex-start' ? '15%' : params.text_position_x === 'flex-end' ? '85%' : '50%',
                        top: typeof params.text_position_y === 'number' ? `${params.text_position_y}%` : params.text_position_y === 'flex-start' ? '15%' : params.text_position_y === 'flex-end' ? '85%' : '50%',
                      }}
                    >
                      <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                    </div>
                  </div>
                  <div className="text-[9px] text-slate-400 mt-1">X: {typeof params.text_position_x === 'number' ? params.text_position_x : 50}% / Y: {typeof params.text_position_y === 'number' ? params.text_position_y : 50}%</div>

                  {/* 将来拡張用のスタンプ予約枠 */}
                  <div className="mt-4 w-full h-[60px] border-2 border-dashed border-slate-300 rounded flex flex-col items-center justify-center text-slate-400 bg-white/50 relative group">
                    <span className="text-[10px] font-bold">スタンプ・装飾</span>
                    <span className="text-[8px] mt-1 text-slate-300">(Coming Soon)</span>
                    <div className="absolute inset-0 bg-slate-100/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded">
                      <span className="text-[9px] font-bold text-slate-500">開発中...</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* === エディタパネル === */}
              <Card className="p-5">
                <h2 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Video className="w-4 h-4 text-purple-500" />
                  動画編集パラメータ
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* 文字入れ */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1"><Type className="w-3 h-3"/> 文字入れ・テキスト</h3>
                    <div>
                      <textarea
                        value={params.overlay_text || ''}
                        onChange={e => setParams({...params, overlay_text: e.target.value})}
                        placeholder="動画上に表示する文字を入力..."
                        className="w-full text-sm border border-slate-300 rounded p-2 h-20"
                      />
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="text-[10px] text-slate-500 block mb-1">文字色</label>
                        <input type="color" value={params.text_color || '#FFFFFF'} onChange={e => setParams({...params, text_color: e.target.value})} className="w-full h-8 cursor-pointer rounded" />
                      </div>
                      <div className="flex-1">
                        <label className="text-[10px] text-slate-500 block mb-1">サイズ ({params.font_size}px)</label>
                        <input type="range" min={20} max={120} value={params.font_size || 40} onChange={e => setParams({...params, font_size: Number(e.target.value)})} className="w-full" />
                      </div>
                    </div>
                    <div className="mt-2">
                      <label className="text-[10px] text-slate-500 block mb-1 font-bold">フォント種類</label>
                      <select 
                        value={params.font_family || 'sans-serif'} 
                        onChange={(e) => setParams({...params, font_family: e.target.value})}
                        className="w-full text-xs p-2 border border-slate-300 rounded bg-white shadow-sm"
                      >
                        <option value="sans-serif">ゴシック体 (標準)</option>
                        <option value="serif">明朝体</option>
                        <option value="monospace">等幅フォント</option>
                        <option value="Arial Black, Impact, sans-serif">極太ゴシック</option>
                        <option value="cursive">手書き風</option>
                      </select>
                    </div>
                  </div>

                  {/* 音声 & トリミング */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1"><Music className="w-3 h-3"/> 音入れ・カット</h3>
                    <div>
                      <label className="text-[10px] text-slate-500 block mb-1">BGM (外部音声URL - mp3等)</label>
                      <input 
                        type="text" 
                        value={params.audio_url || ''} 
                        onChange={e => setParams({...params, audio_url: e.target.value})}
                        placeholder="https://example.com/bgm.mp3"
                        className="w-full text-xs border border-slate-300 rounded p-2"
                      />
                    </div>
                    
                    <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1 mt-4"><Scissors className="w-3 h-3"/> トリミング (秒)</h3>
                    <div className="flex gap-2 items-center">
                      <div className="flex-1 text-center">
                        <label className="text-[10px] text-slate-500 block mb-1">開始 (0s)</label>
                        <input type="number" step="0.1" value={params.trim_start || 0} onChange={e => setParams({...params, trim_start: Number(e.target.value)})} className="w-full text-sm border border-slate-300 rounded p-1 text-center" />
                      </div>
                      <span className="text-slate-300">-</span>
                      <div className="flex-1 text-center">
                        <label className="text-[10px] text-slate-500 block mb-1">終了 (例: 10s)</label>
                        <input type="number" step="0.1" value={params.trim_end ?? ''} onChange={e => setParams({...params, trim_end: e.target.value === '' ? undefined : Number(e.target.value)})} className="w-full text-sm border border-slate-300 rounded p-1 text-center" placeholder="末尾" />
                      </div>
                    </div>

                    <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1 mt-4 border-t border-slate-100 pt-3"><Film className="w-3 h-3"/> 後ろにつなぎ合わせる動画</h3>
                    <div 
                      className="border-2 border-dashed border-slate-300 rounded-lg p-4 bg-slate-50 min-h-[120px] flex gap-3 overflow-x-auto items-center relative"
                      onDragOver={(e) => {
                        e.preventDefault(); // ドロップの許可
                        e.dataTransfer.dropEffect = 'copy';
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        try {
                          const textData = e.dataTransfer.getData('text/plain');
                          if (textData && textData.startsWith('__INSTA_MANAGER_SWAP__:')) {
                             // 親エリア(隙間)へのドロップは末尾移動と見なす
                             const fromIndex = parseInt(textData.replace('__INSTA_MANAGER_SWAP__:', ''), 10);
                             if (isNaN(fromIndex) || fromIndex < 0) return;
                             setParams(prev => {
                               const newClips = [...(prev.sub_clips || [])];
                               if (fromIndex >= newClips.length || fromIndex === newClips.length - 1) return prev;
                               const [moved] = newClips.splice(fromIndex, 1);
                               newClips.push(moved);
                               return { ...prev, sub_clips: newClips };
                             });
                             return;
                          }
                          const data = e.dataTransfer.getData('application/json');
                          if (!data) return; // 外部ファイルD&Dなど無視する
                          const med = JSON.parse(data);
                          // 型ガード: 正しいMediaItemオブジェクトのみ許可
                          if (med && typeof med === 'object' && 'file_url' in med && 'content_type' in med) {
                            handleAddSubClip(med as MediaItem);
                          }
                        } catch(err) {
                          console.error('Drop error/Validation failed:', err);
                        }
                      }}
                    >
                      {(!params.sub_clips || params.sub_clips.length === 0) && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none opacity-50">
                          <p className="text-xs text-slate-500 font-bold">ここに追加クリップをドラッグ＆ドロップ</p>
                          <p className="text-[10px] text-slate-400 mt-1">または、左の素材リストから『＋』ボタンで追加</p>
                        </div>
                      )}
                      
                      {/* 横並びのクリップサムネイル */}
                      {(params.sub_clips || []).map((clip, index) => (
                        <div 
                          key={clip.id || `clip-${index}`} 
                          draggable={true}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', `__INSTA_MANAGER_SWAP__:${index}`);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation(); // 親への伝播を防ぐ
                            try {
                              const textData = e.dataTransfer.getData('text/plain');
                              if (textData && textData.startsWith('__INSTA_MANAGER_SWAP__:')) {
                                const fromIndex = parseInt(textData.replace('__INSTA_MANAGER_SWAP__:', ''), 10);
                                if (isNaN(fromIndex) || fromIndex < 0) return;
                                if (fromIndex !== index) {
                                  setParams(prev => {
                                    const newClips = [...(prev.sub_clips || [])];
                                    const [moved] = newClips.splice(fromIndex, 1);
                                    newClips.splice(index, 0, moved);
                                    return { ...prev, sub_clips: newClips };
                                  });
                                }
                              } else {
                                // 新規素材が直接カードの上に落とされた場合、その手前に挿入する
                                const data = e.dataTransfer.getData('application/json');
                                if (!data) return;
                                const med = JSON.parse(data);
                                if (med && typeof med === 'object' && 'file_url' in med) {
                                  const isVid = med.content_type?.startsWith('video');
                                  setParams(prev => {
                                     const newClips = [...(prev.sub_clips || [])];
                                     newClips.splice(index, 0, {
                                        id: generateId(),
                                        url: med.file_url,
                                        type: isVid ? 'video' : 'image'
                                     });
                                     return { ...prev, sub_clips: newClips };
                                  });
                                }
                              }
                            } catch(err) {
                              console.error('Drop handling error:', err);
                            }
                          }}
                          className="relative shrink-0 w-[72px] h-[128px] bg-slate-300 rounded shadow-md border-2 border-slate-300 overflow-hidden group cursor-grab active:cursor-grabbing hover:border-purple-500 transition-colors"
                          title="ドラッグして順番を入れ替え"
                        >
                           {clip.type === 'video' ? (
                             <video src={clip.url} className="w-full h-full object-cover pointer-events-none" preload="metadata" muted playsInline />
                           ) : (
                             // eslint-disable-next-line @next/next/no-img-element
                             <img src={clip.url} className="w-full h-full object-cover pointer-events-none" alt="" />
                           )}
                           
                           {/* 順番バッジ */}
                           <div className="absolute top-1 left-1 bg-black/70 text-white text-[9px] px-1.5 rounded shadow shadow-black">
                             #{index + 1}
                           </div>
                           
                           {/* 削除ボタン */}
                           <button 
                             type="button"
                             onClick={() => {
                               setParams(prev => {
                                 const newClips = [...(prev.sub_clips || [])];
                                 newClips.splice(index, 1);
                                 return { ...prev, sub_clips: newClips };
                               });
                             }} 
                             className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 hover:bg-red-600 shadow text-white font-bold rounded-full flex items-center justify-center opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity z-10"
                             title="このクリップを削除"
                           >
                              ×
                           </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* デザイン */}
                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-4">
                   <div>
                     <label className="text-[10px] text-slate-500 block mb-1">背景色</label>
                     <input type="color" value={params.bg_color || '#000000'} onChange={e => setParams({...params, bg_color: e.target.value})} className="w-12 h-8 cursor-pointer rounded" />
                   </div>
                   <div className="flex-1">
                     <label className="text-[10px] text-slate-500 block mb-1">テンプレプリセット</label>
                     <select value={params.template_id} onChange={e => setParams({...params, template_id: e.target.value})} className="w-full text-sm border border-slate-300 rounded p-1.5">
                       <option value="default">標準</option>
                       <option value="news">📰ニュース速報</option>
                       <option value="reversal">⚡逆転劇</option>
                     </select>
                   </div>
                </div>

                <div className="mt-6">
                  <Button onClick={handleSave} disabled={isSaving} className="w-full bg-purple-600 hover:bg-purple-700 text-white shadow font-bold">
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                    このメディアに編集内容を上書き保存
                  </Button>
                </div>
              </Card>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
