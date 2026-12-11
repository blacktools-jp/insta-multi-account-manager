import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';

/**
 * カルーセルグループ管理API
 * GET: カルーセルグループの子アイテムを取得
 * POST: 複数メディアをカルーセルグループにまとめる
 * DELETE: カルーセルグループを解除して個別アイテムに戻す
 * PATCH: カルーセル内の順序変更・アイテム追加削除
 */

/** GET: カルーセルグループの全アイテム取得 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const groupIds = searchParams.get('groupIds');

    if (!accountId || !groupIds) {
      return NextResponse.json({ success: false, error: 'accountId と groupIds は必須です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase);
    if (!auth.success) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const verifiedAccountId = auth.verifiedAccountId!;

    const ids = groupIds.split(',').filter(Boolean);
    const { data, error } = await supabase
      .from('media_library')
      .select('*')
      .eq('account_id', verifiedAccountId)
      .in('carousel_group_id', ids)
      .eq('status', 'queued')
      .order('carousel_group_id', { ascending: true })
      .order('carousel_order', { ascending: true });

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** POST: カルーセルグループ作成 */
export async function POST(request: Request) {
  try {
    const { accountId, mediaIds } = await request.json();

    if (!accountId || !Array.isArray(mediaIds)) {
      return NextResponse.json({ success: false, error: 'accountId と mediaIds(配列) は必須です' }, { status: 400 });
    }
    if (mediaIds.length < 2 || mediaIds.length > 10) {
      return NextResponse.json({ success: false, error: 'カルーセルには2〜10枚のメディアが必要です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const verifiedAccountId = auth.verifiedAccountId!;

    // 指定メディアが全て存在し、同一アカウント・placementで、queuedステータスか確認
    const { data: items, error: fetchErr } = await supabase
      .from('media_library')
      .select('id, account_id, placement, status, carousel_group_id, file_url')
      .in('id', mediaIds)
      .eq('account_id', verifiedAccountId);

    if (fetchErr) throw fetchErr;
    if (!items || items.length !== mediaIds.length) {
      return NextResponse.json({ success: false, error: '指定されたメディアの一部が見つかりません' }, { status: 404 });
    }

    // 全アイテムが queued ステータスであること
    const nonQueued = items.filter(i => i.status !== 'queued');
    if (nonQueued.length > 0) {
      return NextResponse.json({ success: false, error: 'カルーセルに含めるメディアは全て「待機中」である必要があります' }, { status: 400 });
    }

    // 既にカルーセルに属しているアイテムがないこと
    const alreadyGrouped = items.filter(i => i.carousel_group_id);
    if (alreadyGrouped.length > 0) {
      return NextResponse.json({ success: false, error: '既にカルーセルに属しているメディアがあります。先にカルーセルを解除してください' }, { status: 400 });
    }

    // 全アイテムが有効な file_url を持つこと
    const noUrl = items.filter(i => !i.file_url);
    if (noUrl.length > 0) {
      return NextResponse.json({ success: false, error: 'メディアURLが空のアイテムがあります' }, { status: 400 });
    }

    // 全アイテムが同一 placement であること
    const placements = new Set(items.map(i => i.placement));
    if (placements.size > 1) {
      return NextResponse.json({ success: false, error: '異なるplacementのメディアを同一カルーセルにはできません' }, { status: 400 });
    }

    const carouselGroupId = crypto.randomUUID();

    // リードアイテム(mediaIds[0])の sort_order を保持し、他は NULL に設定
    for (let i = 0; i < mediaIds.length; i++) {
      const updateFields: Record<string, unknown> = {
        carousel_group_id: carouselGroupId,
        carousel_order: i,
      };
      // 非リードアイテムは sort_order を NULL に（キュー一覧に個別表示されない）
      if (i > 0) {
        updateFields.sort_order = null;
      }

      const { error: updateErr } = await supabase
        .from('media_library')
        .update(updateFields)
        .eq('id', mediaIds[i])
        .eq('account_id', verifiedAccountId);

      if (updateErr) throw updateErr;
    }

    return NextResponse.json({
      success: true,
      data: { carouselGroupId, itemCount: mediaIds.length },
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** DELETE: カルーセルグループ解除 */
export async function DELETE(request: Request) {
  try {
    const { accountId, carouselGroupId } = await request.json();

    if (!accountId || !carouselGroupId) {
      return NextResponse.json({ success: false, error: 'accountId と carouselGroupId は必須です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const verifiedAccountId = auth.verifiedAccountId!;

    // グループ内のアイテムを取得
    const { data: items, error: fetchErr } = await supabase
      .from('media_library')
      .select('id, sort_order')
      .eq('carousel_group_id', carouselGroupId)
      .eq('account_id', verifiedAccountId)
      .order('carousel_order', { ascending: true });

    if (fetchErr) throw fetchErr;
    if (!items || items.length === 0) {
      return NextResponse.json({ success: false, error: 'カルーセルグループが見つかりません' }, { status: 404 });
    }

    // リードの sort_order をベースに、各アイテムに連番の sort_order を付与
    const leadSortOrder = items[0].sort_order ?? 0;

    // 既存の最大 sort_order を取得して衝突を避ける
    const { data: maxOrderData } = await supabase
      .from('media_library')
      .select('sort_order')
      .eq('account_id', verifiedAccountId)
      .eq('status', 'queued')
      .order('sort_order', { ascending: false })
      .limit(1);

    const maxOrder = (maxOrderData && maxOrderData.length > 0) ? (maxOrderData[0].sort_order ?? 0) : 0;

    for (let i = 0; i < items.length; i++) {
      const newSortOrder = i === 0 ? leadSortOrder : maxOrder + i;
      const { error: updateErr } = await supabase
        .from('media_library')
        .update({
          carousel_group_id: null,
          carousel_order: null,
          sort_order: newSortOrder,
        })
        .eq('id', items[i].id)
        .eq('account_id', verifiedAccountId);

      if (updateErr) throw updateErr;
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** PATCH: カルーセル内の並べ替え（新しい順序の mediaIds を受取） */
export async function PATCH(request: Request) {
  try {
    const { accountId, carouselGroupId, mediaIds } = await request.json();

    if (!accountId || !carouselGroupId || !Array.isArray(mediaIds)) {
      return NextResponse.json({ success: false, error: 'accountId, carouselGroupId, mediaIds は必須です' }, { status: 400 });
    }
    if (mediaIds.length < 2 || mediaIds.length > 10) {
      return NextResponse.json({ success: false, error: 'カルーセルには2〜10枚のメディアが必要です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const verifiedAccountId = auth.verifiedAccountId!;

    // 既存グループから現在のリードとなるsort_orderを取得
    const { data: existingGroup } = await supabase
      .from('media_library')
      .select('sort_order')
      .eq('carousel_group_id', carouselGroupId)
      .eq('account_id', verifiedAccountId)
      .not('sort_order', 'is', null)
      .limit(1);

    let leadSortOrder = existingGroup?.[0]?.sort_order;
    if (leadSortOrder === undefined || leadSortOrder === null) {
      const { data: maxData } = await supabase
        .from('media_library')
        .select('sort_order')
        .eq('account_id', verifiedAccountId)
        .eq('status', 'queued')
        .order('sort_order', { ascending: false })
        .limit(1);
      leadSortOrder = (maxData?.[0]?.sort_order ?? 0) + 1;
    }

    // carousel_order を更新（設定する新しいリードにsort_orderを割り当て、他はNULLにする）
    for (let i = 0; i < mediaIds.length; i++) {
      const updateFields: Record<string, unknown> = {
        carousel_order: i,
        carousel_group_id: carouselGroupId,
      };
      if (i === 0) {
        updateFields.sort_order = leadSortOrder;
      } else {
        updateFields.sort_order = null;
      }

      const { error: updateErr } = await supabase
        .from('media_library')
        .update(updateFields)
        .eq('id', mediaIds[i])
        .eq('account_id', verifiedAccountId);

      if (updateErr) throw updateErr;
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
