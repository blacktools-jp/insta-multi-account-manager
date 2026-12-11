/**
 * グラスモーフィズムカードコンポーネント
 * ダークネオンUI用の半透明カード
 */
import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  /** 発光ボーダーを有効にする */
  glow?: boolean;
  /** hover時のスケール効果 */
  hover?: boolean;
}

/**
 * グラスモーフィズムスタイルのカードコンポーネント
 * @param props - CardProps
 */
export function Card({ children, className = '', glow = false, hover = false }: CardProps) {
  return (
    <div
      className={`
        relative rounded-2xl
        bg-white shadow-sm
        border border-slate-200
        ${glow ? 'shadow-[0_0_15px_rgba(139,92,246,0.1)]' : ''}
        ${hover ? 'transition-all duration-300 hover:shadow-md hover:border-purple-300' : ''}
        ${className}
      `}
    >
      {children}
    </div>
  );
}

/**
 * 発光ボーダー付きカードコンポーネント
 * グラデーションボーダーを持つ高級感のあるカード
 */
export function GlowCard({ children, className = '', hover = true }: Omit<CardProps, 'glow'>) {
  return (
    <div className={`relative group ${hover ? 'transition-all duration-300 hover:scale-[1.02]' : ''}`}>
      {/* グラデーションボーダー背景 */}
      <div className="absolute -inset-[1px] rounded-2xl bg-gradient-to-r from-purple-200 via-blue-200 to-cyan-200 opacity-60 group-hover:opacity-100 transition-opacity duration-300 blur-[1px]" />
      <div
        className={`
          relative rounded-2xl
          bg-white shadow-sm
          p-6
          ${className}
        `}
      >
        {children}
      </div>
    </div>
  );
}
