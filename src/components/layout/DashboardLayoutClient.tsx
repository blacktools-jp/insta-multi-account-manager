/**
 * ダッシュボード系レイアウト (サイドバーあり)
 * ログイン後の全ページで使用 (クライアント側状態管理)
 * ToastProvider / ConfirmProvider を配置してダッシュボード全体で利用可能にする
 */
'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { ToastProvider } from '@/components/ui/Toast';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { BASE_PATH } from '@/lib/constants';

export default function DashboardLayoutClient({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // クライアント側でもセッションを検証し、無効ならキャッシュを無視して強制リダイレクト
    fetch(`${BASE_PATH}/api/auth/session`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.user === null) {
          window.location.href = `${BASE_PATH}/login`;
        }
      })
      .catch(() => {});
  }, []);

  return (
    <ToastProvider>
      <ConfirmProvider>
        <div className="min-h-screen bg-slate-50">
          <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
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
      </ConfirmProvider>
    </ToastProvider>
  );
}
