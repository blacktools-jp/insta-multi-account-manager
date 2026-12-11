/**
 * 投稿本数/週 × 平均エンゲージメント率 相関散布図 + 回帰直線
 */
'use client';

import React, { useMemo } from 'react';
import {
  Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Line, ComposedChart,
} from 'recharts';

interface Point {
  weekStart: string;
  postCount: number;
  avgER: number;
}

interface Props {
  points: Point[];
  r: number;
  slope: number;
  intercept: number;
  r2: number;
}

export function WeeklyCadenceCorrelation({ points, r, slope, intercept, r2 }: Props) {
  const { regressionLine, combined } = useMemo(() => {
    if (points.length < 2) return { regressionLine: [], combined: [] };
    const xs = points.map(p => p.postCount);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const regressionLine = [
      { postCount: minX, regressionER: slope * minX + intercept },
      { postCount: maxX, regressionER: slope * maxX + intercept },
    ];
    // Recharts は 1 データセットで scatter と line を描くのが楽なので合成する
    const combined = [
      ...points.map(p => ({ postCount: p.postCount, avgER: p.avgER, weekStart: p.weekStart, regressionER: slope * p.postCount + intercept })),
    ];
    return { regressionLine, combined };
  }, [points, slope, intercept]);

  const rLabel = Number.isFinite(r) ? r.toFixed(2) : '-';
  const correlationHint =
    Math.abs(r) >= 0.7 ? '強い相関' :
    Math.abs(r) >= 0.4 ? '中程度の相関' :
    Math.abs(r) >= 0.2 ? '弱い相関' :
    '相関なし';

  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-3">
        <span className="text-xs text-slate-500">相関係数 r =</span>
        <span className="text-lg font-bold text-purple-600">{rLabel}</span>
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium">{correlationHint}</span>
        <span className="text-[11px] text-slate-400 ml-auto">
          y = {slope.toFixed(2)}x + {intercept.toFixed(2)} (R²={r2.toFixed(2)})
        </span>
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={combined} margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            type="number"
            dataKey="postCount"
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            label={{ value: '週あたり投稿本数', position: 'insideBottom', offset: -5, fill: '#94a3b8', fontSize: 11 }}
          />
          <YAxis
            type="number"
            dataKey="avgER"
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            label={{ value: '平均ER(%)', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', fontSize: '12px' }}
            formatter={((value, key) => [typeof value === 'number' ? value.toFixed(2) : String(value ?? ''), key === 'avgER' ? '平均ER(%)' : key]) as React.ComponentProps<typeof Tooltip>['formatter']}
            labelFormatter={(_, payload) => {
              const p = payload?.[0]?.payload as Point | undefined;
              return p ? `週開始: ${p.weekStart}` : '';
            }}
          />
          <Scatter dataKey="avgER" fill="#8b5cf6" />
          <Line
            type="linear"
            dataKey="regressionER"
            stroke="#ec4899"
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            data={regressionLine}
            isAnimationActive={false}
          />
          <ReferenceLine y={0} stroke="#cbd5e1" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
