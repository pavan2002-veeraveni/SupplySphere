import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getStoredAccessToken, setStoredSession } from '../src/lib/api/client';

describe('Frontend API client connectivity & 401 refresh rotation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('automatically rotates refresh token on 401 and retries original request', async () => {
    setStoredSession('expired-access-token', 'valid-refresh-token');

    const fetchMock = vi
      .fn()
      // 1st call returns 401
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Expired' }), { status: 401 }),
      )
      // 2nd call (/auth/refresh) returns new tokens
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'Refreshed',
            data: { accessToken: 'fresh-access-token', refreshToken: 'fresh-refresh-token' },
            meta: { requestId: 'r1' },
          }),
          { status: 200 },
        ),
      )
      // 3rd call retries original endpoint with fresh token
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: [{ id: 'sup-1' }],
            meta: { requestId: 'r2' },
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest<Array<{ id: string }>>('/suppliers');
    expect(result.data).toEqual([{ id: 'sup-1' }]);
    expect(getStoredAccessToken()).toBe('fresh-access-token');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
