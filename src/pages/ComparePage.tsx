import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip,
} from 'recharts';
import { Check, Minus, MessageSquare } from 'lucide-react';
import type { Candidate, Job, ScreeningResult } from '../../shared/types.ts';
import { api, ApiError, type CandidateListItem } from '../lib/api.ts';
import { formatCandidateName, getRecommendationColorClass } from '../lib/utils.ts';
import { ScoreRing } from '../components/ScoreRing.tsx';
import { useToast } from '../components/ToastProvider.tsx';

interface ComparePageProps {
  candidates: CandidateListItem[];
  jobs: Job[];
  blindMode: boolean;
  initialIds?: string[];
  onAskAssistant: (prompt: string) => void;
}

const CHART_COLORS = ['#F5C451', '#A855F7', '#22D3EE', '#34D399'];

export function ComparePage({
  candidates,
  jobs,
  blindMode,
  initialIds,
  onAskAssistant,
}: ComparePageProps) {
  const { notify } = useToast();
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialIds && initialIds.length >= 2) return initialIds.slice(0, 3);
    return candidates.slice(0, 2).map((c) => c.candidate.id);
  });
  const [jobId, setJobId] = useState<string>('all');
  const [compared, setCompared] = useState<
    Array<{ candidate: Candidate; screening: ScreeningResult | null; job: Job | null }>
  >([]);
  const [allSkills, setAllSkills] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialIds && initialIds.length >= 2) {
      setSelectedIds(initialIds.slice(0, 3));
    }
  }, [initialIds]);

  useEffect(() => {
    if (selectedIds.length < 2) {
      setCompared([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .compareCandidates(selectedIds, jobId !== 'all' ? jobId : undefined)
      .then((res) => {
        if (cancelled) return;
        setCompared(res.items);
        setAllSkills(res.allSkills);
      })
      .catch((err) => {
        if (!cancelled) notify(err instanceof ApiError ? err.message : 'Comparison failed.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIds, jobId, notify]);

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) {
        notify('You can compare up to 4 candidates at once.', 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const radarData = useMemo(() => {
    const metrics: Array<{ key: 'skills' | 'experience' | 'education' | 'fit'; label: string }> = [
      { key: 'skills', label: 'Skills' },
      { key: 'experience', label: 'Experience' },
      { key: 'education', label: 'Education' },
      { key: 'fit', label: 'Project Fit' },
    ];
    return metrics.map((m) => {
      const row: Record<string, string | number> = { metric: m.label };
      compared.forEach((item, idx) => {
        row[`c${idx}`] = item.screening?.categoryScores[m.key] ?? 0;
      });
      return row;
    });
  }, [compared]);

  const handleAskWhoFits = () => {
    const names = compared.map((c) => formatCandidateName(c.candidate, blindMode)).join(', ');
    const roleText =
      jobId !== 'all'
        ? ` for the ${jobs.find((j) => j.id === jobId)?.title ?? 'selected'} role`
        : '';
    onAskAssistant(
      `Compare these candidates side by side (${names})${roleText} and explain who fits best with evidence from their matched and missing skills.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--qh-border)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">
            Compare Studio
          </h2>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            Evaluate 2 to 4 candidates side by side across weighted categories, verified skill overlap, and experience.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            aria-label="Comparison job context"
            className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="all">Best screening per candidate</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>
          {compared.length >= 2 && (
            <button
              type="button"
              onClick={handleAskWhoFits}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-sm font-semibold text-[var(--qh-accent-contrast)] whitespace-nowrap"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Ask AI Who Fits Better</span>
            </button>
          )}
        </div>
      </div>

      {/* Candidate selector buttons */}
      <div className="rounded-2xl qh-card p-4">
        <p className="mb-2.5 text-xs font-medium text-[var(--qh-text-muted)]">
          Select 2–4 candidates ({selectedIds.length} selected)
        </p>
        <div className="flex flex-wrap gap-2">
          {candidates.map(({ candidate, bestScreening }) => {
            const active = selectedIds.includes(candidate.id);
            return (
              <button
                key={candidate.id}
                type="button"
                onClick={() => toggleCandidate(candidate.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--qh-accent)] bg-[var(--qh-accent-soft)] text-[var(--qh-text)]'
                    : 'border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]'
                }`}
              >
                <span>{formatCandidateName(candidate, blindMode)}</span>
                {bestScreening && (
                  <span className="font-mono text-[11px] tabular-nums opacity-80">
                    {bestScreening.overallScore}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedIds.length < 2 ? (
        <div className="rounded-2xl qh-card p-12 text-center text-sm text-[var(--qh-text-muted)]">
          Select at least 2 candidates above to view a side-by-side comparison.
        </div>
      ) : loading ? (
        <div className="h-64 animate-pulse rounded-2xl qh-card" />
      ) : (
        <>
          {/* Side-by-side cards */}
          <div className={`grid grid-cols-1 gap-5 ${compared.length === 2 ? 'md:grid-cols-2' : compared.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-4'}`}>
            {compared.map(({ candidate, screening, job }, idx) => (
              <article key={candidate.id} className="flex flex-col rounded-2xl qh-card p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx] ?? '#A855F7' }}
                      />
                      <h3 className="truncate text-base font-semibold text-[var(--qh-text)]">
                        {formatCandidateName(candidate, blindMode)}
                      </h3>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--qh-text-muted)]">
                      {job?.title ?? 'Unscreened'}
                    </p>
                  </div>
                  {screening ? (
                    <ScoreRing score={screening.overallScore} size={52} strokeWidth={4.5} />
                  ) : (
                    <span className="text-xs text-[var(--qh-text-subtle)]">N/A</span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--qh-border)] pt-3 text-xs">
                  <div>
                    <span className="text-[var(--qh-text-subtle)]">Experience</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--qh-text)] tabular-nums">
                      {candidate.profile.totalYearsExperience} years
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--qh-text-subtle)]">Verdict</span>
                    <p
                      className={`mt-0.5 font-semibold ${
                        screening ? getRecommendationColorClass(screening.recommendation) : 'text-[var(--qh-text-muted)]'
                      }`}
                    >
                      {screening?.recommendation ?? 'Pending'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 border-t border-[var(--qh-border)] pt-3 text-xs">
                  <span className="text-[var(--qh-text-subtle)]">Education</span>
                  <p className="mt-0.5 text-[var(--qh-text)]">
                    {candidate.profile.education[0]
                      ? `${candidate.profile.education[0].degree} ${candidate.profile.education[0].field} · ${candidate.profile.education[0].institution}`
                      : 'Not specified'}
                  </p>
                </div>

                <div className="mt-3 border-t border-[var(--qh-border)] pt-3 text-xs">
                  <span className="text-[var(--qh-text-subtle)]">Summary</span>
                  <p className="mt-1 leading-relaxed text-[var(--qh-text-muted)]">
                    {screening?.explanation.summary ?? candidate.profile.summary}
                  </p>
                </div>
              </article>
            ))}
          </div>

          {/* Radar Chart */}
          <div className="rounded-2xl qh-card p-5">
            <h3 className="mb-1 text-base font-semibold text-[var(--qh-text)]">Category Score Radar</h3>
            <p className="mb-4 text-xs text-[var(--qh-text-muted)]">
              Visualizes skills, experience, education, and project fit alignment (scores are decision-support signals, not absolute measures of ability).
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="rgba(148,163,184,0.22)" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#94A3B8', fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fill: '#64748B', fontSize: 10 }} />
                  {compared.map((item, idx) => (
                    <Radar
                      key={item.candidate.id}
                      name={formatCandidateName(item.candidate, blindMode)}
                      dataKey={`c${idx}`}
                      stroke={CHART_COLORS[idx] ?? '#A855F7'}
                      fill={CHART_COLORS[idx] ?? '#A855F7'}
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  ))}
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#12172B',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      color: '#F8FAFC',
                      fontSize: 12,
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Skills Matrix */}
          <div className="overflow-x-auto rounded-2xl qh-card">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--qh-border)] text-[var(--qh-text-subtle)]">
                  <th className="px-4 py-3 font-medium">Skill</th>
                  {compared.map(({ candidate }) => (
                    <th key={candidate.id} className="px-4 py-3 text-center font-semibold text-[var(--qh-text)]">
                      {formatCandidateName(candidate, blindMode)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qh-border)]">
                {allSkills.slice(0, 18).map((skill) => (
                  <tr key={skill}>
                    <td className="px-4 py-2.5 font-medium text-[var(--qh-text)]">{skill}</td>
                    {compared.map(({ candidate }) => {
                      const has = candidate.profile.skills.includes(skill);
                      return (
                        <td key={candidate.id} className="px-4 py-2.5 text-center">
                          {has ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-500" aria-label="Has skill" />
                          ) : (
                            <Minus className="mx-auto h-4 w-4 text-[var(--qh-text-subtle)]/50" aria-label="Missing skill" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
