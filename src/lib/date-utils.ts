/** JST（UTC+9）オフセット（ミリ秒） */
export const JST_OFFSET_MS = 9 * 3600 * 1000;

/** JST（UTC+9）の現在時刻を返す */
export function getJSTNow(): Date {
  const now = new Date();
  const utcBase = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcBase + JST_OFFSET_MS);
}

/** JST日付文字列を返す (YYYY-MM-DD) */
export function getJSTDateString(date?: Date): string {
  const d = date || getJSTNow();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** JST時刻文字列を返す (HH:MM) */
export function getJSTTimeString(date?: Date): string {
  const d = date || getJSTNow();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 日付をフォーマット (YYYY-MM-DD) — 任意のDateオブジェクト用 */
export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
