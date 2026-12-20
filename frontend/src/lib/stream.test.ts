/**
 * The SSE reader, fed deliberately awkward chunks.
 *
 * A network chunk can end anywhere — between two events, halfway through a `data:` line,
 * or in the middle of a multi-byte character. None of those are rare and all of them are
 * invisible in manual testing, because a local server tends to deliver each write whole.
 * These split the same stream at the places that actually break a naive parser.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api.ts';
import { streamChat, type Step } from './stream.ts';

/** A fetch whose body yields exactly the chunks given, in order. */
function respondWith(chunks: (string | Uint8Array)[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return vi.fn().mockResolvedValue({ ok: true, status: 200, body });
}

function collect() {
  const tokens: string[] = [];
  const steps: Step[] = [];
  let done: { response: string } | null = null;
  return {
    tokens,
    steps,
    get done() {
      return done;
    },
    handlers: {
      onToken: (text: string) => tokens.push(text),
      onStep: (step: Step) => steps.push(step),
      onDone: (data: { response: string }) => {
        done = data;
      },
    },
  };
}

const ask = { messages: [{ role: 'user', content: 'hi' }] };

afterEach(() => vi.unstubAllGlobals());

describe('streamChat', () => {
  it('reads events delivered one per chunk', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        'event: token\ndata: {"text":"Hello"}\n\n',
        'event: token\ndata: {"text":" world"}\n\n',
        'event: done\ndata: {"response":"Hello world","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.tokens).toEqual(['Hello', ' world']);
    expect(sink.done).toEqual({ response: 'Hello world', citations: [] });
  });

  it('survives a chunk boundary in the middle of a record', async () => {
    // The whole point. Splitting on every newline instead of the blank-line separator
    // loses the grouping here and drops the event entirely.
    vi.stubGlobal(
      'fetch',
      respondWith([
        'event: tok',
        'en\ndata: {"te',
        'xt":"split"}\n',
        '\nevent: done\ndata: {"response":"split","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.tokens).toEqual(['split']);
    expect(sink.done).not.toBeNull();
  });

  it('survives several records arriving in one chunk', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        'event: token\ndata: {"text":"a"}\n\nevent: token\ndata: {"text":"b"}\n\nevent: done\ndata: {"response":"ab","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.tokens).toEqual(['a', 'b']);
  });

  it('survives a chunk boundary inside a multi-byte character', async () => {
    // A naive decoder turns the split emdash into two replacement characters, which is
    // the kind of corruption nobody notices until it is in a customer's report.
    const whole = new TextEncoder().encode('event: token\ndata: {"text":"a — b"}\n\n');
    const cut = 22; // lands inside the three bytes of the emdash
    vi.stubGlobal(
      'fetch',
      respondWith([
        whole.slice(0, cut),
        whole.slice(cut),
        'event: done\ndata: {"response":"a — b","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.tokens).toEqual(['a — b']);
  });

  it('ignores keep-alive comments', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        ': ready\n\n',
        'event: token\ndata: {"text":"x"}\n\n',
        'event: done\ndata: {"response":"x","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.tokens).toEqual(['x']);
  });

  it('pairs a step start with its finish', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        'event: step\ndata: {"id":"t1","phase":"started","tool":"rag_search","query":"revenue","at":10}\n\n',
        'event: step\ndata: {"id":"t1","phase":"finished","passages":4,"at":900,"ms":890}\n\n',
        'event: done\ndata: {"response":"","citations":[]}\n\n',
      ]),
    );
    const sink = collect();
    await streamChat(ask, sink.handlers);
    expect(sink.steps.map((s) => s.phase)).toEqual(['started', 'finished']);
    expect(sink.steps[1]?.passages).toBe(4);
  });

  it('throws the agent error as an ApiError carrying its code', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        'event: error\ndata: {"code":"AGENT_STREAM_FAILED","message":"It stopped."}\n\n',
      ]),
    );
    await expect(streamChat(ask, {})).rejects.toMatchObject({
      name: 'ApiError',
      code: 'AGENT_STREAM_FAILED',
    });
  });

  it('treats a stream that ends without done as truncated, not as success', async () => {
    // Otherwise half an answer is presented as the whole one, which is worse than an error.
    vi.stubGlobal('fetch', respondWith(['event: token\ndata: {"text":"half"}\n\n']));
    await expect(streamChat(ask, {})).rejects.toMatchObject({ code: 'STREAM_TRUNCATED' });
  });

  it('surfaces a pre-stream failure as the ordinary envelope error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        body: null,
        json: () =>
          Promise.resolve({
            success: false,
            error: { message: 'Slow down', code: 'RATE_LIMITED' },
          }),
      }),
    );
    const err = await streamChat(ask, {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'RATE_LIMITED', status: 429 });
  });
});
