/**
 * Reading the chat stream.
 *
 * `EventSource` is the obvious tool and the wrong one: it cannot POST, cannot send a JSON
 * body, and reconnects automatically on end-of-stream — which for a one-shot question
 * means asking it again, and paying again. So this reads the body itself.
 *
 * The parser is small because the wire format is small. Only `event:` and `data:` are
 * emitted, so the spec's other corners — `id:`, `retry:`, BOM handling — are not
 * implemented rather than implemented wrongly.
 */
import { ApiError, type Citation, type Depth } from './api.ts';

export interface Step {
  id: string;
  phase: 'started' | 'finished' | 'failed';
  tool?: string;
  query?: string | null;
  ticker?: string | null;
  passages?: number;
  at: number;
  ms?: number;
}

export interface Metrics {
  totalMs: number;
  ttftMs: number | null;
  retrievalMs: number;
  otherMs: number;
  searches: number;
  passages: number;
  model: string;
  depth: Depth;
  references: number;
  traceId: string;
}

export interface StreamHandlers {
  onStart?: (data: { model: string; traced: boolean; traceId: string }) => void;
  onStep?: (step: Step) => void;
  onToken?: (text: string) => void;
  onCitations?: (data: { from: number; citations: Citation[] }) => void;
  onMetrics?: (metrics: Metrics) => void;
  onDone?: (data: { response: string; citations: Citation[] }) => void;
}

/**
 * Split a buffer into complete SSE records.
 *
 * Records are separated by a blank line, and a network chunk can end anywhere — including
 * halfway through one. Splitting on a single newline instead would lose the grouping and
 * silently mangle every event that arrived in two pieces.
 */
function takeRecords(buffer: string): { records: string[]; rest: string } {
  const parts = buffer.replace(/\r\n/g, '\n').split('\n\n');
  // The last piece is whatever has not been terminated yet; it stays in the buffer.
  const rest = parts.pop() ?? '';
  return { records: parts.filter((part) => part.trim()), rest };
}

function parseRecord(record: string): { event: string; data: string } {
  let event = 'message';
  const data: string[] = [];
  for (const line of record.split('\n')) {
    if (line.startsWith(':')) continue; // A comment, e.g. a keep-alive.
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trim());
  }
  return { event, data: data.join('\n') };
}

export async function streamChat(
  payload: {
    messages: { role: string; content: string }[];
    threadId?: string | null;
    depth?: Depth;
    references?: number;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: payload.messages,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
      ...(payload.depth ? { depth: payload.depth } : {}),
      ...(payload.references !== undefined ? { references: payload.references } : {}),
    }),
    signal,
  });

  // Anything that failed before the first frame is still an ordinary envelope with a real
  // status, so it becomes the same ApiError the rest of the app already handles.
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
    } | null;
    throw new ApiError(
      {
        message: body?.error?.message ?? `Request failed (${response.status})`,
        code: body?.error?.code ?? 'UNKNOWN',
      },
      response.status,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    // `stream: true` matters: a chunk can end mid-UTF-8-sequence, and decoding each one
    // independently would turn a multi-byte character into replacement marks.
    buffer += decoder.decode(value, { stream: true });

    const { records, rest } = takeRecords(buffer);
    buffer = rest;

    for (const record of records) {
      const { event, data } = parseRecord(record);
      if (!data) continue;

      let parsed: unknown;
      try {
        parsed = JSON.parse(data);
      } catch {
        continue; // A frame we cannot read is not a reason to drop the answer.
      }

      switch (event) {
        case 'start':
          handlers.onStart?.(parsed as { model: string; traced: boolean; traceId: string });
          break;
        case 'step':
          handlers.onStep?.(parsed as Step);
          break;
        case 'token':
          handlers.onToken?.((parsed as { text: string }).text);
          break;
        case 'citations':
          handlers.onCitations?.(parsed as { from: number; citations: Citation[] });
          break;
        case 'metrics':
          handlers.onMetrics?.(parsed as Metrics);
          break;
        case 'done':
          finished = true;
          handlers.onDone?.(parsed as { response: string; citations: Citation[] });
          break;
        case 'error': {
          finished = true;
          const { message, code } = parsed as { message: string; code: string };
          // 200 is accurate and a little odd: the status went out before anything failed.
          throw new ApiError({ message, code }, 200);
        }
      }
    }
  }

  // Reaching the end with no `done` and no `error` means the connection dropped partway.
  // Treating that as success would present half an answer as the whole one.
  if (!finished) {
    throw new ApiError(
      { message: 'The answer was cut off before it finished.', code: 'STREAM_TRUNCATED' },
      200,
    );
  }
}
