/**
 * 生成AIの料金見積もり計算ユーティリティ
 */

const USD_TO_JPY = 150; // 推定為替レート

/** 各モデルの1Mトークンあたりの単価 (USD) ※推定値 */
const MODEL_PRICES: Record<string, { in: number; out: number }> = {
  // Anthropic
  'claude-3-haiku-20240307': { in: 0.25, out: 1.25 },
  'claude-3-5-sonnet-20240620': { in: 3.00, out: 15.00 },
  'claude-3-5-sonnet-20241022': { in: 3.00, out: 15.00 },
  'claude-haiku-4-5-20251001': { in: 0.80, out: 4.00 },
  'claude-sonnet-4-6': { in: 3.00, out: 15.00 },
  'claude-opus-4-6': { in: 15.00, out: 75.00 },

  // OpenAI
  'gpt-4o': { in: 2.50, out: 10.00 },
  'gpt-4o-mini': { in: 0.15, out: 0.60 },
  'gpt-3.5-turbo': { in: 0.50, out: 1.50 },
  'gpt-4o-2024-11-20': { in: 2.50, out: 10.00 },

  // Google (AI Studio & Vertex)
  'gemini-1.5-pro': { in: 1.25, out: 5.00 },
  'gemini-1.5-flash': { in: 0.075, out: 0.30 },
  'gemini-2.0-flash': { in: 0.10, out: 0.40 },

  // DeepSeek
  'deepseek-chat': { in: 0.14, out: 0.28 },
  'deepseek-reasoner': { in: 0.55, out: 2.19 },
};

/**
 * 日本語主体のプロンプト/出力に対する推定コスト(円)を計算する
 * 1文字≒1トークンとして簡略計算
 */
export function calculateEstimatedCostJpy(modelId: string, inputChars: number, outputChars: number): number {
  const price = MODEL_PRICES[modelId] || { in: 1.0, out: 2.0 }; // 不明なモデルは1$/2$で概算
  
  const inUsd = (inputChars / 1000000) * price.in;
  const outUsd = (outputChars / 1000000) * price.out;
  
  const totalJpy = (inUsd + outUsd) * USD_TO_JPY;
  
  // 小数第3位を四捨五入して、第2位までにする (例: 0.04)
  return Math.round(totalJpy * 100) / 100;
}
