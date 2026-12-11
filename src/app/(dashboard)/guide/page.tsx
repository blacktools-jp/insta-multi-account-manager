'use client';

import React from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Key, Database, Terminal, Link as LinkIcon, Settings } from 'lucide-react';
import { GuideNav } from '@/components/guide/GuideNav';

export default function GuidePage() {
  return (
    <div className="max-w-5xl mx-auto pb-16">
      <Header
        title="システム セットアップガイド"
        subtitle="本番環境の構築からInstagram APIの紐付けまでの完全な手順"
      />

      {/* ガイドのハブ（入口）: 初回セットアップはこのページに集約 */}
      <GuideNav
        current="guide"
        role="初回セットアップの入口です。データベース環境変数の設定からInstagram API連携までの手順をここに集約しています。AI機能のAPIキー取得は「AI生成ガイド」、日々の運用は「運用マニュアル」を参照してください。"
      />

      <div className="mt-8 space-y-10">
        {/* Step 1: 環境変数の設定 */}
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600 shadow-sm border border-blue-200">
              <Database className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Step 1. データベース環境変数の設定</h2>
          </div>
          
          <Card className="p-8">
            <div className="flex items-start gap-4 mb-6 p-4 rounded-xl bg-blue-50 border border-blue-200">
              <Database className="w-6 h-6 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-blue-900">環境変数は専用の設定画面から入力可能になりました</h3>
                <p className="text-sm text-blue-800/80 mt-1">
                  黒い画面での手作業や、GitHub Secretsの複雑な登録はすべて撤廃しました。<br />
                  左メニューの「設定」ボタンから、専用のWEBインターフェース（<strong>/settings</strong>）を開き、そこにSupabaseのURLやキーを入力するだけで完了します。
                </p>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 font-semibold text-slate-700">環境変数キー</th>
                    <th className="px-6 py-4 font-semibold text-slate-700">取得元・解説</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-slate-400" />
                        <code className="font-mono font-bold text-slate-800">NEXT_PUBLIC_SUPABASE_URL</code>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      Supabase管理画面の <span className="font-medium text-slate-800">「Project Settings」 {'>'} 「API」</span>から取得するプロジェクトURLです。
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-slate-400" />
                        <code className="font-mono font-bold text-slate-800">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      クライアント側で利用するパブリックのアクセスキー（anon/public key）です。
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-slate-400" />
                        <code className="font-mono font-bold text-slate-800">SUPABASE_SERVICE_ROLE_KEY</code>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      <div className="mb-1"><Badge variant="danger">非公開</Badge></div>
                      サーバー側のバッチ処理や特権アクセスに必要な管理者キーです。絶対にクライアント側に漏らさないでください。
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <LinkIcon className="w-4 h-4 text-slate-400" />
                        <code className="font-mono font-bold text-slate-800">NEXTAUTH_URL</code>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      デプロイ先のフロントエンドURLです。（例: <code>https://your-domain.example.com/insta-manager</code>）
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        {/* Step 2: Meta for Developers の設定 */}
        <section>
          <div className="flex items-center gap-3 mb-6 mt-12">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600 shadow-sm border border-purple-200">
              <Settings className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Step 2. Instagram API との紐付け</h2>
          </div>

          <Card className="p-8">
            <div className="bg-orange-50 border border-orange-200 p-5 rounded-xl mb-4">
              <h3 className="font-bold text-orange-800 mb-2">⚠️ MetaのUIに関する重要なお知らせ</h3>
              <p className="text-sm text-orange-800/90 leading-relaxed">
                Meta社（Facebook）の管理画面は非常に複雑で、頻繁にレイアウトが変更されます。<br/>
                特に<strong>「システムユーザー」は標準の管理画面（Business Suite）には存在しません。</strong><br/>
                以下の手順に沿って、隠されている<strong>「ビジネス設定（Business Settings）」</strong>とよばれる専用の管理画面へ移動する必要があります。
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-5 rounded-xl mb-8">
              <h3 className="font-bold text-slate-800 mb-2">📌 本ガイドで採用している認証方式について</h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-3">
                Instagram APIには主に<strong>2つの認証方式</strong>があります。本ガイドでは①を採用しています。
              </p>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-semibold text-slate-700"></th>
                      <th className="px-4 py-2 font-semibold text-purple-700">① システムユーザー方式（本ガイド）</th>
                      <th className="px-4 py-2 font-semibold text-slate-500">② Instagram Business Login方式</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-600">
                    <tr>
                      <td className="px-4 py-2 font-bold text-slate-700">用途</td>
                      <td className="px-4 py-2 bg-purple-50/50">自社アカウントの自動管理</td>
                      <td className="px-4 py-2">他社のアカウントを代行管理するSaaSアプリ</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 font-bold text-slate-700">Metaの審査</td>
                      <td className="px-4 py-2 bg-purple-50/50"><strong>不要</strong></td>
                      <td className="px-4 py-2">必要（数日〜数週間）</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 font-bold text-slate-700">準備の手間</td>
                      <td className="px-4 py-2 bg-purple-50/50">ビジネス設定でトークン生成するだけ</td>
                      <td className="px-4 py-2">OAuth実装・プライバシーポリシー公開・審査提出が必要</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 font-bold text-slate-700">トークン管理</td>
                      <td className="px-4 py-2 bg-purple-50/50">1つのトークンで全アカウント管理</td>
                      <td className="px-4 py-2">ユーザーごとにトークンが発生し管理が複雑</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 mt-2">
                ※将来、クライアントに「自分でログインしてアカウントを接続してもらう」機能が必要になった場合は②を検討してください。
              </p>
            </div>

            <div className="space-y-10">
              {/* 手順1 */}
              <div className="flex gap-6 relative">
                <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center shrink-0 z-10 border-4 border-white shadow-sm">
                  <span className="text-purple-700 font-bold text-lg">1</span>
                </div>
                <div className="pt-2 pb-12 w-full border-b border-slate-100 relative">
                  <div className="absolute top-12 left-[-39px] bottom-0 w-0.5 bg-slate-200 -z-0"></div>
                  <h3 className="text-xl font-bold text-slate-800 mb-3">アプリの作成</h3>
                  <p className="text-slate-600 mb-4 leading-relaxed text-sm">
                    Instagram APIを利用するには、まずMeta for Developers上に「アプリ」を作成する必要があります。<br/>
                    このアプリが、本システムからInstagramへ接続するための窓口（認証の入れ物）になります。
                  </p>
                  <ol className="list-decimal pl-5 space-y-3 text-slate-600 text-sm bg-slate-50 p-6 rounded-xl border border-slate-200">
                    <li>
                      <a href="https://developers.facebook.com/" target="_blank" rel="noreferrer" className="text-purple-600 font-medium hover:underline">Meta for Developers</a> にアクセスし、Facebookアカウントでログインします。<br/>
                      <span className="text-xs text-slate-500">※初回はMeta開発者アカウントの登録が必要です。画面の案内に従い電話番号認証を完了してください。</span>
                    </li>
                    <li>
                      ログイン後、画面上部のナビゲーションバーにある<strong>「マイアプリ」</strong>をクリックします。
                    </li>
                    <li>
                      右上にある緑色の<strong>「アプリを作成」</strong>ボタンをクリックします。
                    </li>
                    <li>
                      <strong>「ユースケースを追加」</strong>という画面が表示され、多数の選択肢が並びます。<br/>
                      この中から<strong>「Instagramでメッセージとコンテンツを管理」</strong>を探してチェックを入れてください。<br/>
                      <span className="text-xs text-slate-500 block mt-1">※一覧が長いので、下の方までスクロールするか、フィルターで「コンテンツ管理」を選ぶと見つけやすいです。</span>
                      <span className="text-purple-600 font-bold block mt-2 bg-purple-50 p-2 rounded border border-purple-100">
                        💡 説明文に「Instagram APIで投稿の公開、ストーリーズのシェア、コメントへの返信、ダイレクトメッセージへの回答などができます」と書かれている項目が正解です。
                      </span>
                      <span className="text-pink-600 text-xs font-bold bg-pink-50 p-1 rounded inline-block mt-2 border border-pink-100">
                        ※他の項目（Threads APIなど）にチェックが入っていても問題ありませんが、上記は必ず選択してください。
                      </span>
                      チェックを入れたら「次へ」を押してください。
                    </li>
                    <li>
                      <strong>「アプリの詳細を入力」</strong>画面が表示されます。以下を入力してください：
                      <ul className="list-disc pl-5 mt-2 mb-1 text-slate-700 bg-white p-3 rounded border border-slate-100 shadow-sm space-y-1">
                        <li><strong>アプリ表示名</strong>：任意の名前（例: 「Insta Manager」「自社IG管理」など）</li>
                        <li><strong>アプリの連絡先メールアドレス</strong>：自分のメールアドレス</li>
                      </ul>
                    </li>
                    <li>
                      <strong>「このアプリにリンクするビジネスポートフォリオを選択してください」</strong>と表示されます。<br/>
                      <span className="text-slate-700 block mt-2 mb-2">ここでは<strong>「現時点ではビジネスポートフォリオをリンクしない」</strong>を選択して進んでください。</span>
                      <span className="text-purple-600 font-bold block mt-1 bg-purple-50 p-2 rounded border border-purple-100">
                        💡 ビジネスポートフォリオは、この後の手順2「ビジネス設定」で後からリンクできます。<br/>
                        「利用できるビジネスがありません」と出ても問題ありません。
                      </span>
                      <span className="text-xs text-slate-500 block mt-2">※既にビジネスポートフォリオを持っている場合は、それを選択してもOKです。</span>
                      入力が終わったら<strong>「アプリを作成」</strong>ボタンを押します。
                    </li>
                    <li>
                      アプリが作成されると<strong>ダッシュボード画面</strong>に遷移します。<br/>
                      「<strong>Instagramでメッセージとコンテンツを管理</strong>」ユースケースが表示されていればOKです。<br/>
                      <span className="text-purple-600 font-bold block mt-1 bg-purple-50 p-2 rounded border border-purple-100">
                        💡 この画面はそのまま閉じてOKです。次の手順2で「システムユーザー」からトークンを生成するのが正しいルートです。<br/>
                        ダッシュボードに表示される「アプリID」や「app secret」は使いません。
                      </span>
                    </li>
                  </ol>
                </div>
              </div>

              {/* 手順2 */}
              <div className="flex gap-6 relative">
                <div className="w-12 h-12 bg-pink-100 rounded-full flex items-center justify-center shrink-0 z-10 border-4 border-white shadow-sm">
                  <span className="text-pink-600 font-bold text-lg">2</span>
                </div>
                <div className="pt-2 pb-12 w-full border-b border-slate-100 relative">
                  <div className="absolute top-12 left-[-39px] bottom-0 w-0.5 bg-slate-200 -z-0"></div>
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-xl font-bold text-slate-800">「システムユーザー」画面への到達とトークン生成</h3>
                    <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded font-bold">最難関・要注意</span>
                  </div>
                  <p className="text-slate-600 mb-4 leading-relaxed text-sm">
                    無期限トークンを発行するため、「ビジネス設定」内の「システムユーザー」機能を使います。<br/>
                    この画面はMeta Business Suiteの標準メニューには表示されないため、以下の手順で到達します。
                  </p>

                  {/* 前提：ビジネスポートフォリオの作成 */}
                  <div className="bg-amber-50 border border-amber-200 p-5 rounded-xl mb-6">
                    <h4 className="font-bold text-amber-800 mb-2">⚡ 前提：ビジネスポートフォリオの作成</h4>
                    <p className="text-sm text-amber-800/90 leading-relaxed">
                      システムユーザーは<strong>ビジネスポートフォリオ</strong>の中にある機能です。<br/>
                      まだポートフォリオを持っていない場合は、以下のURLにアクセスすると「ビジネスポートフォリオを作成」ボタンが表示されるので、先に作成してください。
                    </p>
                    <ul className="list-disc pl-5 mt-2 text-sm text-amber-700 space-y-1">
                      <li><strong>ビジネス名</strong>：任意（例: 自社名、「IG管理」など）</li>
                      <li><strong>あなたの名前</strong>：自分の名前</li>
                      <li><strong>ビジネスメールアドレス</strong>：自分のメールアドレス</li>
                    </ul>
                  </div>

                  <ol className="list-decimal pl-5 space-y-3 text-slate-600 text-sm bg-slate-50 p-6 rounded-xl border border-slate-200">
                    <li>
                      以下のURLに直接アクセスして「システムユーザー」画面を開きます。<br/>
                      <span className="text-purple-600 font-bold block mt-1 bg-purple-50 p-2 rounded border border-purple-100">
                        <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="underline hover:text-purple-800">https://business.facebook.com/settings/system-users</a>
                      </span>
                      <span className="text-xs text-slate-500 block mt-1">※直接飛べない場合は、business.facebook.com を開き、左下の「⚙️設定」アイコン → 「ビジネス設定」と辿ってください。</span>
                    </li>
                    <li>
                      左メニューから<strong>「ユーザー」＞「システムユーザー」</strong>を選択します。
                    </li>
                    <li>
                      <strong>「追加」</strong>ボタンを押し、以下を設定して作成します：
                      <ul className="list-disc pl-5 mt-2 mb-1 text-slate-700 bg-white p-3 rounded border border-slate-100 shadow-sm space-y-1">
                        <li><strong>システムユーザー名</strong>：任意（例: 「API Bot」）</li>
                        <li><strong>役割</strong>：<strong>「管理者」</strong>を選択</li>
                      </ul>
                      <span className="text-xs text-slate-500">※「利用規約への同意」が出た場合は同意して進んでください。</span>
                      <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                        <p className="text-red-700 text-xs font-bold">🚨 「追加」ボタンがグレーアウトして押せない場合</p>
                        <p className="text-red-600 text-xs mt-1">
                          Facebookアカウントの<strong>二段階認証（2FA）が未設定</strong>です。<br/>
                          Facebookの「設定」＞「セキュリティとログイン」＞「二段階認証」から有効化した後、この画面をリロードしてください。
                        </p>
                      </div>
                    </li>
                    <li>
                      <strong>【重要・前準備】</strong>システムユーザーにアセットをリンクする前に、ビジネスポートフォリオに以下のアセットが登録されている必要があります。<br/>
                      左メニューの<strong>「アカウント」</strong>から、それぞれ追加してください：
                      <ul className="list-disc pl-5 mt-2 mb-1 text-slate-700 bg-white p-3 rounded border border-slate-100 shadow-sm space-y-2">
                        <li><strong>「アカウント」＞「アプリ」</strong> → 「追加」から手順1で作成したアプリを追加</li>
                        <li><strong>「アカウント」＞「ページ」</strong> → 「追加」から連携したいFacebookページを追加</li>
                        <li><strong>「アカウント」＞「Instagramアカウント」</strong> → 「追加」から連携したいInstagramアカウントを追加</li>
                      </ul>
                      <span className="text-pink-600 text-xs font-bold bg-pink-50 p-1 rounded inline-block mt-1 border border-pink-100">
                        ※この登録をしないと、次の「アセットをリンク」で選択肢に表示されません。
                      </span>
                    </li>
                    <li>
                      <strong>「ユーザー」＞「システムユーザー」</strong>に戻り、作成したユーザー名をクリックして選び、<strong>「アセットをリンク」</strong>ボタンをクリックします。以下の<strong>3つすべて</strong>に権限を与えてください：<br/>
                      <ul className="list-disc pl-5 mt-1 mb-1 text-slate-700 bg-white p-2 rounded border border-slate-100 shadow-sm space-y-1">
                        <li>① 【アプリ】メニューから、手順1で作成したアプリを選び、<strong>「アプリを管理」</strong>をON</li>
                        <li>② 【Facebookページ】メニューから、連携したい自社ページを選び、<strong>「全権限（ビジネスツールとFacebook）」＞「すべて」</strong>をON</li>
                        <li>③ 【Instagramアカウント】メニューから、連携したいアカウントを選び、<strong>「フルコントロール」</strong>をON</li>
                      </ul>
                      保存ボタンを押します。
                    </li>
                    <li>最後に、画面中央の<strong>「新しいトークンを生成」</strong>ボタンを押します。紐付けるアプリを選択し、トークンの有効期限を<strong>「60日間（おすすめ）」</strong>に設定した上で、以下の5つのアクセス許可にチェックを入れます：<br/>
                      <span className="text-xs text-slate-500 block mt-1 mb-2">※以前は「無期限（Never）」が選べましたが、現在のMeta UIでは60日間が最長です。期限が近づいたら再生成してください。</span>
                      <span className="text-purple-600 font-bold block mb-2 bg-purple-50 p-2 rounded border border-purple-100">
                        💡 表示されているアクセス許可は<strong>すべてチェック</strong>して問題ありません。使わない権限があっても害はなく、後から追加するには再生成が必要になるため、まとめて付与しておくのがおすすめです。
                      </span>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_basic</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_branded_content_ads_brand</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_branded_content_brand</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_content_publish</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_manage_comments</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_manage_insights</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_manage_messages</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">instagram_shopping_tag_products</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 mr-1.5 inline-block shadow-sm rounded">pages_read_engagement</code>
                      <code className="text-xs font-bold bg-white border border-slate-200 px-2 py-1 mt-2 inline-block shadow-sm rounded">pages_show_list</code>
                    </li>
                    <li className="text-pink-700 font-bold mt-2 bg-pink-50 p-2 rounded-lg border border-pink-200">
                      🚨 【極めて重要】生成された長文のトークン（EAA...で始まる文字列）をコピーしてください！この文字は今回画面を閉じると二度と表示されません。
                    </li>
                  </ol>
                </div>
              </div>

              {/* 手順3 */}
              <div className="flex gap-6">
                <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center shrink-0 z-10 border-4 border-white shadow-sm">
                  <span className="text-emerald-600 font-bold text-lg">3</span>
                </div>
                <div className="pt-2 w-full">
                  <h3 className="text-xl font-bold text-slate-800 mb-3">InstagramビジネスアカウントIDの取得と登録</h3>
                  <p className="text-slate-600 mb-4 leading-relaxed text-sm">
                    最後に、どのアカウントを操作するのか特定するための「ID（数字）」を取得します。
                  </p>

                  {/* 前提条件 */}
                  <div className="bg-amber-50 border border-amber-200 p-5 rounded-xl mb-6">
                    <h4 className="font-bold text-amber-800 mb-2">⚡ 前提：InstagramとFacebookページの連携</h4>
                    <p className="text-sm text-amber-800/90 leading-relaxed">
                      InstagramビジネスアカウントIDを取得するには、以下の<strong>2つの条件</strong>を満たしている必要があります：
                    </p>
                    <ul className="list-disc pl-5 mt-2 text-sm text-amber-700 space-y-2">
                      <li>Instagramアカウントが<strong>プロアカウント（ビジネス）</strong>に切り替え済みであること<br/>
                        <span className="text-xs text-amber-600">（Instagramアプリ →「設定とプライバシー」→「アカウントの種類とツール」→「プロアカウントに切り替える」）</span>
                      </li>
                      <li>そのInstagramアカウントが<strong>Facebookページに紐付いている</strong>こと<br/>
                        <span className="text-xs text-amber-600">（Facebook → ページを開く →「設定」→「Instagram」→「アカウントをリンク」でInstagramにログイン）</span>
                      </li>
                    </ul>
                  </div>

                  <ol className="list-decimal pl-5 space-y-3 text-slate-600 text-sm bg-slate-50 p-6 rounded-xl border border-slate-200 mb-6">
                    <li>
                      ブラウザのアドレスバーに以下のURLを貼り付けてアクセスします。<br/>
                      <span className="text-xs text-slate-500 block mt-1">※<code className="text-pink-600">あなたのトークン</code> の部分を、Step 2で取得したトークン（EAA...）に置き換えてください。</span>
                      <code className="text-xs bg-white border border-slate-200 px-3 py-2 mt-2 block shadow-sm rounded break-all">
                        https://graph.facebook.com/v22.0/me/accounts?fields=instagram_business_account,name&access_token=<span className="text-pink-600">あなたのトークン</span>
                      </code>
                    </li>
                    <li>
                      JSON形式の結果が表示されます。その中の <code className="bg-white px-1.5 py-0.5 rounded text-slate-800 border border-slate-200">{'"instagram_business_account": { "id": "178414XXXXXX" }'}</code> の<strong>数字の部分</strong>が「InstagramビジネスアカウントID」です。
                    </li>
                    <li>
                      <code className="bg-white px-1.5 py-0.5 rounded text-slate-800 border border-slate-200">instagram_business_account</code> が表示されない場合は、上記の前提条件（プロアカウント化・Facebookページとの連携）を確認してください。
                    </li>
                  </ol>

                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 mb-4">
                    <h4 className="font-bold text-emerald-800 mb-2">🎉 最終ステップ：システムへの登録</h4>
                    <p className="text-sm text-emerald-700 leading-relaxed">
                      本システムの設定画面（<strong>/settings</strong>）を開き、「Instagram API 接続設定」の入力欄に<br/>
                      取得した<strong>「アクセストークン（EAA...）」</strong>と<strong>「ビジネスアカウントID」</strong>を貼り付けて保存してください。<br/>
                      自動テストが走り「接続成功」となれば、Instagramの自動運用準備は完了です。
                    </p>
                    <p className="text-xs text-emerald-600 mt-2">
                      ※トークンの有効期限は60日間です。期限が近づいたらStep 2の手順で再生成してください。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </section>

        {/* Step 3: 次のステップ */}
        <section>
           <Card className="p-8 bg-gradient-to-br from-slate-50 to-slate-100 border-slate-200/60 shadow-sm relative overflow-hidden">
            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-4">
                <Terminal className="w-6 h-6 text-slate-800" />
                <h2 className="text-xl font-bold text-slate-900">準備完了</h2>
              </div>
              <p className="text-slate-600 leading-relaxed max-w-3xl">
                すべての設定が完了しました。左メニューから「アカウント管理」に進み、最初のアカウントを追加してください。最大50アカウントまでの横断的な分析と、コンテンツの安全な自動供給（ストック＆コンシューム）システムが稼働を開始します。
              </p>
            </div>
            {/* 装飾用背景パターン */}
            <div className="absolute right-0 bottom-0 opacity-[0.03] pointer-events-none transform translate-x-1/4 translate-y-1/4">
               <Database className="w-64 h-64" />
            </div>
          </Card>
        </section>
      </div>
    </div>
  );
}
