/**
 * AIプロバイダー・モデル定義ファイル
 * 新モデル追加時はここに1行追加するだけで完了する設計
 */
import type { ProviderConfig } from './types';

export const AI_PROVIDERS: Record<string, ProviderConfig> = {
  anthropic: {
    label: 'Anthropic Claude',
    models: [
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', default: true },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
    ],
    authType: 'api_key',
    keyEnvName: 'ANTHROPIC_API_KEY',
  },
  google_ai_studio: {
    label: 'Google AI Studio',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', default: true },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    ],
    authType: 'api_key',
    keyEnvName: 'GOOGLE_AI_STUDIO_API_KEY',
  },
  google_vertex: {
    label: 'Google Vertex AI',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', default: true },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    ],
    authType: 'gcp_service_account',
    configKeys: {
      projectId: 'GOOGLE_VERTEX_PROJECT_ID',
      location: 'GOOGLE_VERTEX_LOCATION',
      credentials: 'GOOGLE_VERTEX_CREDENTIALS',
    },
  },
  openai: {
    label: 'OpenAI',
    models: [
      { id: 'gpt-4o', label: 'GPT-4o', default: true },
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
    ],
    authType: 'api_key',
    keyEnvName: 'OPENAI_API_KEY',
  },
  deepseek: {
    label: 'DeepSeek',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)', default: true },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)' },
    ],
    authType: 'api_key',
    keyEnvName: 'DEEPSEEK_API_KEY',
  },
};

/** フロントエンド用: プロバイダー・モデル一覧を返す */
export function getAvailableProviders() {
  return Object.entries(AI_PROVIDERS).map(([id, def]) => ({
    id,
    label: def.label,
    models: def.models,
    authType: def.authType,
  }));
}

/** 指定プロバイダーのデフォルトモデルIDを返す */
export function getDefaultModelId(providerId: string): string {
  const provider = AI_PROVIDERS[providerId];
  if (!provider) throw new Error(`未対応のAIプロバイダー: ${providerId}`);
  const defaultModel = provider.models.find(m => m.default);
  return defaultModel?.id || provider.models[0].id;
}
