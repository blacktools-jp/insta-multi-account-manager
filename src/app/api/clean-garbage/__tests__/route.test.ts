/** @jest-environment node */
import { GET } from '@/app/api/clean-garbage/route';
import { getConfig, getSupabase } from '@/lib/instagram';

jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn(),
  getSupabase: jest.fn(),
}));

describe('clean-garbage API Route', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const createRequest = (secret?: string) => {
    const url = secret
      ? `http://localhost:3000/api/clean-garbage?secret=${secret}`
      : 'http://localhost:3000/api/clean-garbage';
    return { url, headers: new Headers() } as unknown as Request;
  };

  it('CRON_SECRET 不一致で 401 を返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'correct-secret' });

    const response = await GET(createRequest('wrong-secret'));
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.success).toBe(false);
    expect(json.error).toBe('Unauthorized');
  });

  it('CRON_SECRET 未設定で 401 を返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({});
    delete process.env.CRON_SECRET;

    const response = await GET(createRequest());
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.success).toBe(false);
  });

  it('Supabase 未設定でエラーを返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test' });
    (getSupabase as jest.Mock).mockReturnValue(null);

    const response = await GET(createRequest('test'));
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe('Supabase not set');
  });

  it('update 成功時に success: true を返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test' });
    const mockSupabase = {
      from: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({ data: [], error: null }),
    };
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const response = await GET(createRequest('test'));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.message).toBe('Cleaned up stuck publishing states');
    expect(mockSupabase.from).toHaveBeenCalledWith('media_library');
    expect(mockSupabase.update).toHaveBeenCalledWith({ status: 'failed' });
    expect(mockSupabase.eq).toHaveBeenCalledWith('status', 'publishing');
  });

  it('Supabase エラー時に 500 とエラーメッセージを返すこと', async () => {
    (getConfig as jest.Mock).mockReturnValue({ CRON_SECRET: 'test' });
    const mockSupabase = {
      from: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB connection failed' } }),
    };
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const response = await GET(createRequest('test'));
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).toBe('DB connection failed');
  });
});
