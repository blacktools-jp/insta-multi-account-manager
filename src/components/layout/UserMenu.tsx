/**
 * P2-3: ヘッダー右のユーザーメニュー (ログイン状態表示 + ログアウト)
 * ---------------------------------------------------------------
 * GET /api/auth/session で現在のユーザー情報を取得して表示する。
 * クリックでドロップダウンを開き、ログアウトボタンから
 * POST /api/auth/session/logout を呼んで /login にリダイレクトする。
 */
'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LogOut, User as UserIcon, ChevronDown, Settings as SettingsIcon, Users as UsersIcon } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface SessionData {
  user: { id: string; email: string | null } | null;
  tenantId: string | null;
  role: string | null;
}

export function UserMenu() {
  const [session, setSession] = useState<SessionData | null>(null);
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE_PATH}/api/auth/session`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setSession({ user: data.user, tenantId: data.tenantId, role: data.role });
        }
      })
      .catch(() => {
        /* 未ログイン or ネットワーク失敗時は表示しない */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 外側クリックでメニューを閉じる
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch(`${BASE_PATH}/api/auth/session/logout`, {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      /* Cookie は Max-Age=0 で送られるため、失敗しても続行する */
    }
    window.location.href = `${BASE_PATH}/login`;
  };

  // 未ログイン時はボタンを出さない (middleware が /login へリダイレクトするため
  // 通常は /login 以外で表示されない。ただしレンダリング直後の早期表示を抑える)
  if (!session?.user) return null;

  const email = session.user.email || '不明なユーザー';
  const roleLabel =
    session.role === 'owner' ? 'オーナー' :
    session.role === 'admin' ? '管理者' :
    session.role === 'viewer' ? '閲覧者' :
    'メンバー';

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white">
          <UserIcon className="w-4 h-4" />
        </div>
        <span className="hidden md:block font-medium max-w-[200px] truncate">{email}</span>
        <ChevronDown className="w-4 h-4 text-slate-500" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
            <p className="text-sm font-semibold text-slate-900 truncate">{email}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {roleLabel}
              {session.tenantId ? ` / テナント ${session.tenantId.slice(0, 8)}…` : ''}
            </p>
          </div>
          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer border-b border-slate-100"
          >
            <SettingsIcon className="w-4 h-4" />
            <span>アカウント設定</span>
          </Link>
          {(session.role === 'owner' || session.role === 'admin') && (
            <Link
              href="/members"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer border-b border-slate-100"
            >
              <UsersIcon className="w-4 h-4" />
              <span>メンバー管理</span>
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? 'ログアウト中…' : 'ログアウト'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
