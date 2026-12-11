/**
 * Instagram Business Discovery API ラッパー
 * 競合アカウントのデータ取得・バズ投稿検出
 */

const GRAPH_API_BASE = 'https://graph.facebook.com/v22.0';

/** 競合アカウントのメディアデータ */
export interface CompetitorMedia {
  id: string;
  caption: string;
  likeCount: number;
  commentsCount: number;
  timestamp: string;
  mediaType: string;
}

/** 競合アカウントデータ */
export interface CompetitorData {
  username: string;
  followersCount: number;
  mediaCount: number;
  media: CompetitorMedia[];
}

/**
 * Business Discovery APIで競合アカウントのデータを取得する
 * 1リクエストで基本情報+最新30件のメディアが取得可能
 */
export async function fetchCompetitorData(
  igUserId: string,
  competitorUsername: string,
  token: string
): Promise<CompetitorData | null> {
  const fields = `business_discovery.fields(username,followers_count,media_count,media.limit(30){caption,like_count,comments_count,timestamp,media_type})`;
  const url = `${GRAPH_API_BASE}/${igUserId}?fields=${fields}&access_token=${token}`;

  try {
    const res = await fetch(url);
    const data = await res.json();

    if (data.error) {
      console.error(`[fetchCompetitorData] @${competitorUsername}: ${data.error.message} (code: ${data.error.code})`);
      return null;
    }

    const bd = data.business_discovery;
    if (!bd) {
      console.error(`[fetchCompetitorData] @${competitorUsername}: business_discoveryフィールドなし`);
      return null;
    }

    const media = (bd.media?.data || []).map((m: Record<string, unknown>) => ({
      id: (m.id as string) || '',
      caption: (m.caption as string) || '',
      likeCount: (m.like_count as number) || 0,
      commentsCount: (m.comments_count as number) || 0,
      timestamp: (m.timestamp as string) || '',
      mediaType: (m.media_type as string) || 'IMAGE',
    }));

    return {
      username: bd.username || competitorUsername,
      followersCount: bd.followers_count || 0,
      mediaCount: bd.media_count || 0,
      media,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[fetchCompetitorData] @${competitorUsername}: ${msg}`);
    return null;
  }
}

/**
 * バズ投稿を検出する（平均いいね数の2倍以上）
 */
export function detectBuzzPosts(media: CompetitorMedia[]): CompetitorMedia[] {
  if (media.length <= 1) return [];

  const avgLikes = media.reduce((sum, m) => sum + m.likeCount, 0) / media.length;
  const avgComments = media.reduce((sum, m) => sum + m.commentsCount, 0) / media.length;
  const avgScore = avgLikes + avgComments;

  if (avgScore === 0) return [];

  const buzzPosts = media
    .filter(m => (m.likeCount + m.commentsCount) >= avgScore * 2)
    .sort((a, b) => (b.likeCount + b.commentsCount) - (a.likeCount + a.commentsCount));

  return buzzPosts;
}

/**
 * キャッシュの有効性を判定する（24時間以内か）
 */
export function isCacheValid(lastFetchedAt: string | null, cachedData: unknown): boolean {
  if (!lastFetchedAt || !cachedData) return false;

  const fetchedTime = new Date(lastFetchedAt).getTime();
  const now = Date.now();
  const twentyFourHours = 24 * 60 * 60 * 1000;

  return (now - fetchedTime) < twentyFourHours;
}
