/** Cron の独立したルール処理。1件の失敗を記録して次へ進む。 */
export async function runRulesIndependently<T>(
  rules: readonly T[],
  processRule: (rule: T) => Promise<void>,
  onError: (rule: T, error: unknown) => void,
): Promise<void> {
  for (const rule of rules) {
    try {
      await processRule(rule);
    } catch (error) {
      onError(rule, error);
    }
  }
}
