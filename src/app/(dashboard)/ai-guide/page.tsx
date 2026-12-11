'use client';

import React from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Sparkles, Key, Search, Target, LayoutTemplate, MessageSquare, ExternalLink, Zap, CheckCircle2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { GuideNav } from '@/components/guide/GuideNav';

export default function AiGuidePage() {
  return (
    <div className="max-w-4xl mx-auto pb-16">
      <Header
        title="AI生成ガイド"
        subtitle="AIの生成ロジック解説と、各AIサービスのAPIキー取得手順"
      />

      {/* AI機能特化ガイド。初回セットアップ全体は /guide を参照 */}
      <GuideNav
        current="ai-guide"
        role="AI投稿生成の仕組みと、各AIサービス（Anthropic / OpenAI / Google など）のAPIキー取得手順に特化したガイドです。データベースやInstagram APIの初期設定は「セットアップ」を参照してください。"
      />

      <div className="mt-8 space-y-12">
        {/* セクションA: AI投稿生成の仕組みガイド */}
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600">
              <Sparkles className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800">AI投稿生成の仕組み</h2>
          </div>

          <div className="space-y-8">
            {/* 全体フロー概要 */}
            <Card className="p-6 border-t-4 border-t-purple-500">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Target className="w-5 h-5 text-purple-500" />
                生成ボタンを押すとどうなるか（5ステップ）
              </h3>
              <div className="relative">
                <div className="absolute left-[19px] top-4 bottom-4 w-0.5 bg-slate-200" />
                <div className="space-y-4 relative">
                  {[
                    { title: '入力設定', desc: 'テーマ・投稿タイプ・トーン・ターゲットをユーザーが入力します。' },
                    { title: 'リサーチ自動実行', desc: '「3種類のリサーチ」がバックグラウンドで同時に自動実行されます。' },
                    { title: '情報送信', desc: '作成済みの「ペルソナ設定」と集めたリサーチ結果をまとめてAIに送信します。' },
                    { title: 'AI生成', desc: 'AIがInstagramに最適化された3パターンのキャプションを考えます。' },
                    { title: '結果表示', desc: '画面に結果が表示され、コピー・保存・再生成が行えます。' }
                  ].map((step, i) => (
                    <div key={i} className="flex gap-4">
                      <div className="w-10 h-10 shrink-0 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-sm relative z-10 border-4 border-white">
                        {i + 1}
                      </div>
                      <div className="pt-2">
                        <div className="font-bold text-slate-800 text-sm mb-1">{step.title}</div>
                        <div className="text-xs text-slate-600">{step.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* トリプルリサーチの仕組み */}
            <Card className="p-6">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Search className="w-5 h-5 text-indigo-500" />
                トリプルリサーチの仕組み
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <Badge variant="info">自己分析</Badge>
                  <h4 className="font-bold text-slate-800 mt-2 mb-1 text-sm">過去の成功パターン</h4>
                  <p className="text-xs text-slate-600">過去投稿のエンゲージメント上位5件を自動で参照し、あなたのアカウントでウケやすい傾向を学習します。</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <Badge variant="danger">競合分析</Badge>
                  <h4 className="font-bold text-slate-800 mt-2 mb-1 text-sm">他者のバズ要因</h4>
                  <p className="text-xs text-slate-600">競合アカウントのエンゲージメントが高いバズ投稿を参照し、現在伸びている構成を取り入れます。</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <Badge variant="success">Webトレンド</Badge>
                  <h4 className="font-bold text-slate-800 mt-2 mb-1 text-sm">最新情報の取得</h4>
                  <p className="text-xs text-slate-600">Tavily APIを使用し、指定したテーマに関する最新トレンドや話題のキーワードをWebから検索します。</p>
                </div>
              </div>
            </Card>

            {/* 3パターンの違い */}
            <Card className="p-6">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <LayoutTemplate className="w-5 h-5 text-pink-500" />
                なぜ3パターン生成されるのか？
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-pink-200 bg-pink-50">
                  <h4 className="font-bold text-pink-700 mb-1 text-sm">❶ 教育・ノウハウ型</h4>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    ユーザーの役に立つ情報を整理して伝える構成です。見返したくなる内容になるため、<strong className="text-pink-600 bg-white px-1 rounded mx-0.5">保存数</strong>の獲得に最も適しています。
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50">
                  <h4 className="font-bold text-emerald-700 mb-1 text-sm">❷ 共感・ストーリー型</h4>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    経験談や想いを中心に語りかける構成です。ユーザーとの距離が縮まり、<strong className="text-emerald-600 bg-white px-1 rounded mx-0.5">いいね・コメント</strong>の獲得に強いパターンです。
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50">
                  <h4 className="font-bold text-amber-700 mb-1 text-sm">❸ 意外性・逆張り型</h4>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    常識の逆を突いたり、強いフックで読み手を引きつける構成です。滞在時間が伸びやすく、発見タブからの<strong className="text-amber-600 bg-white px-1 rounded mx-0.5">リーチ拡大</strong>に強いです。
                  </p>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* フック・ボディ・CTA構成 */}
              <Card className="p-6 border-l-4 border-l-blue-500">
                <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-500" />
                  Instagramコピーライティングの3段構成
                </h3>
                <div className="space-y-3">
                  <div className="bg-slate-50 p-3 rounded border border-slate-200">
                    <div className="text-xs font-bold text-blue-700 mb-1">1. フック（冒頭）</div>
                    <div className="text-xs text-slate-600">「続きを読む」を押させるため、スクロールを止める冒頭2行。疑問形や共感を誘う言葉を使用します。</div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded border border-slate-200">
                    <div className="text-xs font-bold text-slate-700 mb-1">2. ボディ（本文）</div>
                    <div className="text-xs text-slate-600">箇条書きやステップバイステップで価値を提供します。長すぎず、視覚的に読みやすい構成にします。</div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded border border-slate-200">
                    <div className="text-xs font-bold text-orange-600 mb-1">3. CTA（行動喚起）</div>
                    <div className="text-xs text-slate-600">「保存して後で見る」「コメントで教えて」など、具体的なアクションを促す文章を最後に配置します。</div>
                  </div>
                </div>
              </Card>

              {/* ペルソナ設定の影響 */}
              <Card className="p-6 border-l-4 border-l-teal-500">
                <h3 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Target className="w-4 h-4 text-teal-500" />
                  ペルソナ設定が与える影響
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="p-2 font-bold text-slate-700">設定項目</th>
                        <th className="p-2 font-bold text-slate-700">AIへの影響</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="p-2 font-medium bg-white">一人称・語尾</td><td className="p-2 bg-white text-slate-600">「私」や「僕」、口調がそれに統一されます</td></tr>
                      <tr><td className="p-2 font-medium bg-white">文体・トーン</td><td className="p-2 bg-white text-slate-600">専門的、フレンドリー等の雰囲気が決定します</td></tr>
                      <tr><td className="p-2 font-medium bg-white">NG表現</td><td className="p-2 bg-white text-slate-600">指定した言葉（例:絶対、必ず）が除外されます</td></tr>
                      <tr><td className="p-2 font-medium bg-white">価値観</td><td className="p-2 bg-white text-slate-600">文章の根底にある考え方・主張に反映されます</td></tr>
                      <tr><td className="p-2 font-medium bg-white">CTAスタイル</td><td className="p-2 bg-white text-slate-600">結びの行動喚起（保存促し等）の形が決まります</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 text-right">
                  <Link href="/persona" className="text-teal-600 text-xs font-bold hover:underline flex items-center justify-end gap-1">
                    ペルソナ設定を確認する <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </Card>
            </div>

            {/* 投稿タイプとトーン */}
            <Card className="p-6">
              <h3 className="text-base font-bold text-slate-800 mb-4">投稿タイプとトーンのバリエーション</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-700 mb-2 border-b pb-1">投稿タイプ別の出力変化</h4>
                  <ul className="text-xs space-y-2 text-slate-600">
                    <li><strong className="text-slate-800">リール:</strong> テンポの良さと簡潔さを重視、動画視聴を促す文章。</li>
                    <li><strong className="text-slate-800">ストーリー:</strong> アンケートやリンク誘導など、即効性とアクション重視。</li>
                    <li><strong className="text-slate-800">フィード:</strong> 写真1枚で完結するような、まとまりのある文章。</li>
                    <li><strong className="text-slate-800">カルーセル:</strong> 複数枚スワイプを前提とし、続きを促す構成。</li>
                  </ul>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-700 mb-2 border-b pb-1">選択できるトーン（文体）</h4>
                  <ul className="text-xs space-y-2 text-slate-600 list-disc pl-4">
                    <li><strong className="text-slate-800">プロフェッショナル:</strong> 専門用語を交えつつ正確で権威ある文体。</li>
                    <li><strong className="text-slate-800">フレンドリー:</strong> 絵文字を多用し、親しみやすい距離感。</li>
                    <li><strong className="text-slate-800">情熱的:</strong> 熱意や感情をストレートに表現する強い文体。</li>
                    <li><strong className="text-slate-800">ユーモア:</strong> 面白さや皮肉を交え、読み手を楽しませる。</li>
                    <li><strong className="text-slate-800">落ち着いた:</strong> 客観的・論理的で、静かに語りかける文体。</li>
                    <li><strong className="text-slate-800">共感引き出し:</strong> 「わかる！」と思わせる寄り添い型。</li>
                  </ul>
                </div>
              </div>
            </Card>

          </div>
        </section>

        {/* セクションB: APIキーの取得方法 */}
        <section id="api-keys" className="scroll-mt-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center text-orange-600">
              <Key className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800">APIキーの取得方法</h2>
          </div>

          <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-sm mb-6 flex gap-3 border border-blue-100">
            <Zap className="w-5 h-5 shrink-0 mt-0.5" />
            <p>
              AI機能を利用するにはAPIキー（各サービスの利用許可証）が必要です。<br/>
              どれか1つでもあれば動きますが、品質の高さから<strong>Anthropic Claude</strong>を推奨しています。
            </p>
          </div>

          <div className="space-y-4">
            <details className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm [&_summary]:cursor-pointer group">
              <summary className="font-bold text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">Anthropic Claude (推奨)</span>
                  <Badge variant="success">最もおすすめ</Badge>
                </div>
                <span className="text-slate-400 group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-sm text-slate-600">
                <div className="flex gap-4 p-3 bg-slate-50 rounded-lg mb-4 text-xs font-bold text-slate-700">
                  <div>所要時間: 約3分</div>
                  <div>料金: 従量課金（要クレジットカード）</div>
                  <div>キー形式: sk-ant-api03-...</div>
                </div>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">1</span> <a href="https://console.anthropic.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-800 underline font-bold">console.anthropic.com</a> にアクセスしてアカウント作成。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">2</span> お支払い情報（クレジットカード）を登録します（初回は数ドルのチャージデポジットが必要です）。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">3</span> メニューから「API Keys」を選択し、「Create Key」をクリック。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">4</span> 生成された <code>sk-ant-api03-...</code> から始まるキーをコピー。※一度しか表示されないので注意。</p>
              </div>
            </details>

            <details className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm [&_summary]:cursor-pointer group">
              <summary className="font-bold text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">OpenAI (ChatGPT)</span>
                </div>
                <span className="text-slate-400 group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-sm text-slate-600">
                <div className="flex gap-4 p-3 bg-slate-50 rounded-lg mb-4 text-xs font-bold text-slate-700">
                  <div>所要時間: 約3分</div>
                  <div>料金: 従量課金（要クレジットカード）</div>
                  <div>キー形式: sk-...</div>
                </div>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">1</span> <a href="https://platform.openai.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-800 underline font-bold">platform.openai.com</a> にアクセスしてアカウント作成。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">2</span> クレジットカードを登録して事前にデポジット（5ドル等）をチャージします。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">3</span> メニュー「API keys」から「Create new secret key」をクリック。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">4</span> 生成された <code>sk-...</code> から始まるキーをコピー。※一度しか表示されないので注意。</p>
              </div>
            </details>

            <details className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm [&_summary]:cursor-pointer group">
              <summary className="font-bold text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">Google AI Studio</span>
                  <Badge variant="info">初心者に推奨</Badge>
                </div>
                <span className="text-slate-400 group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-sm text-slate-600">
                <div className="flex gap-4 p-3 bg-slate-50 rounded-lg mb-4 text-xs font-bold text-slate-700">
                  <div>所要時間: 約1分</div>
                  <div>料金: 無料枠あり</div>
                  <div>キー形式: AIza...</div>
                </div>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">1</span> <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-800 underline font-bold">aistudio.google.com</a> にGoogleアカウントでログイン。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">2</span> 左側メニューの「Get API Key」をクリック。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">3</span> 「Create API Key」ボタンを押し、プロジェクトを選択（無い場合は新規）してキーを発行。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">4</span> 生成された <code>AIza...</code> から始まるキーをコピー。</p>
              </div>
            </details>

            <details className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm [&_summary]:cursor-pointer group">
              <summary className="font-bold text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">Google Vertex AI</span>
                  <Badge variant="warning">上級者向け</Badge>
                </div>
                <span className="text-slate-400 group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-sm text-slate-600">
                <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-800 text-xs font-bold mb-4">
                  ※ Google AI Studioの方が設定が簡単です。既にGCPの権限管理を厳密に行いたいエンジニア・組織向けの設定です。
                </div>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">1</span> GCPコンソールでプロジェクトを作成し、課金を有効化。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">2</span> 「Vertex AI API」を検索し、有効化（Enable）をクリック。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">3</span> IAMと管理 ＞ サービスアカウント から新規作成し「Vertex AI ユーザー」等の権限を付与。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">4</span> サービスアカウントの「キー」タブから新しいJSONキーを作成し、ダウンロード。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">5</span> JSONファイルの中身をすべてコピーして設定画面に貼り付け。</p>
              </div>
            </details>

            <details className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm [&_summary]:cursor-pointer group mt-8">
              <summary className="font-bold text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">Tavily (Webトレンド検索用)</span>
                  <Badge variant="default">オプション</Badge>
                </div>
                <span className="text-slate-400 group-open:rotate-180 transition-transform">▼</span>
              </summary>
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-4 text-sm text-slate-600">
                <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 text-slate-800 text-xs leading-relaxed">
                  <div className="mb-6">
                    <h4 className="font-bold text-base text-slate-900 mb-3 flex items-center gap-2">
                      <Search className="w-5 h-5 text-indigo-500" />
                      そもそもTavily（タビリー）とは？
                    </h4>
                    <p className="mb-2">
                      Tavilyは、AIが人間のようにインターネット上の最新情報を検索するために開発された<strong>「AI専用のリサーチエンジン」</strong>です。<br/>
                      <a href="https://tavily.com/" target="_blank" rel="noreferrer" className="text-indigo-600 font-bold hover:underline">🔗 Tavily 公式サイトを開く</a>
                    </p>
                    <p>
                      通常のAI（ChatGPTなど）は「過去に学習した時点のデータ」しか持っていないため、「昨夜のニュース」や「いまInstagramでバズっている流行」には答えられません。<br/>しかしTavilyを連携すると、AIが文章を書く直前に自動でWeb検索を行い、<strong className="text-indigo-700 bg-indigo-50 px-1 rounded">最新ニュースやトレンドを読み込んでから投稿を作成</strong>してくれるようになります。
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                    <div className="bg-white p-4 rounded-lg border border-emerald-200 shadow-sm">
                      <h5 className="font-bold text-emerald-700 mb-3 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4"/>具体的なメリット・できること</h5>
                      <ul className="space-y-4">
                        <li>
                          <strong className="text-slate-900 border-b border-emerald-100 pb-1 block mb-1">① 最新トレンドの自動反映</strong>
                          <span className="text-slate-600 block mt-1">
                            <span className="font-bold">例：「最新の春リップ」というテーマで投稿を作る場合</span><br/>
                            Tavilyなしだと数年前の情報でキャプションが作られてしまいますが、Tavilyがあれば<strong>「数日前に発売されたばかりの実際のコスメブランド名や話題のアイテム」</strong>を自動でWebから拾って組み込んでくれます。
                          </span>
                        </li>
                        <li>
                          <strong className="text-slate-900 border-b border-emerald-100 pb-1 block mb-1">② 時事予測・イベント便乗</strong>
                          <span className="text-slate-600 block mt-1">
                            <span className="font-bold">例：「昨日発表されたiPhoneの新機能」</span>など、旬のキーワードや季節のイベントに絡めた、タイムリーで反応が取れやすい投稿をノータイムで生成できます。
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className="bg-white p-4 rounded-lg border border-red-200 shadow-sm">
                      <h5 className="font-bold text-red-700 mb-3 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4"/>デメリット・注意点</h5>
                      <ul className="space-y-4">
                        <li>
                          <strong className="text-slate-900 border-b border-red-100 pb-1 block mb-1">① 検索ノイズを拾うことがある</strong>
                          <span className="text-slate-600 block mt-1">
                            Web上にアフィリエイト記事や嘘の情報が溢れているテーマの場合、AIもその情報を信じて投稿に反映してしまうおそれがあります。<strong>必ず投稿前に人間が内容を最終チェックする</strong>必要があります。
                          </span>
                        </li>
                        <li>
                          <strong className="text-slate-900 border-b border-red-100 pb-1 block mb-1">② 生成の待ち時間が増える</strong>
                          <span className="text-slate-600 block mt-1">
                            人間と同じように「まずWeb検索をする」というステップが追加されるため、生成ボタンを押してから結果が出るまでの待ち時間が<strong>普段より数秒〜十数秒長くなります</strong>。
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                    <h5 className="font-bold text-blue-800 mb-2 flex items-center gap-1.5"><Zap className="w-4 h-4"/>気になる費用感（コスト）について</h5>
                    <p className="text-slate-700 mb-3">
                      Tavilyは、月に<strong>1,000回まで完全無料</strong>で利用できます（無料の「Research API」枠）。
                    </p>
                    <div className="bg-white p-3 rounded border border-blue-100 text-slate-700">
                      <strong>【どれくらい使えるのか？】</strong><br/>
                      1回の投稿生成につき1回Tavily検索を行うと仮定します。月に1,000投稿まで無料で使えるため、<strong>1日あたり33投稿以上</strong>しない限り無料枠を使い切ることはありません。<br/>
                      そのため、中小企業や個人での多アカウント運用レベルであれば、実質的に<strong>ずっと無料のまま強力なリアルタイム検索を利用し続けることが可能です。</strong>
                    </div>
                  </div>
                </div>
                <div className="flex gap-4 p-3 bg-slate-50 rounded-lg text-xs font-bold text-slate-700">
                  <div>所要時間: 約1分</div>
                  <div>料金: 無料枠(1000回/月)あり</div>
                  <div>キー形式: tvly-...</div>
                </div>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">1</span> <a href="https://tavily.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-800 underline font-bold">tavily.com</a> にアクセスして「Get Started」等からアカウント作成。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">2</span> ログインすると、ダッシュボードの中央にAPIキーが表示されます。</p>
                <p><span className="inline-block w-5 h-5 bg-indigo-100 text-indigo-700 rounded-full text-center leading-5 font-bold mr-2 text-xs">3</span> 「Copy」ボタンを押してコピーし、設定画面に貼り付け。</p>
              </div>
            </details>
          </div>
        </section>

      </div>
    </div>
  );
}
