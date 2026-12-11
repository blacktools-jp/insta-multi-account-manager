import { runRulesIndependently } from '@/lib/cron-utils';

describe('runRulesIndependently', () => {
  it('不正ルール・アカウント不在・トークン不在を記録して後続を処理する', async () => {
    const processed: string[] = [];
    const failures: Array<{ rule: string; error: unknown }> = [];
    await runRulesIndependently(['invalid-rule', 'missing-account', 'missing-token', 'valid-account'], async (rule) => {
      if (rule === 'invalid-rule') throw new Error('invalid schedule rule');
      if (rule === 'missing-account') throw new Error('account missing');
      if (rule === 'missing-token') throw new Error('token missing');
      processed.push(rule);
    }, (rule, error) => failures.push({ rule, error }));
    expect(processed).toEqual(['valid-account']);
    expect(failures.map(failure => failure.rule)).toEqual(['invalid-rule', 'missing-account', 'missing-token']);
  });
});
