import { InstaAccount, Post, PostMetrics, DashboardKPI, Persona, NoteItem } from '@/types';

/**
 * ダミーアカウントデータ（50アカウント規模のうち代表8件）
 */
export const mockAccounts: InstaAccount[] = [
  {
    id: 'acc-001',
    username: 'beauty_glow_jp',
    displayName: 'ビューティーグロウ',
    avatarUrl: '',
    accountType: 'business',
    followersCount: 15200,
    followingCount: 340,
    postsCount: 892,
    engagementRate: 4.2,
    status: 'connected',
    category: '美容・コスメ',
    lastPostAt: '2026-04-03T10:00:00Z',
  },
  {
    id: 'acc-002',
    username: 'tokyo_fashion_style',
    displayName: '東京ファッション',
    avatarUrl: '',
    accountType: 'creator',
    followersCount: 32400,
    followingCount: 210,
    postsCount: 1245,
    engagementRate: 5.8,
    status: 'connected',
    category: 'ファッション',
    lastPostAt: '2026-04-03T08:30:00Z',
  },
  {
    id: 'acc-003',
    username: 'cafe_hunter_tokyo',
    displayName: 'カフェハンター東京',
    avatarUrl: '',
    accountType: 'business',
    followersCount: 8900,
    followingCount: 520,
    postsCount: 456,
    engagementRate: 6.1,
    status: 'connected',
    category: 'グルメ・カフェ',
    lastPostAt: '2026-04-02T18:00:00Z',
  },
  {
    id: 'acc-004',
    username: 'fit_life_daily',
    displayName: 'フィットライフ',
    avatarUrl: '',
    accountType: 'creator',
    followersCount: 21000,
    followingCount: 180,
    postsCount: 678,
    engagementRate: 7.3,
    status: 'connected',
    category: 'フィットネス',
    lastPostAt: '2026-04-03T06:00:00Z',
  },
  {
    id: 'acc-005',
    username: 'travel_japan_now',
    displayName: 'トラベルジャパン',
    avatarUrl: '',
    accountType: 'business',
    followersCount: 45600,
    followingCount: 290,
    postsCount: 2100,
    engagementRate: 3.9,
    status: 'connected',
    category: '旅行・観光',
    lastPostAt: '2026-04-01T20:00:00Z',
  },
  {
    id: 'acc-006',
    username: 'side_biz_master',
    displayName: '副業マスター',
    avatarUrl: '',
    accountType: 'business',
    followersCount: 12300,
    followingCount: 450,
    postsCount: 340,
    engagementRate: 4.5,
    status: 'expired',
    category: 'ビジネス・副業',
    lastPostAt: '2026-03-28T12:00:00Z',
  },
  {
    id: 'acc-007',
    username: 'pet_paradise_jp',
    displayName: 'ペットパラダイス',
    avatarUrl: '',
    accountType: 'creator',
    followersCount: 67800,
    followingCount: 150,
    postsCount: 1560,
    engagementRate: 8.2,
    status: 'connected',
    category: 'ペット',
    lastPostAt: '2026-04-03T12:00:00Z',
  },
  {
    id: 'acc-008',
    username: 'gadget_review_jp',
    displayName: 'ガジェットレビュー',
    avatarUrl: '',
    accountType: 'business',
    followersCount: 9400,
    followingCount: 380,
    postsCount: 234,
    engagementRate: 5.1,
    status: 'disconnected',
    category: 'テック・ガジェット',
    lastPostAt: null,
  },
];

/**
 * ダミー投稿データ
 */
export const mockPosts: Post[] = [];

/**
 * ダミーメトリクスデータ
 */
export const mockMetrics: PostMetrics[] = [];

/**
 * ダッシュボードKPIデータ（50アカウント規模）
 */
export const mockKPIs: DashboardKPI[] = [
  { label: '管理アカウント', value: '0', change: 0, trend: 'up', icon: 'Users' },
  { label: '今月の投稿数', value: '0', change: 0, trend: 'up', icon: 'ImagePlus' },
  { label: '予約中', value: '0', change: 0, trend: 'down', icon: 'CalendarClock' },
  { label: '平均エンゲージメント', value: '0%', change: 0, trend: 'up', icon: 'TrendingUp' },
];

/**
 * ダミーペルソナデータ
 */
export const mockPersonas: Persona[] = [];

/**
 * ダミーネタ帳データ
 */
export const mockNotes: NoteItem[] = [];
