/**
 * アラートバナーコンポーネント
 */
import React from 'react';
import { Info, AlertTriangle, CheckCircle, XCircle, X } from 'lucide-react';

interface AlertProps {
  children: React.ReactNode;
  /** アラートの種類 */
  variant?: 'info' | 'warning' | 'success' | 'error';
  /** 閉じるボタン表示 */
  dismissible?: boolean;
  /** 閉じた時のコールバック */
  onDismiss?: () => void;
}

const ALERT_CONFIG: Record<string, { icon: React.ElementType; border: string; bg: string; text: string }> = {
  info: { icon: Info, border: 'border-blue-500/30', bg: 'bg-blue-500/10', text: 'text-blue-300' },
  warning: { icon: AlertTriangle, border: 'border-amber-500/30', bg: 'bg-amber-500/10', text: 'text-amber-300' },
  success: { icon: CheckCircle, border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-300' },
  error: { icon: XCircle, border: 'border-red-500/30', bg: 'bg-red-500/10', text: 'text-red-300' },
};

/**
 * アラートバナー - 画面上部の案内表示
 * @param props - AlertProps
 */
export function Alert({ children, variant = 'info', dismissible = false, onDismiss }: AlertProps) {
  const config = ALERT_CONFIG[variant];
  const Icon = config.icon;

  return (
    <div className={`flex items-center gap-3 p-4 rounded-xl border ${config.border} ${config.bg}`}>
      <Icon className={`w-5 h-5 ${config.text} shrink-0`} />
      <div className={`flex-1 text-sm ${config.text}`}>{children}</div>
      {dismissible && (
        <button
          onClick={onDismiss}
          className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4 text-slate-400" />
        </button>
      )}
    </div>
  );
}
