import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Files, MessageSquare, Settings } from 'lucide-react';
import { useSession } from '@/lib/auth-client.ts';

/**
 * Where you land after signing in.
 *
 * Deliberately a short page rather than a dashboard. Four destinations, named and
 * described in a line each — someone who has not used this before should be able to tell
 * which one they want without opening any of them. Numbers and recent activity are not
 * here on purpose: they would need their own requests, and a landing page that waits on
 * the network before it says anything is worse than one that is instantly useful.
 */

const DESTINATIONS = [
  {
    to: '/chat',
    label: 'Chat',
    icon: MessageSquare,
    blurb: 'Ask a question and get an answer with every claim linked to the filing it came from.',
  },
  {
    to: '/filings',
    label: 'Filings',
    icon: FileText,
    blurb: 'Browse and search the filings in the corpus, and read any of them in full.',
  },
  {
    to: '/reports',
    label: 'Reports',
    icon: Files,
    blurb: 'Reports you have written, with their share links and passcodes.',
  },
  {
    to: '/account',
    label: 'Account settings',
    icon: Settings,
    blurb: 'Your name, the theme, and the defaults new questions start from.',
  },
];

export function HomePage() {
  const { data: session } = useSession();
  const user = session?.user as { firstName?: string; name?: string } | undefined;
  // `firstName` is the field the account page writes; `name` is Better Auth's own, and is
  // the only one set on an account created by the seed script.
  const first = user?.firstName?.trim() || user?.name?.trim().split(/\s+/)[0] || '';

  useEffect(() => {
    document.title = 'Haystack';
  }, []);

  return (
    <div className="stream">
      <div className="measure mx-auto space-y-8 px-4 py-10">
        <header>
          <p className="label">Haystack</p>
          <h1 className="mt-2 text-2xl">{first ? `Welcome back, ${first}.` : 'Welcome back.'}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Research the record, with the record attached. Start anywhere.
          </p>
        </header>

        <nav aria-label="Sections" className="grid gap-3 sm:grid-cols-2">
          {DESTINATIONS.map(({ to, label, icon: Icon, blurb }) => (
            <Link key={to} to={to} className="hover-elevate card block p-5">
              <span className="flex items-center gap-2.5">
                <Icon aria-hidden="true" className="size-4 text-primary" />
                <span className="font-display text-sm font-semibold">{label}</span>
              </span>
              <span className="mt-2 block text-sm text-muted-foreground">{blurb}</span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
