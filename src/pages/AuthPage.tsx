import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Eye, EyeOff, Loader2, Moon, Sun, ShieldCheck, Scale, Layers } from 'lucide-react';
import { api, ApiError, type AuthResponse } from '../lib/api.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { OrbitGlobeCanvas } from '../components/OrbitGlobeCanvas.tsx';

interface AuthPageProps {
  onAuthenticated: (data: AuthResponse) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const PREVIEW_CHIPS = [
  { label: 'Sample resume', delay: '0s' },
  { label: '92% sample match', delay: '0.7s' },
  { label: 'Python skill', delay: '1.4s' },
];

export function AuthPage({ onAuthenticated, isDark, onToggleTheme }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('demo@quantumhire.ai');
  const [password, setPassword] = useState('Demo@123');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0 });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response =
        mode === 'login'
          ? await api.login(email.trim(), password)
          : await api.register({
              name: name.trim(),
              email: email.trim(),
              password,
              title: title.trim() || undefined,
            });
      onAuthenticated(response);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (roleEmail: string, rolePass: string) => {
    setMode('login');
    setEmail(roleEmail);
    setPassword(rolePass);
    setError(null);
  };

  const handleCardMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setCardTilt({
      rx: (0.5 - y) * 14, // up to ±7 degrees
      ry: (x - 0.5) * 14,
    });
  };

  const resetCardTilt = () => setCardTilt({ rx: 0, ry: 0 });

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden bg-[#10061f] text-[#fff8ea]"
      style={{
        backgroundImage: isDark
          ? 'radial-gradient(ellipse 68% 60% at 6% 4%, rgba(74, 20, 107, 0.78), transparent 62%), radial-gradient(ellipse 64% 58% at 95% 96%, rgba(11, 74, 87, 0.78), transparent 62%)'
          : 'var(--qh-bg-radial)',
        backgroundColor: isDark ? '#10061f' : 'var(--qh-bg)',
        color: isDark ? '#fff8ea' : 'var(--qh-text)',
      }}
    >
      <OrbitGlobeCanvas />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <BrandLogo size="md" />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#f5cf7a]/25 bg-[#1a0c2e]/70 text-[#f5cf7a] backdrop-blur-md transition-colors hover:border-[#7ff3e1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ff3e1]"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="my-auto grid grid-cols-1 items-stretch gap-10 py-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero Column */}
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-center lg:col-span-7"
          >
            <p className="mb-3 text-sm font-medium tracking-wide text-[#7ff3e1]">
              Royal Quantum Orbit
            </p>
            <h1 className="qh-font-display qh-gold-shimmer max-w-2xl text-balance text-4xl font-bold leading-[1.12] tracking-tight sm:text-5xl">
              Screen every candidate with verifiable evidence, not guesswork.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--qh-text-muted)]">
              Quantum Hire pairs structured resume extraction and deterministic weighted scoring
              with a context-aware recruitment assistant — keeping every final decision firmly in
              human hands.
            </p>

            {/* Three floating glass chips */}
            <div className="mt-7 flex flex-wrap gap-3">
              {PREVIEW_CHIPS.map((chip) => (
                <span
                  key={chip.label}
                  style={{ animationDelay: chip.delay }}
                  className="qh-chip-float inline-flex items-center rounded-xl border border-[#f5cf7a]/28 bg-[#1f0e38]/60 px-3.5 py-2 text-xs font-medium text-[#fff8ea] shadow-lg backdrop-blur-md"
                >
                  {chip.label}
                </span>
              ))}
            </div>

            <div className="mt-9 grid grid-cols-1 gap-5 border-t border-[var(--qh-border)] pt-7 sm:grid-cols-3">
              <div>
                <ShieldCheck className="mb-2 h-5 w-5 text-[#f5cf7a]" />
                <h2 className="text-sm font-semibold text-[var(--qh-text)]">Bias-reduced scoring</h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                  Anonymizes names and protected attributes prior to evaluation.
                </p>
              </div>
              <div>
                <Scale className="mb-2 h-5 w-5 text-[#7ff3e1]" />
                <h2 className="text-sm font-semibold text-[var(--qh-text)]">Weighted math</h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                  Adjust category sliders to recalculate rankings deterministically.
                </p>
              </div>
              <div>
                <Layers className="mb-2 h-5 w-5 text-[#b25cff]" />
                <h2 className="text-sm font-semibold text-[var(--qh-text)]">Evidence citations</h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                  Every matched skill links directly to a quote from the resume.
                </p>
              </div>
            </div>
          </motion.section>

          {/* Right Tilting Glass Card with Rotating Gold-Aqua Border */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-center lg:col-span-5"
          >
            <div
              onMouseMove={handleCardMove}
              onMouseLeave={resetCardTilt}
              style={{
                transform: `perspective(1100px) rotateX(${cardTilt.rx}deg) rotateY(${cardTilt.ry}deg)`,
                transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="qh-orbit-border"
            >
              <div className="qh-orbit-border-inner p-6 sm:p-8">
                <div className="mb-6 flex rounded-xl bg-[var(--qh-surface-muted)] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-[#f5cf7a] text-[#10061f] shadow-sm font-semibold'
                        : 'text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                      setEmail('');
                      setPassword('');
                    }}
                    className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-[#f5cf7a] text-[#10061f] shadow-sm font-semibold'
                        : 'text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === 'register' && (
                    <>
                      <div>
                        <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">
                          Full name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Meera Nair"
                          className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] transition-shadow"
                        />
                      </div>
                      <div>
                        <label htmlFor="auth-title" className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">
                          Role title (optional)
                        </label>
                        <input
                          id="auth-title"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Senior Technical Recruiter"
                          className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] transition-shadow"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">
                      Work email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] transition-shadow"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 6 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                        className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 pr-11 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] transition-shadow"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--qh-text-muted)] transition-colors hover:text-[#7ff3e1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ff3e1]"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <p role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-300">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="qh-btn-gold inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ff3e1]"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{mode === 'login' ? 'Signing In...' : 'Creating Account...'}</span>
                      </>
                    ) : (
                      <>
                        <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-6 border-t border-[var(--qh-border)] pt-5">
                  <p className="mb-3 text-xs text-[var(--qh-text-subtle)]">
                    Explore with pre-seeded demo workspace
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => quickFill('demo@quantumhire.ai', 'Demo@123')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5cf7a]/30 bg-[#f5cf7a]/10 px-3 py-1.5 text-xs font-medium text-[var(--qh-text)] transition-colors hover:border-[#7ff3e1]"
                    >
                      <Check className="h-3.5 w-3.5 text-[#f5cf7a]" />
                      <span>Recruiter Demo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickFill('admin@quantumhire.ai', 'Admin@123')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--qh-text)] transition-colors hover:border-[#7ff3e1]"
                    >
                      <span>Admin Demo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickFill('viewer@quantumhire.ai', 'View@123')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--qh-text)] transition-colors hover:border-[#7ff3e1]"
                    >
                      <span>Viewer (Read-Only)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--qh-border)] pt-4 text-xs text-[var(--qh-text-subtle)]">
          <span>Quantum Hire</span>
          <span>Evidence-based hiring · Human-in-the-loop screening</span>
        </footer>
      </div>
    </div>
  );
}
