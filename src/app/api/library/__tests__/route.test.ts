/** @jest-environment node */
import { POST, DELETE } from '../route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: jest.fn().mockImplementation((body, init) => {
      return {
        status: init?.status || 200,
        json: async () => body
      };
    })
  }
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({
      data: { instagram_id: '1234567890123', tenant_id: 'tenant-test' },
      error: null
    }),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis()
  }))
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test_key';

describe('/api/library', () => {

  describe('Internal vs External Authentication', () => {

    it('POST rejects internal-looking referer without X-API-KEY or session (レガシー経路撤廃)', async () => {
      const req = new Request('http://localhost/api/library', {
        method: 'POST',
        headers: {
          'referer': 'http://localhost/insta-manager/ai-history',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ accountId: '1234567890123', caption: 'test' })
      });
      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

    it('POST rejects external request without X-API-KEY', async () => {
      const req = new Request('http://localhost/api/library', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ accountId: '1234567890123', caption: 'test' })
      });
      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(401);
      expect(json.error).toBe('X-API-KEY header is required for authentication.');
    });

    it('POST allows external request with valid X-API-KEY', async () => {
      const req = new Request('http://localhost/api/library', {
        method: 'POST',
        headers: {
          'X-API-KEY': 'valid_key',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ accountId: '1234567890123', caption: 'test' })
      });
      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
    });


    it('DELETE rejects internal-looking referer without X-API-KEY or session (レガシー経路撤廃)', async () => {
      const req = new Request('http://localhost/api/library', {
        method: 'DELETE',
        headers: {
          'referer': 'http://localhost/insta-manager/library',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ id: 'doc-id', accountId: '1234567890123' })
      });
      const res = await DELETE(req);
      const json = await res.json();
      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

  });
});
