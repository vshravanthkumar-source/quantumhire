import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type {
  AppSettings,
  Candidate,
  CandidateStatus,
  ChatConversation,
  ChatMessage,
  Job,
  ScreeningResult,
  UserRole,
} from './shared/types.ts';
import {
  extractCandidateProfileWithAI,
  extractJobRequirements,
  getAIStatusInfo,
  runAssistantStream,
  runCandidateScreening,
  testGeminiConnection,
} from './server/ai.ts';
import {
  hashPassword,
  requireAuth,
  requireRole,
  signToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  DEFAULT_SETTINGS,
  createUser,
  makeInitials,
  normalizeWeights,
  store,
} from './server/db.ts';
import { parseResumeBuffer } from './server/parser.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.disable('x-powered-by');

app.use(express.json({ limit: '2mb' }));

// Security headers (no X-Frame-Options so AI Studio iframe works seamlessly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Same-origin / matched-origin CORS (no wildcard on authenticated endpoints)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host || origin === process.env.APP_URL) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Vary', 'Origin');
      }
    } catch {
      // Ignore malformed origin header
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function apiError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

// Per-user sliding window chat rate limiter
const chatRateBuckets = new Map<string, number[]>();
function checkChatRateLimit(userId: string, limitPerHour: number): boolean {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const timestamps = (chatRateBuckets.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limitPerHour) {
    chatRateBuckets.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  chatRateBuckets.set(userId, timestamps);
  return true;
}

// Background screening tasks (for SSE progress)
interface ScreeningTaskState {
  id: string;
  jobId: string;
  total: number;
  completed: number;
  currentCandidate: string;
  status: 'running' | 'completed' | 'failed';
  results: Array<{ candidateId: string; name: string; score?: number; error?: string }>;
  error?: string;
}
const screeningTasks = new Map<string, ScreeningTaskState>();

// Safe multer upload configuration (memory storage, strict size guard)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // Hard ceiling; per-setting maxFileSizeMb also enforced
    files: 20,
  },
});

// ==========================================
// HEALTH
// ==========================================
app.get('/api/v1/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'quantum-hire',
    aiConfigured: getAIStatusInfo().configured,
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// AUTH ROUTES
// ==========================================
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  title: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

app.post('/api/v1/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid registration data.');
    return;
  }
  try {
    const user = createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      title: parsed.data.title,
      role: 'recruiter',
    });
    const publicUser = store.toPublicUser(user);
    const token = signToken(publicUser);
    store.logAudit({
      userId: user.id,
      userName: user.name,
      action: 'register',
      entityType: 'auth',
      entityId: user.id,
      summary: `Created account for ${user.email}`,
    });
    res.status(201).json({
      token,
      user: publicUser,
      settings: store.getUserSettings(user.id),
      aiStatus: getAIStatusInfo(store.getUserSettings(user.id)),
    });
  } catch (err) {
    apiError(res, 409, 'EMAIL_EXISTS', err instanceof Error ? err.message : 'Registration failed.');
  }
});

app.post('/api/v1/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid credentials.');
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = store.data.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    apiError(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    return;
  }
  const publicUser = store.toPublicUser(user);
  const token = signToken(publicUser);
  const settings = store.getUserSettings(user.id);
  store.logAudit({
    userId: user.id,
    userName: user.name,
    action: 'login',
    entityType: 'auth',
    entityId: user.id,
    summary: `${user.name} signed in`,
  });
  res.json({ token, user: publicUser, settings, aiStatus: getAIStatusInfo(settings) });
});

app.post('/api/v1/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authUser) {
    store.logAudit({
      userId: req.authUser.sub,
      userName: req.authUser.name,
      action: 'logout',
      entityType: 'auth',
      summary: `${req.authUser.name} signed out`,
    });
  }
  res.json({ ok: true });
});

app.get('/api/v1/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = store.data.users.find((u) => u.id === req.authUser?.sub);
  if (!user) {
    apiError(res, 404, 'USER_NOT_FOUND', 'Account no longer exists.');
    return;
  }
  const settings = store.getUserSettings(user.id);
  res.json({ user: store.toPublicUser(user), settings, aiStatus: getAIStatusInfo(settings) });
});

app.put('/api/v1/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    title: z.string().trim().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid profile update.');
    return;
  }
  const user = store.data.users.find((u) => u.id === req.authUser?.sub);
  if (!user) {
    apiError(res, 404, 'USER_NOT_FOUND', 'Account not found.');
    return;
  }
  user.name = parsed.data.name;
  user.title = parsed.data.title?.trim() || user.title;
  user.initials = makeInitials(parsed.data.name);
  store.save();
  res.json({ user: store.toPublicUser(user) });
});

app.put('/api/v1/auth/password', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid password input.');
    return;
  }
  const user = store.data.users.find((u) => u.id === req.authUser?.sub);
  if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
    apiError(res, 400, 'WRONG_PASSWORD', 'Current password is incorrect.');
    return;
  }
  user.passwordHash = hashPassword(parsed.data.newPassword);
  store.save();
  store.logAudit({
    userId: user.id,
    userName: user.name,
    action: 'password_change',
    entityType: 'auth',
    summary: 'Updated account password',
  });
  res.json({ ok: true });
});

// ==========================================
// DASHBOARD
// ==========================================
app.get('/api/v1/dashboard/stats', requireAuth, (_req, res) => {
  res.json(store.computeDashboardStats());
});

// ==========================================
// JOBS CRUD & AI EXTRACTION
// ==========================================
const weightsSchema = z.object({
  skills: z.number().min(0).max(100),
  experience: z.number().min(0).max(100),
  education: z.number().min(0).max(100),
  fit: z.number().min(0).max(100),
});

const jobSchema = z.object({
  title: z.string().trim().min(2, 'Job title is required.').max(120),
  department: z.string().trim().min(1).max(80).default('Engineering'),
  location: z.string().trim().min(1).max(80).default('Hybrid'),
  employmentType: z.enum(['Full-time', 'Part-time', 'Contract', 'Internship']).default('Full-time'),
  experienceMin: z.number().int().min(0).max(40).default(2),
  experienceMax: z.number().int().min(0).max(45).default(6),
  salaryRange: z.string().trim().max(80).default('Competitive'),
  educationRequirement: z.string().trim().max(240).default("Bachelor's degree or equivalent"),
  description: z.string().trim().min(10, 'Provide a job description (at least 10 characters).').max(12000),
  mustHaveSkills: z.array(z.string().trim().min(1)).default([]),
  niceToHaveSkills: z.array(z.string().trim().min(1)).default([]),
  customCriteria: z.string().trim().max(1000).default(''),
  weights: weightsSchema.optional(),
  status: z.enum(['active', 'closed', 'draft']).default('active'),
});

app.get('/api/v1/jobs', requireAuth, (_req, res) => {
  const jobs = [...store.data.jobs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ jobs });
});

app.get('/api/v1/jobs/:id', requireAuth, (req, res) => {
  const job = store.data.jobs.find((j) => j.id === req.params.id);
  if (!job) {
    apiError(res, 404, 'JOB_NOT_FOUND', 'Job opening not found.');
    return;
  }
  res.json({ job });
});

app.post('/api/v1/jobs/extract-requirements', requireAuth, requireRole('admin', 'recruiter'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ description: z.string().trim().min(15, 'Paste at least 15 characters of job description text.').max(12000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid description.');
    return;
  }
  try {
    const settings = store.getUserSettings(req.authUser!.sub);
    const extracted = await extractJobRequirements(parsed.data.description, settings);
    res.json({ extracted });
  } catch (err) {
    const e = err as Error & { statusCode?: number; code?: string };
    apiError(res, e.statusCode ?? 502, e.code ?? 'AI_ERROR', e.message || 'Could not extract job requirements.');
  }
});

app.post('/api/v1/jobs', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const parsed = jobSchema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid job data.');
    return;
  }
  const settings = store.getUserSettings(req.authUser!.sub);
  const now = new Date().toISOString();
  const job: Job = {
    id: `job_${crypto.randomBytes(6).toString('hex')}`,
    ...parsed.data,
    experienceMax: Math.max(parsed.data.experienceMin, parsed.data.experienceMax),
    weights: normalizeWeights(parsed.data.weights ?? settings.defaultWeights),
    createdBy: req.authUser!.sub,
    createdAt: now,
    updatedAt: now,
  };
  store.data.jobs.unshift(job);
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'create',
    entityType: 'job',
    entityId: job.id,
    summary: `Created job role "${job.title}"`,
  });
  res.status(201).json({ job });
});

app.put('/api/v1/jobs/:id', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const job = store.data.jobs.find((j) => j.id === req.params.id);
  if (!job) {
    apiError(res, 404, 'JOB_NOT_FOUND', 'Job opening not found.');
    return;
  }
  const parsed = jobSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid job update.');
    return;
  }
  const settings = store.getUserSettings(req.authUser!.sub);
  Object.assign(job, parsed.data);
  if (parsed.data.weights) {
    job.weights = normalizeWeights(parsed.data.weights);
    store.recalculateJobScores(job.id, job.weights, settings.shortlistThreshold, settings.rejectReviewThreshold);
  }
  job.experienceMax = Math.max(job.experienceMin, job.experienceMax);
  job.updatedAt = new Date().toISOString();
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'update',
    entityType: 'job',
    entityId: job.id,
    summary: `Updated job role "${job.title}"`,
  });
  res.json({ job });
});

app.post('/api/v1/jobs/:id/duplicate', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const source = store.data.jobs.find((j) => j.id === req.params.id);
  if (!source) {
    apiError(res, 404, 'JOB_NOT_FOUND', 'Job opening not found.');
    return;
  }
  const now = new Date().toISOString();
  const copy: Job = {
    ...structuredClone(source),
    id: `job_${crypto.randomBytes(6).toString('hex')}`,
    title: `${source.title} (Copy)`,
    status: 'draft',
    createdBy: req.authUser!.sub,
    createdAt: now,
    updatedAt: now,
  };
  store.data.jobs.unshift(copy);
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'duplicate',
    entityType: 'job',
    entityId: copy.id,
    summary: `Duplicated "${source.title}"`,
  });
  res.status(201).json({ job: copy });
});

app.delete('/api/v1/jobs/:id', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const idx = store.data.jobs.findIndex((j) => j.id === req.params.id);
  if (idx === -1) {
    apiError(res, 404, 'JOB_NOT_FOUND', 'Job opening not found.');
    return;
  }
  const [removed] = store.data.jobs.splice(idx, 1);
  store.data.screeningResults = store.data.screeningResults.filter((r) => r.jobId !== removed.id);
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'delete',
    entityType: 'job',
    entityId: removed.id,
    summary: `Deleted job role "${removed.title}"`,
  });
  res.json({ ok: true });
});

// ==========================================
// CANDIDATES & RESUME UPLOAD
// ==========================================
app.get('/api/v1/candidates', requireAuth, (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const status = String(req.query.status ?? '').trim();
  const jobId = String(req.query.jobId ?? '').trim();

  const items = store.data.candidates
    .map((c) => {
      const screenings = store.data.screeningResults.filter((r) =>
        jobId ? r.candidateId === c.id && r.jobId === jobId : r.candidateId === c.id
      );
      const best = [...screenings].sort((a, b) => b.overallScore - a.overallScore)[0] ?? null;
      return { candidate: c, bestScreening: best, screeningCount: screenings.length };
    })
    .filter((item) => {
      if (status && status !== 'all' && item.candidate.status !== status) return false;
      if (jobId && jobId !== 'all') {
        const matchesTarget = item.candidate.targetJobId === jobId;
        if (!matchesTarget && !item.bestScreening) return false;
      }
      if (!q) return true;
      return (
        item.candidate.name.toLowerCase().includes(q) ||
        item.candidate.email.toLowerCase().includes(q) ||
        item.candidate.profile.skills.some((s) => s.toLowerCase().includes(q)) ||
        item.candidate.profile.summary.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.bestScreening?.overallScore ?? -1) - (a.bestScreening?.overallScore ?? -1));

  res.json({ candidates: items });
});

app.get('/api/v1/candidates/:id', requireAuth, (req, res) => {
  const candidate = store.data.candidates.find((c) => c.id === req.params.id);
  if (!candidate) {
    apiError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate not found.');
    return;
  }
  const screenings = store.data.screeningResults
    .filter((r) => r.candidateId === candidate.id)
    .sort((a, b) => b.overallScore - a.overallScore);
  res.json({ candidate, screenings });
});

app.get('/api/v1/candidates/:id/resume', requireAuth, (req, res) => {
  const candidate = store.data.candidates.find((c) => c.id === req.params.id);
  if (!candidate) {
    apiError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate not found.');
    return;
  }
  const uploadDir = store.getUploadDir();
  const safeBase = `${candidate.id}.${candidate.fileType}`;
  const resolved = path.resolve(uploadDir, safeBase);
  if (resolved.startsWith(uploadDir + path.sep) && fs.existsSync(resolved)) {
    res.download(resolved, path.basename(candidate.fileName));
    return;
  }
  // Fallback for seeded demo resumes: serve clean extracted text file
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${path.basename(candidate.fileName)}.txt"`);
  res.send(candidate.rawText);
});

app.post(
  '/api/v1/candidates/upload',
  requireAuth,
  requireRole('admin', 'recruiter'),
  upload.array('files', 20),
  async (req: AuthenticatedRequest, res) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (files.length === 0) {
      apiError(res, 400, 'NO_FILES', 'Select at least one PDF, DOCX, or TXT resume to upload.');
      return;
    }

    const settings = store.getUserSettings(req.authUser!.sub);
    if (files.length > settings.maxFilesPerBatch) {
      apiError(
        res,
        400,
        'BATCH_LIMIT',
        `Upload limit is ${settings.maxFilesPerBatch} files per batch (configurable in Settings).`
      );
      return;
    }

    const targetJobId = typeof req.body?.jobId === 'string' && req.body.jobId.trim() ? req.body.jobId.trim() : undefined;
    const autoScreen = req.body?.autoScreen === 'true' || settings.autoScreenOnUpload;
    const targetJob = targetJobId ? store.data.jobs.find((j) => j.id === targetJobId) : undefined;
    const aiReady = getAIStatusInfo(settings).configured;

    const outcomes: Array<{
      fileName: string;
      status: 'parsed' | 'duplicate' | 'error';
      candidate?: Candidate;
      screening?: ScreeningResult;
      message?: string;
    }> = [];

    for (const file of files) {
      try {
        if (file.size > settings.maxFileSizeMb * 1024 * 1024) {
          outcomes.push({
            fileName: file.originalname,
            status: 'error',
            message: `File exceeds ${settings.maxFileSizeMb} MB limit.`,
          });
          continue;
        }

        const parsed = await parseResumeBuffer(file.buffer, file.originalname, settings.allowedFileTypes);
        const existingByHash = store.data.candidates.find((c) => c.fileHash === parsed.fileHash);

        if (existingByHash && settings.duplicateHandling === 'skip') {
          outcomes.push({
            fileName: file.originalname,
            status: 'duplicate',
            candidate: existingByHash,
            message: `Skipped duplicate resume (already uploaded as ${existingByHash.name}).`,
          });
          continue;
        }

        let name = file.originalname.replace(/\.(pdf|docx|txt|md)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Unknown Candidate';
        let email = 'Unknown';
        let phone = 'Unknown';
        let aiWarning = '';
        let profile: Candidate['profile'] = {
          summary: parsed.text ? parsed.text.slice(0, 260) : 'Resume uploaded. Add GEMINI_API_KEY for full structured extraction.',
          location: 'Unknown',
          skills: [],
          education: [],
          experience: [],
          totalYearsExperience: 0,
          projects: [],
          certifications: [],
          languages: [],
        };

        if (aiReady) {
          try {
            const pdfBase64 = parsed.fileType === 'pdf' ? file.buffer.toString('base64') : undefined;
            const extracted = await extractCandidateProfileWithAI(parsed.text, file.originalname, settings, pdfBase64);
            name = extracted.name;
            email = extracted.email;
            phone = extracted.phone;
            profile = extracted.profile;
          } catch (aiErr) {
            aiWarning = aiErr instanceof Error ? aiErr.message : 'Structured AI extraction failed.';
          }
        } else {
          // Basic honest regex extraction strictly for email/phone when Gemini isn't configured yet
          const emailMatch = parsed.text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
          const phoneMatch = parsed.text.match(/(?:\+?\d[\d\s\-()]{8,}\d)/);
          if (emailMatch) email = emailMatch[0];
          if (phoneMatch) phone = phoneMatch[0].trim();
          aiWarning = 'Saved raw resume text. Configure GEMINI_API_KEY in Secrets to enable AI extraction & scoring.';
        }

        const now = new Date().toISOString();
        let candidate: Candidate;

        if (existingByHash && settings.duplicateHandling === 'overwrite') {
          existingByHash.name = name;
          existingByHash.email = email;
          existingByHash.phone = phone;
          existingByHash.rawText = parsed.text;
          existingByHash.fileName = file.originalname;
          existingByHash.fileSizeBytes = file.size;
          existingByHash.profile = profile;
          existingByHash.targetJobId = targetJobId ?? existingByHash.targetJobId;
          existingByHash.updatedAt = now;
          candidate = existingByHash;
        } else {
          candidate = {
            id: `cand_${crypto.randomBytes(6).toString('hex')}`,
            name,
            email,
            phone,
            fileName: file.originalname,
            fileType: parsed.fileType,
            fileHash: parsed.fileHash,
            fileSizeBytes: file.size,
            rawText: parsed.text || '(No embedded text extracted from file.)',
            profile,
            status: 'new',
            targetJobId,
            notes: '',
            uploadedBy: req.authUser!.sub,
            createdAt: now,
            updatedAt: now,
          };
          store.data.candidates.unshift(candidate);
        }

        // Persist raw file securely with path boundary verification
        const uploadDir = store.getUploadDir();
        const dest = path.resolve(uploadDir, `${candidate.id}.${candidate.fileType}`);
        if (dest.startsWith(uploadDir + path.sep)) {
          fs.writeFileSync(dest, file.buffer);
        }

        let screening: ScreeningResult | undefined;
        if (autoScreen && targetJob && aiReady && !aiWarning) {
          try {
            const evaluated = await runCandidateScreening(candidate, targetJob, targetJob.weights, settings);
            screening = {
              id: `scr_${crypto.randomBytes(6).toString('hex')}`,
              candidateId: candidate.id,
              jobId: targetJob.id,
              weightsUsed: { ...targetJob.weights },
              ...evaluated,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            store.data.screeningResults = store.data.screeningResults.filter(
              (r) => !(r.candidateId === candidate.id && r.jobId === targetJob.id)
            );
            store.data.screeningResults.unshift(screening);
            candidate.status = 'screened';
          } catch (scrErr) {
            aiWarning = scrErr instanceof Error ? scrErr.message : 'Auto-screening failed.';
          }
        }

        store.save();
        store.logAudit({
          userId: req.authUser!.sub,
          userName: req.authUser!.name,
          action: 'upload',
          entityType: 'candidate',
          entityId: candidate.id,
          summary: `Uploaded resume "${file.originalname}" for ${candidate.name}`,
        });

        outcomes.push({
          fileName: file.originalname,
          status: 'parsed',
          candidate,
          screening,
          message: aiWarning || 'Parsed successfully.',
        });
      } catch (err) {
        outcomes.push({
          fileName: file.originalname,
          status: 'error',
          message: err instanceof Error ? err.message : 'Failed to parse resume.',
        });
      }
    }

    res.status(201).json({ results: outcomes });
  }
);

app.put('/api/v1/candidates/:id', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const candidate = store.data.candidates.find((c) => c.id === req.params.id);
  if (!candidate) {
    apiError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate not found.');
    return;
  }
  const schema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(60).optional(),
    status: z.enum(['new', 'screened', 'shortlisted', 'hold', 'rejected', 'hired']).optional(),
    notes: z.string().max(4000).optional(),
    targetJobId: z.string().optional(),
    profile: z
      .object({
        summary: z.string().max(2000).optional(),
        location: z.string().max(120).optional(),
        linkedin: z.string().max(240).optional(),
        github: z.string().max(240).optional(),
        skills: z.array(z.string().trim().min(1)).optional(),
        totalYearsExperience: z.number().min(0).max(60).optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid update.');
    return;
  }
  if (parsed.data.name !== undefined) candidate.name = parsed.data.name;
  if (parsed.data.email !== undefined) candidate.email = parsed.data.email;
  if (parsed.data.phone !== undefined) candidate.phone = parsed.data.phone;
  if (parsed.data.status !== undefined) candidate.status = parsed.data.status;
  if (parsed.data.notes !== undefined) candidate.notes = parsed.data.notes;
  if (parsed.data.targetJobId !== undefined) candidate.targetJobId = parsed.data.targetJobId;
  if (parsed.data.profile) {
    candidate.profile = { ...candidate.profile, ...parsed.data.profile };
  }
  candidate.updatedAt = new Date().toISOString();
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'update',
    entityType: 'candidate',
    entityId: candidate.id,
    summary: `Updated candidate profile for ${candidate.name}`,
  });
  res.json({ candidate });
});

app.delete('/api/v1/candidates/:id', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const idx = store.data.candidates.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    apiError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate not found.');
    return;
  }
  const [removed] = store.data.candidates.splice(idx, 1);
  store.data.screeningResults = store.data.screeningResults.filter((r) => r.candidateId !== removed.id);
  const uploadDir = store.getUploadDir();
  const filePath = path.resolve(uploadDir, `${removed.id}.${removed.fileType}`);
  if (filePath.startsWith(uploadDir + path.sep) && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  store.save();
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'delete',
    entityType: 'candidate',
    entityId: removed.id,
    summary: `Deleted candidate ${removed.name} (GDPR/DPDP removal)`,
  });
  res.json({ ok: true });
});

// ==========================================
// AI SCREENING & RESULTS
// ==========================================
app.get('/api/v1/screening/results', requireAuth, (req, res) => {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId !== 'all' ? req.query.jobId : '';
  const jobMap = new Map(store.data.jobs.map((j) => [j.id, j]));
  const candMap = new Map(store.data.candidates.map((c) => [c.id, c]));

  const results = store.data.screeningResults
    .filter((r) => (!jobId || r.jobId === jobId))
    .map((r) => ({
      ...r,
      candidate: candMap.get(r.candidateId) ?? null,
      job: jobMap.get(r.jobId) ?? null,
    }))
    .filter((r) => r.candidate !== null && r.job !== null)
    .sort((a, b) => b.overallScore - a.overallScore);

  res.json({ results });
});

app.post('/api/v1/screening/run', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    jobId: z.string().min(1),
    candidateIds: z.array(z.string().min(1)).min(1).max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid screening request.');
    return;
  }
  const job = store.data.jobs.find((j) => j.id === parsed.data.jobId);
  if (!job) {
    apiError(res, 404, 'JOB_NOT_FOUND', 'Selected job opening not found.');
    return;
  }
  const settings = store.getUserSettings(req.authUser!.sub);
  if (!getAIStatusInfo(settings).configured) {
    apiError(
      res,
      503,
      'AI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured in environment secrets. Add it in AI Studio Settings → Secrets to run live AI screening.'
    );
    return;
  }

  const taskId = `task_${crypto.randomBytes(6).toString('hex')}`;
  const candidatesToScreen = parsed.data.candidateIds
    .map((id) => store.data.candidates.find((c) => c.id === id))
    .filter((c): c is Candidate => Boolean(c));

  const task: ScreeningTaskState = {
    id: taskId,
    jobId: job.id,
    total: candidatesToScreen.length,
    completed: 0,
    currentCandidate: candidatesToScreen[0]?.name ?? '',
    status: 'running',
    results: [],
  };
  screeningTasks.set(taskId, task);

  // Execute sequentially in background so SSE streams clean progress
  const actor = { id: req.authUser!.sub, name: req.authUser!.name };
  (async () => {
    for (const candidate of candidatesToScreen) {
      task.currentCandidate = candidate.name;
      try {
        const evaluated = await runCandidateScreening(candidate, job, job.weights, settings);
        const now = new Date().toISOString();
        const existingIdx = store.data.screeningResults.findIndex(
          (r) => r.candidateId === candidate.id && r.jobId === job.id
        );
        const record: ScreeningResult = {
          id: existingIdx >= 0 ? store.data.screeningResults[existingIdx].id : `scr_${crypto.randomBytes(6).toString('hex')}`,
          candidateId: candidate.id,
          jobId: job.id,
          weightsUsed: { ...job.weights },
          decision: existingIdx >= 0 ? store.data.screeningResults[existingIdx].decision : undefined,
          ...evaluated,
          createdAt: existingIdx >= 0 ? store.data.screeningResults[existingIdx].createdAt : now,
          updatedAt: now,
        };
        if (existingIdx >= 0) {
          store.data.screeningResults[existingIdx] = record;
        } else {
          store.data.screeningResults.unshift(record);
        }
        if (candidate.status === 'new') {
          candidate.status = 'screened';
          candidate.updatedAt = now;
        }
        store.save();
        task.results.push({ candidateId: candidate.id, name: candidate.name, score: record.overallScore });
      } catch (err) {
        task.results.push({
          candidateId: candidate.id,
          name: candidate.name,
          error: err instanceof Error ? err.message : 'Screening failed.',
        });
      }
      task.completed += 1;
    }
    task.status = task.results.every((r) => Boolean(r.error)) ? 'failed' : 'completed';
    if (task.status === 'failed') {
      task.error = task.results[0]?.error ?? 'Screening failed.';
    }
    store.logAudit({
      userId: actor.id,
      userName: actor.name,
      action: 'screen',
      entityType: 'screening',
      entityId: job.id,
      summary: `Screened ${task.results.filter((r) => !r.error).length}/${task.total} candidates for "${job.title}"`,
    });
  })().catch(() => {
    task.status = 'failed';
    task.error = 'Unexpected error while screening candidates.';
  });

  res.status(202).json({ taskId, total: task.total });
});

app.get('/api/v1/screening/progress/:taskId', requireAuth, (req, res) => {
  const taskId = String(req.params.taskId);
  const task = screeningTasks.get(taskId);
  if (!task) {
    apiError(res, 404, 'TASK_NOT_FOUND', 'Screening task not found.');
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendUpdate = () => {
    res.write(`data: ${JSON.stringify(task)}\n\n`);
    if (task.status === 'completed' || task.status === 'failed') {
      clearInterval(timer);
      res.end();
    }
  };

  const timer = setInterval(sendUpdate, 400);
  sendUpdate();
  req.on('close', () => clearInterval(timer));
});

app.patch(
  '/api/v1/screening/results/:id/decision',
  requireAuth,
  requireRole('admin', 'recruiter'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      status: z.enum(['shortlisted', 'hold', 'rejected', 'hired', 'screened']),
      note: z.string().trim().max(1000).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid decision.');
      return;
    }
    if (parsed.data.status === 'rejected' && parsed.data.note.length < 3) {
      apiError(res, 400, 'NOTE_REQUIRED', 'Please include a brief recruiter note before rejecting a candidate.');
      return;
    }
    const result = store.data.screeningResults.find((r) => r.id === req.params.id);
    if (!result) {
      apiError(res, 404, 'RESULT_NOT_FOUND', 'Screening result not found.');
      return;
    }
    const candidate = store.data.candidates.find((c) => c.id === result.candidateId);
    const now = new Date().toISOString();
    result.decision = {
      status: parsed.data.status as CandidateStatus,
      note: parsed.data.note,
      decidedBy: req.authUser!.sub,
      decidedByName: req.authUser!.name,
      decidedAt: now,
    };
    result.updatedAt = now;
    if (candidate) {
      candidate.status = parsed.data.status as CandidateStatus;
      candidate.updatedAt = now;
      if (parsed.data.note) {
        candidate.notes = parsed.data.note;
      }
    }
    store.save();
    store.logAudit({
      userId: req.authUser!.sub,
      userName: req.authUser!.name,
      action: parsed.data.status,
      entityType: 'decision',
      entityId: result.id,
      summary: `Marked ${candidate?.name ?? 'candidate'} as ${parsed.data.status}${parsed.data.note ? ` — "${parsed.data.note.slice(0, 60)}"` : ''}`,
    });
    res.json({ result, candidate });
  }
);

// ==========================================
// COMPARE CANDIDATES
// ==========================================
app.post('/api/v1/compare', requireAuth, (req, res) => {
  const schema = z.object({
    candidateIds: z.array(z.string().min(1)).min(2).max(4),
    jobId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', 'Select 2 to 4 candidates to compare.');
    return;
  }
  const jobId = parsed.data.jobId && parsed.data.jobId !== 'all' ? parsed.data.jobId : '';
  const items = parsed.data.candidateIds
    .map((id) => store.data.candidates.find((c) => c.id === id))
    .filter((c): c is Candidate => Boolean(c))
    .map((candidate) => {
      const screening = store.data.screeningResults
        .filter((r) => r.candidateId === candidate.id && (!jobId || r.jobId === jobId))
        .sort((a, b) => b.overallScore - a.overallScore)[0] ?? null;
      const job = screening ? store.data.jobs.find((j) => j.id === screening.jobId) ?? null : null;
      return { candidate, screening, job };
    });

  const allSkills = [...new Set(items.flatMap((item) => item.candidate.profile.skills))];
  res.json({ items, allSkills });
});

// ==========================================
// QUANTUM ASSISTANT (CONVERSATIONS & SSE)
// ==========================================
app.get('/api/v1/chat/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
  const conversations = store.data.conversations
    .filter((c) => c.userId === req.authUser!.sub)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ conversations });
});

app.post('/api/v1/chat/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 80) : 'New conversation';
  const now = new Date().toISOString();
  const convo: ChatConversation = {
    id: `conv_${crypto.randomBytes(6).toString('hex')}`,
    userId: req.authUser!.sub,
    title,
    createdAt: now,
    updatedAt: now,
  };
  store.data.conversations.unshift(convo);
  store.save();
  res.status(201).json({ conversation: convo });
});

app.patch('/api/v1/chat/conversations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const convo = store.data.conversations.find((c) => c.id === req.params.id && c.userId === req.authUser!.sub);
  if (!convo) {
    apiError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
  if (!title) {
    apiError(res, 400, 'VALIDATION_ERROR', 'Title cannot be empty.');
    return;
  }
  convo.title = title;
  convo.updatedAt = new Date().toISOString();
  store.save();
  res.json({ conversation: convo });
});

app.delete('/api/v1/chat/conversations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const idx = store.data.conversations.findIndex((c) => c.id === req.params.id && c.userId === req.authUser!.sub);
  if (idx === -1) {
    apiError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return;
  }
  const [removed] = store.data.conversations.splice(idx, 1);
  store.data.messages = store.data.messages.filter((m) => m.conversationId !== removed.id);
  store.save();
  res.json({ ok: true });
});

app.get('/api/v1/chat/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  const convo = store.data.conversations.find((c) => c.id === req.params.id && c.userId === req.authUser!.sub);
  if (!convo) {
    apiError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return;
  }
  const messages = store.data.messages
    .filter((m) => m.conversationId === convo.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  res.json({ messages });
});

app.post('/api/v1/chat/conversations/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  const convo = store.data.conversations.find((c) => c.id === req.params.id && c.userId === req.authUser!.sub);
  if (!convo) {
    apiError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return;
  }
  const settings = store.getUserSettings(req.authUser!.sub);
  if (!settings.chatbotEnabled) {
    apiError(res, 403, 'CHATBOT_DISABLED', 'Assistant is disabled in Settings → Assistant.');
    return;
  }
  if (!checkChatRateLimit(req.authUser!.sub, settings.chatRateLimitPerHour)) {
    apiError(res, 429, 'RATE_LIMITED', `Hourly message limit (${settings.chatRateLimitPerHour}/hr) reached.`);
    return;
  }

  const schema = z.object({
    content: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
    pageContext: z
      .object({
        page: z.string().optional(),
        jobId: z.string().optional(),
        candidateId: z.string().optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid message.');
    return;
  }

  const history = store.data.messages
    .filter((m) => m.conversationId === convo.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const userMsg: ChatMessage = {
    id: `msg_${crypto.randomBytes(6).toString('hex')}`,
    conversationId: convo.id,
    role: 'user',
    content: parsed.data.content,
    createdAt: new Date().toISOString(),
  };
  store.data.messages.push(userMsg);
  if (history.length === 0) {
    convo.title = parsed.data.content.slice(0, 48) + (parsed.data.content.length > 48 ? '…' : '');
  }
  convo.updatedAt = userMsg.createdAt;
  store.save();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  sendEvent('user_message', userMsg);

  try {
    const reply = await runAssistantStream(
      parsed.data.content,
      history,
      settings,
      parsed.data.pageContext,
      {
        onStatus: (text) => sendEvent('status', { text }),
        onToolUsed: (tool) => sendEvent('tool', { tool }),
        onDelta: (chunk) => sendEvent('delta', { chunk }),
      }
    );

    const assistantMsg: ChatMessage = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      conversationId: convo.id,
      role: 'assistant',
      content: reply.text,
      toolsUsed: reply.toolsUsed,
      createdAt: new Date().toISOString(),
    };
    store.data.messages.push(assistantMsg);
    convo.updatedAt = assistantMsg.createdAt;
    store.save();

    sendEvent('done', { message: assistantMsg, conversation: convo });
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Assistant encountered an error.';
    sendEvent('error', { message });
    res.end();
  }
});

// ==========================================
// SETTINGS, AI STATUS, TEAM & AUDIT
// ==========================================
app.get('/api/v1/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const settings = store.getUserSettings(req.authUser!.sub);
  res.json({
    settings,
    defaults: DEFAULT_SETTINGS,
    aiStatus: getAIStatusInfo(settings),
  });
});

app.put('/api/v1/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    theme: z.enum(['dark', 'light', 'system']).optional(),
    accent: z.enum(['gold', 'violet', 'cyan', 'silver']).optional(),
    animationsEnabled: z.boolean().optional(),
    tableDensity: z.enum(['comfortable', 'compact']).optional(),
    model: z.enum(['gemini-helium', 'gemini-3.5-flash-lite']).optional(),
    thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
    maxOutputTokens: z.number().int().min(256).max(8192).optional(),
    defaultWeights: weightsSchema.optional(),
    shortlistThreshold: z.number().int().min(40).max(99).optional(),
    rejectReviewThreshold: z.number().int().min(5).max(75).optional(),
    anonymizeBeforeScreening: z.boolean().optional(),
    autoScreenOnUpload: z.boolean().optional(),
    blindScreeningMode: z.boolean().optional(),
    allowedFileTypes: z.array(z.enum(['pdf', 'docx', 'txt'])).min(1).optional(),
    maxFileSizeMb: z.number().int().min(1).max(15).optional(),
    maxFilesPerBatch: z.number().int().min(1).max(20).optional(),
    duplicateHandling: z.enum(['skip', 'overwrite', 'keep']).optional(),
    chatbotEnabled: z.boolean().optional(),
    assistantName: z.string().trim().min(1).max(32).optional(),
    assistantLanguage: z.enum(['en', 'te']).optional(),
    responseStyle: z.enum(['concise', 'detailed']).optional(),
    rememberConversationHistory: z.boolean().optional(),
    chatRateLimitPerHour: z.number().int().min(5).max(300).optional(),
    notifyOnScreeningComplete: z.boolean().optional(),
    notifyOnNewUpload: z.boolean().optional(),
    dataRetentionDays: z.number().int().min(30).max(1825).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid settings payload.');
    return;
  }

  const prev = store.getUserSettings(req.authUser!.sub);
  const updated: AppSettings = store.updateUserSettings(req.authUser!.sub, parsed.data);

  let recalculatedCount = 0;
  const weightsChanged =
    parsed.data.defaultWeights !== undefined ||
    parsed.data.shortlistThreshold !== undefined ||
    parsed.data.rejectReviewThreshold !== undefined;

  if (weightsChanged && (req.authUser!.role === 'admin' || req.authUser!.role === 'recruiter')) {
    recalculatedCount = store.recalculateScoresForWeights(
      updated.defaultWeights,
      updated.shortlistThreshold,
      updated.rejectReviewThreshold
    );
  }

  if (JSON.stringify(prev) !== JSON.stringify(updated)) {
    store.logAudit({
      userId: req.authUser!.sub,
      userName: req.authUser!.name,
      action: 'settings_update',
      entityType: 'settings',
      summary: recalculatedCount > 0
        ? `Updated scoring settings and recalculated ${recalculatedCount} screening scores`
        : 'Updated workspace preferences',
    });
  }

  res.json({
    settings: updated,
    recalculatedCount,
    aiStatus: getAIStatusInfo(updated),
  });
});

app.post('/api/v1/settings/test-ai', requireAuth, async (req: AuthenticatedRequest, res) => {
  const settings = store.getUserSettings(req.authUser!.sub);
  try {
    const result = await testGeminiConnection(settings);
    res.json({ ...result, aiStatus: getAIStatusInfo(settings) });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode ?? 502).json({
      ok: false,
      model: settings.model,
      message: e.message || 'Could not reach Gemini API.',
      aiStatus: getAIStatusInfo(settings),
    });
  }
});

app.post('/api/v1/settings/reset-demo', requireAuth, requireRole('admin', 'recruiter'), (req: AuthenticatedRequest, res) => {
  store.resetDemoData(true);
  store.logAudit({
    userId: req.authUser!.sub,
    userName: req.authUser!.name,
    action: 'reset_demo',
    entityType: 'settings',
    summary: 'Reset jobs, candidates, and screening results to sample demo dataset',
  });
  res.json({ ok: true, stats: store.computeDashboardStats() });
});

app.get('/api/v1/settings/audit', requireAuth, (_req, res) => {
  res.json({ logs: store.data.auditLogs.slice(0, 60) });
});

app.get('/api/v1/settings/users', requireAuth, requireRole('admin'), (_req, res) => {
  res.json({ users: store.data.users.map((u) => store.toPublicUser(u)) });
});

app.patch('/api/v1/settings/users/:id/role', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({ role: z.enum(['admin', 'recruiter', 'viewer']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    apiError(res, 400, 'VALIDATION_ERROR', 'Invalid role.');
    return;
  }
  const target = store.data.users.find((u) => u.id === req.params.id);
  if (!target) {
    apiError(res, 404, 'USER_NOT_FOUND', 'User not found.');
    return;
  }
  target.role = parsed.data.role as UserRole;
  store.save();
  res.json({ user: store.toPublicUser(target) });
});

// ==========================================
// EXPORT
// ==========================================
app.get('/api/v1/export/results.csv', requireAuth, (req: AuthenticatedRequest, res) => {
  const settings = store.getUserSettings(req.authUser!.sub);
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId !== 'all' ? req.query.jobId : '';
  const jobMap = new Map(store.data.jobs.map((j) => [j.id, j]));
  const candMap = new Map(store.data.candidates.map((c) => [c.id, c]));

  const headers = [
    'Candidate',
    'Email',
    'Job Title',
    'Overall Score',
    'Skills Score',
    'Experience Score',
    'Education Score',
    'Fit Score',
    'Recommendation',
    'Status',
    'Years Experience',
    'Matched Skills',
    'Missing Skills',
    'Recruiter Note',
  ];

  const rows = store.data.screeningResults
    .filter((r) => !jobId || r.jobId === jobId)
    .sort((a, b) => b.overallScore - a.overallScore)
    .map((r) => {
      const c = candMap.get(r.candidateId);
      const j = jobMap.get(r.jobId);
      const name = settings.blindScreeningMode && c ? `Candidate ${c.id.slice(-4).toUpperCase()}` : c?.name ?? 'Unknown';
      const email = settings.blindScreeningMode ? 'Redacted' : c?.email ?? '';
      return [
        name,
        email,
        j?.title ?? '',
        r.overallScore,
        r.categoryScores.skills,
        r.categoryScores.experience,
        r.categoryScores.education,
        r.categoryScores.fit,
        r.recommendation,
        c?.status ?? '',
        c?.profile.totalYearsExperience ?? 0,
        r.matchedSkills.join('; '),
        r.missingSkills.join('; '),
        r.decision?.note ?? c?.notes ?? '',
      ]
        .map(csvEscape)
        .join(',');
    });

  const csv = [headers.join(','), ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="quantum-hire-screening-results.csv"');
  res.send(csv);
});

app.get('/api/v1/export/data.json', requireAuth, (req: AuthenticatedRequest, res) => {
  const settings = store.getUserSettings(req.authUser!.sub);
  const payload = {
    exportedAt: new Date().toISOString(),
    jobs: store.data.jobs,
    candidates: store.data.candidates.map((c) => ({
      ...c,
      name: settings.blindScreeningMode ? `Candidate ${c.id.slice(-4).toUpperCase()}` : c.name,
      email: settings.blindScreeningMode ? 'Redacted' : c.email,
      phone: settings.blindScreeningMode ? 'Redacted' : c.phone,
    })),
    screeningResults: store.data.screeningResults,
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="quantum-hire-export.json"');
  res.send(JSON.stringify(payload, null, 2));
});

// Unknown API routes return clean JSON 404
app.use('/api/*', (_req, res) => {
  apiError(res, 404, 'NOT_FOUND', 'API endpoint not found.');
});

// Global error handler
app.use((err: Error & { statusCode?: number; code?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    apiError(res, 413, 'FILE_TOO_LARGE', 'File exceeds the maximum allowed upload size.');
    return;
  }
  apiError(res, err.statusCode ?? 500, err.code ?? 'INTERNAL_ERROR', err.message || 'Unexpected server error.');
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Quantum Hire running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Quantum Hire server:', err);
  process.exit(1);
});
