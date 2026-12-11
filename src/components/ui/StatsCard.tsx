/**
 * KPIカードコンポーネント
 * ダッシュボードの統計情報表示用
 */
'use client';

import React from 'react';
import { TrendingUp, TrendingDown, Minus, Users, ImagePlus, CalendarClock } from 'lucide-react';
import type { DashboardKPI } from '@/types';

/** アイコン名からコンポーネントへのマッピング */
const ICON_MAP: Record<string, React.ElementType> = {
  Users,
  ImagePlus,
  CalendarClock,
  TrendingUp,
};

interface StatsCardProps {
  kpi: DashboardKPI;
}

/**
 * KPIカード - 統計情報を発光カード内に表示
 * @param props - StatsCardProps
 */
export function StatsCard({ kpi }: StatsCardProps) {
  const IconComponent = ICON_MAP[kpi.icon] || Users;
  const TrendIcon = kpi.trend === 'up' ? TrendingUp : kpi.trend === 'down' ? TrendingDown : Minus;
  const trendColor = kpi.trend === 'up' ? 'text-emerald-400' : kpi.trend === 'down' ? 'text-red-400' : 'text-slate-400';

  return (
    <div className="relative group">
      {/* 発光ボーダー（微弱化） */}
      <div className="absolute -inset-[1px] rounded-2xl bg-gradient-to-br from-purple-200 to-blue-200 opacity-0 group-hover:opacity-50 transition-opacity duration-500" />
      <div className="relative rounded-2xl bg-white border border-slate-200 p-6 transition-all duration-300 group-hover:shadow-md group-hover:border-purple-200">
        <div className="flex items-start justify-between">
          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{kpi.label}</p>
            <p className="text-3xl font-bold text-slate-900">{kpi.value}</p>
            <div className={`flex items-center gap-1 text-xs ${trendColor}`}>
              <TrendIcon className="w-3 h-3" />
              <span>{kpi.change > 0 ? '+' : ''}{kpi.change}%</span>
              <span className="text-slate-500 ml-1">先月比</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-purple-50 text-purple-600 border border-purple-100">
            <IconComponent className="w-6 h-6" />
          </div>
        </div>
      </div>
    </div>
  );
}
