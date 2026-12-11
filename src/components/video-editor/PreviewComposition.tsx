import React from 'react';
import { AbsoluteFill, Img, Video, Audio, useVideoConfig } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import type { VideoParameters } from '@/types/video';
import { VIDEO_CONSTANTS, calculateBaseDuration } from '@/types/video';

export const PreviewComposition: React.FC<{
  params: VideoParameters;
  mediaUrl?: string;
  mediaType?: 'text/plain' | 'video' | 'image';
}> = ({ params, mediaUrl, mediaType }) => {
  const { fps } = useVideoConfig();

  // 単純化のためのクリップ1(ベース)の尺（フレーム）。
  const baseDuration = calculateBaseDuration(params, fps);
    
  // ベース素材の開始位置
  const startFrame = params.trim_start ? Math.floor(params.trim_start * fps) : 0;
  // ベース素材の終了位置（Videoタグの endAt 用）
  const endFrame = params.trim_end !== undefined ? Math.floor(params.trim_end * fps) : undefined;

  const subClips = params.sub_clips || [];

  return (
    <AbsoluteFill style={{ backgroundColor: params.bg_color || '#000000' }}>
      
      {/* --- メディアクリップ群 (時系列 / 直列再生・トランジション有) --- */}
      <TransitionSeries>
        {/* クリップ1: ベースメディア */}
        <TransitionSeries.Sequence durationInFrames={baseDuration}>
          <AbsoluteFill>
            {mediaType === 'video' && mediaUrl && (
              <Video
                src={mediaUrl}
                startFrom={startFrame}
                endAt={endFrame}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )}
            {mediaType === 'image' && mediaUrl && (
              <Img
                src={mediaUrl}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )}
          </AbsoluteFill>
        </TransitionSeries.Sequence>

        {/* クリップ2〜N: 追加サブメディア */}
        {subClips.map((clip, index) => {
          // 各サブクリップもとりあえず5秒（150フレ）割り当て
          return (
            <React.Fragment key={clip.id || `subclip-${index}`}>
              {/* 各クリップの間にフェードトランジションを追加 */}
              <TransitionSeries.Transition
                presentation={fade()}
                timing={linearTiming({ durationInFrames: VIDEO_CONSTANTS.TRANSITION_DURATION_FRAMES })}
              />
              <TransitionSeries.Sequence durationInFrames={VIDEO_CONSTANTS.DEFAULT_DURATION_FRAMES}>
                 <AbsoluteFill>
                   {clip.type === 'video' && clip.url && <Video src={clip.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                   {clip.type === 'image' && clip.url && <Img src={clip.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                 </AbsoluteFill>
              </TransitionSeries.Sequence>
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {/* --- 外部音声（BGM） --- */}
      {/* BGMは全体の尺を通じて再生するため Series の外に置く */}
      {params.audio_url && (
        <Audio src={params.audio_url} />
      )}

      {/* --- オーバーレイテキスト（文字入れ） --- */}
      {/* 背景の暗転は文字がある場合のみ */}
      <AbsoluteFill 
        style={{ 
          backgroundColor: params.overlay_text ? 'rgba(0, 0, 0, 0.3)' : 'transparent',
          pointerEvents: 'none', // 下の再生UIなどを触れるようにする
          position: 'absolute'
        }}
      >
        <div
          style={{
            position: 'absolute',
            // もし文字列(互換)なら固定％に置換し、数値なら％として適用
            top: typeof params.text_position_y === 'number' ? `${params.text_position_y}%` : 
                 params.text_position_y === 'flex-start' ? '15%' : 
                 params.text_position_y === 'flex-end' ? '85%' : '50%',
            left: typeof params.text_position_x === 'number' ? `${params.text_position_x}%` : 
                  params.text_position_x === 'flex-start' ? '15%' : 
                  params.text_position_x === 'flex-end' ? '85%' : '50%',
            transform: 'translate(-50%, -50%)', // アンカーを中心にする
            width: '90%', // はみ出し防止
            textAlign: (typeof params.text_position_x === 'number') ? 'center' : (params.text_position_x === 'flex-start' ? 'left' : params.text_position_x === 'flex-end' ? 'right' : 'center'),
          }}
        >
          <h1
            style={{
              fontSize: `${params.font_size || 40}px`,
              color: params.text_color || '#FFFFFF',
              fontFamily: params.font_family || 'sans-serif',
              fontWeight: 'bold',
              textShadow: '2px 2px 8px rgba(0,0,0,0.8)',
              wordBreak: 'break-word',
              whiteSpace: 'pre-wrap',
              margin: 0,
            }}
          >
            {params.template_id === 'news' && <span style={{ color: '#FF4444', display: 'block', marginBottom: '20px' }}>📰 ニュース速報</span>}
            {params.template_id === 'reversal' && <span style={{ color: '#44DDFF', display: 'block', marginBottom: '20px' }}>⚡ 逆転劇</span>}
            
            {params.overlay_text || (mediaType === 'text/plain' ? '（テキスト素材背景）\n文字入力テスト' : '')}
          </h1>
        </div>
      </AbsoluteFill>

    </AbsoluteFill>
  );
};
