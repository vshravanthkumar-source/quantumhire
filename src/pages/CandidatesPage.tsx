import { useEffect, useMemo, useState } from 'react';
import { Search, Download, Trash2, GitCompare, X, Save, Play } from 'lucide-react';
import type { Candidate, CandidateStatus, Job, UserRole } from '../../shared/types.ts';
import { api, ApiError, downloadAuthenticatedFile, type CandidateListItem } from '../lib/api.ts';
import {
  formatCandidateEmail,
  formatCandidateName,
  formatFileSize,
  getStatusColorClass,
  getStatusLabel,
} from '../lib/utils.ts';
import { ScoreRing } from '../components/ScoreRing.tsx';
import { useToast } from '../components/ToastProvider.tsx';

interface CandidatesPageProps {
  items: CandidateListItem[];
  jobs: Job[];
  blindMode: boolean;
  compact: boolean;
  userRole: UserRole;
  initialCandidateId?: string;
  onRefresh: () => Promise<void>;
  onCompare: (candidateIds: string[]) => void;
  onRunScreening: (jobId: string, candidateIds: string[]) => void;
  onAskAboutCandidate: (candidateId: string, name: string) => void;
}

export function CandidatesPage({
  items,
  jobs,
  blindMode,
  compact,
  userRole,
  initialCandidateId,
  onRefresh,
  onCompare,
  onRunScreening,
  onAskAboutCandidate,
}: CandidatesPageProps) {
  const { notify } = useToast();
  const canEdit = userRole === 'admin' || userRole === 'recruiter';
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'score' | 'experience' | 'recent'>('score');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeCandidate, setActiveCandidate] = useState<Candidate | null>(null);
  const [screenJobId, setScreenJobId] = useState<string>(jobs[0]?.id ?? '');
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<CandidateStatus>('screened');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialCandidateId) {
      const match = items.find((i) => i.candidate.id === initialCandidateId);
      if (match) {
        setActiveCandidate(match.candidate);
        setNotesDraft(match.candidate.notes);
        setStatusDraft(match.candidate.status);
      }
    }
  }, [initialCandidateId, items]);

  const allSkills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const s of item.candidate.profile.skills) {
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([s]) => s);
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => {
        if (statusFilter !== 'all' && item.candidate.status !== statusFilter) return false;
        if (skillFilter !== 'all' && !item.candidate.profile.skills.includes(skillFilter)) return false;
        if (!q) return true;
        return (
          formatCandidateName(item.candidate, blindMode).toLowerCase().includes(q) ||
          formatCandidateEmail(item.candidate.email, blindMode).toLowerCase().includes(q) ||
          item.candidate.profile.skills.some((s) => s.toLowerCase().includes(q)) ||
          item.candidate.profile.summary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'score') return (b.bestScreening?.overallScore ?? -1) - (a.bestScreening?.overallScore ?? -1);
        if (sortBy === 'experience') return b.candidate.profile.totalYearsExperience - a.candidate.profile.totalYearsExperience;
        return b.candidate.createdAt.localeCompare(a.candidate.createdAt);
      });
  }, [items, query, statusFilter, skillFilter, sortBy, blindMode]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openDetail = (c: Candidate) => {
    setActiveCandidate(c);
    setNotesDraft(c.notes);
    setStatusDraft(c.status);
  };

  const handleSaveDetail = async () => {
    if (!activeCandidate) return;
    setSaving(true);
    try {
      const { candidate } = await api.updateCandidate(activeCandidate.id, {
        notes: notesDraft,
        status: statusDraft,
      });
      setActiveCandidate(candidate);
      await onRefresh();
      notify('Candidate record updated.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Candidate) => {
    try {
      await api.deleteCandidate(c.id);
      if (activeCandidate?.id === c.id) setActiveCandidate(null);
      setSelectedIds((prev) => prev.filter((x) => x !== c.id));
      await onRefresh();
      notify(`Deleted ${formatCandidateName(c, blindMode)}.`, 'info');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleDownloadResume = async (c: Candidate) => {
    try {
      await downloadAuthenticatedFile(`/candidates/${c.id}/resume`, c.fileName);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Download failed.', 'error');
    }
  };

  const rowPad = compact ? 'py-2' : 'py-3.5';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--qh-border)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">Candidates</h2>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            Search, filter, inspect parsed profiles, and launch screening or side-by-side comparisons.
            {blindMode ? ' Blind Screening Mode is active — names and contact details are hidden.' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadAuthenticatedFile('/export/results.csv', 'quantum-hire-candidates.csv').catch((err) =>
              notify(err instanceof Error ? err.message : 'Export failed.', 'error')
            )
          }
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--qh-border-strong)] bg-[var(--qh-surface)] px-4 py-2 text-sm font-medium text-[var(--qh-text)] hover:border-[var(--qh-accent)] whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--qh-text-subtle)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, skill, or summary..."
            className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] py-2 pl-9 pr-3 text-sm text-[var(--qh-text)] placeholder:text-[var(--qh-text-subtle)] focus:border-[var(--qh-accent)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] px-3 py-2 text-xs text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="new">New</option>
            <option value="screened">Screened</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="hold">On Hold</option>
            <option value="rejected">Rejected</option>
            <option value="hired">Hired</option>
          </select>

          <select
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            aria-label="Filter by skill"
            className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] px-3 py-2 text-xs text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="all">All skills</option>
            {allSkills.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'score' | 'experience' | 'recent')}
            aria-label="Sort candidates"
            className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] px-3 py-2 text-xs text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="score">Sort: Match Score</option>
            <option value="experience">Sort: Experience</option>
            <option value="recent">Sort: Most Recent</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Strip */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--qh-accent)]/40 bg-[var(--qh-accent-soft)] px-4 py-3 text-sm">
          <span className="font-medium text-[var(--qh-text)]">
            {selectedIds.length} candidate{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length >= 2 && selectedIds.length <= 4 && (
              <button
                type="button"
                onClick={() => onCompare(selectedIds)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--qh-surface)] px-3 py-1.5 text-xs font-medium text-[var(--qh-text)] hover:text-[var(--qh-accent)]"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Compare ({selectedIds.length})</span>
              </button>
            )}
            {canEdit && jobs.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={screenJobId}
                  onChange={(e) => setScreenJobId(e.target.value)}
                  className="rounded-lg border border-[var(--qh-border)] bg-[var(--qh-surface)] px-2.5 py-1.5 text-xs text-[var(--qh-text)]"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onRunScreening(screenJobId, selectedIds)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--qh-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--qh-accent-contrast)]"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Screen Selected</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl qh-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--qh-border)] text-xs font-medium text-[var(--qh-text-subtle)]">
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all visible candidates"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={(e) =>
                    setSelectedIds(e.target.checked ? filtered.map((f) => f.candidate.id) : [])
                  }
                  className="h-4 w-4 accent-[var(--qh-accent)]"
                />
              </th>
              <th className="px-3 py-3">Candidate</th>
              <th className="px-3 py-3">Top Skills</th>
              <th className="px-3 py-3 text-right">Experience</th>
              <th className="px-3 py-3 text-center">Match</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--qh-border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-[var(--qh-text-muted)]">
                  No candidates match your search criteria.
                </td>
              </tr>
            ) : (
              filtered.map(({ candidate, bestScreening }) => {
                const displayName = formatCandidateName(candidate, blindMode);
                return (
                  <tr
                    key={candidate.id}
                    className="transition-colors hover:bg-[var(--qh-surface-muted)]/50"
                  >
                    <td className={`px-4 ${rowPad}`}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(candidate.id)}
                        onChange={() => toggleSelect(candidate.id)}
                        aria-label={`Select ${displayName}`}
                        className="h-4 w-4 accent-[var(--qh-accent)]"
                      />
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <button
                        type="button"
                        onClick={() => openDetail(candidate)}
                        className="text-left hover:underline"
                      >
                        <p className="font-semibold text-[var(--qh-text)]">{displayName}</p>
                        <p className="text-xs text-[var(--qh-text-subtle)]">
                          {formatCandidateEmail(candidate.email, blindMode)}
                        </p>
                      </button>
                    </td>
                    <td className={`px-3 ${rowPad} max-w-[260px]`}>
                      <p className="truncate text-xs text-[var(--qh-text-muted)]">
                        {candidate.profile.skills.slice(0, 5).join(' · ') || 'No skills extracted'}
                      </p>
                    </td>
                    <td className={`px-3 ${rowPad} text-right font-mono text-xs text-[var(--qh-text)] tabular-nums`}>
                      {candidate.profile.totalYearsExperience} yrs
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <div className="flex justify-center">
                        {bestScreening ? (
                          <ScoreRing score={bestScreening.overallScore} size={40} strokeWidth={3.5} />
                        ) : (
                          <span className="text-xs text-[var(--qh-text-subtle)]">—</span>
                        )}
                      </div>
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <span className={`text-xs font-medium ${getStatusColorClass(candidate.status)}`}>
                        {getStatusLabel(candidate.status)}
                      </span>
                    </td>
                    <td className={`px-4 ${rowPad} text-right`}>
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDetail(candidate)}
                          className="text-xs font-medium text-[var(--qh-accent)] hover:underline whitespace-nowrap"
                        >
                          Profile
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDelete(candidate)}
                            aria-label={`Delete ${displayName}`}
                            className="rounded-lg p-1.5 text-[var(--qh-text-subtle)] hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Candidate Detail Drawer */}
      {activeCandidate && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Candidate profile"
          onClick={() => setActiveCandidate(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-[var(--qh-border)] bg-[var(--qh-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--qh-border)] pb-4">
              <div>
                <h3 className="qh-font-display text-2xl font-bold text-[var(--qh-text)]">
                  {formatCandidateName(activeCandidate, blindMode)}
                </h3>
                <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
                  {formatCandidateEmail(activeCandidate.email, blindMode)} ·{' '}
                  {blindMode ? 'Redacted' : activeCandidate.phone} ·{' '}
                  {activeCandidate.profile.totalYearsExperience} yrs exp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCandidate(null)}
                aria-label="Close profile drawer"
                className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-[var(--qh-text-subtle)]">Summary</h4>
                <p className="text-sm leading-relaxed text-[var(--qh-text)]">
                  {activeCandidate.profile.summary}
                </p>
              </div>

              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-[var(--qh-text-subtle)]">Extracted Skills</h4>
                <p className="text-sm leading-relaxed text-[var(--qh-text)]">
                  {activeCandidate.profile.skills.join(' · ') || 'None extracted'}
                </p>
              </div>

              {activeCandidate.profile.experience.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold text-[var(--qh-text-subtle)]">Experience</h4>
                  <div className="space-y-4">
                    {activeCandidate.profile.experience.map((exp, idx) => (
                      <div key={idx} className="border-t border-[var(--qh-border)] pt-3 first:border-t-0 first:pt-0">
                        <p className="text-sm font-semibold text-[var(--qh-text)]">
                          {exp.title} — {exp.company}
                        </p>
                        <p className="text-xs text-[var(--qh-text-subtle)]">
                          {exp.start} to {exp.end} ({exp.durationMonths} months)
                        </p>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                          {exp.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeCandidate.profile.education.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold text-[var(--qh-text-subtle)]">Education</h4>
                  <div className="space-y-2 text-sm">
                    {activeCandidate.profile.education.map((edu, idx) => (
                      <div key={idx}>
                        <p className="font-medium text-[var(--qh-text)]">
                          {edu.degree} in {edu.field}
                        </p>
                        <p className="text-xs text-[var(--qh-text-muted)]">
                          {edu.institution} · {edu.year}
                          {edu.grade ? ` · ${edu.grade}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-[var(--qh-border)] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[var(--qh-text-subtle)]">Recruiter status &amp; notes</h4>
                  <button
                    type="button"
                    onClick={() =>
                      onAskAboutCandidate(
                        activeCandidate.id,
                        formatCandidateName(activeCandidate, blindMode)
                      )
                    }
                    className="text-xs font-medium text-[var(--qh-accent)] hover:underline"
                  >
                    Ask assistant about candidate
                  </button>
                </div>
                <select
                  disabled={!canEdit}
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value as CandidateStatus)}
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                >
                  <option value="new">New</option>
                  <option value="screened">Screened</option>
                  <option value="shortlisted">Shortlisted</option>
                  <option value="hold">On Hold</option>
                  <option value="rejected">Rejected</option>
                  <option value="hired">Hired</option>
                </select>
                <textarea
                  disabled={!canEdit}
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Add interview notes or follow-up details..."
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadResume(activeCandidate)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      Download resume ({formatFileSize(activeCandidate.fileSizeBytes)})
                    </span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveDetail}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-xs font-semibold text-[var(--qh-accent-contrast)] disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Notes'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="border-t border-[var(--qh-border)] pt-4">
                <h4 className="mb-2 text-xs font-semibold text-[var(--qh-text-subtle)]">Extracted resume text</h4>
                <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[var(--qh-surface-muted)] p-3 font-mono text-xs leading-relaxed text-[var(--qh-text-muted)]">
                  {activeCandidate.rawText}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
