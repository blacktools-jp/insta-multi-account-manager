import { pearson, linearRegression, weekStartJst, groupByWeek, extractHashtags } from '../stats-utils';

describe('pearson', () => {
  it('完全な正の相関で 1 を返す', () => {
    const xs = [1, 2, 3, 4, 5];
    const ys = [2, 4, 6, 8, 10];
    expect(pearson(xs, ys)).toBeCloseTo(1, 6);
  });

  it('完全な負の相関で -1 を返す', () => {
    const xs = [1, 2, 3, 4, 5];
    const ys = [10, 8, 6, 4, 2];
    expect(pearson(xs, ys)).toBeCloseTo(-1, 6);
  });

  it('データ点が1点以下なら 0 を返す', () => {
    expect(pearson([1], [2])).toBe(0);
    expect(pearson([], [])).toBe(0);
  });

  it('分散ゼロ (定数配列) なら 0 を返す', () => {
    expect(pearson([1, 1, 1, 1], [2, 3, 4, 5])).toBe(0);
  });

  it('無相関データで 0 近辺を返す', () => {
    const xs = [1, 2, 3, 4];
    const ys = [3, 1, 4, 2];
    expect(Math.abs(pearson(xs, ys))).toBeLessThan(0.5);
  });
});

describe('linearRegression', () => {
  it('y = 2x で slope=2, intercept=0, r2=1', () => {
    const r = linearRegression([1, 2, 3, 4], [2, 4, 6, 8]);
    expect(r.slope).toBeCloseTo(2, 6);
    expect(r.intercept).toBeCloseTo(0, 6);
    expect(r.r2).toBeCloseTo(1, 6);
  });

  it('y = 3x + 5 で slope=3, intercept=5', () => {
    const r = linearRegression([0, 1, 2, 3], [5, 8, 11, 14]);
    expect(r.slope).toBeCloseTo(3, 6);
    expect(r.intercept).toBeCloseTo(5, 6);
  });

  it('データ不足時は 0 を返す', () => {
    const r = linearRegression([1], [2]);
    expect(r).toEqual({ slope: 0, intercept: 0, r2: 0 });
  });

  it('x が全て同値のときは slope=0, intercept=平均', () => {
    const r = linearRegression([1, 1, 1], [2, 4, 6]);
    expect(r.slope).toBe(0);
    expect(r.intercept).toBeCloseTo(4, 6);
  });
});

describe('weekStartJst', () => {
  it('JST 基準で月曜日を返す（日曜入力）', () => {
    // 2026-04-19 (日曜) JST → 月曜は 2026-04-13
    expect(weekStartJst('2026-04-19T10:00:00+09:00')).toBe('2026-04-13');
  });

  it('JST 基準で月曜入力はその日を返す', () => {
    expect(weekStartJst('2026-04-13T10:00:00+09:00')).toBe('2026-04-13');
  });

  it('無効な日付で空文字', () => {
    expect(weekStartJst('invalid')).toBe('');
  });
});

describe('groupByWeek', () => {
  it('週開始日でグループ化する', () => {
    const rows = [
      { date: '2026-04-13T10:00:00+09:00', id: 1 },
      { date: '2026-04-15T10:00:00+09:00', id: 2 },
      { date: '2026-04-20T10:00:00+09:00', id: 3 }, // 次週月曜
    ];
    const m = groupByWeek(rows, 'date');
    expect(m.size).toBe(2);
    expect(m.get('2026-04-13')?.length).toBe(2);
    expect(m.get('2026-04-20')?.length).toBe(1);
  });

  it('空配列で空Mapを返す', () => {
    expect(groupByWeek([], 'x').size).toBe(0);
  });
});

describe('extractHashtags', () => {
  it('英数ハッシュタグを抽出する', () => {
    expect(extractHashtags('最高の朝 #coffee #morning')).toEqual(['coffee', 'morning']);
  });

  it('日本語ハッシュタグを抽出する', () => {
    expect(extractHashtags('今日も元気 #おはよう #コーヒー')).toEqual(['おはよう', 'コーヒー']);
  });

  it('null / undefined / 空文字で空配列', () => {
    expect(extractHashtags(null)).toEqual([]);
    expect(extractHashtags(undefined)).toEqual([]);
    expect(extractHashtags('')).toEqual([]);
  });

  it('大文字を小文字に正規化する', () => {
    expect(extractHashtags('#Coffee #MORNING')).toEqual(['coffee', 'morning']);
  });
});
