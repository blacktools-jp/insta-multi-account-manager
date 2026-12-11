/**
 * アカウント比較テーブル
 * 全アカウントのKPIを表形式で一覧・ソート可能
 */
'use client';

import React, { useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

interface ComparisonItem {
  accountId: string;
  username: string;
  displayName: string;
  status: string;
  category: string;
  followersCount: number;
  reach: number;
  profileViews: number;
  avgEngagementRate: number;
  recentPostCount: number;
}

interface AccountComparisonProps {
  data: ComparisonItem[];
}

type SortField = 'followersCount' | 'avgEngagementRate' | 'reach' | 'recentPostCount';

const COLUMNS: { key: SortField; label: string }[] = [
  { key: 'followersCount', label: 'フォロワー' },
  { key: 'avgEngagementRate', label: '平均ER' },
  { key: 'reach', label: 'リーチ' },
  { key: 'recentPostCount', label: '投稿数(30日)' },
];

export function AccountComparison({ data }: AccountComparisonProps) {
  const [sortField, setSortField] = useState<SortField>('followersCount');
  const [sortAsc, setSortAsc] = useState(false);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const sorted = [...data].sort((a, b) => {
    const diff = (a[sortField] || 0) - (b[sortField] || 0);
    return sortAsc ? diff : -diff;
  });

  const statusVariant = (s: string) => {
    if (s === 'connected') return 'success' as const;
    if (s === 'expired') return 'warning' as const;
    return 'danger' as const;
  };

  const statusLabel = (s: string) => {
    if (s === 'connected') return '接続中';
    if (s === 'expired') return '期限切れ';
    return '未接続';
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="text-left py-3 px-3 text-xs font-medium text-slate-500">アカウント</th>
            <th className="text-left py-3 px-2 text-xs font-medium text-slate-500">ステータス</th>
            {COLUMNS.map((col) => (
              <th
                key={col.key}
                className="text-right py-3 px-3 text-xs font-medium text-slate-500 cursor-pointer hover:text-purple-600 select-none"
                onClick={() => handleSort(col.key)}
              >
                <div className="flex items-center justify-end gap-1">
                  {col.label}
                  {sortField === col.key ? (
                    sortAsc ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                  ) : null}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) => (
            <tr
              key={item.accountId}
              className="border-b border-slate-100 hover:bg-purple-50/50 transition-colors"
            >
              <td className="py-2.5 px-3">
                <div>
                  <p className="text-xs font-medium text-slate-900">@{item.username}</p>
                  <p className="text-[10px] text-slate-400">{item.category}</p>
                </div>
              </td>
              <td className="py-2.5 px-2">
                <Badge variant={statusVariant(item.status)}>{statusLabel(item.status)}</Badge>
              </td>
              <td className="text-right py-2.5 px-3 text-xs text-slate-700 font-medium">
                {item.followersCount.toLocaleString()}
              </td>
              <td className="text-right py-2.5 px-3 text-xs text-purple-600 font-medium">
                {item.avgEngagementRate}%
              </td>
              <td className="text-right py-2.5 px-3 text-xs text-slate-600">
                {item.reach.toLocaleString()}
              </td>
              <td className="text-right py-2.5 px-3 text-xs text-slate-600">
                {item.recentPostCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
