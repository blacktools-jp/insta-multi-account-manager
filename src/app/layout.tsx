import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InstaManager - Instagram複数アカウント管理",
  description: "50アカウント規模のInstagram運用を自動化するWebアプリ。リール・ストーリー・フィード投稿、AI生成、予約投稿に対応。",
};

/**
 * ルートレイアウト - 全ページ共通
 * サイドバーの表示制御は Route Groups ((auth) / (dashboard)) の layout で行う
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full">
        {/* 背景装飾 */}
        <div className="bg-orb-purple" />
        <div className="bg-orb-blue" />

        {children}
      </body>
    </html>
  );
}

