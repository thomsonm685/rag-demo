import { Link, NavLink } from 'react-router-dom';
import { Logo } from '@/components/Logo.tsx';
import { ThemeToggle } from '@/components/ThemeToggle.tsx';
import { useTheme } from '@/lib/theme.ts';
import { cn } from '@/lib/utils.ts';

const LINKS = [
  { to: '/overview', label: 'Overview' },
  { to: '/pitch', label: 'Project' },
  { to: '/docs', label: 'Technical' },
];

/** Shared by the three public pages, so their headers cannot drift apart. */
export function PublicNav() {
  const { theme, toggle } = useTheme();

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
        <Link to="/overview">
          <Logo className="text-base" />
        </Link>

        <nav className="hidden items-center gap-5 sm:flex">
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

        <div className="ml-auto flex items-center gap-4">
          <ThemeToggle theme={theme} onToggle={toggle} />
          <Link
            to="/login"
            className="hover-elevate rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
