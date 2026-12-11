/**
 * メインレイアウトコンポーネント
 * サイドバー + メインコンテンツのラッパー
 * ログインページではサイドバーを非表示にする
 */
'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from './Sidebar';

interface MainLayoutProps {
  children: React.ReactNode;
}

/** サイドバーを非表示にするパス一覧 */
const NO_SIDEBAR_PATHS = ['/login'];

/**
 * アプリ全体のレイアウト - サイドバー + メインコンテンツ
 * @param props - MainLayoutProps
 */
export function MainLayout({ children }: MainLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  // basePath ('/insta-manager') は usePathname() の結果に含まれる場合がある
  const normalizedPath = pathname?.replace(/^\/insta-manager/, '') || '/';
  const hideSidebar = NO_SIDEBAR_PATHS.some(p => normalizedPath === p || normalizedPath.startsWith(p + '/'));

  if (hideSidebar) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* サイドバー */}
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

      {/* メインコンテンツ */}
      <main
        className={`
          transition-all duration-300 ease-in-out
          ${collapsed ? 'lg:ml-[72px]' : 'lg:ml-[260px]'}
          px-6 lg:px-8 pb-8
        `}
      >
        {children}
      </main>
    </div>
  );
}

