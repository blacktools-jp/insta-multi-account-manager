/**
 * /members
 * ---------------------------------------------------------------
 * テナント内のメンバー管理ページ (owner / admin のみアクセス可)。
 * - 一覧表示 (メール / ロール / 参加日)
 * - 招待 (モーダル)
 * - ロール変更 (select)
 * - 削除 (確認モーダル)
 *
 * 権限不足の場合は API 側で 403 を返す。UI 側でも非表示制御するが
 * 真の判定はサーバー側で行う (二段防御)。
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UserPlus, Trash2, AlertCircle, CheckCircle2, ShieldAlert, Mail, MailWarning, Link as LinkIcon, Shield } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

type Role = 'owner' | 'admin' | 'member' | 'viewer';

interface Member {
  userId: string;
  email: string | null;
  role: Role | string;
  createdAt: string;
  /** 招待リンクからパスワードを設定済みか。未確認なら再送ボタンを出す */
  emailConfirmed: boolean;
}

interface SessionData {
  user: { id: string; email: string | null } | null;
  tenantId: string | null;
  role: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'オーナー',
  admin: '管理者',
  member: 'メンバー',
  viewer: '閲覧者',
};

const ROLE_BADGE: Record<string, string> = {
  owner: 'bg-purple-100 text-purple-700',
  admin: 'bg-blue-100 text-blue-700',
  member: 'bg-slate-100 text-slate-700',
  viewer: 'bg-amber-100 text-amber-700',
};

/** ロール一覧 (ヘッダー・ボディのループ用) */
const ROLE_KEYS: Role[] = ['owner', 'admin', 'member', 'viewer'];

/** ロール別権限データ (静的定数) */
interface PermissionItem {
  label: string;
  owner: boolean;
  admin: boolean;
  member: boolean;
  viewer: boolean;
}
interface PermissionGroup {
  category: string;
  items: PermissionItem[];
}
const PERMISSION_GROUPS: PermissionGroup[] = [
  { category: 'ダッシュボード', items: [
    { label: 'ダッシュボード閲覧', owner: true, admin: true, member: true, viewer: true },
    { label: 'アナリティクス閲覧', owner: true, admin: true, member: true, viewer: true },
    { label: 'レポート閲覧', owner: true, admin: true, member: true, viewer: true },
  ]},
  { category: 'アカウント管理', items: [
    { label: 'アカウント一覧の閲覧', owner: true, admin: true, member: true, viewer: true },
    { label: 'アカウントの追加・連携', owner: true, admin: true, member: true, viewer: false },
    { label: 'アカウント設定の変更', owner: true, admin: true, member: true, viewer: false },
    { label: 'アカウントの削除', owner: true, admin: true, member: false, viewer: false },
  ]},
  { category: 'コンテンツ', items: [
    { label: '投稿フィード閲覧', owner: true, admin: true, member: true, viewer: true },
    { label: '投稿の作成・編集', owner: true, admin: true, member: true, viewer: false },
    { label: '投稿のスケジュール設定', owner: true, admin: true, member: true, viewer: false },
    { label: 'メディアライブラリ管理', owner: true, admin: true, member: true, viewer: false },
    { label: 'AI投稿生成', owner: true, admin: true, member: true, viewer: false },
  ]},
  { category: 'DM・コミュニケーション', items: [
    { label: 'DM閲覧', owner: true, admin: true, member: true, viewer: true },
    { label: 'DM返信・自動応答設定', owner: true, admin: true, member: true, viewer: false },
  ]},
  { category: 'メンバー管理', items: [
    { label: 'メンバー一覧の閲覧', owner: true, admin: true, member: false, viewer: false },
    { label: 'メンバーの招待', owner: true, admin: true, member: false, viewer: false },
    { label: 'ロール変更 (admin以下)', owner: true, admin: true, member: false, viewer: false },
    { label: 'ロール変更 (owner)', owner: true, admin: false, member: false, viewer: false },
    { label: 'メンバーの削除', owner: true, admin: true, member: false, viewer: false },
  ]},
  { category: 'システム設定', items: [
    { label: 'システム環境設定の閲覧', owner: true, admin: true, member: false, viewer: false },
    { label: 'システム環境設定の変更', owner: true, admin: false, member: false, viewer: false },
    { label: 'APIキー管理', owner: true, admin: false, member: false, viewer: false },
    { label: 'システムログ閲覧', owner: true, admin: true, member: false, viewer: false },
  ]},
];

export default function MembersPage() {
  const [session, setSession] = useState<SessionData | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [ownerCount, setOwnerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [globalMsg, setGlobalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 招待モーダル
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('member');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteError, setInviteError] = useState('');

  // 削除確認モーダル
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [removeSubmitting, setRemoveSubmitting] = useState(false);

  // ロール変更中の userId (ロード表示用)
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // 招待再送中の userId (ロード表示用)
  const [resendingId, setResendingId] = useState<string | null>(null);

  // 承認フロー設定
  const [approvalRequired, setApprovalRequired] = useState<boolean>(false);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalSaving, setApprovalSaving] = useState(false);

  const fetchMembers = async () => {
    setLoading(true);
    setPageError('');
    try {
      const res = await fetch(`${BASE_PATH}/api/members`, { credentials: 'same-origin' });
      const json = await res.json();
      if (!json.success) {
        setPageError(json.error || 'メンバー取得に失敗しました');
        return;
      }
      setMembers(json.members || []);
      setOwnerCount(json.ownerCount || 0);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'ネットワークエラー');
    } finally {
      setLoading(false);
    }
  };

  // 承認フロー設定の読み込み
  const fetchApprovalSetting = async () => {
    setApprovalLoading(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/tenant-config?key=approval_required`, { credentials: 'same-origin' });
      const json = await res.json();
      if (json.success) {
        setApprovalRequired(json.value === true || json.value === 'true');
      }
    } catch {
      // 設定取得エラーはサイレント失敗（デフォルト false のまま）
    } finally {
      setApprovalLoading(false);
    }
  };

  // 承認フロー設定の保存
  const handleToggleApproval = async () => {
    const newValue = !approvalRequired;
    setApprovalSaving(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/tenant-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ key: 'approval_required', value: newValue }),
      });
      const json = await res.json();
      if (!json.success) {
        showToast('error', json.error || '設定の保存に失敗しました');
        return;
      }
      setApprovalRequired(newValue);
      showToast('success', newValue ? '投稿承認フローを有効にしました' : '投稿承認フローを無効にしました');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '設定保存エラー');
    } finally {
      setApprovalSaving(false);
    }
  };

  useEffect(() => {
    fetch(`${BASE_PATH}/api/auth/session`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((data) => setSession({ user: data.user, tenantId: data.tenantId, role: data.role }))
      .catch(() => undefined);
    fetchMembers();
    fetchApprovalSetting();
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setGlobalMsg({ type, text });
    setTimeout(() => setGlobalMsg(null), 4000);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteSubmitting(true);
    setInviteError('');
    try {
      const res = await fetch(`${BASE_PATH}/api/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const json = await res.json();
      if (!json.success) {
        setInviteError(json.error || '招待に失敗しました');
        return;
      }
      setInviteOpen(false);
      setInviteEmail('');
      setInviteRole('member');
      showToast('success', `${inviteEmail} を招待しました`);
      await fetchMembers();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'ネットワークエラー');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleRoleChange = async (m: Member, newRole: Role) => {
    if (m.role === newRole) return;
    setUpdatingId(m.userId);
    try {
      const res = await fetch(`${BASE_PATH}/api/members/${m.userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ role: newRole }),
      });
      const json = await res.json();
      if (!json.success) {
        showToast('error', json.error || 'ロール変更に失敗しました');
        return;
      }
      showToast('success', 'ロールを変更しました');
      await fetchMembers();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'ネットワークエラー');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleGenerateLink = async (m: Member) => {
    if (!m.email) {
      showToast('error', 'メールアドレスが不明なためリンクを発行できません');
      return;
    }
    if (!confirm(`${m.email} のパスワード設定リンクを新規発行します。\n（過去に発行済みの古いリンクは無効になります）`)) return;
    setResendingId(m.userId);
    try {
      const res = await fetch(`${BASE_PATH}/api/members/${m.userId}/link`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!json.success || !json.link) {
        showToast('error', json.error || 'リンクの発行に失敗しました');
        return;
      }

      try {
        await navigator.clipboard.writeText(json.link);
        showToast('success', 'リンクをクリップボードにコピーしました！');
      } catch {
        prompt('以下のリンクをコピーしてユーザーに共有してください:', json.link);
        showToast('success', 'リンクを発行しました');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'ネットワークエラー');
    } finally {
      setResendingId(null);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    setRemoveSubmitting(true);
    try {
      const res = await fetch(`${BASE_PATH}/api/members/${removeTarget.userId}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const json = await res.json();
      if (!json.success) {
        showToast('error', json.error || '削除に失敗しました');
        return;
      }
      showToast('success', `${removeTarget.email || removeTarget.userId} を削除しました`);
      setRemoveTarget(null);
      await fetchMembers();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'ネットワークエラー');
    } finally {
      setRemoveSubmitting(false);
    }
  };

  const myRole = session?.role;
  const canManage = myRole === 'owner' || myRole === 'admin';

  return (
    <div className="max-w-5xl mx-auto pb-16">
      <Header
        title="メンバー管理"
        subtitle="このテナントに所属するユーザーの招待・ロール変更・削除を行います"
      />

      {globalMsg && (
        <div className={`mt-4 p-3 rounded-lg text-sm flex gap-2 border ${
          globalMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
            : 'bg-red-50 text-red-600 border-red-100'
        }`}>
          {globalMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <p>{globalMsg.text}</p>
        </div>
      )}

      <div className="mt-6 space-y-6">
        <Card className="p-6">
          {!canManage && session && (
            <div className="bg-amber-50 text-amber-800 p-4 rounded-xl text-sm flex gap-3 border border-amber-100">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <p>メンバー管理は owner / admin のみが操作できます。閲覧のみ可能な場合があります。</p>
            </div>
          )}

          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">メンバー一覧</h2>
              <p className="text-xs text-slate-500 mt-0.5">合計 {members.length} 名 / オーナー {ownerCount} 名</p>
            </div>
            {canManage && (
              <Button
                variant="primary"
                onClick={() => { setInviteOpen(true); setInviteError(''); }}
                className="gap-2"
              >
                <UserPlus className="w-4 h-4" />
                メンバーを招待
              </Button>
            )}
          </div>

          {loading ? (
            <div className="py-12 text-center text-slate-500 text-sm">読み込み中...</div>
          ) : pageError ? (
            <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex gap-3 border border-red-100">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <p>{pageError}</p>
            </div>
          ) : members.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm">メンバーがいません</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="text-left py-3 px-3 font-bold">メールアドレス</th>
                    <th className="text-left py-3 px-3 font-bold">ロール</th>
                    <th className="text-left py-3 px-3 font-bold">参加日時</th>
                    <th className="text-right py-3 px-3 font-bold">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const isSelf = m.userId === session?.user?.id;
                    return (
                      <tr key={m.userId} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Mail className="w-4 h-4 text-slate-400" />
                            <span className="font-medium text-slate-900">{m.email || '(不明)'}</span>
                            {isSelf && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-600 font-bold">自分</span>}
                            {!m.emailConfirmed && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-bold inline-flex items-center gap-1" title="招待リンクからパスワード設定が完了していません">
                                <MailWarning className="w-3 h-3" />
                                未確認
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {canManage ? (
                            <select
                              value={m.role}
                              onChange={(e) => handleRoleChange(m, e.target.value as Role)}
                              disabled={updatingId === m.userId}
                              className={`px-2.5 py-1 rounded-md text-xs font-bold border-0 cursor-pointer disabled:opacity-50 ${ROLE_BADGE[m.role] || 'bg-slate-100 text-slate-700'}`}
                            >
                              <option value="owner">オーナー</option>
                              <option value="admin">管理者</option>
                              <option value="member">メンバー</option>
                              <option value="viewer">閲覧者</option>
                            </select>
                          ) : (
                            <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${ROLE_BADGE[m.role] || 'bg-slate-100 text-slate-700'}`}>
                              {ROLE_LABELS[m.role] || m.role}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500">
                          {m.createdAt ? new Date(m.createdAt).toLocaleString('ja-JP') : '-'}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canManage && !isSelf && m.email && (
                              <button
                                type="button"
                                onClick={() => handleGenerateLink(m)}
                                disabled={resendingId === m.userId}
                                className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                                title={!m.emailConfirmed ? "招待リンクを発行してコピーする" : "パスワード設定リンクを発行してコピーする"}
                              >
                                <LinkIcon className="w-4 h-4" />
                              </button>
                            )}
                            {canManage && !isSelf && (
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(m)}
                                className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                                title="このメンバーを削除"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* 投稿承認フロー設定（owner/admin のみ表示） */}
        {canManage && (
          <Card className="p-6">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-amber-600" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-bold text-slate-900 mb-1">投稿承認フロー</h2>
                <p className="text-xs text-slate-500 leading-relaxed mb-4">
                  有効にすると、<strong>member ロール</strong>が作成した投稿は自動投稿されず、
                  admin / owner の承認後にキューへ追加されます。
                  代理店・チーム運用でメンバーの投稿内容を事前確認したい場合に使用してください。
                </p>

                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div>
                    <p className="text-sm font-bold text-slate-800">
                      {approvalLoading
                        ? '読み込み中...'
                        : approvalRequired
                          ? '承認フロー: 有効'
                          : '承認フロー: 無効'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {approvalRequired
                        ? 'member の投稿は admin/owner の承認が必要です'
                        : 'すべてのメンバーが直接キューに追加できます（デフォルト）'}
                    </p>
                  </div>

                  <button
                    onClick={handleToggleApproval}
                    disabled={approvalLoading || approvalSaving}
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400 focus:ring-offset-2 disabled:opacity-50 ${
                      approvalRequired ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                    role="switch"
                    aria-checked={approvalRequired}
                    title={approvalRequired ? '承認フローを無効にする' : '承認フローを有効にする'}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        approvalRequired ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {approvalRequired && (
                  <div className="mt-3 p-3 bg-amber-50 border border-amber-100 rounded-lg">
                    <p className="text-[11px] text-amber-700 leading-relaxed">
                      <strong>承認フロー有効中:</strong>{' '}
                      member が投稿を作成するとライブラリに「承認待ち」バッジで表示されます。
                      admin / owner はライブラリページで承認・却下の操作を行ってください。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        {/* ロール別権限一覧 */}
        <Card className="p-6">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">ロール別 権限一覧</h2>
            <p className="text-xs text-slate-500 mt-0.5">各ロールで実行できる操作の比較表です</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-200">
                  <th className="text-left py-3 px-3 font-bold text-slate-700 min-w-[180px]">機能</th>
                  {ROLE_KEYS.map((role) => (
                    <th key={role} className="text-center py-3 px-3 font-bold min-w-[80px]">
                      <span className={`inline-block px-2.5 py-1 rounded-md text-xs ${ROLE_BADGE[role]}`}>
                        {ROLE_LABELS[role]}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_GROUPS.map((group) => (
                  <React.Fragment key={group.category}>
                    <tr>
                      <td colSpan={5} className="pt-4 pb-2 px-3">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{group.category}</span>
                      </td>
                    </tr>
                    {group.items.map((item, i) => (
                      <tr key={`${group.category}-${i}`} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                        <td className="py-2.5 px-3 text-slate-700">{item.label}</td>
                        {ROLE_KEYS.map((role) => (
                          <td key={role} className="py-2.5 px-3 text-center">
                            {item[role]
                              ? <span className="inline-block w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 text-xs leading-5 font-bold">✓</span>
                              : <span className="inline-block w-5 h-5 rounded-full bg-slate-100 text-slate-400 text-xs leading-5">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-100">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              <span className="font-bold text-slate-700">💡 補足:</span>
              {' '}オーナーはテナント全体の最高権限を持ちます。管理者はメンバー管理が可能ですが、システム設定の変更やオーナーロールの付与はできません。
              メンバーは日常的なコンテンツ運用が可能で、閲覧者はデータの確認のみに制限されます。
            </p>
          </div>
        </Card>
      </div>

      {/* 招待モーダル */}
      {inviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-invite-title"
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 id="member-invite-title" className="text-lg font-bold text-slate-900 mb-4">メンバーを招待</h3>
            <p className="text-xs text-slate-500 mb-4">
              指定したメールアドレス宛に招待メールが送信されます。
              受信者がリンクをクリックして初期パスワードを設定するとログインできるようになります。
            </p>

            {inviteError && (
              <div className="bg-red-50 text-red-600 p-3 rounded-lg text-xs flex gap-2 border border-red-100 mb-4">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <p>{inviteError}</p>
              </div>
            )}

            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label htmlFor="invite-email" className="block text-xs font-bold text-slate-700 mb-1.5">メールアドレス</label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="invite-role" className="block text-xs font-bold text-slate-700 mb-1.5">付与するロール</label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Role)}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 text-sm text-slate-900 bg-white"
                >
                  {myRole === 'owner' && <option value="admin">管理者</option>}
                  <option value="member">メンバー</option>
                  <option value="viewer">閲覧者</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {myRole === 'owner'
                    ? 'admin / member / viewer のいずれかを指定できます。owner は招待不可です'
                    : 'admin は member / viewer のみ招待できます'}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  キャンセル
                </button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={inviteSubmitting}
                >
                  {inviteSubmitting ? '送信中...' : '招待メールを送信'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 削除確認モーダル */}
      {removeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-remove-title"
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 id="member-remove-title" className="text-lg font-bold text-slate-900 mb-3">メンバー削除の確認</h3>
            <p className="text-sm text-slate-700 mb-4">
              <span className="font-bold">{removeTarget.email || removeTarget.userId}</span> をテナントから削除します。
            </p>
            <p className="text-xs text-slate-500 mb-4">
              ※ Supabase Auth のアカウント自体は残ります (再招待で復活可能)。
              テナントからの所属のみが解除されます。
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleRemove}
                disabled={removeSubmitting}
                className="px-4 py-2 rounded-lg text-sm bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {removeSubmitting ? '削除中...' : '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
