import React from 'react';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { GuideNav } from '@/components/guide/GuideNav';
import { ArrowRight, Settings, Sparkles } from 'lucide-react';

export default function ManualPage() {
  return (
    <div className="max-w-4xl mx-auto pb-12">
      <Header
        title="運用マニュアル"
        subtitle="日々の運用フローと、各ガイドへの案内"
      />

      {/* 役割説明 + 他ガイドへの導線 */}
      <GuideNav
        current="manual"
        role="日々の運用の流れと、目的別ガイドへの案内をまとめたページです。初期セットアップ（環境変数・Instagram API連携）の詳細手順は重複を避けるため「セットアップ」に集約しました。"
      />

      <div className="mt-6 space-y-8">
        {/* 初期設定はセットアップガイドへ集約（重複解消のためリンクで誘導） */}
        <Card className="p-6">
          <h2 className="text-xl font-bold border-b border-slate-200 pb-2 mb-4 text-slate-900">初期設定（環境変数・Instagram API連携）</h2>
          <p className="mb-4 text-sm text-slate-700 leading-relaxed">
            データベース環境変数の設定手順と、Instagramプロフェッショナルアカウントを接続するためのMeta（Facebook）連携手順は、
            最新の手順に一本化するため<strong>「セットアップ」ガイド</strong>に集約しました。以下から参照してください。
          </p>
          <Link
            href="/guide"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-purple-600 text-white hover:bg-purple-700 transition-colors"
          >
            <Settings className="w-4 h-4" />
            セットアップガイドを開く
            <ArrowRight className="w-4 h-4" />
          </Link>
        </Card>

        {/* AI機能はAI生成ガイドへ */}
        <Card className="p-6">
          <h2 className="text-xl font-bold border-b border-slate-200 pb-2 mb-4 text-slate-900">AI投稿生成・APIキーの取得</h2>
          <p className="mb-4 text-sm text-slate-700 leading-relaxed">
            AIによる投稿生成の仕組みと、各AIサービスのAPIキー取得手順は<strong>「AI生成ガイド」</strong>にまとめています。
          </p>
          <Link
            href="/ai-guide"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-purple-600 border border-purple-200 hover:bg-purple-50 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            AI生成ガイドを開く
            <ArrowRight className="w-4 h-4" />
          </Link>
        </Card>

        {/* 日々の運用フロー */}
        <Card className="p-6">
          <h2 className="text-xl font-bold border-b border-slate-200 pb-2 mb-4 text-slate-900">日々の運用フロー</h2>
          <ol className="list-decimal list-outside ml-5 space-y-3 text-sm text-slate-700">
            <li>
              <strong className="text-slate-900">投稿を作成する</strong>
              <p className="mt-1 text-slate-500">
                左メニュー「AI生成」からキャプションを作成するか、「ライブラリ」にメディアをアップロードして投稿キューを準備します。
              </p>
            </li>
            <li>
              <strong className="text-slate-900">スケジュールを設定する</strong>
              <p className="mt-1 text-slate-500">
                「スケジュール」画面で投稿時間のパターンを設定すると、キューに入った投稿が自動で公開されます。
              </p>
            </li>
            <li>
              <strong className="text-slate-900">承認ワークフロー（任意）</strong>
              <p className="mt-1 text-slate-500">
                承認フローを有効にしている場合、メンバーの投稿は「ライブラリ」の承認待ち一覧から承認・却下します。複数選択による一括承認にも対応しています。
              </p>
            </li>
            <li>
              <strong className="text-slate-900">失敗投稿の対処</strong>
              <p className="mt-1 text-slate-500">
                投稿が失敗した場合は「アカウント管理」からエラー詳細を確認し、下書きへ戻す・キューへ戻す・不要な失敗投稿を一括削除する、などの対処ができます。
              </p>
            </li>
          </ol>
        </Card>

        <Card className="p-6 bg-emerald-50 border-emerald-200 shadow-sm">
          <h2 className="text-xl font-bold text-emerald-800 border-b border-emerald-200/60 pb-2 mb-4">設定完了後</h2>
          <p className="text-sm text-emerald-700 leading-relaxed">
            正しいアクセストークンを接続すれば、最大50アカウントまでの自動投稿や予約管理が、すべてのダッシュボード画面からワンストップで操作可能となります。
          </p>
        </Card>
      </div>
    </div>
  );
}
