/**
 * CSV 出力ユーティリティ
 * 外部依存なし。RFC4180 エスケープ + Excel 用 BOM。
 */
import { NextResponse } from 'next/server';

/** 1 セル分のエスケープ処理 */
function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = typeof value === 'string' ? value : String(value);
  // ダブルクオート・カンマ・改行を含む場合のみダブルクオートで囲む
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 列定義 */
export interface CsvColumn<T> {
  key: keyof T | string;
  label: string;
  /** 値の加工が必要な場合に指定 */
  format?: (row: T) => unknown;
}

/**
 * オブジェクト配列を CSV 文字列に変換する。
 * 先頭に UTF-8 BOM を付与して Excel での文字化けを防ぐ。
 */
export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: CsvColumn<T>[],
): string {
  const header = columns.map(c => escapeCell(c.label)).join(',');
  const body = rows.map(row =>
    columns
      .map(col => {
        const raw = col.format ? col.format(row) : row[col.key as keyof T];
        return escapeCell(raw);
      })
      .join(','),
  );
  return '\uFEFF' + [header, ...body].join('\r\n') + '\r\n';
}

/** CSV を Response として返す */
export function csvResponse(filename: string, csv: string): Response {
  // RFC 5987 互換のファイル名。日本語ファイル名でもダウンロードできるよう encodeURI する。
  const encoded = encodeURIComponent(filename).replace(/['()]/g, escape);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'no-store',
    },
  });
}
