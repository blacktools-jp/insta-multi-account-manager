import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { getAuthContext } from '@/lib/auth';
import fs from 'fs/promises';
import path from 'path';

/**
 * テナントの approval_required 設定を取得するヘルパー
 * tenant_config テーブルの 'approval_required' キーを参照する
 */
async function getApprovalRequired(tenantId: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase || !tenantId) return false;
  const { data } = await supabase
    .from('tenant_config')
    .select('value')
    .eq('tenant_id', tenantId)
    .eq('key', 'approval_required')
    .single();
  // JSONB の値は true / false が直接格納される
  return data?.value === true || data?.value === 'true';
}

/**
 * P2-4: 共通認証ヘルパーに一本化。返り値に tenant_id / role が含まれる。
 * 旧実装との互換性のため同名のシンボルで re-export 的に利用する。
 */
const authenticateRequest = authenticateApiRequest;

export async function POST(request: Request) {
  try {
    const { accountId, caption, placement = 'feed', mediaType = 'text', videoParams = null, firstComment = null } = await request.json();
    if (!accountId) return NextResponse.json({ success: false, error: 'accountId required' }, { status: 400 });

    if (typeof accountId !== 'string' || !/^\d{10,25}$/.test(accountId)) {
      return NextResponse.json({ success: false, error: 'Invalid accountId format.' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    const auth = await authenticateRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const verifiedAccountId = auth.verifiedAccountId!;

    // ---------------------------------------------------------------
    // 承認フローの判定
    // X-API-KEY 経由（外部ワーカー）は承認フロー適用外
    // テナントの approval_required が ON かつ呼び出しロールが member の場合、
    // status='draft' + approval_status='pending' で保存する
    // ---------------------------------------------------------------
    let insertStatus = 'queued';
    let insertApprovalStatus = 'approved';
    let insertSubmittedBy: string | null = null;

    if (auth.role !== 'api_key') {
      // セッション認証の場合: ロールを getAuthContext で再取得
      const sessionAuth = await getAuthContext(request);
      const callerRole = sessionAuth?.tenantRole ?? null;

      if (callerRole === 'member' && auth.tenantId) {
        const approvalRequired = await getApprovalRequired(auth.tenantId);
        if (approvalRequired) {
          // member による投稿 + 承認フロー ON → 承認待ちとして保存
          insertStatus = 'draft';
          insertApprovalStatus = 'pending';
          insertSubmittedBy = sessionAuth?.userId ?? null;
        }
      }
    }

    const { data: existingData } = await supabase.from('media_library')
      .select('sort_order')
      .eq('account_id', verifiedAccountId)
      .eq('placement', placement)
      .order('sort_order', { ascending: false })
      .limit(1);

    const nextOrder = (existingData && existingData.length > 0) ? existingData[0].sort_order + 1 : 0;

    const mediaRecord = {
      account_id: verifiedAccountId,
      tenant_id: auth.tenantId,
      placement,
      caption,
      sort_order: nextOrder,
      status: insertStatus,
      approval_status: insertApprovalStatus,
      submitted_by: insertSubmittedBy,
      file_name: mediaType === 'VIDEO' ? 'video_draft.json' : 'text_draft.txt',
      file_url: '',
      content_type: mediaType === 'VIDEO' ? 'application/json' : 'text/plain',
      video_parameters: videoParams,
      // ファーストコメント（任意）: null の場合はファーストコメント投稿なし
      first_comment: firstComment || null,
    };
    let { data, error } = await supabase.from('media_library').insert(mediaRecord).select().single();
    const approvalColumnsMissing = !!error && (
      error.code === '42703' || error.code === 'PGRST204' ||
      /approval_status|submitted_by/i.test(error.message || '') && /column|schema cache|does not exist/i.test(error.message || '')
    );
    if (approvalColumnsMissing) {
      // 032 未適用時は承認列を使わず、従来どおり即時キュー登録する。
      const { approval_status: _approvalStatus, submitted_by: _submittedBy, ...legacyRecord } = mediaRecord;
      void _approvalStatus;
      void _submittedBy;
      ({ data, error } = await supabase.from('media_library').insert({ ...legacyRecord, status: 'queued' }).select().single());
    }

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : (typeof err === 'object' && err !== null && 'message' in err ? String((err as Record<string, unknown>).message) : 'Unknown error');
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const placement = searchParams.get('placement') || 'feed';
    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    // accountId未指定時はテナント内の最近の投稿履歴を返す
    if (!accountId) {
      const { data, error } = await supabase.from('media_library')
        .select('id, account_id, caption, content_type, status, created_at, published_at')
        .eq('tenant_id', auth.tenantId)
        .in('status', ['published', 'failed'])
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      return NextResponse.json({ success: true, data });
    }

    // placement カラムで直接絞り込み（仮想IDハック不要）
    // カルーセルのリードアイテム(carousel_order=0)と単体アイテム(carousel_group_id=NULL)のみ取得
    // tenant_id フィルタを追加してテナント越え参照を防止
    const { data, error } = await supabase.from('media_library').select('*')
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .eq('placement', placement)
      .in('status', ['queued', 'processing', 'completed', 'failed', 'draft'])
      .or('carousel_group_id.is.null,carousel_order.eq.0')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { id, accountId } = await request.json();
    if (!id || !accountId) {
      return NextResponse.json(
        { success: false, error: 'id and accountId required' },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    const auth = await authenticateRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const verifiedAccountId = auth.verifiedAccountId!;
    // authenticateApiRequest の戻り値から tenantId を取得（API キー / セッション両方で利用可能）
    const tenantId = auth.tenantId;

    // 削除前にカルーセルグループ情報を取得（tenant_id フィルタ付き）
    const itemQuery = supabase
      .from('media_library')
      .select('file_url, carousel_group_id, carousel_order')
      .eq('id', id)
      .eq('account_id', verifiedAccountId);
    if (tenantId) itemQuery.eq('tenant_id', tenantId);
    const { data: itemToDelete } = await itemQuery.single();

    const file_url = itemToDelete?.file_url;

    // 削除クエリ（tenant_id フィルタ付き）
    const deleteQuery = supabase
      .from('media_library')
      .delete()
      .eq('id', id)
      .eq('account_id', verifiedAccountId);
    if (tenantId) deleteQuery.eq('tenant_id', tenantId);
    const { error } = await deleteQuery;
    if (error) throw error;

    if (file_url) {
      const fileName = file_url.split('/').pop();
      if (fileName) {
        // ローカルファイルの削除 (実ファイル、rawファイル、ログファイル)
        const uploadDir = path.join(process.cwd(), 'public', 'uploads');
        
        const finalFilePath = path.join(uploadDir, fileName);
        await fs.unlink(finalFilePath).catch(() => {});
        
        if (fileName.startsWith('raw_')) {
          const processedName = fileName.replace('raw_', '').replace(/\.[^.]+$/, '.mp4');
          const processedPath = path.join(uploadDir, processedName);
          await fs.unlink(processedPath).catch(() => {});
        } else {
          // rawの削除はエラーハンドリングですでに消えていることが多いので今回は無視しても問題ない
        }

        const logFilePath = path.join(uploadDir, 'logs', `${id}.log`);
        await fs.unlink(logFilePath).catch(() => {});
      }
    }

    // カルーセルアイテム削除時の自動解除・リード繰り上げ
    if (itemToDelete?.carousel_group_id) {
      const { data: siblings } = await supabase
        .from('media_library')
        .select('id, carousel_order, sort_order')
        .eq('carousel_group_id', itemToDelete.carousel_group_id)
        .eq('account_id', verifiedAccountId)
        .order('carousel_order', { ascending: true });

      if (siblings && siblings.length < 2) {
        // 残り1枚以下 → カルーセル解除
        for (const sibling of siblings) {
          await supabase.from('media_library').update({
            carousel_group_id: null,
            carousel_order: null,
          }).eq('id', sibling.id);
        }
      } else if (siblings && siblings.length >= 2) {
        // carousel_order を振り直し
        for (let i = 0; i < siblings.length; i++) {
          const updateFields: Record<string, unknown> = { carousel_order: i };
          // 新しいリード(i=0)に sort_order を設定する必要がある場合
          if (i === 0 && itemToDelete.carousel_order === 0) {
            // 元リードが削除された場合、新リードに sort_order を維持
            if (siblings[i].sort_order === null) {
              // 最大 sort_order + 1 を設定
              const { data: maxData } = await supabase
                .from('media_library')
                .select('sort_order')
                .eq('account_id', verifiedAccountId)
                .eq('status', 'queued')
                .order('sort_order', { ascending: false })
                .limit(1);
              updateFields.sort_order = (maxData?.[0]?.sort_order ?? 0) + 1;
            }
          }
          await supabase.from('media_library').update(updateFields).eq('id', siblings[i].id);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { items, accountId } = await request.json();
    if (!items || !Array.isArray(items) || !accountId) {
      return NextResponse.json(
        { success: false, error: 'Invalid items or accountId missing' },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    const auth = await authenticateRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const verifiedAccountId = auth.verifiedAccountId!;

    type PatchItem = {
      id: string;
      sort_order?: number;
      caption?: string;
      first_comment?: string | null;
      video_parameters?: Record<string, unknown>;
      status?: string;
    };
    const patchItems = items as PatchItem[];

    // ペイロードサイズの上限バリデーション（10KB）: 並列更新を始める前に全件チェックする
    // （途中失敗による部分的なDB更新を避けるため。レスポンス内容は従来と同一）
    for (const item of patchItems) {
      if (item.video_parameters !== undefined) {
        const paramSize = JSON.stringify(item.video_parameters).length;
        if (paramSize > 10240) {
          return NextResponse.json(
            { success: false, error: `video_parameters exceeds 10KB limit (${paramSize} bytes)` },
            { status: 400 }
          );
        }
      }
    }

    // 個別update（upsertだとカラム欠落時にnull上書きされるため）
    // パフォーマンス改善: 各itemの独立updateをPromise.allで並列化する
    await Promise.all(patchItems.map(async (item) => {
      const fields: Record<string, unknown> = {};
      if (item.sort_order !== undefined) fields.sort_order = item.sort_order;
      if (item.caption !== undefined) fields.caption = item.caption;
      // ファーストコメント: 空文字はnullとして保存（未設定扱い）
      if ('first_comment' in item) fields.first_comment = item.first_comment || null;
      if (item.video_parameters !== undefined) fields.video_parameters = item.video_parameters;
      // ワーカーからの status 遷移 (processing/failed) を受け付ける
      if (item.status !== undefined) fields.status = item.status;
      if (Object.keys(fields).length === 0) return;
      const { error } = await supabase
        .from('media_library')
        .update(fields)
        .eq('id', item.id)
        .eq('account_id', verifiedAccountId);
      if (error) throw error;
    }));

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
