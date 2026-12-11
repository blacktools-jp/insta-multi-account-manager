/**
 * Instagram Multi-Account Manager 型定義
 * 50アカウント規模の運用を想定
 */

/** Instagramアカウント情報 */
export interface InstaAccount {
  /** アカウントID */
  id: string;
  /** ユーザー名（@なし） */
  username: string;
  /** 表示名 */
  displayName: string;
  /** プロフィール画像URL */
  avatarUrl: string;
  /** アカウント種別 */
  accountType: 'business' | 'creator';
  /** フォロワー数 */
  followersCount: number;
  /** フォロー数 */
  followingCount: number;
  /** 投稿数 */
  postsCount: number;
  /** エンゲージメント率(%) */
  engagementRate: number;
  /** 接続ステータス */
  status: 'connected' | 'disconnected' | 'expired';
  /** カテゴリタグ（運用上の分類） */
  category: string;
  /** 最終投稿日時 */
  lastPostAt: string | null;
}

/** 投稿の種類 */
export type PostType = 'reel' | 'story' | 'feed' | 'carousel';

/** 投稿ステータス */
export type PostStatus = 'draft' | 'scheduled' | 'posted' | 'failed';

/** 投稿データ */
export interface Post {
  /** 投稿ID */
  id: string;
  /** アカウントID */
  accountId: string;
  /** 投稿タイプ */
  type: PostType;
  /** キャプション */
  caption: string;
  /** メディアURL */
  mediaUrl: string;
  /** サムネイルURL */
  thumbnailUrl: string;
  /** ハッシュタグ */
  hashtags: string[];
  /** ステータス */
  status: PostStatus;
  /** 予約日時 */
  scheduledAt: string | null;
  /** 投稿日時 */
  postedAt: string | null;
  /** 作成日時 */
  createdAt: string;
}

/** 投稿メトリクス */
export interface PostMetrics {
  /** 投稿ID */
  postId: string;
  /** インプレッション */
  impressions: number;
  /** リーチ */
  reach: number;
  /** いいね数 */
  likes: number;
  /** コメント数 */
  comments: number;
  /** 保存数 */
  saves: number;
  /** シェア数 */
  shares: number;
  /** エンゲージメント率(%) */
  engagementRate: number;
}

/** ペルソナ（キャラ設定） */
export interface Persona {
  /** ペルソナID */
  id: string;
  /** ペルソナ名 */
  name: string;
  /** 紐づくアカウントID配列 */
  accountIds: string[];
  /** 一人称 */
  firstPerson: string;
  /** 文体 */
  writingStyle: string;
  /** よく使う語尾 */
  endings: string[];
  /** NG表現 */
  ngExpressions: string[];
  /** 価値観 */
  values: string;
  /** ターゲット読者 */
  targetAudience: string;
  /** 得意テーマ */
  themes: string[];
  /** CTAの癖 */
  ctaStyle: string;
}

/** ネタ帳アイテム */
export interface NoteItem {
  /** ノートID */
  id: string;
  /** タイトル */
  title: string;
  /** メモ内容 */
  content: string;
  /** カテゴリ */
  category: string;
  /** タグ */
  tags: string[];
  /** 作成日時 */
  createdAt: string;
  /** 更新日時 */
  updatedAt: string;
}

/** KPIサマリー（ダッシュボード用） */
export interface DashboardKPI {
  /** ラベル */
  label: string;
  /** 値 */
  value: string | number;
  /** 変化率(%) */
  change: number;
  /** 変化の方向 */
  trend: 'up' | 'down' | 'flat';
  /** アイコン名 */
  icon: string;
}

/** アカウント日次インサイト */
export interface AccountInsightsDaily {
  id: string;
  accountId: string;
  date: string;
  followersCount: number;
  followsCount: number;
  mediaCount: number;
  reach: number;
  profileViews: number;
  websiteClicks: number;
}

/** メディア（投稿）インサイト */
export interface MediaInsight {
  id: string;
  accountId: string;
  igMediaId: string;
  mediaType: string;
  caption: string;
  permalink: string;
  thumbnailUrl: string;
  postedAt: string;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  videoViews: number;
  engagementRate: number;
}

/** 分析フィルター */
export interface AnalyticsFilter {
  accountIds: string[];
  dateRange: { start: string; end: string };
  postType?: PostType;
}

/** 分析KPIサマリー */
export interface AnalyticsOverview {
  totalFollowers: number;
  totalFollowersChange: number;
  avgEngagementRate: number;
  avgEngagementRateChange: number;
  totalReach: number;
  totalReachChange: number;
}

/** サイドバーメニュー項目 */
export interface MenuItem {
  /** ラベル */
  label: string;
  /** パス */
  href: string;
  /** Lucideアイコン名 */
  icon: string;
  /** バッジテキスト */
  badge?: string;
}
