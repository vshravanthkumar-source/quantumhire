import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { motion } from 'framer-motion';
import {
  Briefcase,
  Upload,
  ArrowUpRight,
  Award,
  Users,
  CheckCircle2,
  Gauge,
} from 'lucide-react';
import type { DashboardStats } from '../../shared/types.ts';
import type { PageId } from '../components/CommandPalette.tsx';
import { ScoreRing } from '../components/ScoreRing.tsx';
import { TiltStatCard } from '../components/TiltStatCard.tsx';
import { ScoreDistribution3D, HiringFunnel3D } from '../components/Charts3D.tsx';
import { formatRelativeDate, getStatusColorClass, getStatusLabel } from '../lib/utils.ts';

interface DashboardPageProps {
  stats: DashboardStats | null;
  loading: boolean;
  blindMode: boolean;
  onNavigate: (page: PageId, context?: { jobId?: string; candidateId?: string }) => void;
  onNewJob: () => void;
}

export function DashboardPage({ stats, loading, blindMode, onNavigate, onNewJob }: DashboardPageProps) {
  if (loading || !stats) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl qh-card" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-2xl qh-card" />
          <div className="h-80 animate-pulse rounded-2xl qh-card" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Executive Welcome + Primary Quick Actions */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col justify-between gap-4 border-b border-[var(--qh-border)] pb-6 sm:flex-row sm:items-end"
      >
        <div>
          <h2 className="qh-heading-gold text-2xl font-bold tracking-tight sm:text-3xl">
            Hiring Command Center
          </h2>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            Live pipeline metrics, weighted score distribution, and top-ranked applicants across your open roles.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onNewJob}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--qh-border-strong)] bg-[var(--qh-glass-bg)] px-4 py-2 text-sm font-medium text-[var(--qh-text)] transition-colors hover:border-[#f5cf7a] whitespace-nowrap"
          >
            <Briefcase className="h-4 w-4 text-[#f5cf7a]" />
            <span>New Job Role</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="qh-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Resumes</span>
          </button>
        </div>
      </motion.section>

      {/* 4 Stat Cards with icons, 3D mouse tilt, gold glow, and count-up numbers */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <TiltStatCard
          index={0}
          label="Total Applicants"
          value={stats.totalCandidates}
          sub={`${stats.awaitingReviewCount} awaiting review`}
          icon={<Users className="h-5 w-5" />}
        />
        <TiltStatCard
          index={1}
          label="Shortlisted"
          value={stats.shortlistedCount}
          sub={`${stats.screenedCount} screened total`}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <TiltStatCard
          index={2}
          label="Avg. Match Score"
          value={stats.avgMatchScore}
          suffix="%"
          sub="Weighted across active roles"
          icon={<Gauge className="h-5 w-5" />}
        />
        <TiltStatCard
          index={3}
          label="Active Job Roles"
          value={stats.activeJobs}
          sub={`${stats.totalJobs} total job openings`}
          icon={<Briefcase className="h-5 w-5" />}
        />
      </section>

      {/* 3D Charts Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl qh-card p-5 lg:col-span-7"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="qh-heading-gold text-lg font-bold">Match Score Distribution</h3>
              <p className="text-xs text-[var(--qh-text-muted)]">
                Real screening evaluations across red, aqua, violet, and gold score bands
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('screening')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7ff3e1] hover:underline whitespace-nowrap"
            >
              <span>View rankings</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <ScoreDistribution3D data={stats.scoreDistribution} />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.34, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl qh-card p-5 lg:col-span-5"
        >
          <div className="mb-3">
            <h3 className="qh-heading-gold text-lg font-bold">Hiring Funnel</h3>
            <p className="text-xs text-[var(--qh-text-muted)]">
              Stacked gold progression from upload to hire
            </p>
          </div>
          <HiringFunnel3D stages={stats.funnel} />
        </motion.div>
      </section>

      {/* Top Candidates Leaderboard + Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.42, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl qh-card p-5 lg:col-span-7"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="qh-heading-gold text-lg font-bold">Top Ranked Candidates</h3>
              <p className="text-xs text-[var(--qh-text-muted)]">
                Highest weighted screening matches across open roles
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="text-xs font-medium text-[#7ff3e1] hover:underline whitespace-nowrap"
            >
              Compare side by side
            </button>
          </div>

          {stats.topCandidates.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--qh-text-muted)]">
              No screening results yet. Upload resumes and run screening to populate this leaderboard.
            </div>
          ) : (
            <div className="divide-y divide-[var(--qh-border)]">
              {stats.topCandidates.map((tc, index) => {
                const label = blindMode
                  ? `Candidate #${tc.candidateId.slice(-4).toUpperCase()}`
                  : tc.name;
                return (
                  <button
                    key={`${tc.candidateId}-${tc.jobId}`}
                    type="button"
                    onClick={() => onNavigate('screening', { jobId: tc.jobId, candidateId: tc.candidateId })}
                    className="-mx-2 flex w-full items-center gap-4 rounded-xl px-2 py-3 text-left transition-all hover:translate-x-0.5 hover:bg-[var(--qh-surface-muted)]/60"
                  >
                    <div className="flex w-6 shrink-0 items-center justify-center font-mono text-xs font-semibold text-[var(--qh-text-subtle)] tabular-nums">
                      {index === 0 ? <Award className="h-4 w-4 text-[#f5cf7a]" /> : index + 1}
                    </div>
                    <ScoreRing score={tc.score} size={46} strokeWidth={4} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--qh-text)]">{label}</p>
                      <p className="truncate text-xs text-[var(--qh-text-muted)]">
                        {tc.jobTitle} · {tc.yearsExperience} yrs
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right sm:block">
                      <p className={`text-xs font-medium ${getStatusColorClass(tc.status)}`}>
                        {getStatusLabel(tc.status)}
                      </p>
                      <p className="text-[11px] text-[var(--qh-text-subtle)]">{tc.recommendation}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.48, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl qh-card p-5 lg:col-span-5"
        >
          <div className="mb-4">
            <h3 className="qh-heading-gold text-lg font-bold">Recent Activity</h3>
            <p className="text-xs text-[var(--qh-text-muted)]">
              Audit trail of uploads, screenings, and decisions
            </p>
          </div>
          {stats.recentActivity.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--qh-text-muted)]">No activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--qh-border)]">
              {stats.recentActivity.slice(0, 6).map((item) => (
                <div key={item.id} className="py-3">
                  <p className="text-sm leading-snug text-[var(--qh-text)]">{item.summary}</p>
                  <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">
                    {item.userName} · {formatRelativeDate(item.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </section>

      {/* Skills Distribution */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.54, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-2xl qh-card p-5"
      >
        <div className="mb-4">
          <h3 className="qh-heading-gold text-lg font-bold">Top Skills Across Talent Pool</h3>
          <p className="text-xs text-[var(--qh-text-muted)]">
            Most frequent verified skills extracted from uploaded resumes
          </p>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.skillsDistribution} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(205,191,224,0.14)" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fill: '#cdbfe0', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="skill" width={110} tick={{ fill: '#fff8ea', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(127,243,225,0.08)' }}
                contentStyle={{
                  backgroundColor: '#160929',
                  border: '1px solid rgba(245,207,122,0.28)',
                  borderRadius: 12,
                  color: '#fff8ea',
                  fontSize: 12,
                }}
              />
              <Bar dataKey="count" fill="#7ff3e1" radius={[0, 6, 6, 0]} maxBarSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </motion.section>
    </div>
  );
}
