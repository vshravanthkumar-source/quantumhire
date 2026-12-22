export type UserRole = 'admin' | 'recruiter' | 'viewer';

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  initials: string;
  createdAt: string;
}

export interface ScoringWeights {
  skills: number;
  experience: number;
  education: number;
  fit: number;
}

export type JobStatus = 'active' | 'closed' | 'draft';
export type EmploymentType = 'Full-time' | 'Part-time' | 'Contract' | 'Internship';

export interface Job {
  id: string;
  title: string;
  department: string;
  location: string;
  employmentType: EmploymentType;
  experienceMin: number;
  experienceMax: number;
  salaryRange: string;
  educationRequirement: string;
  description: string;
  mustHaveSkills: string[];
  niceToHaveSkills: string[];
  customCriteria: string;
  weights: ScoringWeights;
  status: JobStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateEducation {
  degree: string;
  field: string;
  institution: string;
  year: string;
  grade?: string;
}

export interface CandidateExperience {
  title: string;
  company: string;
  start: string;
  end: string;
  durationMonths: number;
  highlights: string[];
}

export interface CandidateProject {
  name: string;
  summary: string;
  technologies: string[];
}

export interface CandidateProfile {
  summary: string;
  location: string;
  linkedin?: string;
  github?: string;
  skills: string[];
  education: CandidateEducation[];
  experience: CandidateExperience[];
  totalYearsExperience: number;
  projects: CandidateProject[];
  certifications: string[];
  languages: string[];
}

export type CandidateStatus = 'new' | 'screened' | 'shortlisted' | 'hold' | 'rejected' | 'hired';

export interface Candidate {
  id: string;
  name: string;
  email: string;
  phone: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt';
  fileHash: string;
  fileSizeBytes: number;
  rawText: string;
  profile: CandidateProfile;
  status: CandidateStatus;
  targetJobId?: string;
  notes: string;
  uploadedBy: string;
  isDemoSeed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecommendationLevel = 'Strong Fit' | 'Potential Fit' | 'Not a Fit';

export interface SkillEvidence {
  skill: string;
  matched: boolean;
  evidence: string;
  kind: 'must-have' | 'nice-to-have';
}

export interface CategoryScores {
  skills: number;
  experience: number;
  education: number;
  fit: number;
}

export interface ScreeningExplanation {
  summary: string;
  strengths: string[];
  gaps: string[];
  risks: string[];
  interviewQuestions: string[];
  skillEvidence: SkillEvidence[];
  experienceAnalysis: string;
  educationAnalysis: string;
}

export interface ScreeningDecision {
  status: CandidateStatus;
  note: string;
  decidedBy: string;
  decidedByName: string;
  decidedAt: string;
}

export interface ScreeningResult {
  id: string;
  candidateId: string;
  jobId: string;
  overallScore: number;
  categoryScores: CategoryScores;
  weightsUsed: ScoringWeights;
  matchedSkills: string[];
  missingSkills: string[];
  recommendation: RecommendationLevel;
  explanation: ScreeningExplanation;
  anonymized: boolean;
  model: string;
  thinkingLevel: string;
  rawLlmOutput: string;
  decision?: ScreeningDecision;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentTheme = 'gold' | 'violet' | 'cyan' | 'silver';
export type TableDensity = 'comfortable' | 'compact';
export type AssistantLanguage = 'en' | 'te';
export type ResponseStyle = 'concise' | 'detailed';
export type DuplicateHandling = 'skip' | 'overwrite' | 'keep';
export type GeminiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';
export type ThinkingLevelSetting = 'minimal' | 'low' | 'medium' | 'high';

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentTheme;
  animationsEnabled: boolean;
  tableDensity: TableDensity;

  model: GeminiModelId;
  thinkingLevel: ThinkingLevelSetting;
  maxOutputTokens: number;

  defaultWeights: ScoringWeights;
  shortlistThreshold: number;
  rejectReviewThreshold: number;
  anonymizeBeforeScreening: boolean;
  autoScreenOnUpload: boolean;
  blindScreeningMode: boolean;

  allowedFileTypes: Array<'pdf' | 'docx' | 'txt'>;
  maxFileSizeMb: number;
  maxFilesPerBatch: number;
  duplicateHandling: DuplicateHandling;

  chatbotEnabled: boolean;
  assistantName: string;
  assistantLanguage: AssistantLanguage;
  responseStyle: ResponseStyle;
  rememberConversationHistory: boolean;
  chatRateLimitPerHour: number;

  notifyOnScreeningComplete: boolean;
  notifyOnNewUpload: boolean;
  dataRetentionDays: number;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userName: string;
  action: string;
  entityType: 'auth' | 'job' | 'candidate' | 'screening' | 'decision' | 'settings' | 'chat';
  entityId?: string;
  summary: string;
  createdAt: string;
}

export interface DashboardStats {
  totalJobs: number;
  activeJobs: number;
  totalCandidates: number;
  screenedCount: number;
  shortlistedCount: number;
  awaitingReviewCount: number;
  avgMatchScore: number;
  scoreDistribution: Array<{ range: string; count: number }>;
  candidatesPerJob: Array<{ jobId: string; jobTitle: string; candidates: number; avgScore: number }>;
  funnel: Array<{ stage: string; count: number }>;
  topCandidates: Array<{
    candidateId: string;
    name: string;
    jobId: string;
    jobTitle: string;
    score: number;
    recommendation: RecommendationLevel;
    status: CandidateStatus;
    yearsExperience: number;
  }>;
  skillsDistribution: Array<{ skill: string; count: number }>;
  recentActivity: AuditLogEntry[];
}

export interface AIStatusInfo {
  configured: boolean;
  activeModel: string;
  thinkingLevel: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}
