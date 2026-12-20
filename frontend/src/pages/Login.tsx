import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation, Navigate } from 'react-router-dom';
import { signIn, useSession } from '@/lib/auth-client.ts';
import { ThemeToggle } from '@/components/ThemeToggle.tsx';
import { Logo } from '@/components/Logo.tsx';
import { useTheme } from '@/lib/theme.ts';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';

/**
 * Sign in. Better Auth sets an httpOnly session cookie.
 *
 * No registration form: accounts are issued with `npm run seed:user`. Removing the form is
 * the visible half — the server sets `disableSignUp`, which is what actually enforces it.
 */
export function LoginPage() {
  const { data: session, isPending } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggle } = useTheme();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = (location.state as { from?: string } | null)?.from ?? '/home';

  if (!isPending && session) return <Navigate to={next} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const result = await signIn.email({ email: form.email, password: form.password });

    setBusy(false);
    if (result.error) {
      // Not distinguishing "no such account" from "wrong password" — that difference tells
      // an attacker which addresses are registered.
      setError('That email and password do not match an account.');
      return;
    }
    navigate(next, { replace: true });
  }

  return (
    <div className="min-h-screen">
      <div className="absolute right-6 top-5">
        <ThemeToggle theme={theme} onToggle={toggle} />
      </div>

      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16">
        <div className="space-y-3">
          <Logo className="text-4xl" />
          <p className="text-muted-foreground">
            Research the record, with the record attached. Every answer cites the 10-K or 10-Q it
            came from.
          </p>
        </div>

        <form onSubmit={submit} className="mt-10 space-y-5 border-t border-border pt-8">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          Accounts are issued by the administrator.
        </p>
      </main>
    </div>
  );
}
