export const metadata = {
  title: 'プライバシーポリシー | Instagram Multi Account Manager',
};

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px', fontFamily: 'sans-serif', lineHeight: 1.8, color: '#333' }}>
      <h1 style={{ fontSize: 28, fontWeight: 'bold', marginBottom: 8 }}>プライバシーポリシー</h1>
      <p style={{ color: '#666', marginBottom: 40 }}>最終更新日：2026年4月20日</p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>1. はじめに</h2>
        <p>本プライバシーポリシーは、Instagram Multi Account Manager（以下「本サービス」）における個人情報の取り扱いについて説明します。本サービスはMeta（Facebook/Instagram）のAPIを使用してInstagramアカウントのDM自動返信を行います。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>2. 収集する情報</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li>Instagramアカウント情報（ユーザー名、アカウントID、プロフィール画像）</li>
          <li>Facebookページ情報（ページID、ページアクセストークン）</li>
          <li>受信したDMのメッセージ内容、送信者ID、送信時刻</li>
          <li>Webhook経由で受信したメッセージングイベント</li>
          <li>本サービスが送信した自動返信メッセージの履歴</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>3. 情報の使用目的</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li>InstagramのDMへの自動返信機能の提供</li>
          <li>複数Instagramアカウントの一元管理</li>
          <li>AIによる返信文案生成のための文脈解析</li>
          <li>サービスの改善および品質向上</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>4. 第三者への情報共有（AIサービスとの連携）</h2>
        <p>本サービスは自動返信文を生成するため、以下の外部AIサービスに受信したDMの内容を送信します：</p>
        <ul style={{ paddingLeft: 24, marginTop: 8 }}>
          <li><strong>OpenAI</strong>（GPT-4）：<a href="https://openai.com/policies/privacy-policy" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>https://openai.com/policies/privacy-policy</a></li>
          <li><strong>Anthropic</strong>（Claude）：<a href="https://www.anthropic.com/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>https://www.anthropic.com/privacy</a></li>
          <li><strong>Google</strong>（Gemini）：<a href="https://cloud.google.com/terms/cloud-privacy-notice" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>https://cloud.google.com/terms/cloud-privacy-notice</a></li>
        </ul>
        <p style={{ marginTop: 12 }}>これらのサービスは各社のデータ処理ポリシーに従い、**AIモデルの学習目的には使用されません**（各社のAPI利用規約に準拠）。送信されたデータは各社のリテンションポリシーに従って削除されます。</p>
        <p style={{ marginTop: 12 }}>その他、以下の場合を除き第三者への情報共有は行いません：</p>
        <ul style={{ paddingLeft: 24, marginTop: 8 }}>
          <li>法令に基づく開示が必要な場合</li>
          <li>サービス提供に必要なインフラプロバイダー（Supabase等）への委託</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>5. データの保存</h2>
        <p>データはSupabase（PostgreSQL）に暗号化して保存されます。アクセストークン等の機密情報はAES-256-GCMで暗号化されます。</p>
        <p style={{ marginTop: 8 }}>データの保持期間は、DM処理・サービス提供に必要な期間のみとし、アカウント連携解除時はすべてのデータを削除します。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>6. データ削除ポリシー</h2>
        <p>ユーザーは以下の方法でデータ削除をリクエストできます：</p>
        <ol style={{ paddingLeft: 24, marginTop: 8 }}>
          <li>下記連絡先メールアドレスに削除リクエストを送信</li>
          <li>リクエスト受領後30日以内に、弊社およびOpenAI/Anthropic等の連携先に保管されている該当ユーザーのデータをすべて削除</li>
          <li>削除完了後、リクエスト元へ完了通知メールを送信</li>
        </ol>
        <p style={{ marginTop: 8 }}>削除対象データ：Instagramアカウント情報、DM履歴、Webhookイベントログ、AIへの送信履歴の全て。</p>
        <p style={{ marginTop: 8 }}>データ削除URL：<a href="https://your-domain.example.com/insta-manager/data-deletion" style={{ color: '#2563eb' }}>https://your-domain.example.com/insta-manager/data-deletion</a></p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>7. Metaプラットフォームポリシーへの準拠</h2>
        <p>本サービスはMeta Platform Terms及びMeta Developer Policiesに準拠して運営されます。Instagram Graph APIおよびWebhookの使用はMetaの定めるポリシーに従います。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>8. ユーザーの権利</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li>自己の情報へのアクセス権</li>
          <li>情報の訂正・削除の要求権</li>
          <li>データポータビリティの権利</li>
          <li>処理に対する異議申立権</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>9. お問い合わせ</h2>
        <p>プライバシーに関するお問い合わせ・データ削除リクエストは以下までご連絡ください。</p>
        <p style={{ marginTop: 8 }}>メール：<a href="mailto:YOUR_CONTACT_EMAIL" style={{ color: '#2563eb' }}>YOUR_CONTACT_EMAIL</a></p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>10. 改定</h2>
        <p>本プライバシーポリシーは必要に応じて改定されます。重要な変更がある場合は本ページに掲載します。</p>
      </section>
    </div>
  );
}
