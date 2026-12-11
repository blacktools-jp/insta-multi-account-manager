/**
 * アカウント選択セレクター
 * 全アカウント or 個別アカウント
 */
'use client';

import React from 'react';
import { Users } from 'lucide-react';

interface Account {
  instagram_id: string;
  username: string;
  display_name: string;
}

interface AccountSelectorProps {
  accounts: Account[];
  selectedId: string | null;
  onChange: (accountId: string | null) => void;
}

export function AccountSelector({ accounts, selectedId, onChange }: AccountSelectorProps) {
  return (
    <div className="flex items-center gap-2">
      <Users className="w-4 h-4 text-slate-400" />
      <select
        aria-label="アカウント選択"
        value={selectedId || ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-purple-400 min-w-[160px]"
      >
        <option value="">全アカウント</option>
        {accounts.map((acc) => (
          <option key={acc.instagram_id} value={acc.instagram_id}>
            @{acc.username}
          </option>
        ))}
      </select>
    </div>
  );
}
