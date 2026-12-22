import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AppSettings,
  AuditLogEntry,
  Candidate,
  CategoryScores,
  ChatConversation,
  ChatMessage,
  DashboardStats,
  Job,
  RecommendationLevel,
  ScoringWeights,
  ScreeningResult,
  UserPublic,
  UserRole,
} from '../shared/types.ts';
import { hashPassword } from './auth.ts';

export interface StoredUser extends UserPublic {
  passwordHash: string;
}

export interface DatabaseState {
  users: StoredUser[];
  jobs: Job[];
  candidates: Candidate[];
  screeningResults: ScreeningResult[];
  conversations: ChatConversation[];
  messages: ChatMessage[];
  settingsByUser: Record<string, AppSettings>;
  auditLogs: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'quantumhire.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'gold',
  animationsEnabled: true,
  tableDensity: 'comfortable',

  model: 'gemini-helium',
  thinkingLevel: 'low',
  maxOutputTokens: 2048,

  defaultWeights: {
    skills: 40,
    experience: 30,
    education: 15,
    fit: 15,
  },
  shortlistThreshold: 78,
  rejectReviewThreshold: 45,
  anonymizeBeforeScreening: true,
  autoScreenOnUpload: false,
  blindScreeningMode: false,

  allowedFileTypes: ['pdf', 'docx', 'txt'],
  maxFileSizeMb: 5,
  maxFilesPerBatch: 10,
  duplicateHandling: 'skip',

  chatbotEnabled: true,
  assistantName: 'Quanta',
  assistantLanguage: 'en',
  responseStyle: 'concise',
  rememberConversationHistory: true,
  chatRateLimitPerHour: 60,

  notifyOnScreeningComplete: true,
  notifyOnNewUpload: true,
  dataRetentionDays: 365,
};

export function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeWeights(weights: ScoringWeights): ScoringWeights {
  const s = Math.max(0, Number(weights.skills) || 0);
  const e = Math.max(0, Number(weights.experience) || 0);
  const ed = Math.max(0, Number(weights.education) || 0);
  const f = Math.max(0, Number(weights.fit) || 0);
  const total = s + e + ed + f;
  if (total === 0) return { skills: 40, experience: 30, education: 15, fit: 15 };
  const skills = Math.round((s / total) * 100);
  const experience = Math.round((e / total) * 100);
  const education = Math.round((ed / total) * 100);
  const fit = Math.max(0, 100 - skills - experience - education);
  return { skills, experience, education, fit };
}

export function computeWeightedScore(
  categoryScores: CategoryScores,
  weights: ScoringWeights
): number {
  const norm = normalizeWeights(weights);
  const raw =
    (categoryScores.skills * norm.skills +
      categoryScores.experience * norm.experience +
      categoryScores.education * norm.education +
      categoryScores.fit * norm.fit) /
    100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function deriveRecommendation(
  score: number,
  shortlistThreshold = 78,
  rejectThreshold = 45
): RecommendationLevel {
  if (score >= shortlistThreshold) return 'Strong Fit';
  if (score >= rejectThreshold) return 'Potential Fit';
  return 'Not a Fit';
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function createSeedState(): DatabaseState {
  const demoUserId = 'usr_demo_recruiter';
  const adminUserId = 'usr_admin';
  const viewerUserId = 'usr_viewer';

  const users: StoredUser[] = [
    {
      id: demoUserId,
      name: 'Meera Nair',
      email: 'demo@quantumhire.ai',
      role: 'recruiter',
      title: 'Lead Technical Recruiter',
      initials: 'MN',
      passwordHash: hashPassword('Demo@123'),
      createdAt: daysAgoIso(30),
    },
    {
      id: adminUserId,
      name: 'Arvind Kulkarni',
      email: 'admin@quantumhire.ai',
      role: 'admin',
      title: 'VP of Talent Engineering',
      initials: 'AK',
      passwordHash: hashPassword('Admin@123'),
      createdAt: daysAgoIso(45),
    },
    {
      id: viewerUserId,
      name: 'Kavya Rao',
      email: 'viewer@quantumhire.ai',
      role: 'viewer',
      title: 'Hiring Manager (Read-Only)',
      initials: 'KR',
      passwordHash: hashPassword('View@123'),
      createdAt: daysAgoIso(18),
    },
  ];

  const jobFrontend: Job = {
    id: 'job_react_fe',
    title: 'Senior React Frontend Engineer',
    department: 'Product Engineering',
    location: 'Hyderabad / Hybrid',
    employmentType: 'Full-time',
    experienceMin: 3,
    experienceMax: 7,
    salaryRange: '₹24L – ₹38L / yr',
    educationRequirement: "B.Tech / B.E. in Computer Science or equivalent practical experience",
    description:
      'Own our flagship customer analytics workspace built with React 19, TypeScript, Tailwind CSS, and state-of-the-art visualization libraries. You will architect accessible design systems, optimize rendering performance for real-time datasets, and collaborate closely with product designers and backend API engineers.',
    mustHaveSkills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Testing'],
    niceToHaveSkills: ['Next.js', 'Recharts', 'GraphQL', 'Accessibility', 'Framer Motion'],
    customCriteria: 'Demonstrated ownership of production SaaS interfaces with measurable performance gains.',
    weights: { skills: 40, experience: 30, education: 15, fit: 15 },
    status: 'active',
    createdBy: demoUserId,
    createdAt: daysAgoIso(14),
    updatedAt: daysAgoIso(2),
  };

  const jobPython: Job = {
    id: 'job_python_be',
    title: 'Python Backend Developer',
    department: 'Platform & AI',
    location: 'Bengaluru / Remote',
    employmentType: 'Full-time',
    experienceMin: 3,
    experienceMax: 6,
    salaryRange: '₹22L – ₹35L / yr',
    educationRequirement: "Bachelor's in CS, Data Science, or Software Engineering",
    description:
      'Design and scale resilient FastAPI microservices powering our AI ingestion pipelines, PostgreSQL schemas, and asynchronous task queues. Strong fundamentals in API security, query optimization, Docker deployment, and LLM workflow orchestration are essential.',
    mustHaveSkills: ['Python', 'FastAPI', 'PostgreSQL', 'SQLAlchemy', 'Docker'],
    niceToHaveSkills: ['Redis', 'LangChain', 'Kubernetes', 'Pytest', 'AWS'],
    customCriteria: 'Hands-on experience tuning SQL queries and deploying containerized APIs in cloud environments.',
    weights: { skills: 45, experience: 30, education: 10, fit: 15 },
    status: 'active',
    createdBy: demoUserId,
    createdAt: daysAgoIso(12),
    updatedAt: daysAgoIso(1),
  };

  const jobData: Job = {
    id: 'job_data_analyst',
    title: 'Product Data Analyst',
    department: 'Analytics & Growth',
    location: 'Pune / Hybrid',
    employmentType: 'Full-time',
    experienceMin: 2,
    experienceMax: 5,
    salaryRange: '₹14L – ₹22L / yr',
    educationRequirement: "Bachelor's or Master's in Statistics, Mathematics, Economics, or CS",
    description:
      'Translate product telemetry and recruitment funnel metrics into crisp executive recommendations. Build reliable SQL transformations, cohort analyses, A/B experiment readouts, and self-serve dashboards.',
    mustHaveSkills: ['SQL', 'Python', 'Statistics', 'Data Visualization', 'Excel'],
    niceToHaveSkills: ['dbt', 'Power BI', 'BigQuery', 'A/B Testing', 'Tableau'],
    customCriteria: 'Ability to clearly explain metric definitions and statistical confidence to non-technical stakeholders.',
    weights: { skills: 40, experience: 25, education: 20, fit: 15 },
    status: 'active',
    createdBy: demoUserId,
    createdAt: daysAgoIso(9),
    updatedAt: daysAgoIso(3),
  };

  const candidates: Candidate[] = [
    {
      id: 'cand_ananya',
      name: 'Ananya Deshmukh',
      email: 'ananya.deshmukh@example.in',
      phone: '+91 98201 44120',
      fileName: 'Ananya_Deshmukh_Frontend_Resume.pdf',
      fileType: 'pdf',
      fileHash: crypto.createHash('sha256').update('seed-ananya').digest('hex'),
      fileSizeBytes: 184320,
      rawText:
        'Ananya Deshmukh | Hyderabad, India | ananya.deshmukh@example.in | +91 98201 44120\nSenior Frontend Engineer with 5 years building React, TypeScript, Tailwind CSS, and Recharts SaaS dashboards.\nLead Frontend at NimbusCloud (2022–Present): Reduced dashboard LCP from 3.4s to 1.2s; built accessible design system used by 14 engineers; integrated REST APIs and GraphQL; achieved 88% Vitest/Playwright test coverage.\nFrontend Engineer at Verve Systems (2020–2022): Shipped Next.js customer portal with Framer Motion micro-interactions.\nEducation: B.Tech Computer Science, IIIT Hyderabad (2020), CGPA 8.7/10.',
      profile: {
        summary:
          'Senior frontend engineer specializing in high-performance React & TypeScript SaaS workspaces, accessible design systems, and data visualization.',
        location: 'Hyderabad, India',
        linkedin: 'https://linkedin.com/in/ananya-deshmukh-dev',
        github: 'https://github.com/ananyad-ui',
        skills: [
          'React',
          'TypeScript',
          'Tailwind CSS',
          'REST APIs',
          'Testing',
          'Next.js',
          'Recharts',
          'GraphQL',
          'Accessibility',
          'Framer Motion',
          'Vitest',
          'Playwright',
        ],
        education: [
          {
            degree: 'B.Tech',
            field: 'Computer Science',
            institution: 'IIIT Hyderabad',
            year: '2020',
            grade: '8.7 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'Senior Frontend Engineer',
            company: 'NimbusCloud Technologies',
            start: '2022-04',
            end: 'Present',
            durationMonths: 40,
            highlights: [
              'Cut dashboard LCP from 3.4s to 1.2s using code splitting and memoized virtualization.',
              'Architected WCAG AA React + Tailwind CSS design system adopted by 14 engineers.',
              'Maintained 88% automated test coverage across Vitest and Playwright suites.',
            ],
          },
          {
            title: 'Frontend Engineer',
            company: 'Verve Systems',
            start: '2020-07',
            end: '2022-03',
            durationMonths: 20,
            highlights: [
              'Built multi-tenant Next.js analytics portal with Recharts and Framer Motion.',
              'Partnered with backend teams to define REST API and GraphQL contracts.',
            ],
          },
        ],
        totalYearsExperience: 5,
        projects: [
          {
            name: 'Prism Design System',
            summary: 'Accessible component library with keyboard navigation, dark/light tokens, and Storybook docs.',
            technologies: ['React', 'TypeScript', 'Tailwind CSS', 'Radix'],
          },
        ],
        certifications: ['Meta Front-End Developer Certificate'],
        languages: ['English', 'Marathi', 'Hindi'],
      },
      status: 'shortlisted',
      targetJobId: jobFrontend.id,
      notes: 'Strong system architecture clarity and measurable Core Web Vitals improvements.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(6),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'cand_rohan',
      name: 'Rohan Varma',
      email: 'rohan.varma@example.in',
      phone: '+91 98490 78114',
      fileName: 'Rohan_Varma_UI_Resume.docx',
      fileType: 'docx',
      fileHash: crypto.createHash('sha256').update('seed-rohan').digest('hex'),
      fileSizeBytes: 142800,
      rawText:
        'Rohan Varma | Bengaluru, India | rohan.varma@example.in | +91 98490 78114\nFrontend Developer with 3.5 years experience in React, JavaScript, TypeScript, Tailwind CSS, and REST APIs.\nSoftware Engineer at Kinetix Labs (2023–Present): Built enterprise billing console with React, Recharts, and REST API integration.\nJunior UI Developer at BrightPixel (2021–2023): Delivered marketing and admin screens using React and CSS.\nEducation: B.E. Information Technology, Osmania University (2021), 8.1/10.',
      profile: {
        summary:
          'Product-focused React engineer experienced in admin consoles, REST integrations, and responsive Tailwind CSS layouts.',
        location: 'Bengaluru, India',
        github: 'https://github.com/rohanvarma-fe',
        skills: ['React', 'TypeScript', 'JavaScript', 'Tailwind CSS', 'REST APIs', 'Recharts', 'Redux'],
        education: [
          {
            degree: 'B.E.',
            field: 'Information Technology',
            institution: 'Osmania University',
            year: '2021',
            grade: '8.1 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'Software Engineer',
            company: 'Kinetix Labs',
            start: '2023-02',
            end: 'Present',
            durationMonths: 26,
            highlights: [
              'Delivered self-serve billing dashboards using React, TypeScript, and Recharts.',
              'Refactored legacy CSS screens to Tailwind CSS utility tokens.',
            ],
          },
          {
            title: 'Junior UI Developer',
            company: 'BrightPixel Studio',
            start: '2021-07',
            end: '2023-01',
            durationMonths: 18,
            highlights: [
              'Implemented responsive CRUD workflows connected to REST APIs.',
            ],
          },
        ],
        totalYearsExperience: 3.6,
        projects: [
          {
            name: 'Pulse Invoice Tracker',
            summary: 'SME invoicing SPA with CSV export and chart summaries.',
            technologies: ['React', 'TypeScript', 'Tailwind CSS'],
          },
        ],
        certifications: [],
        languages: ['English', 'Telugu', 'Hindi'],
      },
      status: 'screened',
      targetJobId: jobFrontend.id,
      notes: 'Solid React fundamentals; confirm automated testing depth during interview.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(5),
      updatedAt: daysAgoIso(2),
    },
    {
      id: 'cand_priya',
      name: 'Priya Subramanian',
      email: 'priya.subramanian@example.in',
      phone: '+91 98402 66310',
      fileName: 'Priya_Subramanian_Backend_CV.pdf',
      fileType: 'pdf',
      fileHash: crypto.createHash('sha256').update('seed-priya').digest('hex'),
      fileSizeBytes: 215400,
      rawText:
        'Priya Subramanian | Bengaluru, India | priya.subramanian@example.in | +91 98402 66310\nBackend Engineer with 4.5 years specializing in Python, FastAPI, PostgreSQL, SQLAlchemy, Docker, Redis, and LangChain.\nSenior Backend Engineer at AetherAI (2022–Present): Built document-processing FastAPI services handling 1.2M docs/month; optimized PostgreSQL indexes reducing p95 latency by 62%; deployed on Kubernetes/AWS.\nPython Developer at FinStack (2020–2022): Developed ledger APIs with SQLAlchemy, Alembic migrations, and Pytest.\nEducation: B.Tech Computer Science, NIT Surathkal (2020), CGPA 9.0/10.',
      profile: {
        summary:
          'Backend systems engineer focused on high-throughput FastAPI microservices, PostgreSQL optimization, Dockerized deployments, and LLM workflows.',
        location: 'Bengaluru, India',
        linkedin: 'https://linkedin.com/in/priya-subramanian-be',
        github: 'https://github.com/priyas-py',
        skills: [
          'Python',
          'FastAPI',
          'PostgreSQL',
          'SQLAlchemy',
          'Docker',
          'Redis',
          'LangChain',
          'Kubernetes',
          'Pytest',
          'AWS',
        ],
        education: [
          {
            degree: 'B.Tech',
            field: 'Computer Science',
            institution: 'NIT Surathkal',
            year: '2020',
            grade: '9.0 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'Senior Backend Engineer',
            company: 'AetherAI Systems',
            start: '2022-06',
            end: 'Present',
            durationMonths: 34,
            highlights: [
              'Built async FastAPI + LangChain ingestion service processing 1.2M documents monthly.',
              'Reduced PostgreSQL p95 query latency by 62% with composite indexing.',
              'Operated containerized services on AWS EKS with Redis task queues.',
            ],
          },
          {
            title: 'Python Developer',
            company: 'FinStack Solutions',
            start: '2020-07',
            end: '2022-05',
            durationMonths: 22,
            highlights: [
              'Authored transactional REST APIs using SQLAlchemy, Alembic, and Pytest.',
            ],
          },
        ],
        totalYearsExperience: 4.7,
        projects: [
          {
            name: 'DocGraph Worker',
            summary: 'Retry-safe PDF ingestion pipeline orchestrated with FastAPI and Redis.',
            technologies: ['Python', 'FastAPI', 'Redis', 'Docker'],
          },
        ],
        certifications: ['AWS Certified Developer – Associate'],
        languages: ['English', 'Tamil', 'Hindi'],
      },
      status: 'shortlisted',
      targetJobId: jobPython.id,
      notes: 'Direct match for our AI ingestion backend and PostgreSQL scaling needs.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(5),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'cand_vikram',
      name: 'Vikramaditya Reddy',
      email: 'vikram.reddy@example.in',
      phone: '+91 97015 33981',
      fileName: 'Vikram_Reddy_Python_Resume.pdf',
      fileType: 'pdf',
      fileHash: crypto.createHash('sha256').update('seed-vikram').digest('hex'),
      fileSizeBytes: 162100,
      rawText:
        'Vikramaditya Reddy | Hyderabad, India | vikram.reddy@example.in | +91 97015 33981\nPython Engineer with 3 years experience in Django, Flask, PostgreSQL, Docker, and basic FastAPI.\nBackend Developer at CloudBridge (2022–Present): Built internal workflow APIs in Django/PostgreSQL; containerized microservices with Docker.\nEducation: B.Tech Electronics & Communication, JNTU Hyderabad (2022), 7.8/10.',
      profile: {
        summary:
          'Backend developer with strong Python, PostgreSQL, and Docker fundamentals transitioning from Django to FastAPI microservices.',
        location: 'Hyderabad, India',
        github: 'https://github.com/vikramreddy-dev',
        skills: ['Python', 'Django', 'Flask', 'FastAPI', 'PostgreSQL', 'Docker', 'Pytest', 'REST APIs'],
        education: [
          {
            degree: 'B.Tech',
            field: 'Electronics & Communication',
            institution: 'JNTU Hyderabad',
            year: '2022',
            grade: '7.8 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'Backend Developer',
            company: 'CloudBridge Soft',
            start: '2022-07',
            end: 'Present',
            durationMonths: 34,
            highlights: [
              'Maintained PostgreSQL-backed workflow APIs serving 18K daily active users.',
              'Containerized 6 legacy Python services with Docker Compose.',
            ],
          },
        ],
        totalYearsExperience: 2.9,
        projects: [
          {
            name: 'QueueWatch',
            summary: 'Lightweight FastAPI webhook monitor with automated retries.',
            technologies: ['Python', 'FastAPI', 'PostgreSQL'],
          },
        ],
        certifications: [],
        languages: ['English', 'Telugu', 'Hindi'],
      },
      status: 'hold',
      targetJobId: jobPython.id,
      notes: 'Good Python foundation; limited SQLAlchemy and production FastAPI ownership.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(4),
      updatedAt: daysAgoIso(2),
    },
    {
      id: 'cand_sneha',
      name: 'Sneha Chatterjee',
      email: 'sneha.chatterjee@example.in',
      phone: '+91 98301 55829',
      fileName: 'Sneha_Chatterjee_Data_Analyst.pdf',
      fileType: 'pdf',
      fileHash: crypto.createHash('sha256').update('seed-sneha').digest('hex'),
      fileSizeBytes: 175900,
      rawText:
        'Sneha Chatterjee | Pune, India | sneha.chatterjee@example.in | +91 98301 55829\nProduct Data Analyst with 4 years transforming funnel data with SQL, Python, dbt, Power BI, BigQuery, and A/B Testing.\nSenior Data Analyst at MetricLoop (2022–Present): Owned recruitment & SaaS funnel analytics; built dbt models and Power BI dashboards.\nAnalyst at RetailIQ (2020–2022): Led cohort retention studies using Python pandas and Excel.\nEducation: M.Sc. Statistics, University of Calcutta (2020), 8.6/10.',
      profile: {
        summary:
          'Quantitative product analyst specializing in SQL transformation pipelines, experiment readouts, and executive BI dashboards.',
        location: 'Pune, India',
        linkedin: 'https://linkedin.com/in/sneha-chatterjee-data',
        skills: [
          'SQL',
          'Python',
          'Statistics',
          'Data Visualization',
          'Excel',
          'dbt',
          'Power BI',
          'BigQuery',
          'A/B Testing',
        ],
        education: [
          {
            degree: 'M.Sc.',
            field: 'Statistics',
            institution: 'University of Calcutta',
            year: '2020',
            grade: '8.6 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'Senior Data Analyst',
            company: 'MetricLoop Analytics',
            start: '2022-05',
            end: 'Present',
            durationMonths: 36,
            highlights: [
              'Designed recruitment funnel attribution models in BigQuery and dbt.',
              'Ran 22 product A/B experiments improving onboarding conversion by 14%.',
            ],
          },
          {
            title: 'Data Analyst',
            company: 'RetailIQ',
            start: '2020-08',
            end: '2022-04',
            durationMonths: 20,
            highlights: [
              'Built automated Python pandas and Excel cohort dashboards for leadership.',
            ],
          },
        ],
        totalYearsExperience: 4.5,
        projects: [
          {
            name: 'Funnel Pulse BI',
            summary: 'Self-serve Power BI suite monitoring stage conversion and drop-offs.',
            technologies: ['SQL', 'dbt', 'Power BI'],
          },
        ],
        certifications: ['Google Data Analytics Professional Certificate'],
        languages: ['English', 'Bengali', 'Hindi'],
      },
      status: 'shortlisted',
      targetJobId: jobData.id,
      notes: 'Strong statistical grounding and direct recruitment funnel experience.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(4),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'cand_ravi',
      name: 'Ravi Shankar Tiwari',
      email: 'ravi.tiwari@example.in',
      phone: '+91 98114 20934',
      fileName: 'Ravi_Tiwari_Operations_CV.docx',
      fileType: 'docx',
      fileHash: crypto.createHash('sha256').update('seed-ravi').digest('hex'),
      fileSizeBytes: 121400,
      rawText:
        'Ravi Shankar Tiwari | Noida, India | ravi.tiwari@example.in | +91 98114 20934\nMIS & Reporting Executive with 1.8 years in Excel, SQL basics, and operations reporting.\nMIS Executive at SwiftCargo (2023–Present): Built weekly Excel pivot dashboards tracking shipment delays.\nEducation: B.Com (Hons), Delhi University (2022), 7.2/10.',
      profile: {
        summary:
          'Operations reporting specialist proficient in Excel dashboards with introductory SQL exposure.',
        location: 'Noida, India',
        skills: ['Excel', 'SQL', 'Reporting', 'Pivot Tables'],
        education: [
          {
            degree: 'B.Com (Hons)',
            field: 'Commerce',
            institution: 'Delhi University',
            year: '2022',
            grade: '7.2 / 10 CGPA',
          },
        ],
        experience: [
          {
            title: 'MIS Executive',
            company: 'SwiftCargo Logistics',
            start: '2023-06',
            end: 'Present',
            durationMonths: 21,
            highlights: [
              'Automated weekly shipment SLA reports using Excel macros and pivot tables.',
            ],
          },
        ],
        totalYearsExperience: 1.8,
        projects: [],
        certifications: [],
        languages: ['English', 'Hindi'],
      },
      status: 'screened',
      targetJobId: jobData.id,
      notes: 'Missing Python, statistical modeling, and modern BI tooling for this level.',
      uploadedBy: demoUserId,
      isDemoSeed: true,
      createdAt: daysAgoIso(3),
      updatedAt: daysAgoIso(3),
    },
  ];

  const buildScreening = (
    id: string,
    candidateId: string,
    job: Job,
    categoryScores: CategoryScores,
    matchedSkills: string[],
    missingSkills: string[],
    explanation: ScreeningResult['explanation'],
    decision?: ScreeningResult['decision']
  ): ScreeningResult => {
    const overallScore = computeWeightedScore(categoryScores, job.weights);
    return {
      id,
      candidateId,
      jobId: job.id,
      overallScore,
      categoryScores,
      weightsUsed: { ...job.weights },
      matchedSkills,
      missingSkills,
      recommendation: deriveRecommendation(
        overallScore,
        DEFAULT_SETTINGS.shortlistThreshold,
        DEFAULT_SETTINGS.rejectReviewThreshold
      ),
      explanation,
      anonymized: true,
      model: 'gemini-helium',
      thinkingLevel: 'low',
      rawLlmOutput: JSON.stringify({ categoryScores, matchedSkills, missingSkills, summary: explanation.summary }),
      decision,
      createdAt: daysAgoIso(2),
      updatedAt: daysAgoIso(1),
    };
  };

  const screeningResults: ScreeningResult[] = [
    buildScreening(
      'scr_ananya_fe',
      'cand_ananya',
      jobFrontend,
      { skills: 96, experience: 92, education: 94, fit: 90 },
      ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Testing', 'Next.js', 'Recharts', 'GraphQL', 'Accessibility', 'Framer Motion'],
      [],
      {
        summary:
          'Exceptional alignment across every required and preferred frontend competency, backed by quantified performance wins (LCP 3.4s → 1.2s) and high automated test coverage.',
        strengths: [
          'Covers all 5 must-have skills plus all 5 nice-to-have technologies in production.',
          'Quantified Core Web Vitals optimization and ownership of a 14-engineer WCAG AA design system.',
          '5 years of focused React/TypeScript SaaS product engineering matches the 3–7 year range.',
        ],
        gaps: ['No explicit mention of real-time WebSocket or SSE streaming state management.'],
        risks: ['High market demand for this profile; prioritize fast interview loop.'],
        interviewQuestions: [
          'How did you measure and eliminate the main bottlenecks when dropping LCP from 3.4s to 1.2s?',
          'Walk through how you structure accessible focus management in complex modals and data tables.',
          'How would you architect client-side state for streaming server-sent events inside a React dashboard?',
        ],
        skillEvidence: [
          { skill: 'React', matched: true, kind: 'must-have', evidence: 'Architected WCAG AA React + Tailwind CSS design system adopted by 14 engineers.' },
          { skill: 'TypeScript', matched: true, kind: 'must-have', evidence: '5 years building React, TypeScript, Tailwind CSS, and Recharts SaaS dashboards.' },
          { skill: 'Tailwind CSS', matched: true, kind: 'must-have', evidence: 'Architected WCAG AA React + Tailwind CSS design system.' },
          { skill: 'REST APIs', matched: true, kind: 'must-have', evidence: 'Integrated REST APIs and GraphQL across multi-tenant analytics portals.' },
          { skill: 'Testing', matched: true, kind: 'must-have', evidence: 'Maintained 88% automated test coverage across Vitest and Playwright suites.' },
        ],
        experienceAnalysis: '5 years total relevant frontend experience falls right in the middle of the 3–7 year target range.',
        educationAnalysis: 'B.Tech in Computer Science directly satisfies the technical degree requirement.',
      },
      {
        status: 'shortlisted',
        note: 'Top-ranked frontend candidate with verified performance metrics.',
        decidedBy: demoUserId,
        decidedByName: 'Meera Nair',
        decidedAt: daysAgoIso(1),
      }
    ),
    buildScreening(
      'scr_rohan_fe',
      'cand_rohan',
      jobFrontend,
      { skills: 74, experience: 68, education: 82, fit: 72 },
      ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Recharts'],
      ['Testing', 'Next.js', 'GraphQL', 'Accessibility', 'Framer Motion'],
      {
        summary:
          'Strong core React and TypeScript delivery on SaaS admin consoles, with a notable gap in automated frontend testing and accessibility practices.',
        strengths: [
          'Solid 3.6 years of experience shipping React + Tailwind CSS billing dashboards.',
          'Direct experience integrating REST APIs and Recharts visualizations.',
        ],
        gaps: [
          'No documented unit or end-to-end testing frameworks (Vitest, Jest, Playwright).',
          'Missing explicit accessibility (WCAG AA) and Next.js production evidence.',
        ],
        risks: ['May need mentoring on automated testing rigor for enterprise releases.'],
        interviewQuestions: [
          'How do you currently verify critical UI flows before deploying a release?',
          'Describe a complex TypeScript type or state bug you solved in the billing console.',
          'How would you make a keyboard-navigable dropdown menu accessible for screen readers?',
        ],
        skillEvidence: [
          { skill: 'React', matched: true, kind: 'must-have', evidence: 'Built enterprise billing console with React, Recharts, and REST API integration.' },
          { skill: 'TypeScript', matched: true, kind: 'must-have', evidence: 'Delivered self-serve billing dashboards using React, TypeScript, and Recharts.' },
          { skill: 'Tailwind CSS', matched: true, kind: 'must-have', evidence: 'Refactored legacy CSS screens to Tailwind CSS utility tokens.' },
          { skill: 'REST APIs', matched: true, kind: 'must-have', evidence: 'Implemented responsive CRUD workflows connected to REST APIs.' },
          { skill: 'Testing', matched: false, kind: 'must-have', evidence: 'Not mentioned in resume text.' },
        ],
        experienceAnalysis: '3.6 years meets the lower end of the 3–7 year range with steady SaaS UI work.',
        educationAnalysis: 'B.E. in Information Technology aligns cleanly with the role requirements.',
      }
    ),
    buildScreening(
      'scr_priya_be',
      'cand_priya',
      jobPython,
      { skills: 98, experience: 90, education: 92, fit: 91 },
      ['Python', 'FastAPI', 'PostgreSQL', 'SQLAlchemy', 'Docker', 'Redis', 'LangChain', 'Kubernetes', 'Pytest', 'AWS'],
      [],
      {
        summary:
          'Outstanding match for Python Backend Developer. Combines deep FastAPI + PostgreSQL performance engineering with hands-on LangChain and cloud deployment scale.',
        strengths: [
          '100% overlap across all 5 must-have and 5 preferred backend technologies.',
          'Processed 1.2M documents/month and cut PostgreSQL p95 latency by 62%.',
          'Practical experience with async AI ingestion pipelines and Redis retry queues.',
        ],
        gaps: ['No explicit mention of OpenTelemetry or distributed tracing tools.'],
        risks: ['Likely fielding senior offers; move swiftly on technical screen.'],
        interviewQuestions: [
          'Walk through the indexing change that dropped PostgreSQL p95 latency by 62%.',
          'How do you guarantee idempotency when retrying failed LangChain document extractions?',
          'How do you structure SQLAlchemy session lifecycles under heavy async FastAPI traffic?',
        ],
        skillEvidence: [
          { skill: 'Python', matched: true, kind: 'must-have', evidence: '4.5 years specializing in Python, FastAPI, PostgreSQL, SQLAlchemy, Docker.' },
          { skill: 'FastAPI', matched: true, kind: 'must-have', evidence: 'Built document-processing FastAPI services handling 1.2M docs/month.' },
          { skill: 'PostgreSQL', matched: true, kind: 'must-have', evidence: 'Optimized PostgreSQL indexes reducing p95 latency by 62%.' },
          { skill: 'SQLAlchemy', matched: true, kind: 'must-have', evidence: 'Authored transactional REST APIs using SQLAlchemy, Alembic, and Pytest.' },
          { skill: 'Docker', matched: true, kind: 'must-have', evidence: 'Operated containerized services on AWS EKS with Redis task queues.' },
        ],
        experienceAnalysis: '4.7 years sits squarely inside the 3–6 year target range with senior-level ownership.',
        educationAnalysis: 'B.Tech in Computer Science directly satisfies the education criterion.',
      },
      {
        status: 'shortlisted',
        note: 'Exact stack and scale match for our AI ingestion services.',
        decidedBy: demoUserId,
        decidedByName: 'Meera Nair',
        decidedAt: daysAgoIso(1),
      }
    ),
    buildScreening(
      'scr_vikram_be',
      'cand_vikram',
      jobPython,
      { skills: 72, experience: 62, education: 76, fit: 66 },
      ['Python', 'FastAPI', 'PostgreSQL', 'Docker', 'Pytest'],
      ['SQLAlchemy', 'Redis', 'LangChain', 'Kubernetes', 'AWS'],
      {
        summary:
          'Promising backend developer with solid Django, PostgreSQL, and Docker experience, but lacks production SQLAlchemy, async queues, and LLM orchestration depth.',
        strengths: [
          'Nearly 3 years supporting production PostgreSQL APIs for 18K daily active users.',
          'Hands-on Docker containerization and Pytest familiarity.',
        ],
        gaps: [
          'SQLAlchemy ORM and Alembic migration workflows are missing.',
          'Limited production FastAPI ownership (currently side-project level).',
        ],
        risks: ['Ramp-up time needed for async FastAPI + LangChain orchestration.'],
        interviewQuestions: [
          'How does FastAPI async dependency injection differ from synchronous Django views?',
          'Describe how you would diagnose a slow PostgreSQL query in production.',
          'How would you design a retry queue for unreliable external AI API calls?',
        ],
        skillEvidence: [
          { skill: 'Python', matched: true, kind: 'must-have', evidence: '3 years experience in Django, Flask, PostgreSQL, Docker.' },
          { skill: 'FastAPI', matched: true, kind: 'must-have', evidence: 'Built QueueWatch FastAPI webhook monitor project.' },
          { skill: 'PostgreSQL', matched: true, kind: 'must-have', evidence: 'Maintained PostgreSQL-backed workflow APIs serving 18K daily active users.' },
          { skill: 'SQLAlchemy', matched: false, kind: 'must-have', evidence: 'Not mentioned in resume text.' },
          { skill: 'Docker', matched: true, kind: 'must-have', evidence: 'Containerized 6 legacy Python services with Docker Compose.' },
        ],
        experienceAnalysis: '2.9 years sits just beneath the 3-year minimum range.',
        educationAnalysis: 'Engineering degree in Electronics & Communication is adjacent and acceptable with strong coding screen.',
      },
      {
        status: 'hold',
        note: 'Hold for mid-level backend opening or backup pipeline.',
        decidedBy: demoUserId,
        decidedByName: 'Meera Nair',
        decidedAt: daysAgoIso(2),
      }
    ),
    buildScreening(
      'scr_sneha_data',
      'cand_sneha',
      jobData,
      { skills: 94, experience: 88, education: 96, fit: 92 },
      ['SQL', 'Python', 'Statistics', 'Data Visualization', 'Excel', 'dbt', 'Power BI', 'BigQuery', 'A/B Testing'],
      ['Tableau'],
      {
        summary:
          'High-conviction Product Data Analyst combining an M.Sc. in Statistics with direct recruitment funnel modeling, dbt pipelines, and 22 shipped A/B experiments.',
        strengths: [
          'Covers all 5 core requirements plus 4 of 5 nice-to-have analytics tools.',
          'Directly relevant recruitment funnel attribution and conversion modeling.',
          'Proven experimental rigor (+14% onboarding conversion lift).',
        ],
        gaps: ['No Tableau listed, though strong Power BI experience transfers easily.'],
        risks: ['None significant; verify stakeholder storytelling depth in live case.'],
        interviewQuestions: [
          'How did you calculate sample size and guardrails for your onboarding A/B tests?',
          'Explain how you structure dbt staging vs. mart layers for a multi-stage recruitment funnel.',
          'How do you communicate confidence intervals to non-technical hiring leads?',
        ],
        skillEvidence: [
          { skill: 'SQL', matched: true, kind: 'must-have', evidence: 'Designed recruitment funnel attribution models in BigQuery and dbt.' },
          { skill: 'Python', matched: true, kind: 'must-have', evidence: 'Built automated Python pandas and Excel cohort dashboards.' },
          { skill: 'Statistics', matched: true, kind: 'must-have', evidence: 'M.Sc. Statistics and ran 22 product A/B experiments.' },
          { skill: 'Data Visualization', matched: true, kind: 'must-have', evidence: 'Built self-serve Power BI suite monitoring stage conversion.' },
          { skill: 'Excel', matched: true, kind: 'must-have', evidence: 'Automated cohort dashboards in Python pandas and Excel.' },
        ],
        experienceAnalysis: '4.5 years fits comfortably in the upper half of the 2–5 year requirement.',
        educationAnalysis: 'M.Sc. in Statistics exceeds the baseline education requirement.',
      },
      {
        status: 'shortlisted',
        note: 'Direct domain match with recruitment funnel analytics.',
        decidedBy: demoUserId,
        decidedByName: 'Meera Nair',
        decidedAt: daysAgoIso(1),
      }
    ),
    buildScreening(
      'scr_ravi_data',
      'cand_ravi',
      jobData,
      { skills: 38, experience: 42, education: 58, fit: 44 },
      ['SQL', 'Excel'],
      ['Python', 'Statistics', 'Data Visualization', 'dbt', 'Power BI', 'BigQuery', 'A/B Testing', 'Tableau'],
      {
        summary:
          'Currently positioned for junior MIS/operations reporting rather than Product Data Analysis. Missing Python, statistical testing, and modern BI tooling.',
        strengths: ['Practical experience automating weekly SLA tracking reports in Excel.'],
        gaps: [
          'No Python, statistics, or experimentation (A/B testing) evidence.',
          'Only introductory SQL mentioned; lacks modern warehouse/BI stack.',
        ],
        risks: ['Significant skills gap relative to autonomous product analyst expectations.'],
        interviewQuestions: [
          'Can you walk through the most complex SQL query you have written independently?',
          'Have you used any visualization tools beyond Excel pivot tables?',
        ],
        skillEvidence: [
          { skill: 'SQL', matched: true, kind: 'must-have', evidence: '1.8 years in Excel, SQL basics, and operations reporting.' },
          { skill: 'Python', matched: false, kind: 'must-have', evidence: 'Not mentioned in resume text.' },
          { skill: 'Statistics', matched: false, kind: 'must-have', evidence: 'Not mentioned in resume text.' },
          { skill: 'Data Visualization', matched: false, kind: 'must-have', evidence: 'Only Excel pivot tables listed.' },
          { skill: 'Excel', matched: true, kind: 'must-have', evidence: 'Automated weekly shipment SLA reports using Excel macros.' },
        ],
        experienceAnalysis: '1.8 years in MIS reporting is slightly below the 2–5 year product analytics target.',
        educationAnalysis: 'B.Com (Hons) covers general quantitative basics but lacks specialized statistics/CS coursework.',
      }
    ),
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_1',
      userId: demoUserId,
      userName: 'Meera Nair',
      action: 'shortlist',
      entityType: 'decision',
      entityId: 'scr_ananya_fe',
      summary: 'Shortlisted Ananya Deshmukh for Senior React Frontend Engineer (94% match)',
      createdAt: daysAgoIso(1),
    },
    {
      id: 'aud_2',
      userId: demoUserId,
      userName: 'Meera Nair',
      action: 'shortlist',
      entityType: 'decision',
      entityId: 'scr_priya_be',
      summary: 'Shortlisted Priya Subramanian for Python Backend Developer (94% match)',
      createdAt: daysAgoIso(1),
    },
    {
      id: 'aud_3',
      userId: demoUserId,
      userName: 'Meera Nair',
      action: 'shortlist',
      entityType: 'decision',
      entityId: 'scr_sneha_data',
      summary: 'Shortlisted Sneha Chatterjee for Product Data Analyst (92% match)',
      createdAt: daysAgoIso(1),
    },
    {
      id: 'aud_4',
      userId: demoUserId,
      userName: 'Meera Nair',
      action: 'screen',
      entityType: 'screening',
      entityId: jobPython.id,
      summary: 'Completed AI screening run for 2 candidates on Python Backend Developer',
      createdAt: daysAgoIso(2),
    },
    {
      id: 'aud_5',
      userId: demoUserId,
      userName: 'Meera Nair',
      action: 'upload',
      entityType: 'candidate',
      entityId: 'cand_ravi',
      summary: 'Uploaded demo resume Ravi_Tiwari_Operations_CV.docx',
      createdAt: daysAgoIso(3),
    },
  ];

  const settingsByUser: Record<string, AppSettings> = {
    [demoUserId]: structuredClone(DEFAULT_SETTINGS),
    [adminUserId]: structuredClone(DEFAULT_SETTINGS),
    [viewerUserId]: structuredClone(DEFAULT_SETTINGS),
  };

  return {
    users,
    jobs: [jobFrontend, jobPython, jobData],
    candidates,
    screeningResults,
    conversations: [],
    messages: [],
    settingsByUser,
    auditLogs,
  };
}

class QuantumStore {
  private state: DatabaseState;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    this.state = this.load();
  }

  private load(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.jobs)) {
          return {
            users: parsed.users,
            jobs: parsed.jobs,
            candidates: parsed.candidates ?? [],
            screeningResults: parsed.screeningResults ?? [],
            conversations: parsed.conversations ?? [],
            messages: parsed.messages ?? [],
            settingsByUser: parsed.settingsByUser ?? {},
            auditLogs: parsed.auditLogs ?? [],
          };
        }
      }
    } catch {
      // Recover cleanly with fresh seed data if file is unreadable
    }
    const seed = createSeedState();
    this.persist(seed);
    return seed;
  }

  private persist(target: DatabaseState = this.state): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_FILE);
  }

  public getUploadDir(): string {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    return UPLOAD_DIR;
  }

  public save(): void {
    this.persist();
  }

  public get data(): DatabaseState {
    return this.state;
  }

  public toPublicUser(user: StoredUser): UserPublic {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      title: user.title,
      initials: user.initials,
      createdAt: user.createdAt,
    };
  }

  public getUserSettings(userId: string): AppSettings {
    const existing = this.state.settingsByUser[userId];
    if (!existing) {
      const fresh = structuredClone(DEFAULT_SETTINGS);
      this.state.settingsByUser[userId] = fresh;
      this.persist();
      return fresh;
    }
    return { ...structuredClone(DEFAULT_SETTINGS), ...existing, defaultWeights: { ...DEFAULT_SETTINGS.defaultWeights, ...(existing.defaultWeights ?? {}) } };
  }

  public updateUserSettings(userId: string, next: Partial<AppSettings>): AppSettings {
    const current = this.getUserSettings(userId);
    const merged: AppSettings = {
      ...current,
      ...next,
      defaultWeights: next.defaultWeights ? normalizeWeights(next.defaultWeights) : current.defaultWeights,
    };
    this.state.settingsByUser[userId] = merged;
    this.persist();
    return merged;
  }

  public recalculateScoresForWeights(
    weights: ScoringWeights,
    shortlistThreshold: number,
    rejectThreshold: number
  ): number {
    let updated = 0;
    const norm = normalizeWeights(weights);
    for (const result of this.state.screeningResults) {
      result.weightsUsed = { ...norm };
      result.overallScore = computeWeightedScore(result.categoryScores, norm);
      result.recommendation = deriveRecommendation(
        result.overallScore,
        shortlistThreshold,
        rejectThreshold
      );
      result.updatedAt = new Date().toISOString();
      updated += 1;
    }
    for (const job of this.state.jobs) {
      job.weights = { ...norm };
    }
    this.persist();
    return updated;
  }

  public recalculateJobScores(
    jobId: string,
    weights: ScoringWeights,
    shortlistThreshold: number,
    rejectThreshold: number
  ): void {
    const norm = normalizeWeights(weights);
    for (const result of this.state.screeningResults) {
      if (result.jobId === jobId) {
        result.weightsUsed = { ...norm };
        result.overallScore = computeWeightedScore(result.categoryScores, norm);
        result.recommendation = deriveRecommendation(
          result.overallScore,
          shortlistThreshold,
          rejectThreshold
        );
        result.updatedAt = new Date().toISOString();
      }
    }
    this.persist();
  }

  public logAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): void {
    this.state.auditLogs.unshift({
      id: `aud_${crypto.randomBytes(6).toString('hex')}`,
      createdAt: new Date().toISOString(),
      ...entry,
    });
    if (this.state.auditLogs.length > 200) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 200);
    }
    this.persist();
  }

  public resetDemoData(preserveUsers = true): void {
    const existingUsers = preserveUsers ? this.state.users : [];
    const existingSettings = preserveUsers ? this.state.settingsByUser : {};
    const seed = createSeedState();
    if (preserveUsers && existingUsers.length > 0) {
      // Keep current accounts while ensuring seed accounts exist
      const emails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
      const mergedUsers = [...existingUsers];
      for (const seedUser of seed.users) {
        if (!emails.has(seedUser.email.toLowerCase())) mergedUsers.push(seedUser);
      }
      seed.users = mergedUsers;
      seed.settingsByUser = { ...seed.settingsByUser, ...existingSettings };
    }
    this.state = seed;
    this.persist();
  }

  public computeDashboardStats(): DashboardStats {
    const { jobs, candidates, screeningResults, auditLogs } = this.state;
    const activeJobs = jobs.filter((j) => j.status === 'active').length;
    const shortlistedCount = candidates.filter((c) => c.status === 'shortlisted' || c.status === 'hired').length;
    const hiredCount = candidates.filter((c) => c.status === 'hired').length;
    const screenedCandidateIds = new Set(screeningResults.map((r) => r.candidateId));
    const screenedCount = screenedCandidateIds.size;
    const awaitingReviewCount = candidates.filter((c) => c.status === 'new' || c.status === 'screened').length;

    const avgMatchScore =
      screeningResults.length > 0
        ? Math.round(
            screeningResults.reduce((sum, r) => sum + r.overallScore, 0) / screeningResults.length
          )
        : 0;

    const buckets = [
      { range: '0–39', min: 0, max: 39, count: 0 },
      { range: '40–59', min: 40, max: 59, count: 0 },
      { range: '60–79', min: 60, max: 79, count: 0 },
      { range: '80–100', min: 80, max: 100, count: 0 },
    ];
    for (const r of screeningResults) {
      const bucket = buckets.find((b) => r.overallScore >= b.min && r.overallScore <= b.max);
      if (bucket) bucket.count += 1;
    }

    const candidatesPerJob = jobs.map((job) => {
      const results = screeningResults.filter((r) => r.jobId === job.id);
      const targeted = candidates.filter((c) => c.targetJobId === job.id);
      const uniqueCount = new Set([...results.map((r) => r.candidateId), ...targeted.map((c) => c.id)]).size;
      const avg =
        results.length > 0
          ? Math.round(results.reduce((s, r) => s + r.overallScore, 0) / results.length)
          : 0;
      return {
        jobId: job.id,
        jobTitle: job.title,
        candidates: uniqueCount,
        avgScore: avg,
      };
    });

    const funnel = [
      { stage: 'Uploaded', count: candidates.length },
      { stage: 'Parsed', count: candidates.filter((c) => c.profile.skills.length > 0).length },
      { stage: 'Screened', count: screenedCount },
      { stage: 'Shortlisted', count: shortlistedCount },
      { stage: 'Hired', count: hiredCount },
    ];

    const jobMap = new Map(jobs.map((j) => [j.id, j]));
    const candMap = new Map(candidates.map((c) => [c.id, c]));

    const topCandidates = [...screeningResults]
      .sort((a, b) => b.overallScore - a.overallScore)
      .slice(0, 5)
      .map((r) => {
        const cand = candMap.get(r.candidateId);
        const job = jobMap.get(r.jobId);
        return {
          candidateId: r.candidateId,
          name: cand?.name ?? 'Unknown Candidate',
          jobId: r.jobId,
          jobTitle: job?.title ?? 'Open Role',
          score: r.overallScore,
          recommendation: r.recommendation,
          status: cand?.status ?? 'screened',
          yearsExperience: cand?.profile.totalYearsExperience ?? 0,
        };
      });

    const skillCounts = new Map<string, number>();
    for (const c of candidates) {
      for (const skill of c.profile.skills) {
        const key = skill.trim();
        if (!key) continue;
        skillCounts.set(key, (skillCounts.get(key) ?? 0) + 1);
      }
    }
    const skillsDistribution = [...skillCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([skill, count]) => ({ skill, count }));

    return {
      totalJobs: jobs.length,
      activeJobs,
      totalCandidates: candidates.length,
      screenedCount,
      shortlistedCount,
      awaitingReviewCount,
      avgMatchScore,
      scoreDistribution: buckets.map(({ range, count }) => ({ range, count })),
      candidatesPerJob,
      funnel,
      topCandidates,
      skillsDistribution,
      recentActivity: auditLogs.slice(0, 8),
    };
  }
}

export const store = new QuantumStore();

export function createUser(input: {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  title?: string;
}): StoredUser {
  const normalizedEmail = input.email.trim().toLowerCase();
  const exists = store.data.users.some((u) => u.email.toLowerCase() === normalizedEmail);
  if (exists) {
    throw new Error('An account with this email already exists.');
  }
  const user: StoredUser = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    name: input.name.trim(),
    email: normalizedEmail,
    role: input.role ?? 'recruiter',
    title: input.title?.trim() || 'Technical Recruiter',
    initials: makeInitials(input.name),
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
  };
  store.data.users.push(user);
  store.data.settingsByUser[user.id] = structuredClone(DEFAULT_SETTINGS);
  store.save();
  return user;
}
