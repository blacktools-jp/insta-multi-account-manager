/** @jest-environment node */
/**
 * プロンプトテンプレートエンジン テスト
 */
import { buildSystemPrompt, buildUserPrompt, parseGeneratedPatterns, type PersonaData, type ResearchData } from '../ai-prompt-builder';

describe('buildSystemPrompt', () => {
  it('ペルソナの一人称・文体・語尾がプロンプトに含まれる', () => {
    const persona: PersonaData = {
      firstPerson: 'わたし',
      writingStyle: 'カジュアル',
      endings: ['だよ', 'だね'],
    };
    const prompt = buildSystemPrompt(persona);
    expect(prompt).toContain('わたし');
    expect(prompt).toContain('カジュアル');
    expect(prompt).toContain('だよ');
    expect(prompt).toContain('だね');
  });

  it('NG表現が「絶対に使用禁止」として含まれる', () => {
    const persona: PersonaData = {
      ngExpressions: ['ヤバい', '草'],
    };
    const prompt = buildSystemPrompt(persona);
    expect(prompt).toContain('NG表現（絶対に使用禁止）');
    expect(prompt).toContain('ヤバい');
    expect(prompt).toContain('草');
  });

  it('ペルソナが空の場合でもデフォルトプロンプトが生成される', () => {
    const prompt = buildSystemPrompt({});
    expect(prompt).toContain('コピーライター');
    expect(prompt).toContain('フック');
    expect(prompt).toContain('ボディ');
    expect(prompt).toContain('CTA');
  });

  it('ペルソナがnullの場合でもクラッシュしない', () => {
    const prompt = buildSystemPrompt(null);
    expect(prompt).toBeTruthy();
    expect(prompt).toContain('私'); // デフォルトの一人称
  });
});

describe('buildUserPrompt', () => {
  it('テーマ・投稿タイプ・ターゲット・トーンが含まれる', () => {
    const prompt = buildUserPrompt('スキンケア', 'feed', 'エモーショナル', '20代女性', {});
    expect(prompt).toContain('スキンケア');
    expect(prompt).toContain('feed');
    expect(prompt).toContain('エモーショナル');
    expect(prompt).toContain('20代女性');
  });

  it('自己分析リサーチデータがプロンプトに埋め込まれる', () => {
    const research: ResearchData = {
      selfAnalysis: {
        topPosts: [
          { caption: '朝のルーティン', mediaType: 'IMAGE', engagementRate: 5.2, saves: 120, reach: 5000 },
        ],
      },
    };
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', research);
    expect(prompt).toContain('勝ちパターン');
    expect(prompt).toContain('朝のルーティン');
    expect(prompt).toContain('5.2%');
  });

  it('競合バズ投稿データがプロンプトに含まれる', () => {
    const research: ResearchData = {
      competitor: {
        buzzPosts: [
          { caption: 'これやってる人はやめて', likeCount: 5000, commentsCount: 200, username: 'rival' },
        ],
      },
    };
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', research);
    expect(prompt).toContain('競合バズ投稿の傾向');
    expect(prompt).toContain('@rival');
    expect(prompt).toContain('これやってる人はやめて');
  });

  it('Webトレンドデータが含まれる', () => {
    const research: ResearchData = {
      webTrends: {
        results: [
          { title: '2026年夏のスキンケアトレンド', content: 'ビタミンC誘導体が注目', url: 'https://example.com' },
        ],
      },
    };
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', research);
    expect(prompt).toContain('最新トレンド');
    expect(prompt).toContain('ビタミンC誘導体');
  });

  it('リサーチデータが空の場合、該当セクションが省略される', () => {
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', {});
    expect(prompt).not.toContain('勝ちパターン');
    expect(prompt).not.toContain('競合バズ投稿');
    expect(prompt).not.toContain('最新トレンド');
  });

  it('競合データのみ空の場合、競合セクションだけ省略される', () => {
    const research: ResearchData = {
      selfAnalysis: { topPosts: [{ caption: 'テスト', mediaType: 'IMAGE', engagementRate: 3, saves: 50, reach: 1000 }] },
      competitor: { buzzPosts: [] },
    };
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', research);
    expect(prompt).toContain('勝ちパターン');
    expect(prompt).not.toContain('競合バズ投稿');
  });

  it('1パターンのJSON出力指示が含まれる', () => {
    const prompt = buildUserPrompt('スキンケア', 'feed', '', '', {});
    expect(prompt).toContain('1パターン');
    expect(prompt).toContain('JSON');
  });

  it('フック・ボディ・CTAの3構成ルールが含まれる', () => {
    const systemPrompt = buildSystemPrompt(null);
    expect(systemPrompt).toContain('フック');
    expect(systemPrompt).toContain('ボディ');
    expect(systemPrompt).toContain('CTA');
  });
});

describe('parseGeneratedPatterns', () => {
  it('正常なJSON文字列から3パターンを抽出する', () => {
    const json = JSON.stringify({
      patterns: [
        { label: '教育型', caption: 'テスト1', hashtags: ['#test'], hook_type: '数字', expected_strength: '保存' },
        { label: '共感型', caption: 'テスト2', hashtags: ['#test2'], hook_type: '体験', expected_strength: 'いいね' },
        { label: '逆張り型', caption: 'テスト3', hashtags: ['#test3'], hook_type: '否定', expected_strength: 'リーチ' },
      ],
    });
    const result = parseGeneratedPatterns(json);
    expect(result).toHaveLength(3);
    expect(result[0].label).toBe('教育型');
  });

  it('JSONがmarkdownコードブロック内にある場合も抽出できる', () => {
    const text = '以下が結果です:\n```json\n' + JSON.stringify({
      patterns: [
        { label: 'A', caption: '1', hashtags: [], hook_type: '', expected_strength: '' },
        { label: 'B', caption: '2', hashtags: [], hook_type: '', expected_strength: '' },
        { label: 'C', caption: '3', hashtags: [], hook_type: '', expected_strength: '' },
      ],
    }) + '\n```\nどうぞご確認ください。';
    const result = parseGeneratedPatterns(text);
    expect(result).toHaveLength(3);
  });

  it('不正なJSON時にエラーをスローする', () => {
    expect(() => parseGeneratedPatterns('これはJSONではありません')).toThrow();
  });

  it('patternsが1未満の場合にエラーをスローする', () => {
    const json = JSON.stringify({
      patterns: [],
    });
    expect(() => parseGeneratedPatterns(json)).toThrow('1つ未満');
  });

  it('各パターンにlabel, captionが存在する', () => {
    const json = JSON.stringify({
      patterns: [
        { label: 'A', caption: '1' },
        { label: 'B', caption: '2' },
        { label: 'C', caption: '3' },
      ],
    });
    const result = parseGeneratedPatterns(json);
    for (const p of result) {
      expect(p.label).toBeTruthy();
      expect(p.caption).toBeTruthy();
      expect(p.hashtags).toBeDefined();
    }
  });
});
