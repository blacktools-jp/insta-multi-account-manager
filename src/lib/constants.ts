/**
 * アプリ全体の定数定義
 */

/** アプリのベースパス */
export const BASE_PATH = '/insta-manager';

/** デフォルトテナント ID
 * migration 017 が作成する既定テナントの固定ID（環境固有の値ではない）。
 * 利用者の所属は tenant_members で明示的に管理する。
 */
export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

/** サイト公開 URL (basePath 込み) を返すヘルパー
 * 優先順位: getConfig().NEXTAUTH_URL → process.env.NEXTAUTH_URL → localhost フォールバック
 * 末尾スラッシュは除去する。Supabase Auth のリダイレクト先構築などで使用する。
 *
 * 本番運用では NEXTAUTH_URL を必ず設定すること（.env.example 参照）。
 * env 未設定でも /login → 設定 UI へ到達できるよう、最終フォールバックは
 * 環境固有ドメインをハードコードせず開発用 localhost とする。
 */
export function getSiteUrl(config?: Record<string, string>): string {
  const raw =
    (config?.NEXTAUTH_URL || process.env.NEXTAUTH_URL || `http://localhost:3000${BASE_PATH}`);
  return raw.replace(/[\"\r\n]/g, '').trim().replace(/\/$/, '');
}

/** サイドバーメニュー項目 */
export const MENU_ITEMS = [
  { label: 'ダッシュボード', href: '/', icon: 'LayoutDashboard' },
  { label: 'アカウント管理', href: '/accounts', icon: 'Users' },
  { label: 'DM 会話', href: '/dm', icon: 'MessageSquare' },
  { label: 'メディアライブラリ', href: '/library', icon: 'Library' },
  { label: '全ファイル一覧', href: '/all-media', icon: 'Library' },
  { label: 'ストーリー投稿', href: '/stories', icon: 'CircleDot' },
  { label: 'フィード投稿', href: '/feed', icon: 'ImagePlus' },
  { label: 'Threads 投稿', href: '/threads', icon: 'AtSign' },
  { label: '分析ダッシュボード', href: '/analytics', icon: 'BarChart3' },
  { label: '競合ベンチマーク', href: '/analytics/competitors', icon: 'Target' },
  { label: '相関分析', href: '/analytics/correlation', icon: 'GitCompare' },
  { label: '定期レポート', href: '/reports', icon: 'FileBarChart' },
  { label: 'AI投稿生成', href: '/generate', icon: 'Sparkles' },
  { label: 'AI利用履歴/コスト', href: '/ai-history', icon: 'History' },
  { label: 'AI生成ガイド', href: '/ai-guide', icon: 'HelpCircle' },
  { label: '予約投稿', href: '/schedule', icon: 'CalendarClock' },
  { label: '投稿履歴', href: '/history', icon: 'History' },
  { label: 'ペルソナ設定', href: '/persona', icon: 'UserCog' },
  { label: 'ネタ帳', href: '/notebook', icon: 'BookOpen' },
  { label: 'セットアップ', href: '/guide', icon: 'Settings' },
  { label: '設定', href: '/settings', icon: 'Settings' },
  { label: 'システムログ', href: '/system-logs', icon: 'Terminal' },
  { label: '動画エディター', href: '/video-editor', icon: 'Video' },
] as const;

/** 投稿タイプの表示名 */
export const POST_TYPE_LABELS: Record<string, string> = {
  reel: 'リール',
  story: 'ストーリー',
  feed: 'フィード',
  carousel: 'カルーセル',
};

/** 投稿ステータスの表示名と色 */
export const POST_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: '下書き', color: 'text-slate-400' },
  scheduled: { label: '予約済み', color: 'text-cyan-400' },
  posted: { label: '投稿済み', color: 'text-emerald-400' },
  failed: { label: '失敗', color: 'text-red-400' },
};

/** Instagram Graph API バージョン */
export const INSTAGRAM_API_VERSION = 'v22.0';

/** Threads Graph API バージョン（graph.threads.net） */
export const THREADS_API_VERSION = 'v1.0';

/** クエリのlimit上限（DoS対策） */
export const MAX_QUERY_LIMIT = 1000;

/** アカウントカテゴリ（50アカウント規模を想定） */
export const ACCOUNT_CATEGORIES = [
  '美容・コスメ',
  'ファッション',
  'グルメ・カフェ',
  '旅行・観光',
  'フィットネス',
  'ビジネス・副業',
  'ライフスタイル',
  'ペット',
  'テック・ガジェット',
  'エンタメ',
] as const;
