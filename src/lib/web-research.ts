/**
 * Web検索クライアント（Tavily API対応）
 * 設定画面でAPIキーを入力したプロバイダーが自動有効化
 */

/** Web検索結果 */
export interface WebSearchResult {
  title: string;
  content: string;
  url: string;
}

/**
 * Tavily APIで検索を実行する
 */
export async function searchWithTavily(
  apiKey: string,
  query: string,
  maxResults: number = 5
): Promise<WebSearchResult[]> {
  if (!apiKey) throw new Error('Tavily APIキーが設定されていません');
  if (!query) throw new Error('検索クエリが空です');

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: 'basic',
      include_answer: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Tavily API エラー: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  const results: WebSearchResult[] = (data.results || []).map((r: Record<string, unknown>) => ({
    title: (r.title as string) || '',
    content: ((r.content as string) || '').substring(0, 500),
    url: (r.url as string) || '',
  }));

  return results;
}

/**
 * テーマからInstagram向けの検索クエリを生成する
 */
export function buildSearchQuery(theme: string): string {
  if (!theme) throw new Error('テーマが空です');
  return `${theme} Instagram トレンド 最新 人気`;
}
