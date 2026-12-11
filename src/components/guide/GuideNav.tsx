import React from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Settings, Sparkles, BookOpen } from 'lucide-react';

/** ガイド系ページの識別子 */
export type GuideKey = 'guide' | 'ai-guide' | 'manual';

/** ガイド3ページの定義（役割を明確化して導線を一本化する） */
const GUIDE_LINKS: { key: GuideKey; href: string; label: string; icon: React.ReactNode }[] = [
  { key: 'guide', href: '/guide', label: 'セットアップ', icon: <Settings className="w-4 h-4" /> },
  { key: 'ai-guide', href: '/ai-guide', label: 'AI生成ガイド', icon: <Sparkles className="w-4 h-4" /> },
  { key: 'manual', href: '/manual', label: '運用マニュアル', icon: <BookOpen className="w-4 h-4" /> },
];

/**
 * ガイド系ページ共通のナビゲーション + 役割説明ブロック。
 *
 * 3つのガイド（/guide・/ai-guide・/manual）は内容が重複しやすいため、
 * 各ページ冒頭に「このページの役割」と他ガイドへのリンクを表示し、
 * 利用者が迷わず目的のページへ移動できるようにする。
 *
 * @param current 現在表示中のガイド（該当リンクを強調表示する）
 * @param role このページの役割を説明する短い文言
 */
export function GuideNav({ current, role }: { current: GuideKey; role: string }) {
  return (
    <Card className="p-5 mt-6 border-slate-200 bg-slate-50/60">
      <p className="text-xs font-bold text-slate-500 mb-1">このページの役割</p>
      <p className="text-sm text-slate-700 mb-4 leading-relaxed">{role}</p>
      <nav className="flex flex-wrap gap-2" aria-label="ガイド間ナビゲーション">
        {GUIDE_LINKS.map((g) => {
          const active = g.key === current;
          return (
            <Link
              key={g.key}
              href={g.href}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-purple-600 text-white border-purple-600 cursor-default'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-purple-300 hover:text-purple-600'
              }`}
            >
              {g.icon}
              {g.label}
            </Link>
          );
        })}
      </nav>
    </Card>
  );
}
