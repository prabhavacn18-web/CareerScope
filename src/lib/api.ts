import { auth } from './firebase';
import type {
  CompanyReport,
  DiscoveredJob,
  IntegrationStatus,
  InterviewQuestion,
  InterviewReport,
  PrepRoadmap,
  ResumeRecord,
  SkillGapAnalysis,
  SourceCitation,
} from '../types/career';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data as { error?: string; message?: string }).error ||
      (data as { message?: string }).message ||
      `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function fetchIntegrationStatus(): Promise<IntegrationStatus> {
  const res = await fetch('/api/status');
  return handleResponse<IntegrationStatus>(res);
}

export async function analyzeResumeFile(
  file: File
): Promise<Omit<ResumeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>> {
  const authHeaders = await getAuthHeaders();
  const form = new FormData();
  form.append('resume', file);
  const res = await fetch('/api/resume/analyze', {
    method: 'POST',
    headers: authHeaders,
    body: form,
  });
  return handleResponse(res);
}

export async function analyzeResumeText(
  text: string,
  fileName = 'pasted-resume.txt'
): Promise<Omit<ResumeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/resume/analyze-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ text, fileName }),
  });
  return handleResponse(res);
}

export async function discoverJobs(params: {
  resume: Partial<ResumeRecord>;
  roleQuery?: string;
  location?: string;
  experienceLevel?: string;
  sources?: string[];
}): Promise<{
  jobs: DiscoveredJob[];
  queriesUsed: string[];
  sources: SourceCitation[];
  searchedAt: string;
  searchMode?: 'gemini_search' | 'live_feeds';
  notice?: string;
}> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/jobs/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(params),
  });
  return handleResponse(res);
}

export async function analyzeSkillGap(params: {
  resume: Partial<ResumeRecord> | null;
  jobTitle: string;
  company?: string;
  jobDescription: string;
}): Promise<Omit<SkillGapAnalysis, 'id' | 'userId' | 'createdAt'>> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/jobs/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(params),
  });
  return handleResponse(res);
}

export async function researchCompany(
  companyName: string
): Promise<Omit<CompanyReport, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'isSaved'>> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/company/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ companyName }),
  });
  return handleResponse(res);
}

export async function researchInterviews(
  companyName: string,
  role: string
): Promise<Omit<InterviewReport, 'id' | 'userId' | 'createdAt'>> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/interview/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ companyName, role }),
  });
  return handleResponse(res);
}

export async function generatePrepKit(params: {
  companyName: string;
  role: string;
  resumeSkills?: string[];
  focusAreas?: string[];
  durationWeeks?: number;
}): Promise<{
  practiceQuestions: InterviewQuestion[];
  roadmap: Omit<PrepRoadmap, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
}> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/interview/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(params),
  });
  return handleResponse(res);
}

export async function sendMockInterviewTurn(params: {
  companyName: string;
  role: string;
  interviewType: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  resumeSummary?: string;
}): Promise<{
  reply: string;
  feedback?: {
    strengths: string[];
    improvements: string[];
    score: number;
  };
}> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/interview/mock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(params),
  });
  return handleResponse(res);
}
