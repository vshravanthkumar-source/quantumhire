import { useState, type FormEvent } from 'react';
import { Plus, Edit3, Trash2, Copy, Wand2, X } from 'lucide-react';
import type { EmploymentType, Job, JobStatus, ScoringWeights, UserRole } from '../../shared/types.ts';
import { api, ApiError } from '../lib/api.ts';
import { useToast } from '../components/ToastProvider.tsx';

interface JobsPageProps {
  jobs: Job[];
  userRole: UserRole;
  defaultWeights: ScoringWeights;
  onRefresh: () => Promise<void>;
  onScreenJob: (jobId: string) => void;
  openCreateModalSignal?: number;
}

interface JobFormState {
  title: string;
  department: string;
  location: string;
  employmentType: EmploymentType;
  experienceMin: number;
  experienceMax: number;
  salaryRange: string;
  educationRequirement: string;
  description: string;
  mustHaveText: string;
  niceToHaveText: string;
  customCriteria: string;
  weights: ScoringWeights;
  status: JobStatus;
}

function emptyForm(weights: ScoringWeights): JobFormState {
  return {
    title: '',
    department: 'Product Engineering',
    location: 'Hyderabad / Hybrid',
    employmentType: 'Full-time',
    experienceMin: 2,
    experienceMax: 6,
    salaryRange: '₹18L – ₹30L / yr',
    educationRequirement: "Bachelor's in Computer Science or equivalent practical experience",
    description: '',
    mustHaveText: '',
    niceToHaveText: '',
    customCriteria: '',
    weights: { ...weights },
    status: 'active',
  };
}

export function JobsPage({
  jobs,
  userRole,
  defaultWeights,
  onRefresh,
  onScreenJob,
}: JobsPageProps) {
  const { notify } = useToast();
  const canEdit = userRole === 'admin' || userRole === 'recruiter';
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [form, setForm] = useState<JobFormState>(() => emptyForm(defaultWeights));
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | JobStatus>('all');

  const openCreate = () => {
    setEditingJob(null);
    setForm(emptyForm(defaultWeights));
    setModalOpen(true);
  };

  const openEdit = (job: Job) => {
    setEditingJob(job);
    setForm({
      title: job.title,
      department: job.department,
      location: job.location,
      employmentType: job.employmentType,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      salaryRange: job.salaryRange,
      educationRequirement: job.educationRequirement,
      description: job.description,
      mustHaveText: job.mustHaveSkills.join(', '),
      niceToHaveText: job.niceToHaveSkills.join(', '),
      customCriteria: job.customCriteria,
      weights: { ...job.weights },
      status: job.status,
    });
    setModalOpen(true);
  };

  const parseSkills = (raw: string) =>
    [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))];

  const handleExtractRequirements = async () => {
    if (form.description.trim().length < 15) {
      notify('Paste a job description (15+ characters) first.', 'error');
      return;
    }
    setExtracting(true);
    try {
      const { extracted } = await api.extractJobRequirements(form.description);
      setForm((prev) => ({
        ...prev,
        title: prev.title || extracted.title || '',
        mustHaveText: extracted.mustHaveSkills.join(', '),
        niceToHaveText: extracted.niceToHaveSkills.join(', '),
        experienceMin: extracted.experienceMin,
        experienceMax: extracted.experienceMax,
        educationRequirement: extracted.educationRequirement,
        customCriteria: extracted.customCriteria || prev.customCriteria,
      }));
      notify('Requirements extracted from job description.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Extraction failed.', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        department: form.department.trim(),
        location: form.location.trim(),
        employmentType: form.employmentType,
        experienceMin: Number(form.experienceMin),
        experienceMax: Number(form.experienceMax),
        salaryRange: form.salaryRange.trim(),
        educationRequirement: form.educationRequirement.trim(),
        description: form.description.trim(),
        mustHaveSkills: parseSkills(form.mustHaveText),
        niceToHaveSkills: parseSkills(form.niceToHaveText),
        customCriteria: form.customCriteria.trim(),
        weights: form.weights,
        status: form.status,
      };
      if (editingJob) {
        await api.updateJob(editingJob.id, payload);
        notify(`Updated "${payload.title}".`, 'success');
      } else {
        await api.createJob(payload);
        notify(`Created job role "${payload.title}".`, 'success');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save job.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (job: Job) => {
    const next: JobStatus = job.status === 'active' ? 'closed' : 'active';
    try {
      await api.updateJob(job.id, { status: next });
      notify(`Marked "${job.title}" as ${next}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleDuplicate = async (job: Job) => {
    try {
      await api.duplicateJob(job.id);
      notify(`Duplicated "${job.title}".`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Duplicate failed.', 'error');
    }
  };

  const handleDelete = async (job: Job) => {
    try {
      await api.deleteJob(job.id);
      notify(`Deleted "${job.title}".`, 'info');
      await onRefresh();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Delete failed.', 'error');
    }
  };

  const filtered = jobs.filter((j) => filterStatus === 'all' || j.status === filterStatus);
  const weightSum = form.weights.skills + form.weights.experience + form.weights.education + form.weights.fit;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--qh-border)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">Job Roles</h2>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            Manage open requisitions, required skills, custom screening criteria, and per-role scoring weights.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-xl bg-[var(--qh-surface-muted)] p-1">
            {(['all', 'active', 'closed', 'draft'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  filterStatus === status
                    ? 'bg-[var(--qh-surface)] text-[var(--qh-text)] shadow-sm'
                    : 'text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-sm font-semibold text-[var(--qh-accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>New Job Role</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl qh-card p-12 text-center">
          <p className="text-base font-medium text-[var(--qh-text)]">No job roles match this view</p>
          <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
            Create a new opening to define required skills and start screening candidates.
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-sm font-semibold text-[var(--qh-accent-contrast)]"
            >
              <Plus className="h-4 w-4" />
              <span>Create First Role</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filtered.map((job) => (
            <article key={job.id} className="flex flex-col rounded-2xl qh-card p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold text-[var(--qh-text)]">{job.title}</h3>
                  <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
                    {job.department} · {job.location} · {job.employmentType}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => handleToggleStatus(job)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    job.status === 'active'
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : job.status === 'closed'
                      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                      : 'bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)]'
                  }`}
                >
                  {job.status}
                </button>
              </div>

              <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[var(--qh-text-muted)]">
                {job.description}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--qh-border)] pt-4 text-xs">
                <div>
                  <span className="text-[var(--qh-text-subtle)]">Experience</span>
                  <p className="mt-0.5 font-mono font-medium text-[var(--qh-text)] tabular-nums">
                    {job.experienceMin}–{job.experienceMax} years
                  </p>
                </div>
                <div>
                  <span className="text-[var(--qh-text-subtle)]">Salary range</span>
                  <p className="mt-0.5 font-medium text-[var(--qh-text)]">{job.salaryRange || 'Not listed'}</p>
                </div>
              </div>

              <div className="mt-4 text-xs">
                <span className="text-[var(--qh-text-subtle)]">Must-have skills</span>
                <p className="mt-1 text-[var(--qh-text)]">
                  {job.mustHaveSkills.length > 0 ? job.mustHaveSkills.join(' · ') : 'None specified'}
                </p>
              </div>

              <div className="mt-3 text-xs text-[var(--qh-text-subtle)] font-mono tabular-nums">
                Weights: Skills {job.weights.skills}% · Exp {job.weights.experience}% · Edu {job.weights.education}% · Fit {job.weights.fit}%
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--qh-border)] pt-4 mt-5">
                <button
                  type="button"
                  onClick={() => onScreenJob(job.id)}
                  className="text-xs font-semibold text-[var(--qh-accent)] hover:underline"
                >
                  Open Rankings
                </button>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(job)}
                      aria-label={`Edit ${job.title}`}
                      className="rounded-lg p-2 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(job)}
                      aria-label={`Duplicate ${job.title}`}
                      className="rounded-lg p-2 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)] hover:text-[var(--qh-text)]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(job)}
                      aria-label={`Delete ${job.title}`}
                      className="rounded-lg p-2 text-[var(--qh-text-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={editingJob ? 'Edit job role' : 'Create job role'}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl qh-card p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between border-b border-[var(--qh-border)] pb-4">
              <h3 className="qh-font-display text-xl font-bold text-[var(--qh-text)]">
                {editingJob ? 'Edit Job Role' : 'Create Job Role'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Job title</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Senior Frontend Engineer"
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Location</label>
                  <input
                    required
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Salary range</label>
                  <input
                    value={form.salaryRange}
                    onChange={(e) => setForm({ ...form, salaryRange: e.target.value })}
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Experience range (years)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={form.experienceMin}
                      onChange={(e) => setForm({ ...form, experienceMin: Number(e.target.value) })}
                      className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] tabular-nums focus:border-[var(--qh-accent)] focus:outline-none"
                    />
                    <span className="text-xs text-[var(--qh-text-muted)]">to</span>
                    <input
                      type="number"
                      min={0}
                      max={45}
                      value={form.experienceMax}
                      onChange={(e) => setForm({ ...form, experienceMax: Number(e.target.value) })}
                      className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] tabular-nums focus:border-[var(--qh-accent)] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Status &amp; type</label>
                  <div className="flex gap-2">
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as JobStatus })}
                      className="w-1/2 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                    >
                      <option value="active">Active</option>
                      <option value="draft">Draft</option>
                      <option value="closed">Closed</option>
                    </select>
                    <select
                      value={form.employmentType}
                      onChange={(e) => setForm({ ...form, employmentType: e.target.value as EmploymentType })}
                      className="w-1/2 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                    >
                      <option value="Full-time">Full-time</option>
                      <option value="Part-time">Part-time</option>
                      <option value="Contract">Contract</option>
                      <option value="Internship">Internship</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[var(--qh-text-muted)]">Job description</label>
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={handleExtractRequirements}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--qh-accent)] hover:underline disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>{extracting ? 'Extracting...' : 'Extract Requirements with AI'}</span>
                  </button>
                </div>
                <textarea
                  required
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Paste the full job description here..."
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">
                    Must-have skills (comma-separated)
                  </label>
                  <input
                    value={form.mustHaveText}
                    onChange={(e) => setForm({ ...form, mustHaveText: e.target.value })}
                    placeholder="React, TypeScript, REST APIs"
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">
                    Nice-to-have skills (comma-separated)
                  </label>
                  <input
                    value={form.niceToHaveText}
                    onChange={(e) => setForm({ ...form, niceToHaveText: e.target.value })}
                    placeholder="Next.js, GraphQL, Playwright"
                    className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Education requirement</label>
                <input
                  value={form.educationRequirement}
                  onChange={(e) => setForm({ ...form, educationRequirement: e.target.value })}
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--qh-text-muted)]">Custom screening criteria</label>
                <input
                  value={form.customCriteria}
                  onChange={(e) => setForm({ ...form, customCriteria: e.target.value })}
                  placeholder="e.g., Prior ownership of production dashboards or API scaling"
                  className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
                />
              </div>

              <div className="border-t border-[var(--qh-border)] pt-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--qh-text)]">Per-role scoring weights</span>
                  <span className="font-mono text-[var(--qh-text-muted)] tabular-nums">
                    Total: {weightSum}% (normalized to 100% on save)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {(['skills', 'experience', 'education', 'fit'] as const).map((key) => (
                    <div key={key}>
                      <div className="mb-1 flex justify-between text-xs capitalize">
                        <span className="text-[var(--qh-text-muted)]">{key}</span>
                        <span className="font-mono text-[var(--qh-text)] tabular-nums">{form.weights[key]}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        value={form.weights[key]}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            weights: { ...form.weights, [key]: Number(e.target.value) },
                          })
                        }
                        className="w-full accent-[var(--qh-accent)]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--qh-border)] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[var(--qh-border)] px-4 py-2 text-sm font-medium text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[var(--qh-accent)] px-5 py-2 text-sm font-semibold text-[var(--qh-accent-contrast)] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingJob ? 'Save Changes' : 'Create Job Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
