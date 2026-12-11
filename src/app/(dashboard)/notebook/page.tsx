/**
 * ネタ帳ページ
 * 投稿アイデアやメモの管理
 */
'use client';

import React from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { mockNotes } from '@/data/mock';
import { Plus, Search, Tag, Calendar, Edit3, Trash2 } from 'lucide-react';

/**
 * ネタ帳 - 投稿アイデア・メモの保存と管理
 */
export default function NotebookPage() {
  return (
    <div className="max-w-5xl mx-auto">
      <Header
        title="ネタ帳"
        subtitle="投稿アイデアやメモを整理・管理"
      />

      {/* ツールバー */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="ネタを検索..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 transition-all font-medium shadow-sm"
          />
        </div>
        <Button variant="primary" size="md">
          <Plus className="w-4 h-4" />
          ネタを追加
        </Button>
      </div>

      {/* ネタ一覧 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {mockNotes.map((note) => (
          <Card key={note.id} className="p-5" hover>
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-base font-semibold text-white">{note.title}</h3>
              <div className="flex gap-1 shrink-0 ml-2">
                <button className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer">
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed mb-3">{note.content}</p>
            <div className="flex items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {note.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-0.5 text-[10px] text-purple-400/70 px-2 py-0.5 rounded-full bg-purple-500/10"
                  >
                    <Tag className="w-2.5 h-2.5" />
                    {tag}
                  </span>
                ))}
              </div>
              <span className="text-[10px] text-slate-600 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {new Date(note.updatedAt).toLocaleDateString('ja-JP')}
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
