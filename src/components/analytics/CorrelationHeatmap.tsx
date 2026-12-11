/**
 * 相関分析用ヒートマップ
 * 既存 PostingHeatmap が avgER 専用なので、metric 切替可能な派生版を用意する。
 */
'use client';

import React, { useMemo } from 'react';

interface Cell {
  dayOfWeek: number;
  hour: number;
  avgER: number;
  avgReach: number;
  count: number;
}

interface Props {
  data: Cell[];
  metric: 'avgER' | 'avgReach';
}

const DAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function CorrelationHeatmap({ data, metric }: Props) {
  const { cellMap, maxVal } = useMemo(() => {
    const map = new Map<string, Cell>();
    for (const c of data) map.set(`${c.dayOfWeek}-${c.hour}`, c);
    const maxVal = Math.max(...data.map(d => d[metric] || 0), 1);
    return { cellMap: map, maxVal };
  }, [data, metric]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[600px]">
        <div className="flex items-center mb-1 ml-8">
          {HOURS.map(h => (
            <div key={h} className="flex-1 text-center text-[9px] text-slate-400">
              {h % 3 === 0 ? `${h}時` : ''}
            </div>
          ))}
        </div>
        {DAY_LABELS.map((day, dow) => (
          <div key={dow} className="flex items-center mb-0.5">
            <div className="w-8 text-xs text-slate-500 text-right pr-2 font-medium">{day}</div>
            <div className="flex flex-1 gap-0.5">
              {HOURS.map(hour => {
                const cell = cellMap.get(`${dow}-${hour}`);
                const value = cell ? cell[metric] : 0;
                const intensity = value / maxVal;
                return (
                  <div
                    key={hour}
                    className="flex-1 aspect-square rounded-sm cursor-pointer transition-transform hover:scale-125 relative group"
                    style={{
                      backgroundColor: (cell?.count || 0) > 0
                        ? `rgba(59, 130, 246, ${Math.max(0.08, intensity * 0.9)})`
                        : '#f8fafc',
                      border: '1px solid rgba(226, 232, 240, 0.5)',
                    }}
                  >
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                      <div className="bg-slate-800 text-white text-[10px] px-2 py-1.5 rounded-lg whitespace-nowrap shadow-lg">
                        <div className="font-medium">{day}曜 {hour}時</div>
                        <div>投稿数: {cell?.count ?? 0}</div>
                        <div>平均ER: {cell?.avgER?.toFixed(1) ?? 0}%</div>
                        <div>平均リーチ: {cell?.avgReach?.toLocaleString() ?? 0}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-end gap-2 mt-3 mr-1">
          <span className="text-[10px] text-slate-400">低</span>
          <div className="flex gap-0.5">
            {[0.08, 0.2, 0.4, 0.6, 0.9].map((opacity, i) => (
              <div key={i} className="w-3 h-3 rounded-sm" style={{ backgroundColor: `rgba(59, 130, 246, ${opacity})` }} />
            ))}
          </div>
          <span className="text-[10px] text-slate-400">高 ({metric === 'avgER' ? 'ER' : 'Reach'})</span>
        </div>
      </div>
    </div>
  );
}
