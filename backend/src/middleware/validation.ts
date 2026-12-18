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
  body('messages.*.content').optional().isString().trim().isLength({ min: 1, max: 8000 }),
  body('threadId').optional().isString().trim().isLength({ max: 128 }),
];

export const updateSettingsValidation = [
  body('themePreference').isIn(['light', 'dark']).withMessage('Theme must be light or dark'),
];
