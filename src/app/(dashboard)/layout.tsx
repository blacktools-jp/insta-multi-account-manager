/**
 * ダッシュボード系レイアウト (サーバーサイド検証)
 * ログイン後の全ページで使用
 */
import React from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth';
import DashboardLayoutClient from '@/components/layout/DashboardLayoutClient';

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // SSR時のダミーRequestを構築し、getAuthContextの引数制約を遵守して検証
  const reqHeaders = await headers();
  const mockReq = new Request('http://localhost', { headers: reqHeaders });
  const auth = await getAuthContext(mockReq);

  if (!auth) {
    redirect('/login');
  }

  return <DashboardLayoutClient>{children}</DashboardLayoutClient>;
}
