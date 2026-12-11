/**
 * 左サイドバーコンポーネント
 * 50アカウント規模対応のナビゲーション
 * バッジはDBから実データを取得して表示
 */
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Sparkles,
  CalendarClock,
  History,
  UserCog,
  BookOpen,
  Settings,
  Camera,
  ChevronLeft,
  ChevronRight,
  Library,
  CircleDot,
  ImagePlus,
  BarChart3,
  Terminal,
  HelpCircle,
  Video,
  MessageSquare,
  Target,
  GitCompare,
  FileBarChart,
  AtSign,
} from 'lucide-react';
import { MENU_ITEMS, BASE_PATH } from '@/lib/constants';

/** アイコン名からコンポーネントへのマッピング */
const ICON_MAP: Record<string, React.ElementType> = {
  LayoutDashboard,
  Users,
  Sparkles,
  CalendarClock,
  History,
  UserCog,
  BookOpen,
  Settings,
  Library,
  CircleDot,
  ImagePlus,
  BarChart3,
  Terminal,
  HelpCircle,
  Video,
  MessageSquare,
  Target,
  GitCompare,
  FileBarChart,
  AtSign,
};

interface SidebarProps {
  /** 折りたたみ状態 */
  collapsed: boolean;
  /** 折りたたみ状態トグル */
  onToggle: () => void;
}

/** href → バッジ値のマップ型 */
type BadgeMap = Record<string, number>;

/**
 * サイドバーナビゲーション - 固定左サイドバー
 * @param props - SidebarProps
 */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const [badges, setBadges] = useState<BadgeMap>({});

  useEffect(() => {
    let cancelled = false;
    async function fetchCounts() {
      try {
        const res = await fetch(`${BASE_PATH}/api/sidebar-counts`);
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data.success) return;
        const map: BadgeMap = {};
        if (data.accounts != null) map['/accounts'] = data.accounts;
        if (data.scheduled != null) map['/schedule'] = data.scheduled;
        setBadges(map);
      } catch {
        // サイレント失敗 — バッジが表示されないだけ
      }
    }
    fetchCounts();
    return () => { cancelled = true; };
  }, [pathname]); // ページ遷移ごとに再取得

  return (
    <aside
      className={`
        fixed left-0 top-0 z-40 h-screen
        flex flex-col
        bg-white/95 backdrop-blur-md shadow-sm
        border-r border-slate-200
        transition-all duration-300 ease-in-out
        ${collapsed ? 'w-[72px]' : 'w-[260px]'}
      `}
    >
      {/* ロゴエリア */}
      <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-200">
        <div className="relative shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-[0_0_15px_rgba(168,85,247,0.3)]">
            <Camera className="w-5 h-5 text-white" />
          </div>
        </div>
        {!collapsed && (
          <div className="overflow-hidden">
            <h1 className="text-sm font-bold text-slate-900 whitespace-nowrap">InstaManager</h1>
            <p className="text-[10px] text-slate-500 whitespace-nowrap">50アカウント運用</p>
          </div>
        )}
      </div>

      {/* メニュー */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {MENU_ITEMS.map((item) => {
          const Icon = ICON_MAP[item.icon] || LayoutDashboard;
          const isActive = pathname === item.href;
          const badgeValue = badges[item.href];

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`
                group relative flex items-center gap-3 px-3 py-2.5 rounded-xl
                transition-all duration-200
                ${isActive
                  ? 'bg-purple-50 text-purple-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }
              `}
              title={collapsed ? item.label : undefined}
            >
              {/* アクティブインジケータ */}
              {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 rounded-r-full bg-gradient-to-b from-purple-400 to-blue-400" />
              )}
              <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-purple-400' : 'group-hover:text-purple-300'}`} />
              {!collapsed && (
                <>
                  <span className="text-sm font-medium flex-1">{item.label}</span>
                  {badgeValue != null && badgeValue > 0 && (
                    <span className={`
                      px-2 py-0.5 text-[10px] font-semibold rounded-full
                      ${isActive
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-slate-100 text-slate-500'
                      }
                    `}>
                      {badgeValue}
                    </span>
                  )}
                </>
              )}
            </Link>
          );
        })}
      </nav>

      {/* 折りたたみボタン */}
      <div className="p-3 border-t border-slate-200">
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-all duration-200 cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span className="text-xs">折りたたむ</span>}
        </button>
      </div>
    </aside>
  );
}

