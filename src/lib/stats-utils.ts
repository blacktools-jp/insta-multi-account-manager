/**
 * 相関分析ビュー用の統計ユーティリティ
 * 純関数のみ。外部依存なし。DB アクセスはしない。
 */

/** ピアソンの相関係数。データが2点未満 / 分散ゼロの場合は 0 を返す。 */
export function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;

  let sumX = 0, sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const den = Math.sqrt(denX * denY);
  if (den === 0) return 0;
  return num / den;
}

/** 単回帰の結果 */
export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  r2: number;
}

/** y = slope * x + intercept の最小二乗法。データ不足時は 0 埋め。 */
export function linearRegression(xs: number[], ys: number[]): LinearRegressionResult {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };

  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
    sumXY += xs[i] * ys[i];
    sumXX += xs[i] * xs[i];
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const meanY = sumY / n;
  let ssTot = 0, ssRes = 0;
  for (let i = 0; i < n; i++) {
    const yHat = slope * xs[i] + intercept;
    ssTot += (ys[i] - meanY) ** 2;
    ssRes += (ys[i] - yHat) ** 2;
  }
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;

  return { slope, intercept, r2 };
}

/** ISO 日付文字列 (YYYY-MM-DD...) を受け取り、その週の月曜を JST 基準で返す */
export function weekStartJst(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  // JST 変換
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const dow = jst.getUTCDay(); // 0=Sun ... 6=Sat
  const diffToMonday = (dow + 6) % 7; // Monday=0
  jst.setUTCDate(jst.getUTCDate() - diffToMonday);
  return `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, '0')}-${String(jst.getUTCDate()).padStart(2, '0')}`;
}

/** 指定フィールド (ISO日付文字列) の週初め (JST 月曜) でグループ化 */
export function groupByWeek<T extends Record<string, unknown>>(
  rows: T[],
  dateField: keyof T,
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const iso = row[dateField] as string | undefined;
    if (!iso) continue;
    const key = weekStartJst(iso);
    if (!key) continue;
    const arr = map.get(key) || [];
    arr.push(row);
    map.set(key, arr);
  }
  return map;
}

/** caption 中の `#xxx` を抽出（日本語・英数字・絵文字許容、URL 内ハッシュは除外） */
export function extractHashtags(caption: string | null | undefined): string[] {
  if (!caption) return [];
  const matches = caption.match(/(?:^|[\s\u3000])#([^\s#\u3000]+)/g) || [];
  return matches.map(m => m.trim().replace(/^#/, '').toLowerCase()).filter(Boolean);
}
