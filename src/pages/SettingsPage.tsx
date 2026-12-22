import { useEffect, useState } from 'react';
import {
  RotateCcw,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Save,
} from 'lucide-react';
import type {
  AccentTheme,
  AIStatusInfo,
  AppSettings,
  AssistantLanguage,
  AuditLogEntry,
  DuplicateHandling,
  GeminiModelId,
  ResponseStyle,
  TableDensity,
  ThemeMode,
  ThinkingLevelSetting,
  UserPublic,
  UserRole,
} from '../../shared/types.ts';
import { api, ApiError, downloadAuthenticatedFile } from '../lib/api.ts';
import { formatRelativeDate } from '../lib/utils.ts';
import { useToast } from '../components/ToastProvider.tsx';

interface SettingsPageProps {
  user: UserPublic;
  settings: AppSettings;
  aiStatus: AIStatusInfo | null;
  onSettingsUpdated: (settings: AppSettings, aiStatus?: AIStatusInfo) => void;
  onUserUpdated: (user: UserPublic) => void;
  onRefreshAll: () => Promise<void>;
}

const DEFAULT_WEIGHTS = { skills: 40, experience: 30, education: 15, fit: 15 };

type SettingsTab = 'scoring' | 'ai' | 'appearance' | 'assistant' | 'upload' | 'profile' | 'privacy';

export function SettingsPage({
  user,
  settings,
  aiStatus,
  onSettingsUpdated,
  onUserUpdated,
  onRefreshAll,
}: SettingsPageProps) {
  const { notify } = useToast();
  const [tab, setTab] = useState<SettingsTab>('scoring');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [testingAI, setTestingAI] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [teamUsers, setTeamUsers] = useState<UserPublic[]>([]);

  // Profile fields
  const [profileName, setProfileName] = useState(user.name);
  const [profileTitle, setProfileTitle] = useState(user.title);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (tab === 'privacy') {
      api.getAuditLogs().then((res) => setAuditLogs(res.logs)).catch(() => {});
      if (user.role === 'admin') {
        api.listUsers().then((res) => setTeamUsers(res.users)).catch(() => {});
      }
    }
  }, [tab, user.role]);

  const weightTotal =
    draft.defaultWeights.skills +
    draft.defaultWeights.experience +
    draft.defaultWeights.education +
    draft.defaultWeights.fit;

  const persistPartial = async (partial: Partial<AppSettings>, message?: string) => {
    setSaving(true);
    try {
      const res = await api.updateSettings(partial);
      setDraft(res.settings);
      onSettingsUpdated(res.settings, res.aiStatus);
      if (res.recalculatedCount > 0) {
        await onRefreshAll();
        notify(`Saved and recalculated ${res.recalculatedCount} screening scores.`, 'success');
      } else {
        notify(message || 'Settings saved.', 'success');
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestAI = async () => {
    setTestingAI(true);
    setTestResult(null);
    try {
      const res = await api.testAI();
      setTestResult({ ok: res.ok, message: res.message });
      onSettingsUpdated(draft, res.aiStatus);
      notify('AI connection verified.', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'AI connection test failed.';
      setTestResult({ ok: false, message: msg });
      notify(msg, 'error');
    } finally {
      setTestingAI(false);
    }
  };

  const handleResetDemo = async () => {
    try {
      await api.resetDemo();
      await onRefreshAll();
      notify('Demo jobs, candidates, and screening results restored.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not reset demo data.', 'error');
    }
  };

  const handleSaveProfile = async () => {
    try {
      const res = await api.updateProfile({ name: profileName, title: profileTitle });
      onUserUpdated(res.user);
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update profile.', 'error');
    }
  };

  const handleChangePassword = async () => {
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Password change failed.', 'error');
    }
  };

  const handleRoleChange = async (targetUserId: string, role: UserRole) => {
    try {
      const { user: updated } = await api.updateUserRole(targetUserId, role);
      setTeamUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      notify(`Updated ${updated.name}'s role to ${role}.`, 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Role update failed.', 'error');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'scoring', label: 'Scoring Rules' },
    { id: 'ai', label: 'AI Model & Status' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'assistant', label: 'Assistant' },
    { id: 'upload', label: 'Resume Upload' },
    { id: 'profile', label: 'Profile' },
    { id: 'privacy', label: 'Data & Audit' },
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--qh-border)] pb-5">
        <h2 className="qh-heading-gold text-2xl font-bold sm:text-3xl">Settings</h2>
        <p className="mt-1 text-sm text-[var(--qh-text-muted)]">
          Every control below explains what it does, shows its default value, and immediately changes how Quantum Hire behaves.
        </p>
      </div>

      {/* Horizontal segmented tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-[var(--qh-surface-muted)] p-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[var(--qh-surface)] text-[var(--qh-text)] shadow-sm'
                : 'text-[var(--qh-text-muted)] hover:text-[var(--qh-text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Scoring Rules */}
      {tab === 'scoring' && (
        <section className="space-y-6 rounded-2xl qh-card p-6">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--qh-border)] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--qh-text)]">Matching Score Weights</h3>
              <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
                Controls how each category contributes to the final 0–100 score. Saving immediately recalculates existing candidate rankings. (Default: Skills 40% · Experience 30% · Education 15% · Project Fit 15%.)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, defaultWeights: { ...DEFAULT_WEIGHTS } })}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--qh-accent)] hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {([
              { key: 'skills', label: 'Skills Match Weight', desc: 'Coverage of must-have and nice-to-have skills with semantic matching.' },
              { key: 'experience', label: 'Experience Relevance Weight', desc: 'Years and role similarity compared against the target experience range.' },
              { key: 'education', label: 'Education Weight', desc: 'Degree and field alignment against job education requirements.' },
              { key: 'fit', label: 'Cultural / Project Fit Weight', desc: 'Quantified impact, project complexity, and custom role criteria.' },
            ] as const).map((item) => (
              <div key={item.key} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[var(--qh-text)]">{item.label}</span>
                  <span className="font-mono font-semibold text-[var(--qh-accent)] tabular-nums">
                    {draft.defaultWeights[item.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={draft.defaultWeights[item.key]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      defaultWeights: { ...draft.defaultWeights, [item.key]: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[var(--qh-accent)]"
                />
                <p className="text-xs text-[var(--qh-text-subtle)]">{item.desc}</p>
              </div>
            ))}
          </div>

          <p className="font-mono text-xs text-[var(--qh-text-muted)] tabular-nums">
            Current total: {weightTotal}% {weightTotal !== 100 ? '(will automatically normalize to 100% on save)' : '— balanced'}
          </p>

          <div className="grid grid-cols-1 gap-5 border-t border-[var(--qh-border)] pt-5 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[var(--qh-text)]">Shortlist Recommendation Threshold</span>
                <span className="font-mono text-[var(--qh-text)] tabular-nums">{draft.shortlistThreshold}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={95}
                value={draft.shortlistThreshold}
                onChange={(e) => setDraft({ ...draft, shortlistThreshold: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--qh-accent)]"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">
                Candidates at or above this score are labeled &ldquo;Strong Fit&rdquo;. Default: 78%.
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[var(--qh-text)]">Low-Fit Review Threshold</span>
                <span className="font-mono text-[var(--qh-text)] tabular-nums">{draft.rejectReviewThreshold}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={70}
                value={draft.rejectReviewThreshold}
                onChange={(e) => setDraft({ ...draft, rejectReviewThreshold: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--qh-accent)]"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">
                Below this score candidates are flagged &ldquo;Not a Fit&rdquo; for human review — never auto-rejected. Default: 45%.
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--qh-border)] pt-5">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--qh-text)]">Anonymize Before AI Screening</p>
                <p className="text-xs text-[var(--qh-text-subtle)]">
                  Redacts candidate name, email, phone, age, gender, and marital status before sending resume text to the model. Default: On.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.anonymizeBeforeScreening}
                onChange={(e) => setDraft({ ...draft, anonymizeBeforeScreening: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--qh-text)]">Blind Screening Display Mode</p>
                <p className="text-xs text-[var(--qh-text-subtle)]">
                  Hides candidate names, email addresses, and phone numbers across dashboards, tables, comparison, and chat to reduce bias. Default: Off.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.blindScreeningMode}
                onChange={(e) => setDraft({ ...draft, blindScreeningMode: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
              />
            </label>
          </div>

          <div className="flex justify-end border-t border-[var(--qh-border)] pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                persistPartial({
                  defaultWeights: draft.defaultWeights,
                  shortlistThreshold: draft.shortlistThreshold,
                  rejectReviewThreshold: draft.rejectReviewThreshold,
                  anonymizeBeforeScreening: draft.anonymizeBeforeScreening,
                  blindScreeningMode: draft.blindScreeningMode,
                })
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--qh-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--qh-accent-contrast)] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save & Recalculate Rankings'}</span>
            </button>
          </div>
        </section>
      )}

      {/* AI Model & Status (No API key UI input — strictly server-side secrets) */}
      {tab === 'ai' && (
        <section className="space-y-6 rounded-2xl qh-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--qh-border)] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--qh-text)]">AI Service Connection</h3>
              <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
                Credentials are managed securely on the server via environment secrets (<code className="font-mono">GEMINI_API_KEY</code>). Use the button to verify live connectivity.
              </p>
            </div>
            <button
              type="button"
              disabled={testingAI}
              onClick={handleTestAI}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--qh-border-strong)] bg-[var(--qh-surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--qh-text)] hover:border-[var(--qh-accent)] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingAI ? 'animate-spin' : ''}`} />
              <span>{testingAI ? 'Testing...' : 'Test Connection'}</span>
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-4 py-3 text-sm">
            {aiStatus?.configured ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
            )}
            <div>
              <p className="font-medium text-[var(--qh-text)]">
                {aiStatus?.configured ? 'Configured on server' : 'Not configured'}
              </p>
              <p className="text-xs text-[var(--qh-text-muted)]">
                {testResult?.message || aiStatus?.message || 'Status unavailable.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Model</label>
              <select
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value as GeminiModelId })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2.5 text-sm text-[var(--qh-text)]"
              >
                <option value="gemini-helium">Gemini Helium (Recommended default)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fastest)</option>
              </select>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">
                Balanced quality and speed for structured JSON resume parsing and candidate screening. Default: Gemini Helium.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Reasoning depth</label>
              <select
                value={draft.thinkingLevel}
                onChange={(e) => setDraft({ ...draft, thinkingLevel: e.target.value as ThinkingLevelSetting })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2.5 text-sm text-[var(--qh-text)]"
              >
                <option value="minimal">Minimal (Fastest response)</option>
                <option value="low">Low (Default balanced)</option>
                <option value="medium">Medium (More thorough)</option>
                <option value="high">High (Deepest analysis)</option>
              </select>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">
                Controls how carefully the AI evaluates nuanced resume evidence before scoring. Default: Low.
              </p>
            </div>
          </div>

          <div className="flex justify-end border-t border-[var(--qh-border)] pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() => persistPartial({ model: draft.model, thinkingLevel: draft.thinkingLevel })}
              className="rounded-xl bg-[var(--qh-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--qh-accent-contrast)] disabled:opacity-60"
            >
              Save AI Settings
            </button>
          </div>
        </section>
      )}

      {/* Appearance */}
      {tab === 'appearance' && (
        <section className="space-y-6 rounded-2xl qh-card p-6">
          <div>
            <h3 className="text-base font-semibold text-[var(--qh-text)]">Theme &amp; Display</h3>
            <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
              Changes apply immediately across every screen in Quantum Hire.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium text-[var(--qh-text)]">Color Mode</p>
              <div className="flex gap-2">
                {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => persistPartial({ theme: mode }, `Switched theme to ${mode}.`)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium capitalize ${
                      draft.theme === mode
                        ? 'border-[var(--qh-accent)] bg-[var(--qh-accent-soft)] text-[var(--qh-text)]'
                        : 'border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: Dark (Royal Obsidian).</p>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-[var(--qh-text)]">Accent Palette</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {([
                  { id: 'gold', label: 'Royal Gold' },
                  { id: 'violet', label: 'Violet' },
                  { id: 'cyan', label: 'Cyan' },
                  { id: 'silver', label: 'Silver' },
                ] as Array<{ id: AccentTheme; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => persistPartial({ accent: opt.id }, `Accent set to ${opt.label}.`)}
                    className={`rounded-xl border px-2 py-2 text-xs font-medium whitespace-nowrap ${
                      draft.accent === opt.id
                        ? 'border-[var(--qh-accent)] bg-[var(--qh-accent-soft)] text-[var(--qh-text)]'
                        : 'border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: Royal Gold.</p>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-[var(--qh-text)]">Table Density</p>
              <div className="flex gap-2">
                {(['comfortable', 'compact'] as TableDensity[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => persistPartial({ tableDensity: d }, `Table density set to ${d}.`)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium capitalize ${
                      draft.tableDensity === d
                        ? 'border-[var(--qh-accent)] bg-[var(--qh-accent-soft)] text-[var(--qh-text)]'
                        : 'border-[var(--qh-border)] bg-[var(--qh-surface-muted)] text-[var(--qh-text-muted)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: Comfortable.</p>
            </div>

            <div className="flex items-start justify-between gap-4 pt-1">
              <div>
                <p className="text-sm font-medium text-[var(--qh-text)]">Animations</p>
                <p className="text-xs text-[var(--qh-text-subtle)]">
                  Enables subtle transitions and canvas background motion. Default: On.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.animationsEnabled}
                onChange={(e) => persistPartial({ animationsEnabled: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
              />
            </div>
          </div>
        </section>
      )}

      {/* Assistant Settings */}
      {tab === 'assistant' && (
        <section className="space-y-5 rounded-2xl qh-card p-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Assistant name</label>
              <input
                value={draft.assistantName}
                onChange={(e) => setDraft({ ...draft, assistantName: e.target.value })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Displayed on the floating chat launcher and header. Default: Quanta.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Reply language</label>
              <select
                value={draft.assistantLanguage}
                onChange={(e) => setDraft({ ...draft, assistantLanguage: e.target.value as AssistantLanguage })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              >
                <option value="en">English</option>
                <option value="te">Telugu (తెలుగు)</option>
              </select>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Assistant responds in English or Telugu while keeping tech terms clear. Default: English.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Response style</label>
              <select
                value={draft.responseStyle}
                onChange={(e) => setDraft({ ...draft, responseStyle: e.target.value as ResponseStyle })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              >
                <option value="concise">Concise (Executive bullets)</option>
                <option value="detailed">Detailed (Full evidence breakdown)</option>
              </select>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: Concise.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Hourly message limit</label>
              <input
                type="number"
                min={5}
                max={300}
                value={draft.chatRateLimitPerHour}
                onChange={(e) => setDraft({ ...draft, chatRateLimitPerHour: Number(e.target.value) })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] tabular-nums"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Maximum assistant prompts per hour per user. Default: 60.</p>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--qh-border)] pt-4">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--qh-text)]">Enable Floating Assistant</p>
                <p className="text-xs text-[var(--qh-text-subtle)]">Show or hide the bottom-right chat launcher across all screens. Default: On.</p>
              </div>
              <input
                type="checkbox"
                checked={draft.chatbotEnabled}
                onChange={(e) => setDraft({ ...draft, chatbotEnabled: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
              />
            </label>
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--qh-text)]">Remember Conversation History</p>
                <p className="text-xs text-[var(--qh-text-subtle)]">Includes recent turns so follow-up questions keep context. Default: On.</p>
              </div>
              <input
                type="checkbox"
                checked={draft.rememberConversationHistory}
                onChange={(e) => setDraft({ ...draft, rememberConversationHistory: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
              />
            </label>
          </div>

          <div className="flex justify-end border-t border-[var(--qh-border)] pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                persistPartial({
                  assistantName: draft.assistantName,
                  assistantLanguage: draft.assistantLanguage,
                  responseStyle: draft.responseStyle,
                  chatRateLimitPerHour: draft.chatRateLimitPerHour,
                  chatbotEnabled: draft.chatbotEnabled,
                  rememberConversationHistory: draft.rememberConversationHistory,
                })
              }
              className="rounded-xl bg-[var(--qh-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--qh-accent-contrast)]"
            >
              Save Assistant Settings
            </button>
          </div>
        </section>
      )}

      {/* Resume Upload Settings */}
      {tab === 'upload' && (
        <section className="space-y-5 rounded-2xl qh-card p-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Max file size (MB)</label>
              <input
                type="number"
                min={1}
                max={15}
                value={draft.maxFileSizeMb}
                onChange={(e) => setDraft({ ...draft, maxFileSizeMb: Number(e.target.value) })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] tabular-nums"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: 5 MB.</p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Max files per batch</label>
              <input
                type="number"
                min={1}
                max={20}
                value={draft.maxFilesPerBatch}
                onChange={(e) => setDraft({ ...draft, maxFilesPerBatch: Number(e.target.value) })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)] tabular-nums"
              />
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Default: 10 files.</p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--qh-text)]">Duplicate handling</label>
              <select
                value={draft.duplicateHandling}
                onChange={(e) => setDraft({ ...draft, duplicateHandling: e.target.value as DuplicateHandling })}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              >
                <option value="skip">Skip duplicate</option>
                <option value="overwrite">Overwrite existing</option>
                <option value="keep">Keep both copies</option>
              </select>
              <p className="mt-1 text-xs text-[var(--qh-text-subtle)]">Matched by file SHA-256 hash. Default: Skip.</p>
            </div>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-4 border-t border-[var(--qh-border)] pt-4">
            <div>
              <p className="text-sm font-medium text-[var(--qh-text)]">Auto-Screen on Upload</p>
              <p className="text-xs text-[var(--qh-text-subtle)]">
                Automatically runs AI screening against the selected job right after parsing finishes. Default: Off.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.autoScreenOnUpload}
              onChange={(e) => setDraft({ ...draft, autoScreenOnUpload: e.target.checked })}
              className="mt-1 h-4 w-4 accent-[var(--qh-accent)]"
            />
          </label>

          <div className="flex justify-end border-t border-[var(--qh-border)] pt-4">
            <button
              type="button"
              onClick={() =>
                persistPartial({
                  maxFileSizeMb: draft.maxFileSizeMb,
                  maxFilesPerBatch: draft.maxFilesPerBatch,
                  duplicateHandling: draft.duplicateHandling,
                  autoScreenOnUpload: draft.autoScreenOnUpload,
                })
              }
              className="rounded-xl bg-[var(--qh-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--qh-accent-contrast)]"
            >
              Save Upload Rules
            </button>
          </div>
        </section>
      )}

      {/* Profile */}
      {tab === 'profile' && (
        <section className="space-y-6 rounded-2xl qh-card p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">Display name</label>
              <input
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--qh-text-muted)]">Title</label>
              <input
                value={profileTitle}
                onChange={(e) => setProfileTitle(e.target.value)}
                className="w-full rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              />
            </div>
          </div>
          <div className="flex items-center justify-between border-b border-[var(--qh-border)] pb-5">
            <p className="text-xs text-[var(--qh-text-subtle)]">
              Signed in as {user.email} · Role: <span className="capitalize font-medium text-[var(--qh-text)]">{user.role}</span>
            </p>
            <button
              type="button"
              onClick={handleSaveProfile}
              className="rounded-xl bg-[var(--qh-accent)] px-4 py-2 text-xs font-semibold text-[var(--qh-accent-contrast)]"
            >
              Update Profile
            </button>
          </div>

          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-[var(--qh-text)]">Change Password</h4>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 characters)"
                className="rounded-xl border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-3 py-2 text-sm text-[var(--qh-text)]"
              />
            </div>
            <button
              type="button"
              disabled={!currentPassword || newPassword.length < 6}
              onClick={handleChangePassword}
              className="rounded-xl border border-[var(--qh-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--qh-text)] disabled:opacity-40"
            >
              Update Password
            </button>
          </div>
        </section>
      )}

      {/* Data & Audit */}
      {tab === 'privacy' && (
        <div className="space-y-6">
          <section className="rounded-2xl qh-card p-6">
            <h3 className="text-base font-semibold text-[var(--qh-text)]">Data Management</h3>
            <p className="mt-1 text-xs text-[var(--qh-text-muted)]">
              Export your complete screening records or restore the pre-seeded demo jobs and candidates.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => downloadAuthenticatedFile('/export/results.csv', 'quantum-hire-results.csv')}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--qh-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--qh-text)] hover:border-[var(--qh-accent)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Results (CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => downloadAuthenticatedFile('/export/data.json', 'quantum-hire-export.json')}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--qh-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--qh-text)] hover:border-[var(--qh-accent)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Full Backup (JSON)</span>
              </button>
              {(user.role === 'admin' || user.role === 'recruiter') && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Demo Data</span>
                </button>
              )}
            </div>
          </section>

          {user.role === 'admin' && teamUsers.length > 0 && (
            <section className="rounded-2xl qh-card p-6">
              <h3 className="mb-3 text-base font-semibold text-[var(--qh-text)]">Team &amp; Roles</h3>
              <div className="divide-y divide-[var(--qh-border)]">
                {teamUsers.map((u) => (
                  <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[var(--qh-text)]">{u.name}</p>
                      <p className="text-xs text-[var(--qh-text-subtle)]">{u.email}</p>
                    </div>
                    <select
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                      className="rounded-lg border border-[var(--qh-border)] bg-[var(--qh-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--qh-text)] disabled:opacity-60"
                    >
                      <option value="admin">Admin</option>
                      <option value="recruiter">Recruiter</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl qh-card p-6">
            <h3 className="mb-3 text-base font-semibold text-[var(--qh-text)]">Recent Audit Log</h3>
            <div className="divide-y divide-[var(--qh-border)]">
              {auditLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-xs">
                  <span className="text-[var(--qh-text)]">{log.summary}</span>
                  <span className="text-[var(--qh-text-subtle)]">
                    {log.userName} · {formatRelativeDate(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
