import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { getAuth } from '../auth/index.js';
import { successResponse, errorResponse } from '../utils/helpers.js';

/**
 * Profile routes.
 *
 * Identity comes from `req.authUser`, which `requireAuth` populates from the Better Auth
 * session. Writes go to Better Auth's own `user` collection.
 */

export const updateProfile: RequestHandler = async (req, res) => {
  const { userID } = req.params;
  const { firstName, lastName, email } = req.body as {
    firstName?: string;
    lastName?: string;
    email?: string;
  };
  const authUser = req.authUser!;

  if (authUser.id !== userID) {
    res.status(403).json(errorResponse('Not authorized to update this profile', 'FORBIDDEN'));
    return;
  }

  const nextFirst = firstName ?? authUser.firstName;
  const nextLast = lastName ?? authUser.lastName;

  // Changing an email goes through changeEmail, which can require re-verification —
  // updateUser deliberately will not touch it.
  if (email && email !== authUser.email) {
    res
      .status(400)
      .json(
        errorResponse(
          'Use POST /api/auth/change-email to change your email address',
          'EMAIL_CHANGE_UNSUPPORTED',
        ),
      );
    return;
  }

  const updated = await getAuth().api.updateUser({
    headers: fromNodeHeaders(req.headers),
    body: {
      name: [nextFirst, nextLast].filter(Boolean).join(' '),
      firstName: nextFirst,
      lastName: nextLast,
    },
  });

  if (!updated) {
    res.status(404).json(errorResponse('User not found', 'USER_NOT_FOUND'));
    return;
  }

  res.status(200).json(
    successResponse(
      {
        _id: authUser.id,
        email: authUser.email,
        firstName: nextFirst,
        lastName: nextLast,
        settings: { themePreference: authUser.themePreference },
      },
      'Profile updated successfully',
    ),
  );
};

export const updateSettings: RequestHandler = async (req, res) => {
  const { userID } = req.params;
  const { themePreference, defaultDepth, defaultReferences } = req.body as {
    themePreference?: 'light' | 'dark';
    defaultDepth?: 'brief' | 'standard' | 'deep';
    defaultReferences?: number;
  };
  const authUser = req.authUser!;

  if (authUser.id !== userID) {
    res.status(403).json(errorResponse('Not authorized to update these settings', 'FORBIDDEN'));
    return;
  }

  // All three are additionalFields on the Better Auth user. Only what was sent is
  // written: spreading an undefined would clear a setting the caller never mentioned.
  const changes = {
    ...(themePreference && { themePreference }),
    ...(defaultDepth && { defaultDepth }),
    ...(defaultReferences !== undefined && { defaultReferences }),
  };

  if (Object.keys(changes).length > 0) {
    await getAuth().api.updateUser({ headers: fromNodeHeaders(req.headers), body: changes });
  }

  res.status(200).json(successResponse(changes, 'Settings updated successfully'));
};
