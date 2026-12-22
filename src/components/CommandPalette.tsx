import { useEffect, useMemo, useRef, useState } from 'react';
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
  X,
} from 'lucide-react';
import type { Candidate, Job } from '../../shared/types.ts';
import { formatCandidateName } from '../lib/utils.ts';

export type PageId =
  | 'dashboard'
  | 'jobs'
  | 'upload'
  | 'candidates'
  | 'screening'
  | 'compare'
  | 'assistant'
  | 'settings';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageId, context?: { jobId?: string; candidateId?: string }) => void;
  jobs: Job[];
  candidates: Candidate[];
  blindMode: boolean;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'jobs', label: 'Job Roles', icon: Briefcase },
  { id: 'upload', label: 'Upload Resumes', icon: Upload },
  { id: 'candidates', label: 'Candidates', icon: Users },
  { id: 'screening', label: 'Screening Results', icon: CheckSquare },
  { id: 'compare', label: 'Compare Candidates', icon: GitCompare },
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  jobs,
  candidates,
  blindMode,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = NAV_ITEMS.filter((item) => !q || item.label.toLowerCase().includes(q));
    const matchedJobs = jobs
      .filter((j) => !q || j.title.toLowerCase().includes(q) || j.department.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedCandidates = candidates
      .filter(
        (c) =>
          !q ||
          formatCandidateName(c, blindMode).toLowerCase().includes(q) ||
          c.profile.skills.some((s) => s.toLowerCase().includes(q))
      )
      .slice(0, 6);
    return { pages, matchedJobs, matchedCandidates };
  }, [query, jobs, candidates, blindMode]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 p-4 pt-20 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl qh-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--qh-border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--qh-text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, job role, candidate, or skill..."
            className="w-full bg-transparent text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-lg p-1 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {results.pages.length > 0 && (
            <div className="mb-3">
              <div className="px-3 py-1.5 text-xs font-medium text-[var(--qh-text-subtle)]">
                Navigation
              </div>
              {results.pages.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[var(--qh-text)] hover:bg-[var(--qh-surface-muted)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--qh-text-muted)]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {results.matchedJobs.length > 0 && (
            <div className="mb-3">
              <div className="px-3 py-1.5 text-xs font-medium text-[var(--qh-text-subtle)]">
                Job Roles
              </div>
              {results.matchedJobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    onNavigate('screening', { jobId: job.id });
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--qh-surface-muted)]"
                >
                  <span className="truncate font-medium text-[var(--qh-text)]">{job.title}</span>
                  <span className="ml-3 shrink-0 text-xs text-[var(--qh-text-muted)]">
                    {job.department}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedCandidates.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-xs font-medium text-[var(--qh-text-subtle)]">
                Candidates
              </div>
              {results.matchedCandidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    onNavigate('candidates', { candidateId: cand.id });
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--qh-surface-muted)]"
                >
                  <span className="truncate font-medium text-[var(--qh-text)]">
                    {formatCandidateName(cand, blindMode)}
                  </span>
                  <span className="ml-3 shrink-0 text-xs text-[var(--qh-text-muted)] tabular-nums">
                    {cand.profile.totalYearsExperience} yrs
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.pages.length === 0 &&
            results.matchedJobs.length === 0 &&
            results.matchedCandidates.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-[var(--qh-text-muted)]">
                No matches found for &ldquo;{query}&rdquo;.
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
