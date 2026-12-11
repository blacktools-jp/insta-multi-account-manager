/**
 * プロンプトテンプレートエンジン
 * フック・ボディ・CTA型のエンゲージメント誘発型キャプションを生成するプロンプトを構築
 */
import type { GeneratedPattern } from './ai-providers/types';

/** ペルソナデータ */
export interface PersonaData {
  firstPerson?: string;
  writingStyle?: string;
  endings?: string[];
  ngExpressions?: string[];
  values?: string;
  targetAudience?: string;
  themes?: string[];
  ctaStyle?: string;
}

/** リサーチデータ */
export interface ResearchData {
  selfAnalysis?: {
    topPosts: Array<{
      caption: string;
      mediaType: string;
      engagementRate: number;
      saves: number;
      reach: number;
    }>;
  };
  competitor?: {
    buzzPosts: Array<{
      caption: string;
      likeCount: number;
      commentsCount: number;
      username: string;
    }>;
  };
  webTrends?: {
    results: Array<{
      title: string;
      content: string;
      url: string;
    }>;
  };
}

/** システムプロンプトを構築する */
export function buildSystemPrompt(persona: PersonaData | null, patternCount: number = 1): string {
  const p = persona || {};

  let prompt = 'あなたはInstagramのバズ投稿を生成するプロのコピーライターです。\n\n';

  prompt += '【ペルソナ】\n';
  prompt += `- 一人称: ${p.firstPerson || '私'}\n`;
  prompt += `- 文体: ${p.writingStyle || '親しみやすい口語体'}\n`;
  if (p.endings && p.endings.length > 0) {
    prompt += `- よく使う語尾: ${p.endings.join('、')}\n`;
  }
  if (p.ngExpressions && p.ngExpressions.length > 0) {
    prompt += `- NG表現（絶対に使用禁止）: ${p.ngExpressions.join('、')}\n`;
  }
  if (p.values) {
    prompt += `- 価値観: ${p.values}\n`;
  }
  if (p.ctaStyle) {
    prompt += `- CTAスタイル: ${p.ctaStyle}\n`;
  }

  prompt += '\n【生成ルール】\n';
  prompt += '必ず以下の3構成で書くこと:\n';
  prompt += '1. フック（冒頭2行）: スクロールを止める衝撃的な一文。疑問・否定・数字を使う\n';
  prompt += '2. ボディ: 箇条書きまたはステップ形式で価値を提供。「保存して後で見返したい」と思わせる\n';
  prompt += '3. CTA: 具体的な行動指示（コメント質問 / DM誘導 / 保存促進）\n';

  prompt += '\n【出力形式】\n';
  prompt += `必ず以下のJSON形式のみで出力してください（余計なテキストは不要）。必ず ${patternCount} パターンを出力してください:\n`;
  prompt += '{\n';
  prompt += '  "patterns": [\n';
  prompt += '    {\n';
  prompt += '      "label": "（教育・ノウハウ型、共感・ストーリー型などから適切なものを設定）",\n';
  prompt += '      "caption": "（フック・ボディ・CTA構成のキャプション全文）",\n';
  prompt += '      "hashtags": ["#ハッシュタグ1", "#ハッシュタグ2", ...],\n';
  prompt += '      "hook_type": "（数字訴求、体験談など）",\n';
  prompt += '      "expected_strength": "（保存数、いいね・コメントなど）"\n';
  prompt += '    }\n';

  prompt += '  ]\n';
  prompt += '}\n';

  return prompt;
}

/** ユーザープロンプト（テーマ・リサーチデータ含む）を構築する */
export function buildUserPrompt(
  theme: string,
  postType: string,
  tone: string,
  targetAudience: string,
  research: ResearchData,
  patternCount: number = 1
): string {
  let prompt = `【テーマ】${theme}\n`;
  prompt += `【投稿タイプ】${postType}\n`;
  prompt += `【トーン】${tone || '親しみやすい'}\n`;
  prompt += `【ターゲット】${targetAudience || '20-30代'}\n\n`;

  // 自己分析リサーチ
  if (research.selfAnalysis && research.selfAnalysis.topPosts.length > 0) {
    prompt += '【自社データからの勝ちパターン】\n';
    prompt += '保存率・エンゲージメント率上位の投稿:\n';
    for (const post of research.selfAnalysis.topPosts) {
      prompt += `- [ER: ${post.engagementRate}%, 保存: ${post.saves}, リーチ: ${post.reach}] ${post.caption.substring(0, 200)}\n`;
    }
    prompt += '\n';
  }

  // 競合リサーチ
  if (research.competitor && research.competitor.buzzPosts.length > 0) {
    prompt += '【競合バズ投稿の傾向】\n';
    prompt += '以下の競合バズ投稿のフック手法を参考にしつつ、オリジナリティを出すこと:\n';
    for (const post of research.competitor.buzzPosts) {
      prompt += `- [@${post.username}, いいね: ${post.likeCount}, コメント: ${post.commentsCount}] ${post.caption.substring(0, 200)}\n`;
    }
    prompt += '\n';
  }

  // Webトレンド
  if (research.webTrends && research.webTrends.results.length > 0) {
    prompt += '【最新トレンド】\n';
    prompt += '以下の最新情報を取り入れた一次情報的な価値を付加すること:\n';
    for (const result of research.webTrends.results) {
      prompt += `- ${result.title}: ${result.content.substring(0, 200)}\n`;
    }
    prompt += '\n';
  }

  prompt += `上記の情報を踏まえて、${patternCount}パターンのキャプションをJSON形式で生成してください。`;

  return prompt;
}

/** AI出力テキストから生成パターンをパースする */
export function parseGeneratedPatterns(text: string, patternCount: number = 1): GeneratedPattern[] {
  // markdownコードブロック内のJSON抽出
  let jsonStr = text;
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1];
  }

  // JSON部分の抽出（テキスト前後の余分な文字を除去）
  const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('AIの応答からJSONを抽出できませんでした');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    throw new Error('AIの応答のJSONパースに失敗しました');
  }

  if (!parsed.patterns || !Array.isArray(parsed.patterns)) {
    throw new Error('AIの応答にpatternsフィールドがありません');
  }

  if (parsed.patterns.length < patternCount) {
    throw new Error(`生成パターンが${patternCount}つ未満です（${parsed.patterns.length}件）`);
  }

  // バリデーション
  for (const pattern of parsed.patterns) {
    if (!pattern.label || !pattern.caption) {
      throw new Error('パターンにlabelまたはcaptionがありません');
    }
    if (!pattern.hashtags) pattern.hashtags = [];
    if (!pattern.hook_type) pattern.hook_type = '';
    if (!pattern.expected_strength) pattern.expected_strength = '';
  }

  return parsed.patterns;
}
