/**
 * ステータスバッジコンポーネント
 */
import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  /** バッジのバリアント */
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  /** 小さいサイズ */
  size?: 'sm' | 'md';
}

/** バリアント別スタイル */
const VARIANT_STYLES: Record<string, string> = {
  default: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
  success: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  warning: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  danger: 'bg-red-500/20 text-red-400 border-red-500/30',
  info: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
};

/**
 * ステータス表示用バッジ
 * @param props - BadgeProps
 */
export function Badge({ children, variant = 'default', size = 'sm' }: BadgeProps) {
  return (
    <span
      className={`
        inline-flex items-center rounded-full border font-medium
        ${size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'}
        ${VARIANT_STYLES[variant]}
      `}
    >
      {children}
    </span>
  );
}
