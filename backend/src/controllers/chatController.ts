import type { RequestHandler } from 'express';
import { chat } from '../agent/client.js';
import { successResponse } from '../utils/helpers.js';

/**
 * POST /api/chat — proxy one question to the agent.
 *
 * No model is called here. The agent owns retrieval, the prompt and the LangSmith trace;
 * this handler exists to authenticate the user, sign the call, and hand back the answer
 * with its citations.
 */
export const postChat: RequestHandler = async (req, res) => {
  const { message, messages, threadId } = req.body as {
    message?: string;
    messages?: { role: string; content: string }[];
    threadId?: string;
  };

  // The agent is stateless, so the client sends the whole conversation each turn.
  const history = messages ?? [{ role: 'user', content: message! }];

  const reply = await chat({ messages: history, ...(threadId && { thread_id: threadId }) });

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
