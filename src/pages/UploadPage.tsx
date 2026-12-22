import { useRef, useState, type DragEvent } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, X, Play } from 'lucide-react';
import type { AppSettings, Job, UserRole } from '../../shared/types.ts';
import { api, ApiError, type UploadOutcome } from '../lib/api.ts';
import { formatFileSize } from '../lib/utils.ts';
import { useToast } from '../components/ToastProvider.tsx';

interface UploadPageProps {
  jobs: Job[];
  settings: AppSettings;
  userRole: UserRole;
  onRefresh: () => Promise<void>;
  onGoToScreening: (jobId: string) => void;
  onGoToCandidate: (candidateId: string) => void;
}

export function UploadPage({
  jobs,
  settings,
  userRole,
  onRefresh,
  onGoToScreening,
  onGoToCandidate,
}: UploadPageProps) {
  const { notify } = useToast();
  const canUpload = userRole === 'admin' || userRole === 'recruiter';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>(jobs[0]?.id ?? '');
  const [autoScreen, setAutoScreen] = useState<boolean>(settings.autoScreenOnUpload);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [outcomes, setOutcomes] = useState<UploadOutcome[]>([]);

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    const allowedExts = settings.allowedFileTypes.map((t) => `.${t}`);
    const valid: File[] = [];
    for (const file of arr) {
      const lower = file.name.toLowerCase();
      const ok = allowedExts.some((ext) => lower.endsWith(ext)) || (lower.endsWith('.md') && settings.allowedFileTypes.includes('txt'));
      if (!ok) {
        notify(`Skipped "${file.name}". Allowed: ${settings.allowedFileTypes.join(', ').toUpperCase()}.`, 'error');
        continue;
      }
      if (file.size > settings.maxFileSizeMb * 1024 * 1024) {
        notify(`"${file.name}" exceeds the ${settings.maxFileSizeMb} MB limit.`, 'error');
        continue;
      }
      valid.push(file);
    }
    setQueuedFiles((prev) => [...prev, ...valid].slice(0, settings.maxFilesPerBatch));
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (!canUpload) return;
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleUpload = async () => {
    if (queuedFiles.length === 0) return;
    setUploading(true);
    try {
      const { results } = await api.uploadResumes(queuedFiles, selectedJobId || undefined, autoScreen);
      setOutcomes(results);
      setQueuedFiles([]);
      await onRefresh();
      const parsedCount = results.filter((r) => r.status === 'parsed').length;
      const errCount = results.filter((r) => r.status === 'error').length;
      notify(
        `Processed ${parsedCount} resume${parsedCount === 1 ? '' : 's'}${errCount ? ` (${errCount} failed)` : ''}.`,
        errCount > 0 && parsedCount === 0 ? 'error' : 'success'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-[var(--qh-border)] pb-5">
        <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">
          Upload &amp; Parse Resumes
        </h2>
        <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
          Drag and drop PDF, DOCX, or TXT resumes. Files are validated by content header, checked for duplicates, and parsed into structured profiles.
        </p>
      </div>

      {!canUpload && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Your account has read-only viewer access. Sign in as a Recruiter or Admin to upload resumes.
        </div>
      )}

      {/* Target Role & Options */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl qh-card p-5 sm:grid-cols-2">
        <div>
          <label htmlFor="upload-job" className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">
            Target job role
          </label>
          <select
            id="upload-job"
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2.5 text-sm text-[var(--qh-text)] focus:border-[var(--qh-accent)] focus:outline-none"
          >
            <option value="">General talent pool (no specific role)</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col justify-end">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3.5 py-2.5 text-xs">
            <input
              type="checkbox"
              checked={autoScreen}
              onChange={(e) => setAutoScreen(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--qh-accent)]"
            />
            <div>
              <span className="font-medium text-[var(--qh-text)]">Auto-screen immediately</span>
              <p className="mt-0.5 text-[var(--qh-text-subtle)]">
                Score each parsed resume against the selected role right after upload.
              </p>
            </div>
          </label>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (canUpload) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => canUpload && inputRef.current?.click()}
        role="button"
        tabIndex={canUpload ? 0 : -1}
        onKeyDown={(e) => {
          if (canUpload && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
          dragging
            ? 'border-[var(--qh-accent)] bg-[var(--qh-accent-soft)]'
            : 'border-[var(--qh-border-strong)] bg-[var(--qh-surface)] hover:border-[var(--qh-accent)]'
        } ${!canUpload ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={settings.allowedFileTypes.map((t) => `.${t}`).join(',')}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <Upload className="mb-3 h-8 w-8 text-[var(--qh-accent)]" />
        <p className="text-base font-semibold text-[var(--qh-text)]">
          Drop resume files here, or click to browse
        </p>
        <p className="mt-1.5 text-xs text-[var(--qh-text-muted)]">
          Accepted: {settings.allowedFileTypes.join(', ').toUpperCase()} · Max {settings.maxFileSizeMb} MB each · Up to {settings.maxFilesPerBatch} files per batch
        </p>
      </div>

      {/* Queued files */}
      {queuedFiles.length > 0 && (
        <div className="rounded-2xl qh-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--qh-text)]">
              Ready to upload ({queuedFiles.length})
            </h3>
            <button
              type="button"
              onClick={() => setQueuedFiles([])}
              className="text-xs text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]"
            >
              Clear list
            </button>
          </div>
          <div className="divide-y divide-[var(--qh-border)]">
            {queuedFiles.map((file, idx) => (
              <div key={`${file.name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-[var(--qh-text-muted)]" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--qh-text)]">{file.name}</p>
                    <p className="text-xs text-[var(--qh-text-subtle)] tabular-nums">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remove ${file.name}`}
                  className="rounded-lg p-1.5 text-[var(--qh-text-muted)] hover:bg-[var(--qh-surface-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--qh-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--qh-accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              <span>{uploading ? 'Parsing resumes...' : 'Upload & Parse Resumes'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {outcomes.length > 0 && (
        <div className="rounded-2xl qh-card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--qh-text)]">Upload results</h3>
            {selectedJobId && (
              <button
                type="button"
                onClick={() => onGoToScreening(selectedJobId)}
                className="text-xs font-semibold text-[var(--qh-accent)] hover:underline"
              >
                Open screening rankings
              </button>
            )}
          </div>
          <div className="divide-y divide-[var(--qh-border)]">
            {outcomes.map((item, idx) => (
              <div key={`${item.fileName}-${idx}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  {item.status === 'parsed' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${item.status === 'duplicate' ? 'text-amber-500' : 'text-rose-500'}`} />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--qh-text)]">{item.fileName}</p>
                    <p className="mt-0.5 text-xs text-[var(--qh-text-muted)]">{item.message}</p>
                    {item.candidate && (
                      <p className="mt-0.5 text-xs text-[var(--qh-text-subtle)]">
                        {item.candidate.name} · {item.candidate.profile.skills.length} skills extracted
                        {item.screening ? ` · Score: ${item.screening.overallScore}%` : ''}
                      </p>
                    )}
                  </div>
                </div>
                {item.candidate && (
                  <button
                    type="button"
                    onClick={() => onGoToCandidate(item.candidate!.id)}
                    className="shrink-0 text-xs font-medium text-[var(--qh-accent)] hover:underline"
                  >
                    View profile
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
