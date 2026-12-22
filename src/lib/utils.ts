import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { CandidateStatus, RecommendationLevel } from '../../shared/types.ts';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCandidateName(
  candidate: { id: string; name: string },
  blindMode: boolean
): string {
  if (!blindMode) return candidate.name;
  return `Candidate #${candidate.id.slice(-4).toUpperCase()}`;
}

export function formatCandidateEmail(email: string, blindMode: boolean): string {
  return blindMode ? 'Redacted (Blind Mode)' : email;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getScoreColor(score: number): string {
  if (score >= 80) return '#F5C451'; // Royal Gold
  if (score >= 60) return '#A855F7'; // Royal Violet
  if (score >= 40) return '#22D3EE'; // Quantum Cyan
  return '#64748B'; // Slate
}

export function getScoreLabel(score: number): string {
  if (score >= 80) return 'Top Match';
  if (score >= 60) return 'Strong Potential';
  if (score >= 40) return 'Partial Match';
  return 'Low Alignment';
}

export function getStatusLabel(status: CandidateStatus): string {
  switch (status) {
    case 'new':
      return 'New';
    case 'screened':
      return 'Screened';
    case 'shortlisted':
      return 'Shortlisted';
    case 'hold':
      return 'On Hold';
    case 'rejected':
      return 'Rejected';
    case 'hired':
      return 'Hired';
    default:
      return status;
  }
}

export function getStatusColorClass(status: CandidateStatus): string {
  switch (status) {
    case 'shortlisted':
    case 'hired':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'hold':
      return 'text-amber-600 dark:text-amber-400';
    case 'rejected':
      return 'text-rose-600 dark:text-rose-400';
    case 'screened':
      return 'text-cyan-700 dark:text-cyan-400';
    default:
      return 'text-[var(--qh-text-muted)]';
  }
}

export function getRecommendationColorClass(rec: RecommendationLevel): string {
  switch (rec) {
    case 'Strong Fit':
      return 'text-amber-700 dark:text-[#F5C451]';
    case 'Potential Fit':
      return 'text-violet-700 dark:text-[#A855F7]';
    case 'Not a Fit':
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
