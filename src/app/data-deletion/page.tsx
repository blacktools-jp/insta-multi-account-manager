export const metadata = {
  title: 'データ削除リクエスト | Instagram Multi Account Manager',
};

export default function DataDeletionPage() {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px', fontFamily: 'sans-serif', lineHeight: 1.8, color: '#333' }}>
      <h1 style={{ fontSize: 28, fontWeight: 'bold', marginBottom: 8 }}>データ削除リクエスト</h1>
      <p style={{ color: '#666', marginBottom: 40 }}>最終更新日：2026年4月20日</p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>データ削除の手順</h2>
        <p>Instagram Multi Account Manager（以下「本サービス」）が保管しているあなたのデータの削除を希望する場合、以下の手順でリクエストしてください。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>削除される情報</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li>Instagramアカウント情報</li>
          <li>Facebookページ情報およびアクセストークン</li>
          <li>受信DMの履歴（送信者ID、メッセージ内容、時刻）</li>
          <li>送信した自動返信メッセージの履歴</li>
          <li>AIへの送信ログおよびキャッシュ</li>
          <li>Webhookイベントログ</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>リクエスト方法</h2>
        <ol style={{ paddingLeft: 24 }}>
          <li>以下のメールアドレスに「データ削除リクエスト」という件名で連絡してください：
            <div style={{ marginTop: 8, padding: 12, background: '#f5f5f5', borderRadius: 8 }}>
              <a href="mailto:YOUR_CONTACT_EMAIL?subject=データ削除リクエスト" style={{ color: '#2563eb', fontWeight: 'bold' }}>YOUR_CONTACT_EMAIL</a>
            </div>
          </li>
          <li style={{ marginTop: 12 }}>メール本文に以下を記載してください：
            <ul style={{ paddingLeft: 24, marginTop: 8 }}>
              <li>InstagramアカウントのユーザーID または ユーザーネーム</li>
              <li>削除を希望する旨の明示</li>
            </ul>
          </li>
          <li style={{ marginTop: 12 }}>弊社よりリクエスト受領の返信後、<strong>30日以内</strong>にデータ削除を完了します</li>
          <li style={{ marginTop: 12 }}>連携している第三者サービス（OpenAI / Anthropic / Google）にも削除リクエストを転送します</li>
          <li style={{ marginTop: 12 }}>削除完了後、リクエスト元へ確認メールをお送りします</li>
        </ol>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>Facebookアプリを通じた削除</h2>
        <p>Facebookアプリの設定画面から本サービスの連携を解除することでも、一部データの削除がトリガーされます：</p>
        <ol style={{ paddingLeft: 24, marginTop: 8 }}>
          <li>Facebookの「設定」→「アプリとウェブサイト」を開く</li>
          <li>Instagram Multi Account Manager を選択</li>
          <li>「削除」ボタンをクリック</li>
        </ol>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>処理期限</h2>
        <p>すべてのデータ削除リクエストは受領後<strong>30日以内</strong>に完了します。技術的に困難な場合のみ例外的に延長が必要となる場合がありますが、その場合は必ず事前にご連絡いたします。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>お問い合わせ</h2>
        <p>データ削除に関するご不明点は下記までご連絡ください。</p>
        <p style={{ marginTop: 8 }}>メール：<a href="mailto:YOUR_CONTACT_EMAIL" style={{ color: '#2563eb' }}>YOUR_CONTACT_EMAIL</a></p>
      </section>
    </div>
  );
}
