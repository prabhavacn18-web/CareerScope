import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import {
  ensureUserProfile,
  loadCompanyReports,
  loadInterviewItems,
  loadInterviewReports,
  loadPrepRoadmaps,
  loadResumes,
  loadSavedJobs,
  loadSkillGapAnalyses,
  updateUserProfile,
} from './lib/db';
import { fetchIntegrationStatus } from './lib/api';
import type {
  CompanyReport,
  DiscoveredJob,
  IntegrationStatus,
  InterviewItem,
  InterviewReport,
  NavSection,
  PrepRoadmap,
  ResumeRecord,
  SavedJob,
  SkillGapAnalysis,
  SourceCitation,
  UserProfile,
} from './types/career';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/views/DashboardView';
import { ResumeView } from './components/views/ResumeView';
import { JobsView } from './components/views/JobsView';
import { SkillGapView } from './components/views/SkillGapView';
import { CompaniesView } from './components/views/CompaniesView';
import { InterviewsView } from './components/views/InterviewsView';
import { PrepView } from './components/views/PrepView';
import { TrackerView } from './components/views/TrackerView';
import { CompareView } from './components/views/CompareView';

function CareerScopeApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('careerscope-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');

  // Persisted Firestore data
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [activeResumeId, setActiveResumeId] = useState<string | undefined>(undefined);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [skillGaps, setSkillGaps] = useState<SkillGapAnalysis[]>([]);
  const [companyReports, setCompanyReports] = useState<CompanyReport[]>([]);
  const [interviewReports, setInterviewReports] = useState<InterviewReport[]>([]);
  const [interviewItems, setInterviewItems] = useState<InterviewItem[]>([]);
  const [roadmaps, setRoadmaps] = useState<PrepRoadmap[]>([]);

  // Session discovery state
  const [discoveredJobs, setDiscoveredJobs] = useState<DiscoveredJob[]>([]);
  const [discoveryMeta, setDiscoveryMeta] = useState<{
    queriesUsed: string[];
    sources: SourceCitation[];
    searchedAt: string;
    searchMode?: 'gemini_search' | 'live_feeds';
    notice?: string;
  } | null>(null);

  // Cross-view handoff prefills
  const [skillGapPrefill, setSkillGapPrefill] = useState<{
    jobTitle: string;
    company: string;
    jobDescription: string;
  } | null>(null);
  const [companyPrefill, setCompanyPrefill] = useState<string | null>(null);
  const [interviewPrefill, setInterviewPrefill] = useState<{
    company: string;
    role: string;
  } | null>(null);
  const [prepPrefill, setPrepPrefill] = useState<{
    company: string;
    role: string;
  } | null>(null);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('careerscope-theme', theme);
  }, [theme]);

  // Boot Firestore connectivity check + server integration status
  useEffect(() => {
    void testConnection();
    fetchIntegrationStatus()
      .then(setIntegrationStatus)
      .catch(() => {
        setIntegrationStatus({
          geminiConfigured: false,
          googleSearchGrounding: false,
          firebaseConfigured: true,
          liveJobFeedsAvailable: true,
          serverTime: new Date().toISOString(),
        });
      });
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load authenticated user's private workspace data
  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      setResumes([]);
      setSavedJobs([]);
      setSkillGaps([]);
      setCompanyReports([]);
      setInterviewReports([]);
      setInterviewItems([]);
      setRoadmaps([]);
      return;
    }

    let cancelled = false;
    setDataLoading(true);

    (async () => {
      try {
        const [
          userProf,
          resList,
          jobsList,
          gapList,
          cmpList,
          intReports,
          intItems,
          rdmList,
        ] = await Promise.all([
          ensureUserProfile(user),
          loadResumes(user.uid),
          loadSavedJobs(user.uid),
          loadSkillGapAnalyses(user.uid),
          loadCompanyReports(user.uid),
          loadInterviewReports(user.uid),
          loadInterviewItems(user.uid),
          loadPrepRoadmaps(user.uid),
        ]);

        if (cancelled) return;
        setProfile(userProf);
        if (userProf.themePreference === 'light' || userProf.themePreference === 'dark') {
          setTheme(userProf.themePreference);
        }
        setResumes(resList);
        setActiveResumeId(userProf.activeResumeId || resList[0]?.id);
        setSavedJobs(jobsList);
        setSkillGaps(gapList);
        setCompanyReports(cmpList);
        setInterviewReports(intReports);
        setInterviewItems(intItems);
        setRoadmaps(rdmList);
      } catch (err) {
        console.error('Failed loading workspace data:', err);
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (user) {
        void updateUserProfile(user.uid, { themePreference: next });
      }
      return next;
    });
  }, [user]);

  const activeResume =
    resumes.find((r) => r.id === activeResumeId) || resumes[0] || null;

  const geminiConfigured = integrationStatus?.geminiConfigured ?? true;

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate theme={theme} onToggleTheme={handleToggleTheme} />;
  }

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      profile={profile}
      activeResumeName={activeResume?.fileName}
    >
      {dataLoading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-sm">Loading your private CareerScope AI workspace...</p>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeSection === 'dashboard' && (
              <DashboardView
                activeResume={activeResume}
                savedJobs={savedJobs}
                companyReports={companyReports}
                interviewItems={interviewItems}
                skillGaps={skillGaps}
                roadmaps={roadmaps}
                integrationStatus={integrationStatus}
                onNavigate={setActiveSection}
              />
            )}

            {activeSection === 'resume' && (
              <ResumeView
                uid={user.uid}
                profile={profile}
                resumes={resumes}
                activeResume={activeResume}
                onResumesChange={(next, nextActiveId) => {
                  setResumes(next);
                  setActiveResumeId(nextActiveId);
                }}
                onNavigateToJobs={() => setActiveSection('jobs')}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'jobs' && (
              <JobsView
                uid={user.uid}
                activeResume={activeResume}
                savedJobs={savedJobs}
                discoveredJobs={discoveredJobs}
                searchMeta={discoveryMeta}
                onDiscovered={(jobs, meta) => {
                  setDiscoveredJobs(jobs);
                  setDiscoveryMeta(meta);
                }}
                onSavedJobAdded={(job) => setSavedJobs((prev) => [job, ...prev])}
                onAnalyzeJob={(job) => {
                  setSkillGapPrefill({
                    jobTitle: job.title,
                    company: job.company,
                    jobDescription: `${job.description}\n\nSkills: ${job.skills.join(', ')}\nExperience: ${job.experienceRequired}`,
                  });
                  setActiveSection('skill-gap');
                }}
                onResearchCompany={(company) => {
                  setCompanyPrefill(company);
                  setActiveSection('companies');
                }}
                onResearchInterview={(company, role) => {
                  setInterviewPrefill({ company, role });
                  setActiveSection('interviews');
                }}
                onGoToResume={() => setActiveSection('resume')}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'skill-gap' && (
              <SkillGapView
                uid={user.uid}
                activeResume={activeResume}
                analyses={skillGaps}
                prefill={skillGapPrefill}
                onClearPrefill={() => setSkillGapPrefill(null)}
                onAnalysesChange={setSkillGaps}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'companies' && (
              <CompaniesView
                uid={user.uid}
                reports={companyReports}
                prefillCompany={companyPrefill}
                onClearPrefill={() => setCompanyPrefill(null)}
                onReportsChange={setCompanyReports}
                onOpenInterviews={(company) => {
                  setInterviewPrefill({
                    company,
                    role: activeResume?.suitableRoles?.[0] || 'Software Engineer',
                  });
                  setActiveSection('interviews');
                }}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'interviews' && (
              <InterviewsView
                uid={user.uid}
                reports={interviewReports}
                savedItems={interviewItems}
                prefill={interviewPrefill}
                onClearPrefill={() => setInterviewPrefill(null)}
                onReportsChange={setInterviewReports}
                onItemSaved={(item) => setInterviewItems((prev) => [item, ...prev])}
                onOpenPrep={(company, role) => {
                  setPrepPrefill({ company, role });
                  setActiveSection('prep');
                }}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'prep' && (
              <PrepView
                uid={user.uid}
                activeResume={activeResume}
                items={interviewItems}
                roadmaps={roadmaps}
                prefill={prepPrefill}
                onClearPrefill={() => setPrepPrefill(null)}
                onItemsChange={setInterviewItems}
                onRoadmapsChange={setRoadmaps}
                geminiConfigured={geminiConfigured}
              />
            )}

            {activeSection === 'tracker' && (
              <TrackerView
                uid={user.uid}
                savedJobs={savedJobs}
                onSavedJobsChange={setSavedJobs}
                onGoToJobs={() => setActiveSection('jobs')}
              />
            )}

            {activeSection === 'compare' && (
              <CompareView
                savedJobs={savedJobs}
                companyReports={companyReports}
              />
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CareerScopeApp />
    </ErrorBoundary>
  );
}
