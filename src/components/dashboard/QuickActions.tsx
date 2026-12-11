/**
 * クイックアクションカードコンポーネント
 */
'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, CalendarPlus, AtSign, BookPlus } from 'lucide-react';

/** クイックアクション定義 */
const ACTIONS = [
  {
    label: 'AIで投稿作成',
    description: 'キャプション・ハッシュタグをAI生成',
    href: '/generate',
    icon: Sparkles,
    gradient: 'from-purple-500 to-pink-500',
    glow: 'rgba(168,85,247,0.3)',
  },
  {
    label: 'Threads に投稿',
    description: 'テキスト・画像を即時投稿',
    href: '/threads',
    icon: AtSign,
    gradient: 'from-slate-700 to-slate-900',
    glow: 'rgba(15,23,42,0.35)',
  },
  {
    label: '予約投稿を追加',
    description: '日時指定で自動投稿',
    href: '/schedule',
    icon: CalendarPlus,
    gradient: 'from-blue-500 to-cyan-400',
    glow: 'rgba(59,130,246,0.3)',
  },
  {
    label: 'ネタ帳に追加',
    description: 'アイデアをメモ',
    href: '/notebook',
    icon: BookPlus,
    gradient: 'from-amber-500 to-orange-400',
    glow: 'rgba(245,158,11,0.3)',
  },
];

/**
 * クイックアクション - 4つのアクションカード
 */
export function QuickActions() {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-white">クイックアクション</h2>
      <div className="space-y-3">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              className="group flex items-center gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:bg-white/[0.05] hover:border-white/[0.12] transition-all duration-300"
              style={{ ['--action-glow' as string]: action.glow }}
            >
              <div
                className={`
                  w-11 h-11 rounded-xl bg-gradient-to-br ${action.gradient}
                  flex items-center justify-center shrink-0
                  shadow-[0_0_20px_var(--action-glow)]
                  group-hover:shadow-[0_0_30px_var(--action-glow)]
                  transition-shadow duration-300
                `}
              >
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-medium text-white group-hover:text-purple-300 transition-colors">
                  {action.label}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">{action.description}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
