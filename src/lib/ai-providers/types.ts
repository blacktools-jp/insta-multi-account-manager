/**
 * AIプロバイダー共通インターフェース定義
 */

/** DM返信等で使用するチャット形式のメッセージ */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** AIプロバイダーの共通インターフェース */
export interface AIProvider {
  /** キャプションを生成する（シングルターン） */
  generateCaption(prompt: string, systemPrompt: string): Promise<string>;
  /**
   * 会話履歴を考慮したチャット応答を生成する（多ターン）
   * DM自動返信で使用。未実装のプロバイダはデフォルトで履歴を結合して
   * generateCaption にフォールバックしてもよい。
   */
  generateChat(messages: ChatMessage[], systemPrompt: string): Promise<string>;
}

/** 認証方式 */
export type AuthType = 'api_key' | 'gcp_service_account';

/** モデル定義 */
export interface ModelDefinition {
  id: string;
  label: string;
  default?: boolean;
}

/** API Key認証のプロバイダー設定 */
export interface ApiKeyProviderConfig {
  label: string;
  models: readonly ModelDefinition[];
  authType: 'api_key';
  keyEnvName: string;
}

/** GCPサービスアカウント認証のプロバイダー設定 */
export interface GcpProviderConfig {
  label: string;
  models: readonly ModelDefinition[];
  authType: 'gcp_service_account';
  configKeys: {
    projectId: string;
    location: string;
    credentials: string;
  };
}

/** プロバイダー設定（いずれかの認証方式） */
export type ProviderConfig = ApiKeyProviderConfig | GcpProviderConfig;

/** Google Vertex AI の認証情報 */
export interface VertexCredentials {
  projectId: string;
  location: string;
  credentials: string;
}

/** 生成パターン（AI出力のパース結果） */
export interface GeneratedPattern {
  label: string;
  caption: string;
  hashtags: string[];
  hook_type: string;
  expected_strength: string;
}

/** 生成結果 */
export interface GenerationResult {
  patterns: GeneratedPattern[];
}
