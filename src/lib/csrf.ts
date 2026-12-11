export function isAllowedOrigin(origin: string | null, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  try {
    const actual = new URL(origin).origin;
    return allowedOrigins.some(value => value && new URL(value).origin === actual);
  } catch { return false; }
}
