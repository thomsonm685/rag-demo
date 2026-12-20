import { useCallback, useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { MessageSquare, Plus, X } from 'lucide-react';
import { signOut, useSession } from '@/lib/auth-client.ts';
import { ThemeToggle } from '@/components/ThemeToggle.tsx';
import { deleteThread, listThreads, type ThreadSummary } from '@/lib/api.ts';
import { useTheme } from '@/lib/theme.ts';
import { cn } from '@/lib/utils.ts';

const LINKS = [
  { to: '/home', label: 'Home' },
  { to: '/chat', label: 'Chat' },
  { to: '/filings', label: 'Filings' },
  { to: '/reports', label: 'Reports' },
];

const TITLES: Record<string, string> = {
  '/home': 'Home',
  '/chat': 'Chat',
  '/filings': 'Filings',
  '/reports': 'Reports',
  // Deliberately not in LINKS: the account is reached from the identity at the foot of
  // the rail, not from the primary nav, but it still needs a header title or it falls
  // through to the wrong one.
  '/account': 'Account',
};

/** What the sidebar and the thread view share. */
export interface ShellContext {
  refreshThreads: () => void;
}

/**
 * The app shell: a fixed rail and an independently scrolling pane, both full height.
 *
 * Threads are addressed by URL (`/chat/:threadId`) rather than held in component state.
 * That is what lets the rail live up here and the conversation live in the page without
 * either knowing about the other — a click is a navigation, not a callback.
 */
export function AppLayout() {
  const { data: session, isPending } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const { threadId } = useParams();
  const user = session?.user as { id?: string; themePreference?: string } | undefined;
  const { theme, toggle } = useTheme(user?.id, user?.themePreference);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);

  const refreshThreads = useCallback(() => {
    void listThreads()
      .then(setThreads)
      // The rail is a convenience; failing to list must not block asking a question.
      .catch(() => undefined);
  }, []);

  useEffect(refreshThreads, [refreshThreads, location.pathname]);

  if (isPending) {
    return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const onChat = location.pathname.startsWith('/chat');

  async function remove(id: string) {
    await deleteThread(id).catch(() => undefined);
    if (id === threadId) navigate('/chat');
    refreshThreads();
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-sidebar md:flex">
        <div className="p-3">
          <NavLink
            to="/chat"
            className="hover-elevate bordered flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
          >
            <Plus className="size-4" />
            New chat
          </NavLink>
        </div>

        <nav className="flex flex-col px-3 pb-2">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/chat'}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-sm transition-colors',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        {onChat && (
          <div className="flex min-h-0 flex-1 flex-col">
            <p className="label px-6 pb-2 pt-4">Recent</p>

            {threads.length === 0 ? (
              <p className="px-6 text-sm text-muted-foreground">Nothing saved yet.</p>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
                {threads.map((thread) => (
                  <div key={thread._id} className="group flex items-start gap-1">
                    <NavLink
                      to={`/chat/${thread._id}`}
                      data-selected={thread._id === threadId}
                      className={({ isActive }) =>
                        cn(
                          'hover-elevate flex min-w-0 flex-1 items-start gap-2 rounded-md px-3 py-2 text-sm',
                          isActive ? 'text-foreground' : 'text-muted-foreground',
                        )
                      }
                    >
                      <MessageSquare className="mt-0.5 size-3.5 shrink-0 opacity-60" />
                      <span className="line-clamp-2 leading-snug">{thread.title}</span>
                    </NavLink>
                    <button
                      type="button"
                      onClick={() => void remove(thread._id)}
                      aria-label={`Delete "${thread.title}"`}
                      className="mt-2 rounded-sm p-1 text-muted-foreground opacity-0 transition-opacity hover:text-critical focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* The identity at the foot of the rail is now the way into the account — where
            a signed-in app usually puts it, and the only thing on screen that was already
            about who you are. */}
        <Link
          to="/account"
          className="hover-elevate mt-auto block border-t border-border p-3"
          data-selected={location.pathname === '/account'}
        >
          <span className="truncate block font-mono text-xs text-muted-foreground">
            {session.user.email}
          </span>
          <span className="label mt-0.5 block">Account and settings</span>
        </Link>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-none items-center gap-4 border-b border-border px-3 py-2">
          <span className="font-display text-sm font-semibold">
            {/* Longest matching prefix, so a nested route like /reports/:id inherits its
                section's title instead of falling through to the wrong one. */}
            {TITLES[location.pathname] ??
              Object.entries(TITLES).find(([path]) =>
                location.pathname.startsWith(`${path}/`),
              )?.[1] ??
              (onChat ? 'Chat' : 'Haystack')}
          </span>

          <nav className="flex items-center gap-4 md:hidden">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  cn('text-sm', isActive ? 'text-foreground' : 'text-muted-foreground')
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle theme={theme} onToggle={toggle} />
            <button
              type="button"
              onClick={() => void signOut()}
              className="hover-elevate rounded-md px-2 py-1 text-sm text-muted-foreground"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="stream">
          <Outlet context={{ refreshThreads } satisfies ShellContext} />
        </main>
      </div>
    </div>
  );
}
