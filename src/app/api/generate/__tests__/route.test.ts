/** @jest-environment node */
/**
 * AI生成メインAPI テスト
 */
import { POST } from '../route';
import { getConfig, getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import { getAIProvider } from '@/lib/ai-client';
import { executeTripleResearch } from '@/lib/research-service';
import { buildSystemPrompt, parseGeneratedPatterns } from '@/lib/ai-prompt-builder';

jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn(),
  getSupabase: jest.fn(),
  resolveAccountMetaToken: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
  authorizeTenantContext: (ctx: unknown) => ctx,
}));

const mockAuthContext = {
  userId: 'test-user',
  email: 'test@example.com',
  tenantId: 'tenant-test',
  tenantRole: 'admin',
  accessToken: 'test-token',
  memberships: [{ tenantId: 'tenant-test', role: 'admin' }],
};

jest.mock('@/lib/ai-client', () => ({
  getAIProvider: jest.fn(),
}));

jest.mock('@/lib/research-service', () => ({
  executeTripleResearch: jest.fn(),
}));

jest.mock('@/lib/ai-prompt-builder', () => ({
  buildSystemPrompt: jest.fn().mockReturnValue('system prompt'),
  buildUserPrompt: jest.fn().mockReturnValue('user prompt'),
  parseGeneratedPatterns: jest.fn(),
}));

const mockPatterns = [
  { label: '教育型', caption: 'テスト1', hashtags: ['#test'], hook_type: '数字', expected_strength: '保存' },
  { label: '共感型', caption: 'テスト2', hashtags: ['#test2'], hook_type: '体験', expected_strength: 'いいね' },
  { label: '逆張り型', caption: 'テスト3', hashtags: ['#test3'], hook_type: '否定', expected_strength: 'リーチ' },
];

function createMockSupabase() {
  return {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        contains: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
      insert: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({ data: { id: 'gen-001' }, error: null }),
        }),
      }),
    }),
  };
}

function createRequest(body: Record<string, unknown>) {
  return new Request('http://localhost:3000/api/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  (getAuthContext as jest.Mock).mockResolvedValue(mockAuthContext);
  (getConfig as jest.Mock).mockReturnValue({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test', AI_MODEL: 'claude-sonnet-4-6' });
  (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());
  (getAIProvider as jest.Mock).mockReturnValue({
    generateCaption: jest.fn().mockResolvedValue('{"patterns":[]}'),
  });
  (executeTripleResearch as jest.Mock).mockResolvedValue({
    selfAnalysis: { topPosts: [] },
    competitor: { buzzPosts: [] },
    webTrends: { results: [] },
  });
  (parseGeneratedPatterns as jest.Mock).mockReturnValue(mockPatterns);
});

describe('POST /api/generate', () => {
  it('正常系: テーマ指定で3パターンのキャプションを返す', async () => {
    const request = createRequest({ accountId: 'acc-001', theme: 'スキンケア', postType: 'feed' });
    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.patterns).toHaveLength(3);
    expect(json.data.id).toBe('gen-001');
  });

  it('accountIdが未指定の場合400を返す', async () => {
    const request = createRequest({ theme: 'テスト', postType: 'feed' });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('themeが未指定の場合400を返す', async () => {
    const request = createRequest({ accountId: 'acc-001', postType: 'feed' });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('postTypeが未指定の場合400を返す', async () => {
    const request = createRequest({ accountId: 'acc-001', theme: 'テスト' });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('DB未設定の場合500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);

    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed' });
    const response = await POST(request);
    expect(response.status).toBe(500);
  });

  it('AIプロバイダー未設定の場合500を返す', async () => {
    (getConfig as jest.Mock).mockReturnValue({});
    (getAIProvider as jest.Mock).mockImplementation(() => { throw new Error('AIプロバイダーが設定されていません'); });

    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed' });
    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toContain('AIプロバイダー');
  });

  it('AIプロバイダーがエラーを返した場合500を返す', async () => {
    (getAIProvider as jest.Mock).mockReturnValue({
      generateCaption: jest.fn().mockRejectedValue(new Error('AI API error')),
    });

    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed' });
    const response = await POST(request);
    expect(response.status).toBe(500);
  });

  it('レスポンスにresearch（リサーチ概要）が含まれる', async () => {
    (executeTripleResearch as jest.Mock).mockResolvedValue({
      selfAnalysis: { topPosts: [{ caption: 'test' }] },
      competitor: { buzzPosts: [{ caption: 'buzz' }, { caption: 'buzz2' }] },
      webTrends: { results: [{ title: 'trend' }] },
    });

    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed' });
    const response = await POST(request);
    const json = await response.json();

    expect(json.data.research.selfAnalysisCount).toBe(1);
    expect(json.data.research.competitorBuzzCount).toBe(2);
    expect(json.data.research.webTrendCount).toBe(1);
  });

  it('ペルソナが見つからない場合もデフォルトプロンプトで生成できる', async () => {
    const request = createRequest({ accountId: 'no-persona-account', theme: 'テスト', postType: 'feed' });
    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(buildSystemPrompt).toHaveBeenCalledWith(null, 1);
  });

  it('enableCompetitor=falseがリサーチオプションに渡される', async () => {
    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed', enableCompetitor: false });
    await POST(request);

    expect(executeTripleResearch).toHaveBeenCalledWith(
      expect.objectContaining({ enableCompetitor: false })
    );
  });

  it('enableWebTrend=falseがリサーチオプションに渡される', async () => {
    const request = createRequest({ accountId: 'acc-001', theme: 'テスト', postType: 'feed', enableWebTrend: false });
    await POST(request);

    expect(executeTripleResearch).toHaveBeenCalledWith(
      expect.objectContaining({ enableWebTrend: false })
    );
  });
});
