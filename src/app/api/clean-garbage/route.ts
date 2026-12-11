import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabase, getConfig } from '@/lib/instagram';

/** タイミング攻撃に安全なシークレット比較 */
function safeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const config = getConfig();

    // CRON_SECRET が未設定の場合は安全のため拒否
    const expectedSecret = config.CRON_SECRET || process.env.CRON_SECRET;
    const headerSecret = request.headers?.get('x-cron-secret') || request.headers?.get('authorization')?.replace(/^Bearer\s+/i, '');
    const secret = headerSecret || searchParams.get('secret') || '';
    if (!expectedSecret || !safeCompare(secret, expectedSecret)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'Supabase not set' }, { status: 500 });
    
    const { error } = await supabase
      .from('media_library')
      .update({ status: 'failed' })
      .eq('status', 'publishing');

    if (error) {
      console.error('clean-garbage update error:', error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Cleaned up stuck publishing states' });
  } catch (err) {
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
