import { useEffect, useMemo, useState } from 'react';
import { Play, Download, X, CheckCircle2, AlertTriangle, HelpCircle, GitCompare } from 'lucide-react';
import type { Job, UserRole } from '../../shared/types.ts';
import {
  api,
  ApiError,
  downloadAuthenticatedFile,
  type CandidateListItem,
  type ScreeningResultWithRefs,
} from '../lib/api.ts';
import {
  formatCandidateName,
  getRecommendationColorClass,
  getStatusColorClass,
  getStatusLabel,
} from '../lib/utils.ts';
import { ScoreRing } from '../components/ScoreRing.tsx';
import { useToast } from '../components/ToastProvider.tsx';

interface ScreeningPageProps {
  jobs: Job[];
  candidates: CandidateListItem[];
  results: ScreeningResultWithRefs[];
  blindMode: boolean;
  compact: boolean;
  userRole: UserRole;
  initialJobId?: string;
  initialCandidateId?: string;
  screeningProgress: {
    active: boolean;
    completed: number;
    total: number;
    currentCandidate: string;
  } | null;
  onRunScreening: (jobId: string, candidateIds: string[]) => void;
  onRefresh: () => Promise<void>;
  onCompare: (candidateIds: string[]) => void;
  onAskAssistant: (prompt: string) => void;
}

export function ScreeningPage({
  jobs,
  candidates,
  results,
  blindMode,
  compact,
  userRole,
  initialJobId,
  initialCandidateId,
  screeningProgress,
  onRunScreening,
  onRefresh,
  onCompare,
  onAskAssistant,
}: ScreeningPageProps) {
  const { notify } = useToast();
  const canEdit = userRole === 'admin' || userRole === 'recruiter';
  const [selectedJobId, setSelectedJobId] = useState<string>(initialJobId || 'all');
  const [activeResult, setActiveResult] = useState<ScreeningResultWithRefs | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);

  useEffect(() => {
    if (initialJobId) setSelectedJobId(initialJobId);
  }, [initialJobId]);

  useEffect(() => {
    if (initialCandidateId) {
      const match = results.find(
        (r) =>
          r.candidateId === initialCandidateId &&
          (selectedJobId === 'all' || r.jobId === selectedJobId)
      );
      if (match) {
        setActiveResult(match);
        setDecisionNote(match.decision?.note ?? match.candidate.notes ?? '');
      }
    }
  }, [initialCandidateId, results, selectedJobId]);

  const filtered = useMemo(() => {
    return results
      .filter((r) => selectedJobId === 'all' || r.jobId === selectedJobId)
      .sort((a, b) => b.overallScore - a.overallScore);
  }, [results, selectedJobId]);

  const handleDecision = async (status: 'shortlisted' | 'hold' | 'rejected') => {
    if (!activeResult) return;
    if (status === 'rejected' && decisionNote.trim().length < 3) {
      notify('Add a brief recruiter note explaining the rejection decision.', 'error');
      return;
    }
    setSavingDecision(true);
    try {
      const { result, candidate } = await api.saveDecision(activeResult.id, status, decisionNote.trim());
      setActiveResult({ ...activeResult, ...result, candidate });
      await onRefresh();
      notify(
        `Marked ${formatCandidateName(activeResult.candidate, blindMode)} as ${getStatusLabel(status)}.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Decision could not be saved.', 'error');
    } finally {
      setSavingDecision(false);
    }
  };

  const handleScreenAll = () => {
    const targetJobId = selectedJobId !== 'all' ? selectedJobId : jobs[0]?.id;
    if (!targetJobId) {
      notify('Create a job role first before running screening.', 'error');
      return;
    }
    const ids = candidates.map((c) => c.candidate.id);
    if (ids.length === 0) {
      notify('Upload at least one resume first.', 'error');
      return;
    }
    onRunScreening(targetJobId, ids);
  };

  const rowPad = compact ? 'py-2.5' : 'py-4';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--qh-border)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">
            Screening Results
          </h2>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            AI suggestions backed by resume evidence — final hiring decisions are always made by a human recruiter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            aria-label="Filter results by job role"
            className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="all">All job roles</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/export/results.csv${selectedJobId !== 'all' ? `?jobId=${selectedJobId}` : ''}`,
                'quantum-hire-screening.csv'
              ).catch((err) => notify(err instanceof Error ? err.message : 'Export failed.', 'error'))
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--qh-border-strong)] bg-[var(--qh-surface)] px-3.5 py-2 text-sm font-medium text-[var(--qh-text)] hover:border-[var(--qh-accent)] whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>CSV</span>
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={Boolean(screeningProgress?.active)}
              onClick={handleScreenAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-sm font-semibold text-[var(--qh-accent-contrast)] disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>{screeningProgress?.active ? 'Screening...' : 'Run AI Screening'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live SSE Screening Progress */}
      {screeningProgress?.active && (
        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="font-medium text-[var(--qh-text)]">
              Screening {screeningProgress.currentCandidate} ({screeningProgress.completed}/{screeningProgress.total})
            </span>
            <span className="font-mono text-xs text-[var(--qh-text-muted)] tabular-nums">
              {Math.round((screeningProgress.completed / Math.max(1, screeningProgress.total)) * 100)}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--qh-surface-muted)]">
            <div
              className="h-full rounded-full bg-[#22D3EE] transition-all duration-300"
              style={{
                width: `${Math.max(4, (screeningProgress.completed / Math.max(1, screeningProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Ranked Leaderboard */}
      <div className="overflow-x-auto rounded-2xl qh-card">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--qh-border)] text-xs font-medium text-[var(--qh-text-subtle)]">
              <th className="w-12 px-4 py-3 text-center">Rank</th>
              <th className="px-3 py-3">Candidate &amp; Role</th>
              <th className="px-3 py-3 text-center">Match Score</th>
              <th className="px-3 py-3">Recommendation</th>
              <th className="px-3 py-3">Matched / Missing</th>
              <th className="px-3 py-3">Recruiter Status</th>
              <th className="px-4 py-3 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--qh-border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-[var(--qh-text-muted)]">
                  No screening evaluations yet for this role. Click &ldquo;Run AI Screening&rdquo; to score candidates.
                </td>
              </tr>
            ) : (
              filtered.map((item, idx) => {
                const name = formatCandidateName(item.candidate, blindMode);
                return (
                  <tr
                    key={item.id}
                    className="cursor-pointer transition-colors hover:bg-[var(--qh-surface-muted)]/50"
                    onClick={() => {
                      setActiveResult(item);
                      setDecisionNote(item.decision?.note ?? item.candidate.notes ?? '');
                    }}
                  >
                    <td className={`px-4 ${rowPad} text-center font-mono text-xs text-[var(--qh-text-subtle)] tabular-nums`}>
                      #{idx + 1}
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <p className="font-semibold text-[var(--qh-text)]">{name}</p>
                      <p className="text-xs text-[var(--qh-text-muted)]">
                        {item.job.title} · {item.candidate.profile.totalYearsExperience} yrs
                      </p>
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <div className="flex justify-center">
                        <ScoreRing score={item.overallScore} size={44} strokeWidth={4} />
                      </div>
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <span className={`text-xs font-semibold ${getRecommendationColorClass(item.recommendation)}`}>
                        {item.recommendation}
                      </span>
                    </td>
                    <td className={`px-3 ${rowPad} max-w-[260px]`}>
                      <p className="truncate text-xs text-[var(--qh-text)]">
                        {item.matchedSkills.length} matched ·{' '}
                        <span className="text-[var(--qh-text-muted)]">
                          {item.missingSkills.length} missing
                        </span>
                      </p>
                      {item.missingSkills.length > 0 && (
                        <p className="mt-0.5 truncate text-[11px] text-[var(--qh-text-subtle)]">
                          Gaps: {item.missingSkills.slice(0, 3).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <span className={`text-xs font-medium ${getStatusColorClass(item.candidate.status)}`}>
                        {getStatusLabel(item.candidate.status)}
                      </span>
                    </td>
                    <td className={`px-4 ${rowPad} text-right`}>
                      <span className="text-xs font-medium text-[var(--qh-accent)]">Inspect</span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Explanation Drawer */}
      {activeResult && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Explainable screening report"
          onClick={() => setActiveResult(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[var(--qh-border)] bg-[var(--qh-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--qh-border)] pb-4">
              <div className="flex items-center gap-4">
                <ScoreRing score={activeResult.overallScore} size={68} strokeWidth={5.5} />
                <div>
                  <h3 className="qh-font-display text-2xl font-bold text-[var(--qh-text)]">
                    {formatCandidateName(activeResult.candidate, blindMode)}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--qh-text-muted)]">
                    {activeResult.job.title} ·{' '}
                    <span className={`font-semibold ${getRecommendationColorClass(activeResult.recommendation)}`}>
                      {activeResult.recommendation}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--qh-text-subtle)]">
                    AI suggestion only — final decision made by recruiter
                    {activeResult.anonymized ? ' · Screened anonymized' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveResult(null)}
                aria-label="Close drawer"
                className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Summary */}
              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-[var(--qh-text-subtle)]">Executive Summary</h4>
                <p className="text-sm leading-relaxed text-[var(--qh-text)]">
                  {activeResult.explanation.summary}
                </p>
              </div>

              {/* Category Bars */}
              <div className="grid grid-cols-1 gap-3 border-t border-[var(--qh-border)] pt-5 sm:grid-cols-2">
                {(['skills', 'experience', 'education', 'fit'] as const).map((cat) => (
                  <div key={cat} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="capitalize font-medium text-[var(--qh-text)]">
                        {cat} ({activeResult.weightsUsed[cat]}% weight)
                      </span>
                      <span className="font-mono font-semibold text-[var(--qh-text)] tabular-nums">
                        {activeResult.categoryScores[cat]}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--qh-surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--qh-accent)]"
                        style={{ width: `${activeResult.categoryScores[cat]}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Strengths & Gaps */}
              <div className="grid grid-cols-1 gap-5 border-t border-[var(--qh-border)] pt-5 sm:grid-cols-2">
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Strengths</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                    {activeResult.explanation.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Gaps &amp; Risks</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--qh-text-muted)]">
                    {[...activeResult.explanation.gaps, ...activeResult.explanation.risks].map((g, i) => (
                      <li key={i}>• {g}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Skill Evidence */}
              {activeResult.explanation.skillEvidence.length > 0 && (
                <div className="border-t border-[var(--qh-border)] pt-5">
                  <h4 className="mb-2.5 text-xs font-semibold text-[var(--qh-text-subtle)]">
                    Requirement Evidence Citations
                  </h4>
                  <div className="divide-y divide-[var(--qh-border)] rounded-xl border border-[var(--qh-border)]">
                    {activeResult.explanation.skillEvidence.map((ev, i) => (
                      <div key={i} className="px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--qh-text)]">
                            {ev.skill}{' '}
                            <span className="font-normal text-[var(--qh-text-subtle)]">({ev.kind})</span>
                          </span>
                          <span className={ev.matched ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-500 font-medium'}>
                            {ev.matched ? 'Matched' : 'Missing'}
                          </span>
                        </div>
                        <p className="mt-1 text-[var(--qh-text-muted)]">{ev.evidence}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interview Questions */}
              <div className="border-t border-[var(--qh-border)] pt-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--qh-text-subtle)]">
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Suggested Interview Questions</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      onAskAssistant(
                        `Generate 5 tailored technical interview questions for ${formatCandidateName(
                          activeResult.candidate,
                          blindMode
                        )} focusing on their missing skills for ${activeResult.job.title}.`
                      )
                    }
                    className="text-xs font-medium text-[var(--qh-accent)] hover:underline"
                  >
                    Ask assistant for more
                  </button>
                </div>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--qh-text)]">
                  {activeResult.explanation.interviewQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ol>
              </div>

              {/* Human Recruiter Decision */}
              <div className="border-t border-[var(--qh-border)] pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[var(--qh-text-subtle)]">Recruiter Decision</h4>
                  <button
                    type="button"
                    onClick={() => {
                      const peer = results.find(
                        (r) => r.jobId === activeResult.jobId && r.candidateId !== activeResult.candidateId
                      );
                      onCompare(peer ? [activeResult.candidateId, peer.candidateId] : [activeResult.candidateId]);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--qh-accent)] hover:underline"
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>Compare</span>
                  </button>
                </div>
                <textarea
                  disabled={!canEdit}
                  rows={2}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Add rationale for your decision (required when rejecting)..."
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                />
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingDecision}
                      onClick={() => handleDecision('shortlisted')}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      Shortlist Candidate
                    </button>
                    <button
                      type="button"
                      disabled={savingDecision}
                      onClick={() => handleDecision('hold')}
                      className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-60"
                    >
                      Place on Hold
                    </button>
                    <button
                      type="button"
                      disabled={savingDecision}
                      onClick={() => handleDecision('rejected')}
                      className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
