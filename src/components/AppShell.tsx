import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  Upload,
  Users,
  CheckSquare,
  GitCompare,
  MessageSquare,
  Settings,
  Search,
  Moon,
  Sun,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type { AIStatusInfo, UserPublic } from '../../shared/types.ts';
import type { PageId } from './CommandPalette.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { cn } from '../lib/utils.ts';

interface AppShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  user: UserPublic;
  aiStatus: AIStatusInfo | null;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'jobs', label: 'Job Roles', shortLabel: 'Jobs', icon: Briefcase },
  { id: 'upload', label: 'Upload Resumes', shortLabel: 'Upload', icon: Upload },
  { id: 'candidates', label: 'Candidates', shortLabel: 'People', icon: Users },
  { id: 'screening', label: 'Screening Results', shortLabel: 'Scores', icon: CheckSquare },
  { id: 'compare', label: 'Compare Studio', shortLabel: 'Compare', icon: GitCompare },
  { id: 'assistant', label: 'AI Assistant', shortLabel: 'Chat', icon: MessageSquare },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export function AppShell({
  activePage,
  onNavigate,
  user,
  aiStatus,
  isDark,
  onToggleTheme,
  onOpenSearch,
  onLogout,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const currentTitle = NAV_ITEMS.find((i) => i.id === activePage)?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-screen w-full bg-[var(--qh-bg)] text-[var(--qh-text)]">
      {/* Desktop Collapsible Glass Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r border-[var(--qh-border)] bg-[var(--qh-glass-bg)] backdrop-blur-xl transition-[width] duration-200 md:flex',
          collapsed ? 'w-[76px]' : 'w-[252px]'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--qh-border)] px-4">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex min-w-0 items-center text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ff3e1]"
          >
            <BrandLogo size="sm" showWordmark={!collapsed} />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--qh-text-muted)] transition-colors hover:bg-[var(--qh-surface-muted)] hover:text-[#f5cf7a] lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 whitespace-nowrap',
                  active
                    ? 'bg-[#f5cf7a]/14 text-[#f5cf7a]'
                    : 'text-[var(--qh-text-muted)] hover:translate-x-1 hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]',
                  collapsed && 'justify-center px-0 hover:translate-x-0'
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#f5cf7a]"
                    style={{ boxShadow: '0 0 12px rgba(245, 207, 122, 0.7)' }}
                  />
                )}
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--qh-border)] p-3">
          <div className={cn('flex items-center gap-2.5 rounded-xl px-2 py-2', collapsed && 'justify-center px-0')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#f5cf7a]/35 bg-[#f5cf7a]/14 text-xs font-semibold text-[#f5cf7a]">
              {user.initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--qh-text)]">{user.name}</p>
                <p className="truncate text-xs capitalize text-[var(--qh-text-subtle)]">{user.role}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? 'Sign out' : undefined}
            className={cn(
              'mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--qh-text-muted)] transition-all hover:translate-x-1 hover:bg-[var(--qh-surface-muted)] hover:text-rose-400',
              collapsed && 'justify-center px-0 hover:translate-x-0'
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Region */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--qh-border)] bg-[var(--qh-glass-bg)] px-4 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="md:hidden">
              <BrandLogo size="sm" showWordmark={false} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-[var(--qh-text-muted)]">
                <span className="hidden sm:inline">Quantum Hire</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <h1 className="qh-heading-gold truncate text-lg font-bold">{currentTitle}</h1>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Quick search"
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 text-xs text-[var(--qh-text-muted)] transition-colors hover:text-[var(--qh-text)] whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden rounded border border-[var(--qh-border)] px-1 font-mono text-[10px] sm:inline">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)] transition-colors hover:text-[var(--qh-text)]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)] transition-colors hover:text-rose-500 md:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {aiStatus && !aiStatus.configured && (
          <div className="border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 sm:px-6">
            AI features are paused because <code className="font-mono">GEMINI_API_KEY</code> is not set in environment secrets. Pre-seeded data, job management, comparison, and scoring weight controls remain fully functional.
          </div>
        )}

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (compact single row <= 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-[var(--qh-border)] bg-[var(--qh-surface)]/95 px-1 backdrop-blur-md md:hidden"
      >
        {NAV_ITEMS.filter((i) => ['dashboard', 'jobs', 'upload', 'screening', 'settings'].includes(i.id)).map(
          (item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium',
                  active ? 'text-[var(--qh-accent)]' : 'text-[var(--qh-text-muted)]'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          }
        )}
      </nav>
    </div>
  );
}
