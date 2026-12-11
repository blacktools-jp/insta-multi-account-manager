export const metadata = {
  title: '利用規約 | Instagram Multi Account Manager',
};

export default function TermsPage() {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px', fontFamily: 'sans-serif', lineHeight: 1.8, color: '#333' }}>
      <h1 style={{ fontSize: 28, fontWeight: 'bold', marginBottom: 8 }}>利用規約</h1>
      <p style={{ color: '#666', marginBottom: 40 }}>最終更新日：2026年4月20日</p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第1条（適用）</h2>
        <p>本規約は、Instagram Multi Account Manager（以下「本サービス」）の利用条件を定めるものです。登録利用者は本規約に従って本サービスを利用するものとします。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第2条（サービス内容）</h2>
        <p>本サービスは以下の機能を提供します：</p>
        <ul style={{ paddingLeft: 24, marginTop: 8 }}>
          <li>複数Instagramビジネスアカウントの一元管理</li>
          <li>InstagramのDM（ダイレクトメッセージ）へのAIによる自動返信</li>
          <li>投稿スケジューリング</li>
          <li>アナリティクス機能</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第3条（禁止事項）</h2>
        <p>利用者は以下の行為を行ってはなりません：</p>
        <ul style={{ paddingLeft: 24, marginTop: 8 }}>
          <li>法令または公序良俗に違反する行為</li>
          <li>Meta（Facebook/Instagram）の利用規約に違反する行為</li>
          <li>スパム行為や迷惑行為</li>
          <li>本サービスの運営を妨害する行為</li>
          <li>他の利用者または第三者の権利を侵害する行為</li>
          <li>不正アクセスやリバースエンジニアリング</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第4条（AIサービスの利用）</h2>
        <p>本サービスは自動返信機能のために外部のAIサービス（OpenAI、Anthropic、Google）を利用します。利用者は、受信DMの内容がこれらのサービスに送信されることに同意するものとします。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第5条（免責事項）</h2>
        <p>本サービスは現状のまま提供され、いかなる保証も行いません。AIによる自動返信の内容の正確性、適切性について、運営者は責任を負いません。利用者は自己の責任において本サービスを利用するものとします。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第6条（個人情報の取扱い）</h2>
        <p>個人情報の取扱いについては、別途定める<a href="/insta-manager/privacy" style={{ color: '#2563eb' }}>プライバシーポリシー</a>に従います。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第7条（規約の変更）</h2>
        <p>本規約は必要に応じて変更される場合があります。重要な変更がある場合は本ページに掲載します。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>第8条（準拠法・裁判管轄）</h2>
        <p>本規約の解釈は日本法に準拠し、本サービスに関する紛争は東京地方裁判所を第一審の専属的合意管轄裁判所とします。</p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>お問い合わせ</h2>
        <p>メール：<a href="mailto:YOUR_CONTACT_EMAIL" style={{ color: '#2563eb' }}>YOUR_CONTACT_EMAIL</a></p>
      </section>
    </div>
  );
}
