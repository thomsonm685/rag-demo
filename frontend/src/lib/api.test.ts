import { describe, it, expect, vi, afterEach } from 'vitest';
import { ApiError, askAgent, listDocuments, uploadDocument } from './api.ts';

/**
 * The envelope contract with the backend. Every app endpoint returns
 * `{ success, message, data }` or `{ success: false, error: { message, code } }`, and the
 * frontend branches on `error.code`. These pin the unwrapping so a backend shape change
 * surfaces here.
 */
function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('unwraps `data` from a success envelope', async () => {
    const fetchMock = respond(200, {
      success: true,
      message: 'Answer generated',
      data: { response: 'Revenue grew 8%.', citations: [{ ticker: 'AAPL' }], threadId: null },
    });
    vi.stubGlobal('fetch', fetchMock);

    const answer = await askAgent({ messages: [{ role: 'user', content: 'hi' }] });
    expect(answer.response).toBe('Revenue grew 8%.');
    expect(answer.citations).toHaveLength(1);
  });

  it('sends credentials so the httpOnly session cookie travels', async () => {
    const fetchMock = respond(200, { success: true, message: 'ok', data: [] });
    vi.stubGlobal('fetch', fetchMock);

    await listDocuments();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/documents',
      expect.objectContaining({
        credentials: 'include',
      }),
    );
  });

  it('calls relative paths, never an absolute origin', async () => {
    const fetchMock = respond(200, { success: true, message: 'ok', data: [] });
    vi.stubGlobal('fetch', fetchMock);

    await listDocuments();
    // An absolute URL would break the production same-origin deploy and trip CORS.
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/^\/api\//);
  });

  it('throws ApiError carrying the machine code', async () => {
    vi.stubGlobal(
      'fetch',
      respond(503, {
        success: false,
        error: { message: 'The analysis service is unavailable.', code: 'AGENT_UNAVAILABLE' },
      }),
    );

    await expect(askAgent({ messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject({
      name: 'ApiError',
      code: 'AGENT_UNAVAILABLE',
      status: 503,
    });
  });

  it('still throws when the body is not JSON at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('not json');
        },
      } as unknown as Response),
    );

    await expect(listDocuments()).rejects.toBeInstanceOf(ApiError);
  });

  it('omits content-type on upload so the browser sets the multipart boundary', async () => {
    const fetchMock = respond(201, { success: true, message: 'ok', data: { _id: '1' } });
    vi.stubGlobal('fetch', fetchMock);

    await uploadDocument(new File(['body'], 'AAPL_10K.txt', { type: 'text/plain' }));
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers).toBeUndefined();
  });
});
