/**
 * 認証系レイアウト (サイドバーなし)
 * /login など認証関連ページで使用
 */
export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-slate-50">
      {children}
    </div>
  );
}
