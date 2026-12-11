/** Remotionワーカーに渡す動画生成パラメータ */
export interface VideoParameters {
  /** テンプレートID（Remotionコンポジション名に対応） */
  template_id: string;
  /** 背景色（HEX形式 例: "#000000"） */
  bg_color: string;
  /** フォントサイズ（px単位 例: 24） */
  font_size: number;
  /** 背景画像URL（任意・省略可） */
  bg_image_url?: string;
  /** 音声合成を利用するか */
  voice_enabled?: boolean;
  /** 音声タイプ（Google TTS等の音声ID） */
  voice_type?: string;

  // --- 動画エディタ拡張 ---
  /** BGM等の外部音声ファイルURL */
  audio_url?: string;
  /** トリミング開始位置（秒） */
  trim_start?: number;
  /** トリミング終了位置（秒） */
  trim_end?: number;
  /** 画面上に表示するオーバーレイテキスト */
  overlay_text?: string;
  /** オーバーレイテキストの色 */
  text_color?: string;
  /** 文字の縦位置 (0〜100のパーセンテージ指定、または既存互換) */
  text_position_y?: number | 'flex-start' | 'center' | 'flex-end';
  /** 文字の横位置 (0〜100のパーセンテージ指定、または既存互換) */
  text_position_x?: number | 'flex-start' | 'center' | 'flex-end';
  /** 追加で直列に結合するメディアのリスト（配列） */
  sub_clips?: { id?: string; url: string; type: 'video'|'image' }[];
  /** 文字のフォントファミリー */
  font_family?: string;
}

/** デフォルト値 */
export const DEFAULT_VIDEO_PARAMS: VideoParameters = {
  template_id: 'default',
  bg_color: '#000000',
  font_size: 40,
  trim_start: 0,
  overlay_text: '',
  text_color: '#FFFFFF',
  text_position_y: 'center',
  text_position_x: 'center',
  font_family: 'sans-serif',
  sub_clips: [],
};

/** 動画パラメータ計算用の共通定数 */
export const VIDEO_CONSTANTS = {
  FPS: 30,
  DEFAULT_DURATION_FRAMES: 150,
  TRANSITION_DURATION_FRAMES: 30,
  WIDTH: 1080,
  HEIGHT: 1920,
};

/** ベース動画の尺（フレーム数）を計算 */
export function calculateBaseDuration(params: VideoParameters, fps = VIDEO_CONSTANTS.FPS): number {
  return (params.trim_end !== undefined && params.trim_end > (params.trim_start || 0))
    ? Math.floor((params.trim_end - (params.trim_start || 0)) * fps)
    : VIDEO_CONSTANTS.DEFAULT_DURATION_FRAMES;
}

/** トランジションやサブクリップを含めた全体の尺（フレーム数）を計算 */
export function calculateTotalDuration(params: VideoParameters, fps = VIDEO_CONSTANTS.FPS): number {
  const baseDuration = calculateBaseDuration(params, fps);
  const subClipsCount = params.sub_clips?.length || 0;
  return baseDuration + (subClipsCount * (VIDEO_CONSTANTS.DEFAULT_DURATION_FRAMES - VIDEO_CONSTANTS.TRANSITION_DURATION_FRAMES));
}
