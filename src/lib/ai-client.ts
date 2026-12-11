/**
 * マルチプロバイダーAIクライアント
 * プロバイダー抽象化レイヤーでClaude / Google / OpenAIを統一的に利用
 */
import { AI_PROVIDERS, getDefaultModelId } from './ai-providers/ai-models';
import { AnthropicProvider } from './ai-providers/anthropic';
import { GoogleAIStudioProvider } from './ai-providers/google-ai-studio';
import { GoogleVertexProvider } from './ai-providers/google-vertex';
import { OpenAIProvider } from './ai-providers/openai';
import { DeepSeekProvider } from './ai-providers/deepseek';
import type { AIProvider } from './ai-providers/types';

/** system-config.json の設定値型 */
export interface AIConfig {
  AI_PROVIDER?: string;
  AI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  GOOGLE_AI_STUDIO_API_KEY?: string;
  GOOGLE_VERTEX_PROJECT_ID?: string;
  GOOGLE_VERTEX_LOCATION?: string;
  GOOGLE_VERTEX_CREDENTIALS?: string;
  OPENAI_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  [key: string]: string | undefined;
}

/** プロバイダーファクトリマップ */
const PROVIDER_FACTORIES: Record<string, (config: AIConfig, model: string) => AIProvider> = {
  anthropic: (config, model) => new AnthropicProvider(config.ANTHROPIC_API_KEY || '', model),
  google_ai_studio: (config, model) => new GoogleAIStudioProvider(config.GOOGLE_AI_STUDIO_API_KEY || '', model),
  google_vertex: (config, model) => new GoogleVertexProvider({
    projectId: config.GOOGLE_VERTEX_PROJECT_ID || '',
    location: config.GOOGLE_VERTEX_LOCATION || 'us-central1',
    credentials: config.GOOGLE_VERTEX_CREDENTIALS || '',
  }, model),
  openai: (config, model) => new OpenAIProvider(config.OPENAI_API_KEY || '', model),
  deepseek: (config, model) => new DeepSeekProvider(config.DEEPSEEK_API_KEY || '', model),
};

/**
 * 設定に基づいてAIプロバイダーインスタンスを生成する
 */
export function getAIProvider(config: AIConfig): AIProvider {
  const providerId = config.AI_PROVIDER;
  if (!providerId) throw new Error('AIプロバイダーが設定されていません');

  const providerDef = AI_PROVIDERS[providerId];
  if (!providerDef) throw new Error(`未対応のAIプロバイダー: ${providerId}`);

  const factory = PROVIDER_FACTORIES[providerId];
  if (!factory) throw new Error(`プロバイダー実装が未登録: ${providerId}`);

  // 認証情報の存在チェック
  if (providerDef.authType === 'api_key') {
    const apiKey = config[providerDef.keyEnvName];
    if (!apiKey) throw new Error(`${providerDef.label}のAPIキーが設定されていません`);
  }
  if (providerDef.authType === 'gcp_service_account') {
    const projectId = config[providerDef.configKeys.projectId];
    if (!projectId) throw new Error(`${providerDef.label}のプロジェクトIDが設定されていません`);
  }

  const model = config.AI_MODEL || getDefaultModelId(providerId);
  return factory(config, model);
}
