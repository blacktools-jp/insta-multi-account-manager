import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { upsertSystemConfigToDB, invalidateConfigCache } from '@/lib/instagram';
import { getAuthContext, canManageMembers, isSystemAdmin } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

const CONFIG_PATH = path.join(process.cwd(), 'system-config.json');

// 秘密鍵をマスクしてクライアントに返す
const SECRET_KEYS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'META_ACCESS_TOKEN',
  'META_APP_SECRET',
  'META_WEBHOOK_VERIFY_TOKEN',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'DEEPSEEK_API_KEY',
  'GOOGLE_AI_STUDIO_API_KEY',
  'GOOGLE_VERTEX_CREDENTIALS',
  'TAVILY_API_KEY',
  'CRON_SECRET',
];

/**
 * 設定UIから変更・削除させないサーバ専用キー。
 * デプロイ / サーバ運用でのみ管理する（保存時に currentData を必ず保持）。
 */
const SERVER_ONLY_KEYS = ['CRON_SECRET'] as const;
const ALLOWED_CONFIG_KEYS = new Set(['AI_PROVIDER','AI_MODEL','ANTHROPIC_API_KEY','OPENAI_API_KEY','DEEPSEEK_API_KEY','GOOGLE_AI_STUDIO_API_KEY','GOOGLE_VERTEX_CREDENTIALS','GOOGLE_VERTEX_PROJECT_ID','GOOGLE_VERTEX_LOCATION','TAVILY_API_KEY','META_ACCESS_TOKEN','META_APP_ID','META_APP_SECRET','META_WEBHOOK_VERIFY_TOKEN','META_TOKENS_JSON','META_INSTAGRAM_ID','NEXTAUTH_URL','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','INSIGHT_AUTO_COLLECT_ENABLED','INSIGHT_COLLECT_HOUR_JST','INSIGHT_COLLECT_MINUTE_JST']);

function maskValue(key: string, value: string): string {
  if (!value) return value;
  // META_TOKENS_JSONの中のtokenもマスク
  if (key === 'META_TOKENS_JSON') {
    try {
      const tokens = JSON.parse(value);
      return JSON.stringify(tokens.map((t: { id: string; name: string; token: string }) => ({
        ...t,
        token: t.token ? t.token.substring(0, 8) + '••••••••' : ''
      })));
    } catch {
      return value;
    }
  }
  if (SECRET_KEYS.includes(key)) {
    return value.substring(0, 8) + '••••••••';
  }
  return value;
}

// 現在の設定を取得（秘密鍵はマスク）
export async function GET(request: Request) {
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
    if (fs.existsSync(CONFIG_PATH)) {
      const data = fs.readFileSync(CONFIG_PATH, 'utf8');
      if (data.trim() === '') {
        return NextResponse.json({ success: true, data: {} });
      }
      const parsed = JSON.parse(data);
      // マスク済みデータを返す
      const masked: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (key === 'META_ACCESS_TOKEN' || key === 'META_TOKENS_JSON') continue;
        if ((SERVER_ONLY_KEYS as readonly string[]).includes(key)) continue; // CRON_SECRET等はマスク値すら返さない（設定画面の往復保存で許可リストに弾かれる事故防止）
        if (SECRET_KEYS.includes(key)) masked[key] = value ? '••••••••' : '';
        else if (ALLOWED_CONFIG_KEYS.has(key)) masked[key] = maskValue(key, value as string);
      }
      return NextResponse.json({ success: true, data: masked });
    }
    return NextResponse.json({ success: true, data: {} });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg || 'Failed to read config' }, { status: 500 });
  }
}

// 設定を保存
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

    const body = await request.json();

    // 現在の設定をマージ
    let currentData: Record<string, string> = {};
    if (fs.existsSync(CONFIG_PATH)) {
      try {
        const fileContent = fs.readFileSync(CONFIG_PATH, 'utf8');
        if (fileContent.trim() !== '') {
          currentData = JSON.parse(fileContent);
        }
      } catch {
        console.warn("Invalid system-config.json, falling back to empty object");
      }
    }

    // マスクされた値（••••••••を含む）は更新しない（既存値を保持）
    const sanitizedBody: Record<string, string> = {};
    for (const [key, value] of Object.entries(body)) {
      if (key === 'META_ACCESS_TOKEN' || key === 'META_TOKENS_JSON') return NextResponse.json({ success: false, error: 'Metaトークンは設定画面で扱えません。アカウント個別OAuth連携を利用してください。' }, { status: 400 });
      if ((SERVER_ONLY_KEYS as readonly string[]).includes(key)) continue; // 旧画面がマスク値を送り返しても保存を落とさず無視する
      if (!ALLOWED_CONFIG_KEYS.has(key)) return NextResponse.json({ success: false, error: '許可されていない設定キーです' }, { status: 400 });
      // VertexのJSON資格情報だけは改行・タブを含むため例外（.envへは書かれない）
      const controlRe = key === 'GOOGLE_VERTEX_CREDENTIALS' ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\r\n\u0000-\u001f\u007f]/;
      if (typeof value !== 'string' || controlRe.test(value)) return NextResponse.json({ success: false, error: '設定値に制御文字は使用できません' }, { status: 400 });
      // サーバ専用キーはクライアントから一切受け付けない（空文字上書きで消える事故を防ぐ）
      if ((SERVER_ONLY_KEYS as readonly string[]).includes(key)) {
        continue;
      }
      const strValue = value as string;
      if (strValue && strValue.includes('••••••••')) {
        // マスク値が送られてきた場合は既存値を維持
        continue;
      }
      // META_TOKENS_JSON内のマスクされたトークンも処理
      if (key === 'META_TOKENS_JSON' && strValue) {
        try {
          const newTokens = JSON.parse(strValue);
          const oldTokensRaw = currentData.META_TOKENS_JSON;
          const oldTokens = oldTokensRaw ? JSON.parse(oldTokensRaw) : [];
          const merged = newTokens.map((nt: { id: string; name: string; token: string }) => {
            if (nt.token && nt.token.includes('••••••••')) {
              const old = oldTokens.find((ot: { id: string }) => ot.id === nt.id);
              return { ...nt, token: old ? old.token : '' };
            }
            return nt;
          });
          sanitizedBody[key] = JSON.stringify(merged);
        } catch {
          sanitizedBody[key] = strValue;
        }
      } else {
        sanitizedBody[key] = strValue;
      }
    }

    const newData: Record<string, string> = { ...currentData, ...sanitizedBody };
    // サーバ専用キーは常に既存値を優先（merge 後も欠落させない）
    for (const key of SERVER_ONLY_KEYS) {
      if (currentData[key]) {
        newData[key] = currentData[key];
      } else {
        delete newData[key];
      }
    }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(newData, null, 2), { encoding: 'utf8', mode: 0o600 });

    // P1-4: DB にも同じ値を write-through しておく (Phase 2 で DB を主ソースに昇格する準備)。
    // DB 書き込み失敗は settings API の成否に影響させない (getConfig は FS フォールバックで動作継続)。
    await upsertSystemConfigToDB(sanitizedBody);
    invalidateConfigCache();

    // .env.local への同期対応（Supabase設定のみ）
    if (sanitizedBody.NEXT_PUBLIC_SUPABASE_URL !== undefined ||
        sanitizedBody.NEXT_PUBLIC_SUPABASE_ANON_KEY !== undefined ||
        sanitizedBody.SUPABASE_SERVICE_ROLE_KEY !== undefined) {
      const envPath = path.join(process.cwd(), '.env.local');
      let envContent = '';
      if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf8');
      }

      const updateEnvLine = (key: string, value: string) => {
        if (!value) return;
        // RegExpインジェクション防止: キーの特殊文字をエスケープ
        const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`^${escapedKey}=.*$`, 'm');
        if (regex.test(envContent)) {
          envContent = envContent.replace(regex, `${key}=${value}`);
        } else {
          envContent += `\n${key}=${value}`;
        }
        // 注意: process.env への即時反映は並行リクエスト時に不整合を起こすため廃止
        // 設定変更はsystem-config.json経由で反映される。PM2再起動で環境変数も更新される
      };

      if (sanitizedBody.NEXT_PUBLIC_SUPABASE_URL) updateEnvLine('NEXT_PUBLIC_SUPABASE_URL', sanitizedBody.NEXT_PUBLIC_SUPABASE_URL);
      if (sanitizedBody.NEXT_PUBLIC_SUPABASE_ANON_KEY) updateEnvLine('NEXT_PUBLIC_SUPABASE_ANON_KEY', sanitizedBody.NEXT_PUBLIC_SUPABASE_ANON_KEY);
      if (sanitizedBody.SUPABASE_SERVICE_ROLE_KEY) updateEnvLine('SUPABASE_SERVICE_ROLE_KEY', sanitizedBody.SUPABASE_SERVICE_ROLE_KEY);

      // 空行の削除などを行い保存
      envContent = envContent.replace(/^\s*[\r\n]/gm, '').trim();
      fs.writeFileSync(envPath, envContent + '\n', { encoding: 'utf8', mode: 0o600 });
      fs.chmodSync(envPath, 0o600);
    }

    return NextResponse.json({ success: true, message: 'Settings saved successfully' });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error("API SAVE ERROR:", errorMsg);
    return NextResponse.json({ success: false, error: errorMsg || 'Failed to save config' }, { status: 500 });
  }
}
