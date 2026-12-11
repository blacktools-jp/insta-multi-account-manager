import { NextResponse } from 'next/server';
import { getConfig, getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { getAIProvider } from '@/lib/ai-client';
import { getDefaultModelId } from '@/lib/ai-providers/ai-models';
import { calculateEstimatedCostJpy } from '@/lib/cost-utils';
import { consumeRateLimit, configuredLimit } from '@/lib/security-utils';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    const quota = consumeRateLimit(`generate-video:${auth.tenantId}:${auth.userId}`, configuredLimit('AI_GENERATE_LIMIT', 300), configuredLimit('AI_GENERATE_WINDOW_MS', 60 * 60 * 1000));
    if (!quota.allowed) return NextResponse.json({ success: false, error: 'AI生成の利用上限に達しました。時間をおいて再試行してください。' }, { status: 429, headers: { 'Retry-After': String(quota.retryAfter) } });

    const body = await request.json();
    const { caption, theme, accountId } = body;

    if (!caption) {
      return NextResponse.json({ success: false, error: 'キャプションがありません' }, { status: 400 });
    }

    const config = getConfig();
    const supabase = getSupabase();
    const aiProvider = getAIProvider(config);
    
    const providerId = config.AI_PROVIDER || 'anthropic';
    const modelId = config.AI_MODEL || getDefaultModelId(providerId);

    const systemPrompt = `あなたはプロのショート動画作家です。Instagramのキャプションの意図を汲み取り、外部のテキスト入力型動画生成サービス（Vrew, Fliki等）にそのまま入力して音声化・映像化させるための「動画用台本（読み上げスクリプト）」を作成してください。
出力は純粋な台本のテキストのみとし、挨拶や説明、不要な前置き・あとがき等は一切省いてください。
要点：
- ショート動画特有のテンポの良さ（冒頭フック重視）
- 1分程度に収まる文字数（約200〜300文字）
- 音声読み上げに適した口語体`;

    const userPrompt = `Theme: ${theme || 'None'}
Caption:
${caption}`;

    const rawOutput = await aiProvider.generateCaption(userPrompt, systemPrompt);
    const resultPrompt = rawOutput.trim().replace(/^```[^]*?$/, '').trim();

    // ログ記録とコスト推計 (バックグラウンドで処理)
    if (supabase) {
      const inputChars = userPrompt.length + systemPrompt.length;
      const outputChars = rawOutput.length;
      const estimatedCostJpy = calculateEstimatedCostJpy(modelId, inputChars, outputChars);
      
      const patterns = [ { label: '動画用台本', caption: resultPrompt } ];
      
      (async () => {
        const { error } = await supabase.from('ai_generations').insert({
          account_id: accountId || 'SYSTEM_VIDEO_PROMPT',
          theme: theme || '動画台本生成',
          post_type: 'video_script',
          ai_provider: providerId,
          ai_model: modelId,
          generated_patterns: { patterns, meta: { estimatedCostJpy, inputChars, outputChars } },
        });
        if (error) console.error('[video-prompt] DB保存エラー:', error.message);
      })();
    }
    
    return NextResponse.json({ success: true, prompt: resultPrompt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

