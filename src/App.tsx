import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type {
  AIStatusInfo,
  AppSettings,
  DashboardStats,
  Job,
  UserPublic,
} from '../shared/types.ts';
import {
  api,
  ApiError,
  setAuthToken,
  streamScreeningProgress,
  type AuthResponse,
  type CandidateListItem,
  type ScreeningResultWithRefs,
} from './lib/api.ts';
import { ToastProvider, useToast } from './components/ToastProvider.tsx';
import { AppShell } from './components/AppShell.tsx';
import { CommandPalette, type PageId } from './components/CommandPalette.tsx';
import { AssistantPanel } from './components/AssistantPanel.tsx';
import { QuantumIntro, OrbitTransitionOverlay } from './components/QuantumIntro.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { JobsPage } from './pages/JobsPage.tsx';
import { UploadPage } from './pages/UploadPage.tsx';
import { CandidatesPage } from './pages/CandidatesPage.tsx';
import { ScreeningPage } from './pages/ScreeningPage.tsx';
import { ComparePage } from './pages/ComparePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

function applyThemeToDocument(theme: AppSettings['theme'], accent: AppSettings['accent'], animationsEnabled: boolean) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', useDark);
  root.setAttribute('data-accent', accent);
  root.classList.toggle('reduce-motion', !animationsEnabled);
}

function QuantumHireApp() {
  const { notify } = useToast();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [aiStatus, setAiStatus] = useState<AIStatusInfo | null>(null);

  const [showIntro, setShowIntro] = useState(() => {
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const played = sessionStorage.getItem('qh_intro_played') === '1';
      return !reduced && !played;
    } catch {
      return false;
    }
  });
  const [enteringDashboard, setEnteringDashboard] = useState(false);

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [contextJobId, setContextJobId] = useState<string | undefined>(undefined);
  const [contextCandidateId, setContextCandidateId] = useState<string | undefined>(undefined);
  const [compareIds, setCompareIds] = useState<string[] | undefined>(undefined);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<CandidateListItem[]>([]);
  const [screeningResults, setScreeningResults] = useState<ScreeningResultWithRefs[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  const [screeningProgress, setScreeningProgress] = useState<{
    active: boolean;
    completed: number;
    total: number;
    currentCandidate: string;
  } | null>(null);

  const [preAuthDark, setPreAuthDark] = useState(true);

  const isDark = settings
    ? settings.theme === 'dark' ||
      (settings.theme === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)
    : preAuthDark;

  useEffect(() => {
    if (settings) {
      applyThemeToDocument(settings.theme, settings.accent, settings.animationsEnabled);
    } else {
      applyThemeToDocument(preAuthDark ? 'dark' : 'light', 'gold', true);
    }
  }, [settings, preAuthDark]);

  // Ctrl/Cmd + K global command palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && user) {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const refreshAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [statsRes, jobsRes, candRes, scrRes] = await Promise.all([
        api.getDashboardStats(),
        api.listJobs(),
        api.listCandidates(),
        api.listScreeningResults(),
      ]);
      setStats(statsRes);
      setJobs(jobsRes.jobs);
      setCandidates(candRes.candidates);
      setScreeningResults(scrRes.results);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
        return;
      }
      notify(err instanceof ApiError ? err.message : 'Failed to refresh workspace data.', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  const handleAuthenticated = async (data: AuthResponse) => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAuthToken(data.token);
    setUser(data.user);
    setSettings(data.settings);
    setAiStatus(data.aiStatus);
    setActivePage('dashboard');
    if (!prefersReduced && data.settings.animationsEnabled) {
      setEnteringDashboard(true);
      window.setTimeout(() => setEnteringDashboard(false), 950);
    }
    await refreshAll();
    notify(`Welcome back, ${data.user.name}.`, 'success');
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setSettings(null);
    setAssistantOpen(false);
    setActivePage('dashboard');
  };

  const handleToggleTheme = async () => {
    if (!settings) {
      setPreAuthDark((d) => !d);
      return;
    }
    const nextTheme = isDark ? 'light' : 'dark';
    setSettings({ ...settings, theme: nextTheme });
    try {
      const res = await api.updateSettings({ theme: nextTheme });
      setSettings(res.settings);
    } catch {
      // Keep local toggle applied
    }
  };

  const handleNavigate = (page: PageId, context?: { jobId?: string; candidateId?: string }) => {
    setActivePage(page);
    if (context?.jobId !== undefined) setContextJobId(context.jobId);
    if (context?.candidateId !== undefined) setContextCandidateId(context.candidateId);
  };

  const handleAskAssistant = (prompt: string) => {
    setQueuedPrompt(prompt);
    if (activePage !== 'assistant') {
      setAssistantOpen(true);
    }
  };

  const handleRunScreening = async (jobId: string, candidateIds: string[]) => {
    try {
      const { taskId, total } = await api.runScreening(jobId, candidateIds);
      setActivePage('screening');
      setContextJobId(jobId);
      setScreeningProgress({
        active: true,
        completed: 0,
        total,
        currentCandidate: 'Preparing evaluation...',
      });
      await streamScreeningProgress(taskId, (progress) => {
        setScreeningProgress({
          active: progress.status === 'running',
          completed: progress.completed,
          total: progress.total,
          currentCandidate: progress.currentCandidate,
        });
        if (progress.status === 'completed') {
          notify(`Completed AI screening for ${progress.completed}/${progress.total} candidates.`, 'success');
          refreshAll();
          window.setTimeout(() => setScreeningProgress(null), 1500);
        }
        if (progress.status === 'failed') {
          notify(progress.error || 'AI screening failed.', 'error');
          setScreeningProgress(null);
        }
      });
    } catch (err) {
      setScreeningProgress(null);
      notify(err instanceof ApiError ? err.message : 'Unable to start AI screening.', 'error');
    }
  };

  if (!user || !settings) {
    return (
      <>
        <AuthPage
          onAuthenticated={handleAuthenticated}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
        />
        <AnimatePresence>
          {showIntro && <QuantumIntro onComplete={() => setShowIntro(false)} />}
        </AnimatePresence>
      </>
    );
  }

  return (
    <>
      <AnimatePresence>
        {enteringDashboard && <OrbitTransitionOverlay />}
      </AnimatePresence>
      <AppShell
        activePage={activePage}
        onNavigate={(p) => handleNavigate(p)}
        user={user}
        aiStatus={aiStatus}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        onOpenSearch={() => setSearchOpen(true)}
        onLogout={handleLogout}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activePage}
            initial={{ opacity: 0, y: settings.animationsEnabled ? 8 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: settings.animationsEnabled ? -6 : 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {activePage === 'dashboard' && (
              <DashboardPage
                stats={stats}
                loading={loadingData && !stats}
                blindMode={settings.blindScreeningMode}
                onNavigate={handleNavigate}
                onNewJob={() => setActivePage('jobs')}
              />
            )}

            {activePage === 'jobs' && (
              <JobsPage
                jobs={jobs}
                userRole={user.role}
                defaultWeights={settings.defaultWeights}
                onRefresh={refreshAll}
                onScreenJob={(jobId) => handleNavigate('screening', { jobId })}
              />
            )}

            {activePage === 'upload' && (
              <UploadPage
                jobs={jobs}
                settings={settings}
                userRole={user.role}
                onRefresh={refreshAll}
                onGoToScreening={(jobId) => handleNavigate('screening', { jobId })}
                onGoToCandidate={(candidateId) => handleNavigate('candidates', { candidateId })}
              />
            )}

            {activePage === 'candidates' && (
              <CandidatesPage
                items={candidates}
                jobs={jobs}
                blindMode={settings.blindScreeningMode}
                compact={settings.tableDensity === 'compact'}
                userRole={user.role}
                initialCandidateId={contextCandidateId}
                onRefresh={refreshAll}
                onCompare={(ids) => {
                  setCompareIds(ids);
                  setActivePage('compare');
                }}
                onRunScreening={handleRunScreening}
                onAskAboutCandidate={(_id, name) =>
                  handleAskAssistant(
                    `Summarize ${name}'s strengths, experience, and fit against our active job roles.`
                  )
                }
              />
            )}

            {activePage === 'screening' && (
              <ScreeningPage
                jobs={jobs}
                candidates={candidates}
                results={screeningResults}
                blindMode={settings.blindScreeningMode}
                compact={settings.tableDensity === 'compact'}
                userRole={user.role}
                initialJobId={contextJobId}
                initialCandidateId={contextCandidateId}
                screeningProgress={screeningProgress}
                onRunScreening={handleRunScreening}
                onRefresh={refreshAll}
                onCompare={(ids) => {
                  setCompareIds(ids);
                  setActivePage('compare');
                }}
                onAskAssistant={handleAskAssistant}
              />
            )}

            {activePage === 'compare' && (
              <ComparePage
                candidates={candidates}
                jobs={jobs}
                blindMode={settings.blindScreeningMode}
                initialIds={compareIds}
                onAskAssistant={handleAskAssistant}
              />
            )}

            {activePage === 'assistant' && (
              <AssistantPanel
                mode="page"
                settings={settings}
                pageContext={{ page: activePage, jobId: contextJobId, candidateId: contextCandidateId }}
                queuedPrompt={queuedPrompt}
                onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
              />
            )}

            {activePage === 'settings' && (
              <SettingsPage
                user={user}
                settings={settings}
                aiStatus={aiStatus}
                onSettingsUpdated={(next, nextStatus) => {
                  setSettings(next);
                  if (nextStatus) setAiStatus(nextStatus);
                }}
                onUserUpdated={setUser}
                onRefreshAll={refreshAll}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </AppShell>

      {/* Global Floating Assistant */}
      {activePage !== 'assistant' && (
        <AssistantPanel
          mode="floating"
          settings={settings}
          pageContext={{ page: activePage, jobId: contextJobId, candidateId: contextCandidateId }}
          queuedPrompt={queuedPrompt}
          onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
          open={assistantOpen}
          onOpenChange={setAssistantOpen}
        />
      )}

      {/* Ctrl/Cmd + K Command Palette */}
      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={handleNavigate}
        jobs={jobs}
        candidates={candidates.map((c) => c.candidate)}
        blindMode={settings.blindScreeningMode}
      />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <QuantumHireApp />
    </ToastProvider>
  );
}
