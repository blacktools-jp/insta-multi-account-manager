/**
 * ページヘッダーコンポーネント
 */
import React from 'react';
import { Bell, Search, Menu } from 'lucide-react';
import { UserMenu } from './UserMenu';

interface HeaderProps {
  /** ページタイトル */
  title: string;
  /** サブタイトル */
  subtitle?: string;
  /** モバイルメニュー開閉 */
  onMenuToggle?: () => void;
}

/**
 * ページ上部のヘッダーバー
 * @param props - HeaderProps
 */
export function Header({ title, subtitle, onMenuToggle }: HeaderProps) {
  return (
    <header className="flex items-center justify-between py-6">
      <div className="flex items-center gap-4">
        {/* モバイルメニューボタン */}
        <button
          onClick={onMenuToggle}
          aria-label="メニュー開閉"
          className="lg:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {/* 検索 */}
        <button aria-label="検索" className="p-2.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer">
          <Search className="w-5 h-5" />
        </button>
        {/* 通知 */}
        <button aria-label="通知" className="relative p-2.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer">
          <Bell className="w-5 h-5" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.6)]" />
        </button>
        {/* P2-3: ユーザーメニュー (ログイン状態表示 + ログアウト) */}
        <UserMenu />
      </div>
    </header>
  );
}
