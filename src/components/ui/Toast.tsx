/**
 * トースト通知コンポーネント
 * success / error / info の3種類をサポートし、右上に複数スタック表示
 * 自動消滅あり（デフォルト3秒）
 */
'use client';

import React, { createContext, useContext, useState, useCallback, useId } from 'react';
import { CheckCircle, XCircle, Info, X } from 'lucide-react';

/** トーストの種別 */
export type ToastType = 'success' | 'error' | 'info';

/** トースト1件のデータ */
export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  /** 自動消滅までのミリ秒。0 で自動消滅しない */
  duration?: number;
}

/** トーストコンテキストの型 */
interface ToastContextValue {
  /** トーストを追加する */
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  /** 成功トーストを表示する糖衣関数 */
  success: (message: string, duration?: number) => void;
  /** エラートーストを表示する糖衣関数 */
  error: (message: string, duration?: number) => void;
  /** 情報トーストを表示する糖衣関数 */
  info: (message: string, duration?: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** アイコン・スタイルの設定 */
const TOAST_CONFIG: Record<ToastType, { icon: React.ElementType; bg: string; border: string; text: string; iconColor: string }> = {
  success: {
    icon: CheckCircle,
    bg: 'bg-white',
    border: 'border-emerald-200',
    text: 'text-slate-800',
    iconColor: 'text-emerald-500',
  },
  error: {
    icon: XCircle,
    bg: 'bg-white',
    border: 'border-red-200',
    text: 'text-slate-800',
    iconColor: 'text-red-500',
  },
  info: {
    icon: Info,
    bg: 'bg-white',
    border: 'border-blue-200',
    text: 'text-slate-800',
    iconColor: 'text-blue-500',
  },
};

/** 個別のトースト表示コンポーネント */
function ToastItem({ item, onClose }: { item: ToastItem; onClose: (id: string) => void }) {
  const config = TOAST_CONFIG[item.type];
  const Icon = config.icon;

  return (
    <div
      role="alert"
      aria-live="polite"
      className={`
        flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border
        ${config.bg} ${config.border} ${config.text}
        min-w-[260px] max-w-[380px]
        animate-in slide-in-from-right-5 fade-in duration-200
      `}
    >
      <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${config.iconColor}`} />
      <p className="flex-1 text-sm font-medium leading-snug">{item.message}</p>
      <button
        onClick={() => onClose(item.id)}
        className="p-0.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
        aria-label="閉じる"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** ToastProvider — アプリルートに配置してコンテキストを提供する */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const baseId = useId();
  const counterRef = React.useRef(0);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, type: ToastType = 'info', duration = 3000) => {
    const id = `${baseId}-${++counterRef.current}`;
    const item: ToastItem = { id, type, message, duration };
    setToasts(prev => [...prev, item]);
    if (duration > 0) {
      setTimeout(() => removeToast(id), duration);
    }
  }, [baseId, removeToast]);

  const success = useCallback((message: string, duration?: number) => showToast(message, 'success', duration), [showToast]);
  const error = useCallback((message: string, duration?: number) => showToast(message, 'error', duration), [showToast]);
  const info = useCallback((message: string, duration?: number) => showToast(message, 'info', duration), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, info }}>
      {children}
      {/* トースト表示エリア（右上固定） */}
      <div
        aria-label="通知エリア"
        className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map(item => (
          <div key={item.id} className="pointer-events-auto">
            <ToastItem item={item} onClose={removeToast} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * useToast フック
 * ToastProvider 配下のコンポーネントから呼び出す
 */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast は ToastProvider の内側で使用してください');
  }
  return ctx;
}
