/**
 * ハッシュタグ バズ率ランキング
 */
'use client';

import React from 'react';
import { TrendingUp } from 'lucide-react';

interface Item {
  hashtag: string;
  postCount: number;
  buzzCount: number;
  buzzRate: number;
  avgER: number;
}

interface Props {
  data: Item[];
}

export function HashtagBuzzRanking({ data }: Props) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-400 text-sm">
        ハッシュタグデータがありません
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="text-left py-2 px-3 text-xs font-medium text-slate-500">#</th>
            <th className="text-left py-2 px-3 text-xs font-medium text-slate-500">ハッシュタグ</th>
            <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">使用数</th>
            <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">バズ数</th>
            <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">バズ率</th>
            <th className="text-right py-2 px-3 text-xs font-medium text-slate-500">平均ER</th>
          </tr>
        </thead>
        <tbody>
          {data.map((item, idx) => (
            <tr key={item.hashtag} className="border-b border-slate-100 hover:bg-purple-50/50 transition-colors">
              <td className="py-2 px-3 text-xs text-slate-400 w-8">{idx + 1}</td>
              <td className="py-2 px-3 text-xs text-slate-800 font-medium">#{item.hashtag}</td>
              <td className="text-right py-2 px-3 text-xs text-slate-600">{item.postCount}</td>
              <td className="text-right py-2 px-3 text-xs text-slate-600">{item.buzzCount}</td>
              <td className="text-right py-2 px-3 text-xs font-medium text-purple-600">
                <span className="inline-flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" />
                  {item.buzzRate}%
                </span>
              </td>
              <td className="text-right py-2 px-3 text-xs text-slate-600">{item.avgER}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
