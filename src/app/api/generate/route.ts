/**
 * AI投稿生成メインAPI
 * POST /api/generate - キャプションを自動生成
 *
 * フロー:
 * 1. ペルソナ取得
 * 2. トリプルリサーチ（自己分析・競合・Webトレンド）
 * 3. プロンプト構築
 * 4. AI生成（マルチプロバイダー対応）
 * 5. DB保存 + フロントに返却
 */
import { NextResponse } from 'next/server';
import { getConfig, getSupabase, resolveAccountMetaToken } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { getAIProvider } from '@/lib/ai-client';
import { getDefaultModelId } from '@/lib/ai-providers/ai-models';
import { buildSystemPrompt, buildUserPrompt, parseGeneratedPatterns, type PersonaData } from '@/lib/ai-prompt-builder';
import { calculateEstimatedCostJpy } from '@/lib/cost-utils';
import { executeTripleResearch } from '@/lib/research-service';
import { consumeRateLimit, configuredLimit } from '@/lib/security-utils';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    const quota = consumeRateLimit(`generate:${auth.tenantId}:${auth.userId}`, configuredLimit('AI_GENERATE_LIMIT', 300), configuredLimit('AI_GENERATE_WINDOW_MS', 60 * 60 * 1000));
    if (!quota.allowed) return NextResponse.json({ success: false, error: 'AI生成の利用上限に達しました。時間をおいて再試行してください。' }, { status: 429, headers: { 'Retry-After': String(quota.retryAfter) } });

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    const body = await request.json();
    const { accountId, theme, postType, tone, targetAudience, enableCompetitor, enableWebTrend, tokenGroupId, patternCount } = body;

    const parsedPatternCount = typeof patternCount === 'number' && patternCount >= 1 && patternCount <= 5 ? patternCount : 1;

    // バリデーション
    if (!accountId) return NextResponse.json({ success: false, error: 'accountIdは必須です' }, { status: 400 });
    if (!theme) return NextResponse.json({ success: false, error: 'themeは必須です' }, { status: 400 });
    if (!postType) return NextResponse.json({ success: false, error: 'postTypeは必須です' }, { status: 400 });

    const config = getConfig();

    // AIプロバイダー・モデルを確定（DB記録と実際の使用を一致させる）
    const providerId = config.AI_PROVIDER || 'anthropic';
    const modelId = config.AI_MODEL || getDefaultModelId(providerId);

    // AIプロバイダー取得
    let aiProvider;
    try {
      aiProvider = getAIProvider(config);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AIプロバイダーの初期化に失敗しました';
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }

    // 1. ペルソナ取得
    let persona: PersonaData | null = null;
    const { data: personas } = await supabase
      .from('personas')
      .select('*')
      .contains('account_ids', [accountId])
      .limit(1);

    if (personas && personas.length > 0) {
      const p = personas[0];
      persona = {
        firstPerson: p.first_person,
        writingStyle: p.writing_style,
        endings: p.endings,
        ngExpressions: p.ng_expressions,
        values: p.values,
        targetAudience: p.target_audience,
        themes: p.themes,
        ctaStyle: p.cta_style,
      };
    }

    // 2. トリプルリサーチ（並列実行）
    const metaToken = await resolveAccountMetaToken(supabase, accountId, auth.tenantId);
    const researchData = await executeTripleResearch({
      accountId,
      theme,
      enableCompetitor: enableCompetitor !== false,
      enableWebTrend: enableWebTrend !== false,
      supabase,
      metaToken: metaToken || undefined,
      tavilyApiKey: config.TAVILY_API_KEY || undefined,
    });

    // 3. プロンプト構築
    const systemPrompt = buildSystemPrompt(persona, parsedPatternCount);
    const userPrompt = buildUserPrompt(theme, postType, tone || '', targetAudience || '', researchData, parsedPatternCount);

    // 4. AI生成
    const rawOutput = await aiProvider.generateCaption(userPrompt, systemPrompt);

    // 5. パース
    const patterns = parseGeneratedPatterns(rawOutput, parsedPatternCount);

    // 5.5. 推定コスト計算
    const inputChars = userPrompt.length + systemPrompt.length;
    const outputChars = rawOutput.length;
    const estimatedCostJpy = calculateEstimatedCostJpy(modelId, inputChars, outputChars);

    // 6. DB保存
    const { data: generation, error: saveError } = await supabase
      .from('ai_generations')
      .insert({
        account_id: accountId,
        theme,
        post_type: postType,
        tone: tone || null,
        ai_provider: providerId,
        ai_model: modelId,
        research_data: researchData,
        generated_patterns: { patterns, meta: { estimatedCostJpy, inputChars, outputChars } },
        tenant_id: auth.tenantId,
      })
      .select()
      .single();

    if (saveError) {
      console.error('[generate] DB保存エラー:', saveError.message);
      return NextResponse.json({ success: false, error: '生成結果の保存に失敗しました' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: generation?.id,
        patterns,
        research: {
          selfAnalysisCount: researchData.selfAnalysis?.topPosts?.length || 0,
          competitorBuzzCount: researchData.competitor?.buzzPosts?.length || 0,
          webTrendCount: researchData.webTrends?.results?.length || 0,
        },
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[generate] エラー:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
