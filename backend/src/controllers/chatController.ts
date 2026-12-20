import type { RequestHandler } from 'express';
import { chat, chatStream } from '../agent/client.js';
import { logger } from '../config/logger.js';
import { successResponse } from '../utils/helpers.js';

/**
 * POST /api/chat — proxy one question to the agent.
 *
 * No model is called here. The agent owns retrieval, the prompt and the LangSmith trace;
 * this handler exists to authenticate the user, sign the call, and hand back the answer
 * with its citations.
 */
export const postChat: RequestHandler = async (req, res) => {
  const { message, messages, threadId, depth, references } = req.body as {
    message?: string;
    messages?: { role: string; content: string }[];
    threadId?: string;
    depth?: 'brief' | 'standard' | 'deep';
    references?: number;
  };

  // The agent is stateless, so the client sends the whole conversation each turn.
  const history = messages ?? [{ role: 'user', content: message! }];

  // Both are omitted when the caller did not set them, so the agent's own defaults apply
  // rather than this layer inventing a second set that could drift from them.
  const reply = await chat({
    messages: history,
    ...(threadId && { thread_id: threadId }),
    ...(depth && { depth }),
    ...(references !== undefined && { references }),
  });

  res.status(200).json(
    successResponse(
      {
        response: reply.response,
        citations: reply.citations,
        threadId: reply.thread_id ?? threadId ?? null,
      },
      'Answer generated',
    ),
  );
};

/**
 * POST /api/chat/stream — the same question, narrated as it happens.
 *
 * A byte pipe, deliberately. The agent decides what the events mean and this handler does
 * not parse them: anything it re-serialised would be a second place for the format to
 * drift. It owns three things the agent cannot — flushing early, noticing the reader left,
 * and reporting a failure that happens after the status line has already gone out.
 */
export const postChatStream: RequestHandler = async (req, res) => {
  const { message, messages, threadId, depth, references } = req.body as {
    message?: string;
    messages?: { role: string; content: string }[];
    threadId?: string;
    depth?: 'brief' | 'standard' | 'deep';
    references?: number;
  };

  const history = messages ?? [{ role: 'user', content: message! }];

  // Before the first write, so an unreachable agent is still an ordinary JSON error with
  // a real status code. After this line it can only be an in-band `error` event.
  const { body, abort } = await chatStream({
    messages: history,
    ...(threadId && { thread_id: threadId }),
    ...(depth && { depth }),
    ...(references !== undefined && { references }),
  });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    // `no-transform` is what turns off the compression middleware for this response — it
    // honours the directive specifically, so the global `compression()` needs no change.
    // Without it the first frames sit in a buffer waiting to reach the gzip threshold.
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Only meaningful behind nginx, which this deployment does not use for the API. It
    // costs nothing and is the difference between working and mysteriously-not the day
    // something is put in front.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  // Nagle would hold small writes for ~40ms each — invisible on a slow stream, obvious
  // when tokens are arriving quickly.
  res.socket?.setNoDelay(true);

  // The reader closing is the signal to stop paying for the rest of the answer.
  res.on('close', () => {
    if (!res.writableEnded) abort();
  });

  try {
    for await (const chunk of body) {
      if (res.writableEnded) break;
      res.write(chunk);
    }
  } catch (err) {
    logger.error({ err }, 'Chat stream failed mid-flight');
    if (!res.writableEnded) {
      res.write(
        `event: error\ndata: ${JSON.stringify({
          code: 'STREAM_FAILED',
          message: 'The answer stopped early.',
          fatal: true,
        })}\n\n`,
      );
    }
  } finally {
    res.end();
  }
};
