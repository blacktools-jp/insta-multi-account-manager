/**
 * ネオンスタイルボタンコンポーネント
 */
import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** ボタンのバリアント */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** ボタンサイズ */
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

/** バリアント別スタイル定義 */
const VARIANT_STYLES: Record<string, string> = {
  primary: `
    bg-gradient-to-r from-purple-600 to-blue-500
    hover:from-purple-500 hover:to-blue-400
    shadow-[0_0_20px_rgba(139,92,246,0.3)]
    hover:shadow-[0_0_30px_rgba(139,92,246,0.5)]
    text-white
  `,
  secondary: `
    bg-white/[0.05] border border-white/[0.1]
    hover:bg-white/[0.1] hover:border-purple-500/30
    text-slate-300 hover:text-white
  `,
  ghost: `
    bg-transparent
    hover:bg-white/[0.05]
    text-slate-400 hover:text-white
  `,
  danger: `
    bg-red-500/20 border border-red-500/30
    hover:bg-red-500/30
    text-red-400 hover:text-red-300
  `,
};

/** サイズ別スタイル定義 */
const SIZE_STYLES: Record<string, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-7 py-3.5 text-base',
};

/**
 * ネオンスタイルのボタンコンポーネント
 * @param props - ButtonProps
 */
export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={`
        inline-flex items-center justify-center gap-2
        rounded-xl font-medium
        transition-all duration-300
        cursor-pointer
        disabled:opacity-50 disabled:cursor-not-allowed
        ${VARIANT_STYLES[variant]}
        ${SIZE_STYLES[size]}
        ${className}
      `}
      {...rest}
    >
      {children}
    </button>
  );
}
