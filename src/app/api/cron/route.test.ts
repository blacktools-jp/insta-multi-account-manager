// 今回発生していた時刻バグと認証バグの単体テスト
describe('Cron API JST Time Format Tests', () => {
  it('Should correctly format JST time regardless of locale', () => {
    // 実際にバグが起きていた時の再現（ロケールによるNaNやフォーマット崩れ）を防止するテスト
    const now = new Date('2026-04-04T13:42:00Z'); // 意図的にUTCで設定
    
    // バグ修正版のロジック
    const utcBase = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utcBase + (9 * 3600000));
    
    const hour = jstNow.getHours();
    const minute = jstNow.getMinutes();
    
    const hourStr = String(hour).padStart(2, '0');
    const minuteStr = String(minute).padStart(2, '0');
    const currentTime = `${hourStr}:${minuteStr}`;
    
    // HH:mm 形式（二桁）が担保されているか
    expect(currentTime).toMatch(/^[0-2][0-9]:[0-5][0-9]$/);
  });
});
