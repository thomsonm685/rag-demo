import { useEffect, useState } from 'react';
import { signOut, useSession } from '@/lib/auth-client.ts';
import { Link } from 'react-router-dom';
import { useTheme } from '@/lib/theme.ts';
import {
  DEPTHS,
  MAX_REFERENCES,
  MIN_REFERENCES,
  updateSettings,
  updateProfile,
  type Depth,
} from '@/lib/api.ts';

/**
 * The account.
 *
 * Two things live here that had no home before: the name, which the API has always been
 * able to change but nothing in the app ever called, and the defaults for the ask
 * controls, which until now reset on every new browser.
 *
 * Saving is per-section rather than one page-level button. A settings page with a single
 * Save is a page where you cannot tell what you have changed.
 */

type Saved = 'idle' | 'saving' | 'done' | 'failed';

function SaveState({ state }: { state: Saved }) {
  if (state === 'idle') return null;
  return (
    <span className="label" role="status">
      {state === 'saving' && 'Saving…'}
      {state === 'done' && 'Saved'}
      {state === 'failed' && 'Could not save'}
    </span>
  );
}

export function AccountPage() {
  const { data: session } = useSession();
  const user = session?.user as
    | {
        id?: string;
        email?: string;
        firstName?: string;
        lastName?: string;
        themePreference?: string;
        defaultDepth?: string;
        defaultReferences?: number;
      }
    | undefined;

  const { theme, toggle } = useTheme(user?.id, user?.themePreference);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profileState, setProfileState] = useState<Saved>('idle');

  const [depth, setDepth] = useState<Depth>('standard');
  const [references, setReferences] = useState(10);
  const [prefsState, setPrefsState] = useState<Saved>('idle');

  // Seeded from the session once it arrives rather than held in state from the start:
  // the session loads asynchronously, so initialising from it would capture undefined.
  useEffect(() => {
    if (!user) return;
    setFirstName(user.firstName ?? '');
    setLastName(user.lastName ?? '');
    if (user.defaultDepth === 'brief' || user.defaultDepth === 'deep') setDepth(user.defaultDepth);
    if (typeof user.defaultReferences === 'number') setReferences(user.defaultReferences);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveProfile() {
    if (!user?.id) return;
    setProfileState('saving');
    try {
      await updateProfile(user.id, { firstName, lastName });
      setProfileState('done');
    } catch {
      setProfileState('failed');
    }
  }

  async function savePrefs(next: { depth?: Depth; references?: number }) {
    if (!user?.id) return;
    setPrefsState('saving');
    try {
      await updateSettings(user.id, {
        ...(next.depth && { defaultDepth: next.depth }),
        ...(next.references !== undefined && { defaultReferences: next.references }),
      });
      setPrefsState('done');
    } catch {
      setPrefsState('failed');
    }
  }

  if (!user) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="stream">
      <div className="measure mx-auto space-y-10 px-4 py-8">
        <header>
          <h1 className="text-2xl">Account</h1>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
        </header>

        {/* --- Profile ------------------------------------------------------- */}
        <section className="card p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base">Your name</h2>
            <SaveState state={profileState} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Used for attribution on anything you export.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">First name</span>
              <input
                value={firstName}
                onChange={(event) => {
                  setFirstName(event.target.value);
                  setProfileState('idle');
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="label">Last name</span>
              <input
                value={lastName}
                onChange={(event) => {
                  setLastName(event.target.value);
                  setProfileState('idle');
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void saveProfile()}
            disabled={profileState === 'saving'}
            className="hover-elevate mt-4 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-40"
          >
            Save
          </button>
        </section>

        {/* --- Email, deliberately read-only --------------------------------- */}
        <section className="card p-5">
          <h2 className="text-base">Email</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Changing the address on an account is a separate, verified flow — the settings route
            refuses it outright rather than appearing to work.
          </p>
          <p className="mt-3 font-mono text-sm">{user.email}</p>
        </section>

        {/* --- Ask defaults -------------------------------------------------- */}
        <section className="card p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base">Ask defaults</h2>
            <SaveState state={prefsState} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Where the controls under the composer start. Saved to your account, so they follow you
            to another browser.
          </p>

          <label className="mt-5 block">
            <span className="label">Depth</span>
            <div className="mt-1 flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={DEPTHS.length - 1}
                step={1}
                value={DEPTHS.indexOf(depth)}
                aria-label="Default research depth"
                aria-valuetext={depth}
                onChange={(event) => {
                  const next = DEPTHS[Number(event.target.value)] ?? depth;
                  setDepth(next);
                  void savePrefs({ depth: next });
                }}
                className="h-1 w-40 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
              />
              <span className="w-20 font-mono text-xs capitalize">{depth}</span>
            </div>
          </label>

          <label className="mt-4 block">
            <span className="label">References per search</span>
            <div className="mt-1 flex items-center gap-3">
              <input
                type="range"
                min={MIN_REFERENCES}
                max={MAX_REFERENCES}
                step={1}
                value={references}
                aria-label="Default number of passages per search"
                onChange={(event) => setReferences(Number(event.target.value))}
                // Written on release, not on every pixel of the drag — otherwise one
                // sweep of the slider is forty requests.
                onPointerUp={() => void savePrefs({ references })}
                onKeyUp={() => void savePrefs({ references })}
                className="h-1 w-40 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
              />
              <span data-figure className="w-20 text-xs">
                {references}
              </span>
            </div>
          </label>
        </section>

        {/* Reports used to live here. They have their own page now: a queue of ones
            still being written is not a settings concern. */}
        <section className="card p-5">
          <h2 className="text-base">Reports</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Shared reports, their links and their passcodes live on their own page.
          </p>
          <Link
            to="/reports"
            className="hover-elevate bordered mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm"
          >
            Go to reports
          </Link>
        </section>

        {/* --- Appearance ---------------------------------------------------- */}
        <section className="card p-5">
          <h2 className="text-base">Appearance</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Currently {theme}. The choice is remembered in this browser and on your account.
          </p>
          <button
            type="button"
            onClick={toggle}
            className="hover-elevate bordered mt-3 rounded-md border border-border px-3 py-1.5 text-sm"
          >
            Switch to the {theme === 'dark' ? 'light' : 'dark'} theme
          </button>
        </section>

        {/* --- Session ------------------------------------------------------- */}
        <section className="card p-5">
          <h2 className="text-base">Session</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sessions last seven days and renew as you use them. Signing out ends this one everywhere
            it is open.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="hover-elevate bordered mt-3 rounded-md border border-border px-3 py-1.5 text-sm text-[hsl(var(--critical))]"
          >
            Sign out
          </button>
        </section>
      </div>
    </div>
  );
}
