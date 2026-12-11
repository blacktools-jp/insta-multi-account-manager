/** @jest-environment node */
/**
 * AIクライアント ユニットテスト
 * マルチプロバイダーファクトリ・AI_PROVIDERS定義の検証
 */
import { AI_PROVIDERS, getDefaultModelId, getAvailableProviders } from '../ai-providers/ai-models';
import { getAIProvider, type AIConfig } from '../ai-client';

// プロバイダー実装をモック
jest.mock('../ai-providers/anthropic', () => ({
  AnthropicProvider: jest.fn().mockImplementation((apiKey: string, model: string) => ({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
    _apiKey: apiKey,
    _model: model,
    _type: 'anthropic',
  })),
}));

jest.mock('../ai-providers/google-ai-studio', () => ({
  GoogleAIStudioProvider: jest.fn().mockImplementation((apiKey: string, model: string) => ({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
    _apiKey: apiKey,
    _model: model,
    _type: 'google_ai_studio',
  })),
}));

jest.mock('../ai-providers/google-vertex', () => ({
  GoogleVertexProvider: jest.fn().mockImplementation((creds: Record<string, string>, model: string) => ({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
    _creds: creds,
    _model: model,
    _type: 'google_vertex',
  })),
}));

jest.mock('../ai-providers/openai', () => ({
  OpenAIProvider: jest.fn().mockImplementation((apiKey: string, model: string) => ({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
    _apiKey: apiKey,
    _model: model,
    _type: 'openai',
  })),
}));

jest.mock('../ai-providers/deepseek', () => ({
  DeepSeekProvider: jest.fn().mockImplementation((apiKey: string, model: string) => ({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
    _apiKey: apiKey,
    _model: model,
    _type: 'deepseek',
  })),
}));

describe('AI_PROVIDERS定義', () => {
  it('各プロバイダーに最低1つのモデルが定義されている', () => {
    for (const [id, def] of Object.entries(AI_PROVIDERS)) {
      expect(def.models.length).toBeGreaterThanOrEqual(1);
      expect(def.label).toBeTruthy();
      // id is used as key
      expect(id).toBeTruthy();
    }
  });

  it('各プロバイダーにdefault=trueのモデルが1つ存在する', () => {
    for (const [, def] of Object.entries(AI_PROVIDERS)) {
      const defaults = def.models.filter(m => m.default);
      expect(defaults.length).toBe(1);
    }
  });

  it('各プロバイダーにauthTypeが定義されている', () => {
    for (const [, def] of Object.entries(AI_PROVIDERS)) {
      expect(['api_key', 'gcp_service_account']).toContain(def.authType);
    }
  });

  it('モデルIDに重複がない', () => {
    const allIds: string[] = [];
    for (const [, def] of Object.entries(AI_PROVIDERS)) {
      for (const model of def.models) {
        // 同一プロバイダー内での重複チェック
        const sameProvider = def.models.filter(m => m.id === model.id);
        expect(sameProvider.length).toBe(1);
      }
      allIds.push(...def.models.map(m => m.id));
    }
  });
});

describe('getDefaultModelId', () => {
  it('デフォルトモデルIDを返す', () => {
    expect(getDefaultModelId('anthropic')).toBe('claude-sonnet-4-6');
    expect(getDefaultModelId('openai')).toBe('gpt-4o');
  });

  it('未対応プロバイダーでエラーをスローする', () => {
    expect(() => getDefaultModelId('unknown')).toThrow('未対応のAIプロバイダー');
  });
});

describe('getAvailableProviders', () => {
  it('全プロバイダーの一覧を返す', () => {
    const providers = getAvailableProviders();
    expect(providers.length).toBeGreaterThanOrEqual(4);
    expect(providers.find(p => p.id === 'anthropic')).toBeTruthy();
    expect(providers.find(p => p.id === 'openai')).toBeTruthy();
    expect(providers.find(p => p.id === 'deepseek')).toBeTruthy();
  });
});

describe('getAIProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('anthropic指定時にAnthropicProviderを返す', () => {
    const config: AIConfig = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test' };
    const provider = getAIProvider(config) as unknown as { _type: string };
    expect(provider._type).toBe('anthropic');
  });

  it('google_ai_studio指定時にGoogleAIStudioProviderを返す', () => {
    const config: AIConfig = { AI_PROVIDER: 'google_ai_studio', GOOGLE_AI_STUDIO_API_KEY: 'AIza-test' };
    const provider = getAIProvider(config) as unknown as { _type: string };
    expect(provider._type).toBe('google_ai_studio');
  });

  it('google_vertex指定時にGoogleVertexProviderを返す', () => {
    const config: AIConfig = {
      AI_PROVIDER: 'google_vertex',
      GOOGLE_VERTEX_PROJECT_ID: 'my-project',
      GOOGLE_VERTEX_LOCATION: 'us-central1',
    };
    const provider = getAIProvider(config) as unknown as { _type: string };
    expect(provider._type).toBe('google_vertex');
  });

  it('openai指定時にOpenAIProviderを返す', () => {
    const config: AIConfig = { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test' };
    const provider = getAIProvider(config) as unknown as { _type: string };
    expect(provider._type).toBe('openai');
  });

  it('deepseek指定時にDeepSeekProviderを返す', () => {
    const config: AIConfig = { AI_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'sk-test' };
    const provider = getAIProvider(config) as unknown as { _type: string };
    expect(provider._type).toBe('deepseek');
  });

  it('未対応プロバイダー指定時にエラーをスローする', () => {
    const config: AIConfig = { AI_PROVIDER: 'unknown_provider' };
    expect(() => getAIProvider(config)).toThrow('未対応のAIプロバイダー');
  });

  it('AI_PROVIDERが未設定の場合にエラーをスローする', () => {
    const config: AIConfig = {};
    expect(() => getAIProvider(config)).toThrow('AIプロバイダーが設定されていません');
  });

  it('APIキーが未設定の場合にエラーをスローする', () => {
    const config: AIConfig = { AI_PROVIDER: 'anthropic' };
    expect(() => getAIProvider(config)).toThrow('APIキーが設定されていません');
  });

  it('AI_MODEL未指定時にデフォルトモデルを使用する', () => {
    const config: AIConfig = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test' };
    const provider = getAIProvider(config) as unknown as { _model: string };
    expect(provider._model).toBe('claude-sonnet-4-6');
  });

  it('AI_MODEL指定時にそのモデルを使用する', () => {
    const config: AIConfig = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test', AI_MODEL: 'claude-opus-4-6' };
    const provider = getAIProvider(config) as unknown as { _model: string };
    expect(provider._model).toBe('claude-opus-4-6');
  });

  it('Vertex AIでプロジェクトID未設定の場合にエラーをスローする', () => {
    const config: AIConfig = { AI_PROVIDER: 'google_vertex' };
    expect(() => getAIProvider(config)).toThrow('プロジェクトIDが設定されていません');
  });
});
