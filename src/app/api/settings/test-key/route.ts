import { NextResponse } from 'next/server';
import { getAIProvider } from '@/lib/ai-client';
import { getAuthContext, canManageMembers, isSystemAdmin } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    if (!canManageMembers(auth.tenantRole)) {
      return NextResponse.json({ success: false, error: '権限がありません' }, { status: 403 });
    }
    const admin = getSupabase();
    if (!admin || !(await isSystemAdmin(auth, admin))) return NextResponse.json({ success: false, error: '権限がありません' }, { status: 403 });

    const { provider, apiKey, vertexParams } = await request.json();

    if (!apiKey) {
      return NextResponse.json({ success: false, error: 'APIキーを入力してください' });
    }

    if (apiKey.includes('••••••••')) {
      return NextResponse.json({ success: false, error: 'マスクされたキーはテストできません。全文を再入力してください' });
    }

    // Tavilyのチェック
    if (provider === 'tavily') {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey, query: 'test', include_images: false, max_results: 1 })
      });
      if (!res.ok) {
        throw new Error(`Tavily API認証エラー: ${res.status}`);
      }
      return NextResponse.json({ success: true });
    }

    // その他の生成AI系のチェック
    const config: Record<string, string> = { AI_PROVIDER: provider };
    
    if (provider === 'anthropic') {
      config.ANTHROPIC_API_KEY = apiKey;
      config.AI_MODEL = 'claude-3-haiku-20240307';
    } else if (provider === 'openai') {
      config.OPENAI_API_KEY = apiKey;
      config.AI_MODEL = 'gpt-3.5-turbo';
    } else if (provider === 'deepseek') {
      config.DEEPSEEK_API_KEY = apiKey;
      config.AI_MODEL = 'deepseek-chat';
    } else if (provider === 'google_ai_studio') {
      config.GOOGLE_AI_STUDIO_API_KEY = apiKey;
      config.AI_MODEL = 'gemini-1.5-flash';
    } else if (provider === 'google_vertex') {
      if (!vertexParams?.projectId) throw new Error('プロジェクトIDを入力してください');
      config.GOOGLE_VERTEX_CREDENTIALS = apiKey;
      config.GOOGLE_VERTEX_PROJECT_ID = vertexParams.projectId;
      config.GOOGLE_VERTEX_LOCATION = vertexParams.location || 'us-central1';
      config.AI_MODEL = 'gemini-1.5-flash';
    } else {
      throw new Error('不明なプロバイダーです');
    }

    const aiProvider = getAIProvider(config);
    
    // ごく少量のトークンで疎通チェック
    await aiProvider.generateCaption('Respond with exactly "Hi".', 'You are a test bot.');

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 
      (typeof err === 'object' && err !== null && 'message' in err ? String((err as Record<string, unknown>).message) : '接続に失敗しました');
    return NextResponse.json({ success: false, error: msg });
  }
}
