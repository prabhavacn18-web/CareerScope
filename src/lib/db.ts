import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CompanyReport,
  DiscoveredJob,
  ExperienceLevel,
  InterviewItem,
  InterviewReport,
  JobStatus,
  PrepProgressStatus,
  PrepRoadmap,
  ResumeRecord,
  SavedJob,
  SkillGapAnalysis,
  UserProfile,
} from '../types/career';

function safeId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`.slice(0, 120);
}

function clampStr(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function clampArr<T>(val: unknown, max: number): T[] {
  if (!Array.isArray(val)) return [];
  return val.slice(0, max) as T[];
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      userId: user.uid,
      displayName: clampStr(user.displayName, 120, 'Candidate'),
      email: clampStr(user.email, 200, ''),
      photoURL: user.photoURL ? clampStr(user.photoURL, 500) : '',
      themePreference: 'dark',
      targetRoles: [],
      preferredLocations: [],
      experienceLevel: 'fresher',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<{
    displayName: string;
    themePreference: 'dark' | 'light';
    targetRoles: string[];
    preferredLocations: string[];
    experienceLevel: ExperienceLevel;
    activeResumeId: string;
  }>
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) payload.displayName = clampStr(updates.displayName, 120);
  if (updates.themePreference !== undefined) payload.themePreference = updates.themePreference;
  if (updates.targetRoles !== undefined)
    payload.targetRoles = clampArr<string>(updates.targetRoles, 10).map((r) => clampStr(r, 80));
  if (updates.preferredLocations !== undefined)
    payload.preferredLocations = clampArr<string>(updates.preferredLocations, 10).map((l) =>
      clampStr(l, 80)
    );
  if (updates.experienceLevel !== undefined) payload.experienceLevel = updates.experienceLevel;
  if (updates.activeResumeId !== undefined) payload.activeResumeId = clampStr(updates.activeResumeId, 128);
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadResumes(uid: string): Promise<ResumeRecord[]> {
  const path = `users/${uid}/resumes`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as ResumeRecord), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveResumeRecord(
  uid: string,
  data: Omit<ResumeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<ResumeRecord> {
  const id = safeId('res');
  const path = `users/${uid}/resumes/${id}`;
  const payload = {
    userId: uid,
    fileName: clampStr(data.fileName, 200, 'resume.pdf'),
    fileType: data.fileType,
    fileSizeBytes: Math.min(Math.max(0, Number(data.fileSizeBytes) || 0), 10485760),
    headline: clampStr(data.headline, 200),
    summary: clampStr(data.summary, 3000),
    extractedTextPreview: clampStr(data.extractedTextPreview, 19500),
    education: clampArr(data.education, 20),
    experience: clampArr(data.experience, 25),
    technicalSkills: clampArr<string>(data.technicalSkills, 60).map((s) => clampStr(s, 80)),
    programmingLanguages: clampArr<string>(data.programmingLanguages, 30).map((s) => clampStr(s, 60)),
    projects: clampArr(data.projects, 20),
    internships: clampArr(data.internships, 15),
    certifications: clampArr<string>(data.certifications, 20).map((s) => clampStr(s, 140)),
    suitableRoles: clampArr<string>(data.suitableRoles, 20).map((s) => clampStr(s, 100)),
    searchQueries: clampArr<string>(data.searchQueries, 15).map((s) => clampStr(s, 140)),
    yearsExperience: Math.min(Math.max(0, Number(data.yearsExperience) || 0), 80),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as ResumeRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateResumeRecord(
  uid: string,
  resumeId: string,
  updates: Partial<
    Pick<
      ResumeRecord,
      | 'headline'
      | 'summary'
      | 'education'
      | 'experience'
      | 'technicalSkills'
      | 'programmingLanguages'
      | 'projects'
      | 'internships'
      | 'certifications'
      | 'suitableRoles'
      | 'searchQueries'
      | 'yearsExperience'
    >
  >
): Promise<void> {
  const path = `users/${uid}/resumes/${resumeId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.headline !== undefined) payload.headline = clampStr(updates.headline, 200);
  if (updates.summary !== undefined) payload.summary = clampStr(updates.summary, 3000);
  if (updates.education !== undefined) payload.education = clampArr(updates.education, 20);
  if (updates.experience !== undefined) payload.experience = clampArr(updates.experience, 25);
  if (updates.technicalSkills !== undefined)
    payload.technicalSkills = clampArr<string>(updates.technicalSkills, 60).map((s) => clampStr(s, 80));
  if (updates.programmingLanguages !== undefined)
    payload.programmingLanguages = clampArr<string>(updates.programmingLanguages, 30).map((s) =>
      clampStr(s, 60)
    );
  if (updates.projects !== undefined) payload.projects = clampArr(updates.projects, 20);
  if (updates.internships !== undefined) payload.internships = clampArr(updates.internships, 15);
  if (updates.certifications !== undefined)
    payload.certifications = clampArr<string>(updates.certifications, 20).map((s) => clampStr(s, 140));
  if (updates.suitableRoles !== undefined)
    payload.suitableRoles = clampArr<string>(updates.suitableRoles, 20).map((s) => clampStr(s, 100));
  if (updates.searchQueries !== undefined)
    payload.searchQueries = clampArr<string>(updates.searchQueries, 15).map((s) => clampStr(s, 140));
  if (updates.yearsExperience !== undefined)
    payload.yearsExperience = Math.min(Math.max(0, Number(updates.yearsExperience) || 0), 80);
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteResumeRecord(uid: string, resumeId: string): Promise<void> {
  const path = `users/${uid}/resumes/${resumeId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadSavedJobs(uid: string): Promise<SavedJob[]> {
  const path = `users/${uid}/savedJobs`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as SavedJob), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveJob(
  uid: string,
  job: DiscoveredJob,
  status: JobStatus = 'saved',
  notes = ''
): Promise<SavedJob> {
  const id = safeId('job');
  const path = `users/${uid}/savedJobs/${id}`;
  const payload = {
    userId: uid,
    title: clampStr(job.title, 200, 'Untitled Role'),
    company: clampStr(job.company, 160, 'Unknown Company'),
    location: clampStr(job.location, 160),
    salary: clampStr(job.salary, 120),
    experienceRequired: clampStr(job.experienceRequired, 120),
    description: clampStr(job.description, 4000),
    skills: clampArr<string>(job.skills, 40).map((s) => clampStr(s, 60)),
    matchingSkills: clampArr<string>(job.matchingSkills, 40).map((s) => clampStr(s, 60)),
    missingSkills: clampArr<string>(job.missingSkills, 40).map((s) => clampStr(s, 60)),
    matchScore: Math.min(Math.max(0, Math.round(Number(job.matchScore) || 0)), 100),
    source: clampStr(job.source, 100, 'Web'),
    originalUrl: clampStr(job.originalUrl, 1000, ''),
    postedDate: clampStr(job.postedDate, 80),
    discoveredAt: clampStr(job.discoveredAt, 80, new Date().toISOString()),
    status,
    notes: clampStr(notes, 2000),
    appliedAt: status === 'applied' ? new Date().toISOString() : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as SavedJob;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavedJobStatus(
  uid: string,
  jobId: string,
  updates: { status?: JobStatus; notes?: string; appliedAt?: string }
): Promise<void> {
  const path = `users/${uid}/savedJobs/${jobId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.notes !== undefined) payload.notes = clampStr(updates.notes, 2000);
  if (updates.appliedAt !== undefined) payload.appliedAt = clampStr(updates.appliedAt, 80);
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedJob(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/savedJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadSkillGapAnalyses(uid: string): Promise<SkillGapAnalysis[]> {
  const path = `users/${uid}/skillGapAnalyses`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as SkillGapAnalysis), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSkillGapAnalysis(
  uid: string,
  data: Omit<SkillGapAnalysis, 'id' | 'userId' | 'createdAt'>
): Promise<SkillGapAnalysis> {
  const id = safeId('gap');
  const path = `users/${uid}/skillGapAnalyses/${id}`;
  const payload = {
    userId: uid,
    resumeId: clampStr(data.resumeId, 128),
    jobTitle: clampStr(data.jobTitle, 200, 'Target Role'),
    company: clampStr(data.company, 160),
    jobDescription: clampStr(data.jobDescription, 11800),
    compatibilityScore: Math.min(Math.max(0, Math.round(Number(data.compatibilityScore) || 0)), 100),
    educationFit: clampStr(data.educationFit, 1000),
    experienceFit: clampStr(data.experienceFit, 1000),
    matchingSkills: clampArr<string>(data.matchingSkills, 50).map((s) => clampStr(s, 80)),
    missingSkills: clampArr<string>(data.missingSkills, 50).map((s) => clampStr(s, 80)),
    recommendedSkills: clampArr(data.recommendedSkills, 30),
    roadmap: clampArr(data.roadmap, 20),
    summary: clampStr(data.summary, 2500),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as SkillGapAnalysis;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSkillGapAnalysis(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/skillGapAnalyses/${id}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadCompanyReports(uid: string): Promise<CompanyReport[]> {
  const path = `users/${uid}/companyReports`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as CompanyReport), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCompanyReport(
  uid: string,
  data: Omit<CompanyReport, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<CompanyReport> {
  const id = safeId('cmp');
  const path = `users/${uid}/companyReports/${id}`;
  const payload = {
    userId: uid,
    companyName: clampStr(data.companyName, 160, 'Company'),
    isSaved: Boolean(data.isSaved),
    industry: clampStr(data.industry, 160),
    website: clampStr(data.website, 500),
    headquarters: clampStr(data.headquarters, 200),
    overview: clampStr(data.overview, 3500),
    leadership: clampArr(data.leadership, 20),
    productsServices: clampArr<string>(data.productsServices, 25).map((s) => clampStr(s, 250)),
    competitors: clampArr<string>(data.competitors, 20).map((s) => clampStr(s, 140)),
    businessModel: clampStr(data.businessModel, 3000),
    revenueSources: clampArr<string>(data.revenueSources, 20).map((s) => clampStr(s, 250)),
    howItMakesMoney: clampStr(data.howItMakesMoney, 3000),
    financialPerformance: clampStr(data.financialPerformance, 3000),
    techAndAiInitiatives: clampArr<string>(data.techAndAiInitiatives, 20).map((s) => clampStr(s, 350)),
    growthOpportunities: clampArr<string>(data.growthOpportunities, 20).map((s) => clampStr(s, 350)),
    recentNews: clampArr(data.recentNews, 20),
    swot: data.swot || { strengths: [], weaknesses: [], opportunities: [], threats: [] },
    sources: clampArr(data.sources, 40),
    researchDate: clampStr(data.researchDate, 80, new Date().toISOString().slice(0, 10)),
    factVsEstimateNote: clampStr(data.factVsEstimateNote, 1500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as CompanyReport;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCompanySaved(uid: string, reportId: string, isSaved: boolean): Promise<void> {
  const path = `users/${uid}/companyReports/${reportId}`;
  try {
    await updateDoc(doc(db, path), { isSaved, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCompanyReport(uid: string, reportId: string): Promise<void> {
  const path = `users/${uid}/companyReports/${reportId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadInterviewReports(uid: string): Promise<InterviewReport[]> {
  const path = `users/${uid}/interviewReports`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as InterviewReport), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveInterviewReport(
  uid: string,
  data: Omit<InterviewReport, 'id' | 'userId' | 'createdAt'>
): Promise<InterviewReport> {
  const id = safeId('int');
  const path = `users/${uid}/interviewReports/${id}`;
  const payload = {
    userId: uid,
    companyName: clampStr(data.companyName, 160),
    role: clampStr(data.role, 160),
    processOverview: clampStr(data.processOverview, 3000),
    rounds: clampArr(data.rounds, 12),
    commonTopics: clampArr<string>(data.commonTopics, 30).map((s) => clampStr(s, 100)),
    sources: clampArr(data.sources, 40),
    researchDate: clampStr(data.researchDate, 80, new Date().toISOString().slice(0, 10)),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as InterviewReport;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadInterviewItems(uid: string): Promise<InterviewItem[]> {
  const path = `users/${uid}/interviewItems`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as InterviewItem), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveInterviewItem(
  uid: string,
  data: Omit<InterviewItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<InterviewItem> {
  const id = safeId('qst');
  const path = `users/${uid}/interviewItems/${id}`;
  const payload = {
    userId: uid,
    companyName: clampStr(data.companyName, 160, 'General'),
    role: clampStr(data.role, 160, 'Software Engineer'),
    round: clampStr(data.round, 120, 'Technical'),
    question: clampStr(data.question, 2000),
    topic: clampStr(data.topic, 120, 'General'),
    difficulty: data.difficulty || 'Medium',
    reportedYear: clampStr(data.reportedYear, 30),
    originType: data.originType,
    sourceName: clampStr(data.sourceName, 120),
    sourceUrl: clampStr(data.sourceUrl, 1000),
    answerGuidance: clampStr(data.answerGuidance, 5000),
    followUps: clampArr<string>(data.followUps, 12).map((s) => clampStr(s, 300)),
    isBookmarked: Boolean(data.isBookmarked),
    progressStatus: data.progressStatus || 'todo',
    notes: clampStr(data.notes, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as InterviewItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInterviewItem(
  uid: string,
  itemId: string,
  updates: {
    isBookmarked?: boolean;
    progressStatus?: PrepProgressStatus;
    notes?: string;
    answerGuidance?: string;
    followUps?: string[];
  }
): Promise<void> {
  const path = `users/${uid}/interviewItems/${itemId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.isBookmarked !== undefined) payload.isBookmarked = updates.isBookmarked;
  if (updates.progressStatus !== undefined) payload.progressStatus = updates.progressStatus;
  if (updates.notes !== undefined) payload.notes = clampStr(updates.notes, 2000);
  if (updates.answerGuidance !== undefined) payload.answerGuidance = clampStr(updates.answerGuidance, 5000);
  if (updates.followUps !== undefined)
    payload.followUps = clampArr<string>(updates.followUps, 12).map((s) => clampStr(s, 300));
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInterviewItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/interviewItems/${itemId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPrepRoadmaps(uid: string): Promise<PrepRoadmap[]> {
  const path = `users/${uid}/prepRoadmaps`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as PrepRoadmap), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePrepRoadmap(
  uid: string,
  data: Omit<PrepRoadmap, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<PrepRoadmap> {
  const id = safeId('rdm');
  const path = `users/${uid}/prepRoadmaps/${id}`;
  const payload = {
    userId: uid,
    companyName: clampStr(data.companyName, 160),
    role: clampStr(data.role, 160),
    durationWeeks: Math.min(Math.max(1, Number(data.durationWeeks) || 4), 52),
    summary: clampStr(data.summary, 2000),
    milestones: clampArr(data.milestones, 24),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), payload);
    return { ...payload, id } as unknown as PrepRoadmap;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePrepRoadmap(
  uid: string,
  roadmapId: string,
  updates: Pick<PrepRoadmap, 'milestones' | 'summary'>
): Promise<void> {
  const path = `users/${uid}/prepRoadmaps/${roadmapId}`;
  try {
    await updateDoc(doc(db, path), {
      milestones: clampArr(updates.milestones, 24),
      summary: clampStr(updates.summary, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePrepRoadmap(uid: string, roadmapId: string): Promise<void> {
  const path = `users/${uid}/prepRoadmaps/${roadmapId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
