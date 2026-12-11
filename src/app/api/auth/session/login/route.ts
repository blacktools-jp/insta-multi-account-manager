/**
 * POST /api/auth/session/login
 * ---------------------------------------------------------------
 * Email + Password で Supabase Auth にログインし、access_token と
 * refresh_token を HttpOnly Cookie に格納する。
 *
 * マルチテナント対応:
 *   - 所属 0件 → redirect: /create-tenant (Cookie にテナントID未設定)
 *   - 所属 1件 → redirect: / (Cookie にテナントID設定)
 *   - 所属 2件以上 → redirect: /select-tenant (Cookie にテナントID未設定)
 *
 * 成功レスポンス: { success: true, user, tenantId, role, memberships, redirect? }
 * 失敗レスポンス: { success: false, error: string }  (status 400/401/500)
 */
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getConfig, getSupabase, sanitizeSecret } from '@/lib/instagram';
import { buildAuthCookies } from '@/lib/auth';
import { consumeRateLimit, configuredLimit, resetRateLimit } from '@/lib/security-utils';
import crypto from 'crypto';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: 'email と password は必須です' },
        { status: 400 },
      );
    }
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
    const key = `login:${crypto.createHash('sha256').update(`${ip}:${String(email).trim().toLowerCase()}`).digest('hex')}`;
    const attempt = consumeRateLimit(key, configuredLimit('LOGIN_RATE_LIMIT', 12), configuredLimit('LOGIN_RATE_WINDOW_MS', 15 * 60 * 1000));
    if (!attempt.allowed) return NextResponse.json({ success: false, error: 'ログインに失敗しました。時間をおいて再試行してください。' }, { status: 429, headers: { 'Retry-After': String(attempt.retryAfter) } });

    const config = getConfig();
    const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
    const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    if (!url || !anon) {
      return NextResponse.json(
        { success: false, error: 'Supabase 接続設定が未完了です' },
        { status: 500 },
      );
    }

    let supabase;
    try {
      supabase = createClient(url, anon, { auth: { persistSession: false } });
    } catch (err) {
      console.error('[login] init error:', err);
      return NextResponse.json(
        { success: false, error: 'DB初期化に失敗しました。環境変数の設定を確認してください。' },
        { status: 500 },
      );
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.session || !data.user) {
      return NextResponse.json(
        { success: false, error: 'メールアドレスまたはパスワードが正しくありません' },
        { status: 401 },
      );
    }
    resetRateLimit(key);

    // ユーザーの全テナント所属を取得
    const admin = getSupabase();
    let tenantId: string | null = null;
    let role: string | null = null;
    let redirect: string | undefined;
    const memberships: Array<{ tenantId: string; role: string; tenantName: string }> = [];

    if (admin) {
      const { data: members } = await admin
        .from('tenant_members')
        .select('tenant_id, role, tenants(name)')
        .eq('user_id', data.user.id)
        .order('created_at', { ascending: true });

      if (members) {
        for (const m of members) {
          const tenantData = m.tenants as unknown as { name: string } | null;
          memberships.push({
            tenantId: m.tenant_id,
            role: m.role,
            tenantName: tenantData?.name || '名称未設定',
          });
        }
      }

      // 所属数に応じたルーティング分岐
      if (memberships.length === 0) {
        // 所属なし → テナント作成画面へ
        redirect = '/create-tenant';
      } else if (memberships.length === 1) {
        // 1件のみ → 自動的にそのテナントを選択
        tenantId = memberships[0].tenantId;
        role = memberships[0].role;
      } else {
        // 2件以上 → テナント選択画面へ
        redirect = '/select-tenant';
      }
    }

    const cookies = buildAuthCookies(
      data.session.access_token,
      data.session.refresh_token,
      data.session.expires_in || 3600,
      tenantId || undefined, // 1件の場合のみ Cookie を確定
      request,
    );
    const res = NextResponse.json({
      success: true,
      user: { id: data.user.id, email: data.user.email },
      tenantId,
      role,
      memberships,
      redirect,
    });
    for (const c of cookies) res.headers.append('Set-Cookie', c);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
