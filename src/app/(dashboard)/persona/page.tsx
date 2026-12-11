/**
 * ペルソナ設定ページ
 * アカウントごとのキャラ設定管理（Supabase連携）
 */
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from '@/components/layout/Header';
import { GlowCard } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Plus, Edit3, UserCog, MessageSquare, Target, Sparkles, Trash2, Save, X } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';

interface Persona {
  id: string;
  name: string;
  account_ids: string[];
  first_person: string;
  writing_style: string;
  endings: string[];
  ng_expressions: string[];
  values: string;
  target_audience: string;
  themes: string[];
  cta_style: string;
}

interface Account {
  id: string;
  username: string;
  account_name?: string;
}

interface PersonaForm {
  name: string;
  account_ids: string[];
  first_person: string;
  writing_style: string;
  endings: string;
  ng_expressions: string;
  values: string;
  target_audience: string;
  themes: string;
  cta_style: string;
}

const emptyForm: PersonaForm = {
  name: '',
  account_ids: [],
  first_person: '',
  writing_style: '',
  endings: '',
  ng_expressions: '',
  values: '',
  target_audience: '',
  themes: '',
  cta_style: '',
};

function personaToForm(p: Persona): PersonaForm {
  return {
    name: p.name,
    account_ids: p.account_ids || [],
    first_person: p.first_person || '',
    writing_style: p.writing_style || '',
    endings: (p.endings || []).join(', '),
    ng_expressions: (p.ng_expressions || []).join(', '),
    values: p.values || '',
    target_audience: p.target_audience || '',
    themes: (p.themes || []).join(', '),
    cta_style: p.cta_style || '',
  };
}

function formToPayload(form: PersonaForm) {
  const splitCsv = (s: string) =>
    s.split(',').map((v) => v.trim()).filter(Boolean);
  return {
    name: form.name,
    account_ids: form.account_ids,
    first_person: form.first_person,
    writing_style: form.writing_style,
    endings: splitCsv(form.endings),
    ng_expressions: splitCsv(form.ng_expressions),
    values: form.values,
    target_audience: form.target_audience,
    themes: splitCsv(form.themes),
    cta_style: form.cta_style,
  };
}

/**
 * ペルソナ設定 - AI生成時の人格・文体をアカウント毎に定義
 */
export default function PersonaPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [personas, setPersonas] = useState<Persona[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // モーダル関連
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PersonaForm>(emptyForm);

  // 削除確認（useConfirm に移行したため deleteTarget は参照のみ残す）
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const fetchPersonas = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/personas`);
      const json = await res.json();
      if (json.success) setPersonas(json.data || []);
    } catch (e) {
      console.error('ペルソナ取得エラー:', e);
    }
  }, []);

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/accounts`);
      const json = await res.json();
      if (json.success) setAccounts(json.data || []);
    } catch (e) {
      console.error('アカウント取得エラー:', e);
    }
  }, []);

  useEffect(() => {
    Promise.all([fetchPersonas(), fetchAccounts()]).finally(() => setLoading(false));
  }, [fetchPersonas, fetchAccounts]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEditModal = (persona: Persona) => {
    setEditingId(persona.id);
    setForm(personaToForm(persona));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setForm(emptyForm);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = formToPayload(form);
      if (editingId) {
        // 更新
        const res = await fetch(`${BASE_PATH}/api/personas`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: editingId, ...payload }),
        });
        const json = await res.json();
        if (json.success) {
          await fetchPersonas();
          closeModal();
          toast.success('ペルソナを保存しました');
        } else {
          toast.error(`保存エラー: ${json.error}`);
        }
      } else {
        // 新規作成
        const res = await fetch(`${BASE_PATH}/api/personas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (json.success) {
          await fetchPersonas();
          closeModal();
          toast.success('ペルソナを作成しました');
        } else {
          toast.error(`作成エラー: ${json.error}`);
        }
      }
    } catch (e) {
      console.error('保存エラー:', e);
      toast.error('保存中にエラーが発生しました');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ message: 'このペルソナを削除しますか？', variant: 'danger', confirmLabel: '削除する' });
    if (!ok) { setDeleteTarget(null); return; }
    try {
      const res = await fetch(`${BASE_PATH}/api/personas?id=${id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        await fetchPersonas();
        toast.success('ペルソナを削除しました');
      } else {
        toast.error(`削除エラー: ${json.error}`);
      }
    } catch (e) {
      console.error('削除エラー:', e);
      toast.error('削除中にエラーが発生しました');
    } finally {
      setDeleteTarget(null);
    }
  };

  const toggleAccountId = (accountId: string) => {
    setForm((prev) => ({
      ...prev,
      account_ids: prev.account_ids.includes(accountId)
        ? prev.account_ids.filter((id) => id !== accountId)
        : [...prev.account_ids, accountId],
    }));
  };

  const inputClass =
    'w-full px-3 py-2 bg-white/[0.06] border border-white/[0.08] rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/30 transition-colors';
  const labelClass = 'block text-xs font-medium text-slate-400 mb-1';

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto">
        <Header title="ペルソナ設定" subtitle="アカウントごとの人格・文体をAI生成に反映" />
        <div className="text-center text-slate-500 py-20">読み込み中...</div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      <Header
        title="ペルソナ設定"
        subtitle="アカウントごとの人格・文体をAI生成に反映"
      />

      <div className="flex justify-end mb-6">
        <Button variant="primary" size="md" onClick={openCreateModal}>
          <Plus className="w-4 h-4" />
          ペルソナ追加
        </Button>
      </div>

      {personas.length === 0 ? (
        <GlowCard>
          <div className="text-center py-12">
            <UserCog className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">ペルソナがまだありません</p>
            <p className="text-slate-500 text-xs mt-1">「ペルソナ追加」ボタンから作成してください</p>
          </div>
        </GlowCard>
      ) : (
        <div className="space-y-6">
          {personas.map((persona) => {
            const linkedAccounts = accounts.filter((a) =>
              (persona.account_ids || []).includes(a.id)
            );

            return (
              <GlowCard key={persona.id}>
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 flex items-center justify-center">
                      <UserCog className="w-5 h-5 text-purple-400" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-white">{persona.name}</h3>
                      <div className="flex items-center gap-2 mt-0.5">
                        {linkedAccounts.map((acc) => (
                          <span key={acc.id} className="text-[10px] text-slate-500">
                            @{acc.username}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(persona)}
                      className="p-2 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(persona.id)}
                      className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1">
                        一人称 / 文体
                      </p>
                      <p className="text-sm text-slate-300">
                        {persona.first_person || '—'} / {persona.writing_style || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1">
                        よく使う語尾
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(persona.endings || []).length > 0 ? (
                          persona.endings.map((e) => (
                            <Badge key={e} variant="info" size="sm">
                              {e}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-slate-600">未設定</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1">
                        NG表現
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(persona.ng_expressions || []).length > 0 ? (
                          persona.ng_expressions.map((ng) => (
                            <Badge key={ng} variant="danger" size="sm">
                              {ng}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-slate-600">未設定</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <Target className="w-3 h-3" /> ターゲット
                      </p>
                      <p className="text-sm text-slate-300">{persona.target_audience || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> 得意テーマ
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(persona.themes || []).length > 0 ? (
                          persona.themes.map((t) => (
                            <Badge key={t} variant="default" size="sm">
                              {t}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-slate-600">未設定</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" /> CTAスタイル
                      </p>
                      <p className="text-sm text-slate-300">{persona.cta_style || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* 削除確認 */}
                {deleteTarget === persona.id && (
                  <div className="mt-4 pt-4 border-t border-white/[0.08]">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-red-400">
                        「{persona.name}」を削除しますか？この操作は取り消せません。
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setDeleteTarget(null)}
                          className="px-3 py-1.5 text-xs text-slate-400 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] rounded-lg transition-colors"
                        >
                          キャンセル
                        </button>
                        <button
                          onClick={() => handleDelete(persona.id)}
                          className="px-3 py-1.5 text-xs text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                        >
                          削除する
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </GlowCard>
            );
          })}
        </div>
      )}

      {/* 作成・編集モーダル */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="persona-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeModal} />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-white/[0.08] rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 id="persona-modal-title" className="text-lg font-semibold text-white">
                {editingId ? 'ペルソナ編集' : 'ペルソナ追加'}
              </h2>
              <button
                onClick={closeModal}
                className="p-2 rounded-lg text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* ペルソナ名 */}
              <div>
                <label htmlFor="persona-name" className={labelClass}>ペルソナ名 *</label>
                <input
                  id="persona-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例: カジュアル美容アドバイザー"
                  className={inputClass}
                />
              </div>

              {/* アカウント選択 */}
              <div>
                <label className={labelClass}>リンクするアカウント</label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {accounts.length === 0 ? (
                    <span className="text-xs text-slate-600">アカウントが登録されていません</span>
                  ) : (
                    accounts.map((acc) => {
                      const selected = form.account_ids.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => toggleAccountId(acc.id)}
                          className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                            selected
                              ? 'bg-purple-500/20 border-purple-500/40 text-purple-300'
                              : 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:border-white/[0.15]'
                          }`}
                        >
                          @{acc.username}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* 一人称・文体 */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>一人称</label>
                  <input
                    type="text"
                    value={form.first_person}
                    onChange={(e) => setForm({ ...form, first_person: e.target.value })}
                    placeholder="例: 私"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>文体</label>
                  <input
                    type="text"
                    value={form.writing_style}
                    onChange={(e) => setForm({ ...form, writing_style: e.target.value })}
                    placeholder="例: カジュアル敬語"
                    className={inputClass}
                  />
                </div>
              </div>

              {/* よく使う語尾 */}
              <div>
                <label className={labelClass}>よく使う語尾（カンマ区切り）</label>
                <input
                  type="text"
                  value={form.endings}
                  onChange={(e) => setForm({ ...form, endings: e.target.value })}
                  placeholder="例: 〜だよ, 〜かも, 〜してみて"
                  className={inputClass}
                />
              </div>

              {/* NG表現 */}
              <div>
                <label className={labelClass}>NG表現（カンマ区切り）</label>
                <input
                  type="text"
                  value={form.ng_expressions}
                  onChange={(e) => setForm({ ...form, ng_expressions: e.target.value })}
                  placeholder="例: 絶対, 必ず, 激安"
                  className={inputClass}
                />
              </div>

              {/* 価値観 */}
              <div>
                <label className={labelClass}>価値観・ポリシー</label>
                <textarea
                  value={form.values}
                  onChange={(e) => setForm({ ...form, values: e.target.value })}
                  placeholder="例: 正直で親しみやすい情報発信を心がける"
                  rows={2}
                  className={inputClass}
                />
              </div>

              {/* ターゲット */}
              <div>
                <label className={labelClass}>ターゲット</label>
                <input
                  type="text"
                  value={form.target_audience}
                  onChange={(e) => setForm({ ...form, target_audience: e.target.value })}
                  placeholder="例: 20〜30代の美容に関心がある女性"
                  className={inputClass}
                />
              </div>

              {/* 得意テーマ */}
              <div>
                <label className={labelClass}>得意テーマ（カンマ区切り）</label>
                <input
                  type="text"
                  value={form.themes}
                  onChange={(e) => setForm({ ...form, themes: e.target.value })}
                  placeholder="例: スキンケア, メイク, コスメレビュー"
                  className={inputClass}
                />
              </div>

              {/* CTAスタイル */}
              <div>
                <label className={labelClass}>CTAスタイル</label>
                <input
                  type="text"
                  value={form.cta_style}
                  onChange={(e) => setForm({ ...form, cta_style: e.target.value })}
                  placeholder="例: さりげなく質問で締める"
                  className={inputClass}
                />
              </div>
            </div>

            {/* アクションボタン */}
            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-white/[0.08]">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] rounded-lg transition-colors"
              >
                キャンセル
              </button>
              <Button
                variant="primary"
                size="md"
                onClick={handleSave}
                disabled={saving || !form.name.trim()}
              >
                <Save className="w-4 h-4" />
                {saving ? '保存中...' : editingId ? '更新する' : '作成する'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
