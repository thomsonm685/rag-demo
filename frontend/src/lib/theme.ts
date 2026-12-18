/**
 * Theme state.
 *
 * Dark is the default: analysts read long sessions, and the citation mark reads more
 * clearly against the slate ground. The bootstrap script in index.html applies the class
 * before first paint so there is no flash — this module and that script have to agree,
 * so change both together.
 *
 * The user's choice is written to `themePreference` on their Better Auth record, which the
 * template has always declared and never used. localStorage is the fast path (read before
 * paint); the server copy is what follows them to another machine.
 */

import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

function read(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function apply(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  // Keeps the mobile browser chrome in step with the page ground.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#13232B' : '#EFF1EC');
}

/** Persist to the signed-in user. Best effort — a failed write must not block the UI. */
async function persist(userId: string | undefined, theme: Theme): Promise<void> {
  if (!userId) return;
  try {
    await fetch(`/api/user/${userId}/settings`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ themePreference: theme }),
    });
  } catch {
    // The local choice already took effect; the server copy can catch up next time.
  }
}

export function useTheme(userId?: string, serverPreference?: string) {
  const [theme, setTheme] = useState<Theme>(read);

  // Adopt the server's value once the session resolves, so a preference set on another
  // machine wins over this device's default — but never over an explicit local choice.
  useEffect(() => {
    if (serverPreference !== 'light' && serverPreference !== 'dark') return;
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      /* no storage — fall through and take the server's word */
    }
    setTheme(serverPreference);
  }, [serverPreference]);

  useEffect(() => {
    apply(theme);
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* private mode — the choice still applies for this session */
      }
      void persist(userId, next);
      return next;
    });
  }, [userId]);

  return { theme, toggle };
}
