/**
 * A saved chat thread.
 *
 * The whole exchange lives in one document: the agent is stateless and the client resends
 * the full history each turn, so there is nothing to gain from a separate messages
 * collection and a join. Citations ride along as-is — they are the agent's shape, not
 * ours, and re-validating them here would mean a second schema to keep in step.
 */
import { Schema, model, type Model } from 'mongoose';

export interface ConversationAttrs {
  ownerId: string;
  title: string;
  messages: { role: string; content: string; citations?: unknown[] }[];
}

const conversationSchema = new Schema<ConversationAttrs>(
  {
    ownerId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    messages: [
      {
        _id: false,
        role: { type: String, required: true },
        content: { type: String, required: true },
        citations: { type: [Schema.Types.Mixed], default: undefined },
      },
    ],
  },
  { timestamps: true },
);

export const ConversationModel: Model<ConversationAttrs> = model<ConversationAttrs>(
  'Conversation',
  conversationSchema,
);

export default ConversationModel;
