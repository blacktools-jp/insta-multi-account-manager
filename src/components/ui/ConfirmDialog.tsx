/**
 * 確認モーダルコンポーネント（window.confirm の代替）
 * Promise<boolean> を返す useConfirm() フックで非同期呼び出しが可能
 * danger variant 対応 / Escape キーでキャンセル
 */
'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

/** 確認ダイアログのオプション */
export interface ConfirmOptions {
  /** タイトル */
  title?: string;
  /** 本文メッセージ */
  message: string;
  /** 確認ボタンのラベル（デフォルト: 「確認」） */
  confirmLabel?: string;
  /** キャンセルボタンのラベル（デフォルト: 「キャンセル」） */
  cancelLabel?: string;
  /** 削除など危険な操作に使う danger スタイル */
  variant?: 'default' | 'danger';
}

/** コンテキストの型 */
interface ConfirmContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

/** ダイアログの内部状態 */
interface DialogState extends ConfirmOptions {
  resolve: (result: boolean) => void;
}

/** ConfirmProvider — アプリルートに配置する */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  // ダイアログ本体（フォーカストラップ対象）への参照
  const panelRef = useRef<HTMLDivElement>(null);
  // ダイアログを開く直前にフォーカスしていた要素（閉じた時に戻すため）
  const previousActiveRef = useRef<HTMLElement | null>(null);

  // Escapeキーでキャンセル + Tabキーによるフォーカストラップ
  useEffect(() => {
    if (!dialog) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dialog.resolve(false);
        setDialog(null);
        return;
      }
      // フォーカストラップ: Tab / Shift+Tab をダイアログ内に閉じ込める
      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = panel.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dialog]);

  // ダイアログの開閉に伴うフォーカス移動・背景スクロール抑止
  useEffect(() => {
    if (dialog) {
      // 開く直前のフォーカス要素を記憶
      previousActiveRef.current = document.activeElement as HTMLElement | null;
      // 背景スクロールを抑止
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      // 次フレームで確認ボタンにフォーカス
      requestAnimationFrame(() => {
        confirmBtnRef.current?.focus();
      });
      return () => {
        // 背景スクロールを復元
        document.body.style.overflow = originalOverflow;
        // 開く前にフォーカスしていた要素へ戻す
        previousActiveRef.current?.focus?.();
      };
    }
  }, [dialog]);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setDialog({ ...options, resolve });
    });
  }, []);

  const handleConfirm = () => {
    if (!dialog) return;
    dialog.resolve(true);
    setDialog(null);
  };

  const handleCancel = () => {
    if (!dialog) return;
    dialog.resolve(false);
    setDialog(null);
  };

  const isDanger = dialog?.variant === 'danger';

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          onClick={handleCancel}
        >
          <div
            ref={panelRef}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* ヘッダー */}
            <div className={`px-6 pt-6 pb-4 flex items-start gap-4`}>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDanger ? 'bg-red-100' : 'bg-blue-50'
              }`}>
                {isDanger
                  ? <AlertTriangle className="w-5 h-5 text-red-600" />
                  : <Info className="w-5 h-5 text-blue-500" />
                }
              </div>
              <div className="flex-1 min-w-0">
                {dialog.title && (
                  <h2
                    id="confirm-dialog-title"
                    className="text-base font-bold text-slate-900 mb-1"
                  >
                    {dialog.title}
                  </h2>
                )}
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
                  {dialog.message}
                </p>
              </div>
            </div>

            {/* ボタン */}
            <div className="px-6 pb-5 flex justify-end gap-3">
              <button
                onClick={handleCancel}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {dialog.cancelLabel ?? 'キャンセル'}
              </button>
              <button
                ref={confirmBtnRef}
                onClick={handleConfirm}
                className={`px-4 py-2 rounded-xl text-sm font-semibold text-white transition-colors focus:outline-none focus:ring-2 ${
                  isDanger
                    ? 'bg-red-600 hover:bg-red-700 focus:ring-red-400'
                    : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-400'
                }`}
              >
                {dialog.confirmLabel ?? '確認'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

/**
 * useConfirm フック
 * ConfirmProvider 配下のコンポーネントから呼び出す
 * @returns confirm 関数。Promise<boolean> を返す
 */
export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm は ConfirmProvider の内側で使用してください');
  }
  return ctx.confirm;
}
