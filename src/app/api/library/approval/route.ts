/**
 * 投稿承認ワークフロー API
 * ---------------------------------------------------------------
 * GET  /api/library/approval  — 承認待ち投稿一覧（admin/owner のみ）
 * POST /api/library/approval  — 承認または却下の操作（admin/owner のみ）
 *
 * リクエストボディ (POST):
 *   { id: string, action: 'approve' | 'reject', reason?: string }
 *
 * 権限:
 *   - member が叩いた場合は 403 を返す
 *   - 未認証は 401 を返す
 *   - admin/owner のみ承認・却下が可能
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

function approvalSchemaMissing(error: { code?: string } | null | undefined): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204' || error?.code === 'PGRST205';
}

/** テナント設定から approval_required を取得するヘルパー */
async function isApprovalRequired(tenantId: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { data } = await supabase
    .from('tenant_config')
    .select('value')
    .eq('tenant_id', tenantId)
    .eq('key', 'approval_required')
    .single();

  if (!data) return false;
  // JSONB の値は true / false が直接格納される
  return data.value === true || data.value === 'true';
}

/** GET: 承認待ち投稿一覧 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    // member / viewer は承認一覧にアクセス不可
    if (auth.tenantRole !== 'owner' && auth.tenantRole !== 'admin') {
      return NextResponse.json(
        { success: false, error: '承認一覧の閲覧は admin / owner のみ可能です' },
        { status: 403 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    // 承認待ち投稿を取得（テナントフィルタ付き）
    const { data, error } = await supabase
      .from('media_library')
      .select('id, account_id, caption, content_type, status, approval_status, submitted_by, created_at, file_url, file_name')
      .eq('tenant_id', auth.tenantId)
      .eq('approval_status', 'pending')
      .order('created_at', { ascending: true });

    if (approvalSchemaMissing(error)) return NextResponse.json({ success: true, data: [] });
    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** POST: 承認または却下 */
export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { management: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    // member / viewer は承認操作不可
    if (auth.tenantRole !== 'owner' && auth.tenantRole !== 'admin') {
      return NextResponse.json(
        { success: false, error: '承認・却下操作は admin / owner のみ可能です' },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { id, action, reason } = body as {
      id: string;
      action: 'approve' | 'reject';
      reason?: string;
    };

    if (!id) {
      return NextResponse.json({ success: false, error: 'id が必要です' }, { status: 400 });
    }
    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json(
        { success: false, error: 'action は "approve" または "reject" である必要があります' },
        { status: 400 },
      );
    }
    if (action === 'reject' && (!reason || reason.trim() === '')) {
      return NextResponse.json({ success: false, error: '却下理由を入力してください' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    // 対象レコードの存在確認（テナントフィルタ付き）
    const { data: target, error: fetchErr } = await supabase
      .from('media_library')
      .select('id, approval_status, status')
      .eq('id', id)
      .eq('tenant_id', auth.tenantId)
      .single();

    if (approvalSchemaMissing(fetchErr)) {
      return NextResponse.json({ success: false, error: '承認ワークフローは未適用です' }, { status: 503 });
    }
    if (fetchErr || !target) {
      return NextResponse.json(
        { success: false, error: '対象の投稿が見つかりません' },
        { status: 404 },
      );
    }

    if (target.approval_status !== 'pending') {
      return NextResponse.json(
        { success: false, error: 'すでに承認処理済みの投稿です' },
        { status: 409 },
      );
    }

    const now = new Date().toISOString();

    if (action === 'approve') {
      // 承認: status='queued' に遷移し通常の自動投稿フローへ
      const { error: updateErr } = await supabase
        .from('media_library')
        .update({
          approval_status: 'approved',
          status: 'queued',
          approved_by: auth.userId,
          approved_at: now,
          rejection_reason: null,
        })
        .eq('id', id)
        .eq('tenant_id', auth.tenantId);

      if (approvalSchemaMissing(updateErr)) return NextResponse.json({ success: false, error: '承認ワークフローは未適用です' }, { status: 503 });
      if (updateErr) throw updateErr;

      return NextResponse.json({ success: true, message: '投稿を承認しました' });
    } else {
      // 却下: status='draft' のまま approval_status='rejected' に変更
      const { error: updateErr } = await supabase
        .from('media_library')
        .update({
          approval_status: 'rejected',
          status: 'draft',
          approved_by: auth.userId,
          approved_at: now,
          rejection_reason: reason!.trim(),
        })
        .eq('id', id)
        .eq('tenant_id', auth.tenantId);

      if (approvalSchemaMissing(updateErr)) return NextResponse.json({ success: false, error: '承認ワークフローは未適用です' }, { status: 503 });
      if (updateErr) throw updateErr;

      return NextResponse.json({ success: true, message: '投稿を却下しました' });
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
