/**
 * 投稿時間帯ヒートマップ
 * 曜日(Y軸) × 時間帯(X軸) のグリッドで平均ERや投稿数を色で表現
 */
'use client';

import React, { useMemo } from 'react';

interface HeatmapCell {
  dayOfWeek: number;
  hour: number;
  avgER: number;
  avgReach: number;
  count: number;
}

interface PostingHeatmapProps {
  data: HeatmapCell[];
}

const DAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function PostingHeatmap({ data }: PostingHeatmapProps) {
  const { cellMap, maxER, maxCount } = useMemo(() => {
    const map = new Map<string, HeatmapCell>();
    for (const cell of data) {
      map.set(`${cell.dayOfWeek}-${cell.hour}`, cell);
    }
    const maxER = Math.max(...data.map(d => d.avgER), 1);
    const maxCount = Math.max(...data.map(d => d.count), 1);
    return { cellMap: map, maxER, maxCount };
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[600px]">
        {/* 時間ラベル */}
        <div className="flex items-center mb-1 ml-8">
          {HOURS.map((h) => (
            <div key={h} className="flex-1 text-center text-[9px] text-slate-400">
              {h % 3 === 0 ? `${h}時` : ''}
            </div>
          ))}
        </div>

        {/* グリッド */}
        {DAY_LABELS.map((day, dow) => (
          <div key={dow} className="flex items-center mb-0.5">
            <div className="w-8 text-xs text-slate-500 text-right pr-2 font-medium">{day}</div>
            <div className="flex flex-1 gap-0.5">
              {HOURS.map((hour) => {
                const cell = cellMap.get(`${dow}-${hour}`);
                const intensity = cell ? cell.avgER / maxER : 0;
                const count = cell?.count || 0;

                return (
                  <div
                    key={hour}
                    className="flex-1 aspect-square rounded-sm cursor-pointer transition-transform hover:scale-125 relative group"
                    style={{
                      backgroundColor: count > 0
                        ? `rgba(139, 92, 246, ${Math.max(0.08, intensity * 0.9)})`
                        : '#f8fafc',
                      border: '1px solid rgba(226, 232, 240, 0.5)',
                    }}
                  >
                    {/* ツールチップ */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-50">
                      <div className="bg-slate-800 text-white text-[10px] px-2 py-1.5 rounded-lg whitespace-nowrap shadow-lg">
                        <div className="font-medium">{day}曜 {hour}時</div>
                        <div>投稿数: {count}</div>
                        <div>平均ER: {cell?.avgER.toFixed(1) ?? 0}%</div>
                        <div>平均リーチ: {cell?.avgReach.toLocaleString() ?? 0}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* 凡例 */}
        <div className="flex items-center justify-end gap-2 mt-3 mr-1">
          <span className="text-[10px] text-slate-400">低</span>
          <div className="flex gap-0.5">
            {[0.08, 0.2, 0.4, 0.6, 0.9].map((opacity, i) => (
              <div
                key={i}
                className="w-3 h-3 rounded-sm"
                style={{ backgroundColor: `rgba(139, 92, 246, ${opacity})` }}
              />
            ))}
          </div>
          <span className="text-[10px] text-slate-400">高 (ER)</span>
          <span className="text-[10px] text-slate-300 ml-2">
            最大投稿数: {maxCount}件
          </span>
        </div>
      </div>
    </div>
  );
}
