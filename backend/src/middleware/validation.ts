import type { RequestHandler } from 'express';
import { body, validationResult } from 'express-validator';
import { errorResponse } from '../utils/helpers.js';

export const validate: RequestHandler = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json(errorResponse('Validation failed', 'VALIDATION_ERROR', errors.array()));
    return;
  }
  next();
};

export const updateProfileValidation = [
  body('firstName').optional().trim().notEmpty().withMessage('First name cannot be empty'),
  body('lastName').optional().trim().notEmpty().withMessage('Last name cannot be empty'),
  body('email').optional().isEmail().normalizeEmail().withMessage('Valid email is required'),
];

/**
 * Either a single `message` or a full `messages` history, never neither. The agent is
 * stateless, so a multi-turn client resends the whole conversation.
 */
export const chatValidation = [
  body('message')
    .if(body('messages').not().exists())
    .isString()
    .trim()
    .isLength({ min: 1, max: 8000 })
    .withMessage('Provide `message` or `messages`'),
  body('messages').optional().isArray({ min: 1, max: 50 }),
  body('messages.*.role').optional().isIn(['user', 'assistant']),
  /**
   * Length depends on who wrote the turn.
   *
   * A single cap of 8000 was applied to both, which is right for something a person
   * types and wrong for something the agent writes: a `deep` answer measures 10-15k
   * characters. The effect was that the *first* question in a thread worked and the
   * second failed validation, because by then the history carried a real answer. The
   * limit was never reached while answers were short, which is why it surfaced only
   * once the depth control started producing long ones.
   *
   * The assistant ceiling is still a ceiling — the body is capped at 1mb upstream, and
   * fifty turns of this is well inside it.
   */
  body('messages.*.content')
    .optional()
    .isString()
    .trim()
    .custom((content: string, { req, path }) => {
      if (!content) throw new Error('A message cannot be empty');

      const index = Number(/\[(\d+)\]/.exec(path)?.[1] ?? -1);
      const turn = (req.body as { messages?: { role?: string }[] })?.messages?.[index];
      const limit = turn?.role === 'assistant' ? 60_000 : 8_000;

      if (content.length > limit) {
        throw new Error(
          `A ${turn?.role === 'assistant' ? 'reply' : 'question'} cannot exceed ${limit} characters`,
        );
      }
      return true;
    }),
  body('threadId').optional().isString().trim().isLength({ max: 128 }),
  // How hard to look and how much to write. The agent defaults to standard, so omitting
  // it is valid — these only reject a value that is present and wrong.
  body('depth').optional().isIn(['brief', 'standard', 'deep']),
  // Mirrors the agent's own `Field(10, ge=1, le=50)`. Validating here too means a bad
  // value is a 400 with a readable message rather than a 422 relayed from another
  // service, and the two bounds cannot drift without a test noticing.
  body('references').optional().isInt({ min: 1, max: 50 }).toInt(),
];

export const updateSettingsValidation = [
  // All optional: the route accepts a partial update, so changing the reference count
  // does not require restating the theme. `themePreference` used to be required, which
  // made a one-field update impossible.
  body('themePreference')
    .optional()
    .isIn(['light', 'dark'])
    .withMessage('Theme must be light or dark'),
  body('defaultDepth').optional().isIn(['brief', 'standard', 'deep']),
  body('defaultReferences').optional().isInt({ min: 1, max: 50 }).toInt(),
];
