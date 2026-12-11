/**
 * 日付範囲セレクター
 * プリセット (7日/30日/90日) + カスタム範囲
 */
'use client';

import React from 'react';
import { Calendar } from 'lucide-react';

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
}

const PRESETS = [
  { label: '7日', days: 7 },
  { label: '30日', days: 30 },
  { label: '90日', days: 90 },
] as const;

export function DateRangePicker({ startDate, endDate, onChange }: DateRangePickerProps) {
  const handlePreset = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - days);
    onChange(formatDate(start), formatDate(end));
  };

  const activeDays = Math.ceil(
    (new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)
  );

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Calendar className="w-4 h-4 text-slate-400" />
      {PRESETS.map((p) => (
        <button
          key={p.days}
          onClick={() => handlePreset(p.days)}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            activeDays === p.days
              ? 'bg-purple-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
          }`}
        >
          {p.label}
        </button>
      ))}
      <div className="flex items-center gap-1 text-xs text-slate-500">
        <input
          type="date"
          value={startDate}
          onChange={(e) => onChange(e.target.value, endDate)}
          className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-purple-400"
        />
        <span>〜</span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => onChange(startDate, e.target.value)}
          className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-purple-400"
        />
      </div>
    </div>
  );
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
