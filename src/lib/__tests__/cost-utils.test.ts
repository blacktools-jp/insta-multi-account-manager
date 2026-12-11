import { calculateEstimatedCostJpy } from '../cost-utils';

describe('calculateEstimatedCostJpy', () => {
  // 1. 既知モデル(gpt-4o-mini)の計算が正しい
  it('既知モデル gpt-4o-mini で正しいコストを計算する', () => {
    // gpt-4o-mini: in=$0.15/1M, out=$0.60/1M
    // input: 1000文字 → (1000/1000000)*0.15 = 0.00015 USD
    // output: 2000文字 → (2000/1000000)*0.60 = 0.0012 USD
    // 合計: 0.00135 USD × 150 = 0.2025 → 四捨五入 → 0.20
    const result = calculateEstimatedCostJpy('gpt-4o-mini', 1000, 2000);
    expect(result).toBe(0.20);
  });

  // 2. 未知モデルがフォールバック価格(in:1.0, out:2.0)を使用
  it('未知モデルはフォールバック価格(in:1.0, out:2.0)で計算する', () => {
    // unknown-model: in=$1.0/1M, out=$2.0/1M
    // input: 10000文字 → (10000/1000000)*1.0 = 0.01 USD
    // output: 5000文字 → (5000/1000000)*2.0 = 0.01 USD
    // 合計: 0.02 USD × 150 = 3.00
    const result = calculateEstimatedCostJpy('unknown-model', 10000, 5000);
    expect(result).toBe(3.00);
  });

  // 3. inputChars=0, outputChars=0 で 0 を返す
  it('入力・出力ともに0文字の場合は0を返す', () => {
    const result = calculateEstimatedCostJpy('gpt-4o-mini', 0, 0);
    expect(result).toBe(0);
  });

  // 4. 大きな文字数で妥当な値を返す
  it('大きな文字数でも妥当な値を返す', () => {
    // gpt-4o: in=$2.50/1M, out=$10.00/1M
    // input: 1,000,000文字 → (1000000/1000000)*2.50 = 2.50 USD
    // output: 500,000文字 → (500000/1000000)*10.00 = 5.00 USD
    // 合計: 7.50 USD × 150 = 1125.00
    const result = calculateEstimatedCostJpy('gpt-4o', 1_000_000, 500_000);
    expect(result).toBe(1125.00);
  });

  // 5. 四捨五入が小数第2位まで
  it('結果が小数第2位まで四捨五入される', () => {
    // claude-3-haiku: in=$0.25/1M, out=$1.25/1M
    // input: 333文字 → (333/1000000)*0.25 = 0.00008325 USD
    // output: 777文字 → (777/1000000)*1.25 = 0.00097125 USD
    // 合計: 0.0010545 USD × 150 = 0.158175 → 四捨五入 → 0.16
    const result = calculateEstimatedCostJpy('claude-3-haiku-20240307', 333, 777);
    expect(result).toBe(0.16);
  });
});
