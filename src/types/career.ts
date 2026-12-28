export type ExperienceLevel = 'student' | 'fresher' | 'mid' | 'senior';

export type JobStatus =
  | 'saved'
  | 'applied'
  | 'screening'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'withdrawn';

export type QuestionOrigin = 'historical_reported' | 'ai_practice';
export type PrepProgressStatus = 'todo' | 'practicing' | 'mastered';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';

export interface SourceCitation {
  title: string;
  url: string;
  sourceName?: string;
}

export interface EducationItem {
  institution: string;
  degree: string;
  field?: string;
  year?: string;
  grade?: string;
}

export interface ExperienceItem {
  role: string;
  company: string;
  duration?: string;
  highlights: string[];
}

export interface ProjectItem {
  name: string;
  description: string;
  technologies: string[];
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  themePreference: 'dark' | 'light';
  targetRoles: string[];
  preferredLocations: string[];
  experienceLevel: ExperienceLevel;
  activeResumeId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResumeRecord {
  id: string;
  userId: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'text';
  fileSizeBytes: number;
  headline: string;
  summary: string;
  extractedTextPreview?: string;
  education: EducationItem[];
  experience: ExperienceItem[];
  technicalSkills: string[];
  programmingLanguages: string[];
  projects: ProjectItem[];
  internships: ExperienceItem[];
  certifications: string[];
  suitableRoles: string[];
  searchQueries?: string[];
  yearsExperience?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscoveredJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  experienceRequired: string;
  description: string;
  skills: string[];
  matchingSkills: string[];
  missingSkills: string[];
  matchScore: number;
  source: string;
  originalUrl: string;
  postedDate: string;
  discoveredAt: string;
}

export interface SavedJob extends DiscoveredJob {
  userId: string;
  status: JobStatus;
  notes?: string;
  appliedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoadmapStep {
  week: string;
  focus: string;
  actions: string[];
  completed?: boolean;
}

export interface SkillGapAnalysis {
  id: string;
  userId: string;
  resumeId?: string;
  jobTitle: string;
  company?: string;
  jobDescription?: string;
  compatibilityScore: number;
  educationFit: string;
  experienceFit: string;
  matchingSkills: string[];
  missingSkills: string[];
  recommendedSkills: Array<{ skill: string; priority: 'High' | 'Medium' | 'Low'; reason: string }>;
  roadmap: RoadmapStep[];
  summary: string;
  createdAt?: unknown;
}

export interface LeadershipMember {
  name: string;
  role: string;
  note?: string;
}

export interface NewsItem {
  title: string;
  date: string;
  summary: string;
  url?: string;
}

export interface CompanyReport {
  id: string;
  userId: string;
  companyName: string;
  isSaved: boolean;
  industry: string;
  website?: string;
  headquarters?: string;
  overview: string;
  leadership: LeadershipMember[];
  productsServices: string[];
  competitors: string[];
  businessModel: string;
  revenueSources: string[];
  howItMakesMoney: string;
  financialPerformance: string;
  techAndAiInitiatives: string[];
  growthOpportunities: string[];
  recentNews: NewsItem[];
  swot: {
    strengths: string[];
    weaknesses: string[];
    opportunities: string[];
    threats: string[];
  };
  sources: SourceCitation[];
  researchDate: string;
  factVsEstimateNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InterviewQuestion {
  id?: string;
  question: string;
  topic: string;
  difficulty: DifficultyLevel;
  reportedYear: string;
  originType: QuestionOrigin;
  sourceName: string;
  sourceUrl: string;
  answerGuidance?: string;
  followUps?: string[];
}

export interface InterviewRound {
  roundName: string;
  description: string;
  questions: InterviewQuestion[];
}

export interface InterviewReport {
  id: string;
  userId: string;
  companyName: string;
  role: string;
  processOverview: string;
  rounds: InterviewRound[];
  commonTopics: string[];
  sources: SourceCitation[];
  researchDate: string;
  createdAt?: unknown;
}

export interface InterviewItem {
  id: string;
  userId: string;
  companyName: string;
  role: string;
  round: string;
  question: string;
  topic: string;
  difficulty: DifficultyLevel;
  reportedYear: string;
  originType: QuestionOrigin;
  sourceName: string;
  sourceUrl: string;
  answerGuidance?: string;
  followUps?: string[];
  isBookmarked: boolean;
  progressStatus: PrepProgressStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrepRoadmap {
  id: string;
  userId: string;
  companyName: string;
  role: string;
  durationWeeks: number;
  summary: string;
  milestones: RoadmapStep[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  googleSearchGrounding: boolean;
  firebaseConfigured: boolean;
  tavilyConfigured?: boolean;
  serpApiConfigured?: boolean;
  liveJobFeedsAvailable?: boolean;
  serverTime: string;
}

export type NavSection =
  | 'dashboard'
  | 'resume'
  | 'jobs'
  | 'skill-gap'
  | 'companies'
  | 'interviews'
  | 'prep'
  | 'tracker'
  | 'compare';
