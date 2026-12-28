import 'dotenv/config';
import express from 'express';
import mammoth from 'mammoth';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { isFirebaseConfigPresent, requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import {
  extractCitations,
  formatGeminiError,
  GEMINI_MODEL,
  getGeminiClient,
  hostnameLabel,
  isGeminiConfigured,
  isQuotaError,
  parseJsonFromOutput,
  runWithRetry,
  sanitizeHttpUrl,
  type GroundedSource,
} from './server/gemini.ts';
import {
  computeSkillMatch,
  fetchRealJobsFromFeeds,
  fetchTavilyWebContext,
  fetchWikipediaCompanySummary,
  isSerpApiConfigured,
  isTavilyConfigured,
} from './server/liveSearch.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = new Set(['.pdf', '.docx', '.txt']);
    if (!allowedExt.has(ext)) {
      cb(new Error('Only PDF, DOCX, or TXT resume files are supported.'));
      return;
    }
    cb(null, true);
  },
});

const RESUME_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    summary: { type: 'string' },
    yearsExperience: { type: 'number' },
    education: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          institution: { type: 'string' },
          degree: { type: 'string' },
          field: { type: 'string' },
          year: { type: 'string' },
          grade: { type: 'string' },
        },
        required: ['institution', 'degree'],
      },
    },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          company: { type: 'string' },
          duration: { type: 'string' },
          highlights: { type: 'array', items: { type: 'string' } },
        },
        required: ['role', 'company', 'highlights'],
      },
    },
    technicalSkills: { type: 'array', items: { type: 'string' } },
    programmingLanguages: { type: 'array', items: { type: 'string' } },
    projects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          technologies: { type: 'array', items: { type: 'string' } },
        },
        required: ['name', 'description', 'technologies'],
      },
    },
    internships: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          company: { type: 'string' },
          duration: { type: 'string' },
          highlights: { type: 'array', items: { type: 'string' } },
        },
        required: ['role', 'company', 'highlights'],
      },
    },
    certifications: { type: 'array', items: { type: 'string' } },
    suitableRoles: { type: 'array', items: { type: 'string' } },
    searchQueries: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'headline',
    'summary',
    'yearsExperience',
    'education',
    'experience',
    'technicalSkills',
    'programmingLanguages',
    'projects',
    'internships',
    'certifications',
    'suitableRoles',
    'searchQueries',
  ],
};

function mergeSources(primary: GroundedSource[], citations: GroundedSource[]): GroundedSource[] {
  const seen = new Map<string, GroundedSource>();
  for (const s of [...primary, ...citations]) {
    const safeUrl = sanitizeHttpUrl(s.url);
    if (safeUrl && !seen.has(safeUrl)) {
      seen.set(safeUrl, {
        title: (s.title || hostnameLabel(safeUrl)).slice(0, 140),
        url: safeUrl,
        sourceName: (s.sourceName || hostnameLabel(safeUrl)).slice(0, 100),
      });
    }
  }
  return Array.from(seen.values()).slice(0, 35);
}

// Public integration status endpoint (no secrets exposed)
app.get('/api/status', (_req, res) => {
  res.json({
    geminiConfigured: isGeminiConfigured(),
    googleSearchGrounding: isGeminiConfigured(),
    tavilyConfigured: isTavilyConfigured(),
    serpApiConfigured: isSerpApiConfigured(),
    liveJobFeedsAvailable: true,
    firebaseConfigured: isFirebaseConfigPresent(),
    serverTime: new Date().toISOString(),
  });
});

// 1. Analyze uploaded PDF / DOCX / TXT resume
app.post('/api/resume/analyze', requireAuth, (req: AuthenticatedRequest, res) => {
  upload.single('resume')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Invalid resume file.' });
      return;
    }
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please upload a PDF, DOCX, or TXT resume.' });
        return;
      }

      const ext = path.extname(file.originalname).toLowerCase();
      const fileType: 'pdf' | 'docx' | 'text' =
        ext === '.pdf' ? 'pdf' : ext === '.docx' ? 'docx' : 'text';

      const ai = getGeminiClient();
      const prompt = `Extract a comprehensive, accurate candidate profile ONLY from the attached resume. Do NOT fabricate skills, education, companies, dates, or certifications that are not present. Generate 5-8 concise job search queries tailored to the candidate's real skills and suitable roles. Estimate yearsExperience conservatively (0 for students/freshers without full-time experience).`;

      let extractedTextPreview = '';
      let interaction;

      if (fileType === 'pdf') {
        interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: file.buffer.toString('base64'),
            },
            { type: 'text', text: prompt },
          ],
          system_instruction:
            'You are a precise technical resume parser. Extract only verifiable facts from the uploaded resume document and return strictly valid JSON matching the schema.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESUME_SCHEMA,
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        });
      } else {
        let rawText = '';
        if (fileType === 'docx') {
          const parsed = await mammoth.extractRawText({ buffer: file.buffer });
          rawText = parsed.value || '';
        } else {
          rawText = file.buffer.toString('utf-8');
        }
        rawText = rawText.trim();
        if (rawText.length < 40) {
          res.status(400).json({
            error: 'Could not extract enough readable text from this file. Try uploading a text-based PDF or DOCX.',
          });
          return;
        }
        extractedTextPreview = rawText.slice(0, 18000);
        interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: `${prompt}\n\nRESUME TEXT:\n${extractedTextPreview}`,
          system_instruction:
            'You are a precise technical resume parser. Extract only verifiable facts from the resume text and return strictly valid JSON matching the schema.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESUME_SCHEMA,
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        });
      }

      const parsed = parseJsonFromOutput<Record<string, unknown>>(interaction.output_text);
      res.json({
        fileName: path.basename(file.originalname).slice(0, 180),
        fileType,
        fileSizeBytes: file.size,
        extractedTextPreview:
          extractedTextPreview ||
          `${String(parsed.headline || '')}\n${String(parsed.summary || '')}`.slice(0, 18000),
        ...parsed,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });
});

// 1b. Analyze pasted resume text
const resumeTextSchema = z.object({
  text: z.string().min(40).max(25000),
  fileName: z.string().max(180).optional(),
});

app.post('/api/resume/analyze-text', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsedBody = resumeTextSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Please paste at least 40 characters of resume text.' });
      return;
    }
    const { text, fileName } = parsedBody.data;
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: `Extract an accurate candidate profile ONLY from this resume text. Do NOT fabricate details. Generate 5-8 relevant job search queries.\n\nRESUME TEXT:\n${text.slice(0, 18000)}`,
      system_instruction:
        'You are a precise technical resume parser. Return strictly valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESUME_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const parsed = parseJsonFromOutput<Record<string, unknown>>(interaction.output_text);
    res.json({
      fileName: (fileName || 'pasted-resume.txt').slice(0, 180),
      fileType: 'text',
      fileSizeBytes: Buffer.byteLength(text, 'utf-8'),
      extractedTextPreview: text.slice(0, 18000),
      ...parsed,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 2. Real job discovery agent grounded in Google Search
const discoverSchema = z.object({
  resume: z.object({
    headline: z.string().max(250).optional(),
    summary: z.string().max(3000).optional(),
    technicalSkills: z.array(z.string()).max(60).optional(),
    programmingLanguages: z.array(z.string()).max(30).optional(),
    suitableRoles: z.array(z.string()).max(20).optional(),
    yearsExperience: z.number().min(0).max(80).optional(),
    searchQueries: z.array(z.string()).max(15).optional(),
  }),
  roleQuery: z.string().max(160).optional(),
  location: z.string().max(120).optional(),
  experienceLevel: z.string().max(40).optional(),
  sources: z.array(z.string()).max(10).optional(),
});

app.post('/api/jobs/discover', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = discoverSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Invalid job discovery request.' });
      return;
    }

    const { resume, roleQuery, location, experienceLevel, sources } = body.data;
    const candidateSkills = Array.from(
      new Set([...(resume.technicalSkills || []), ...(resume.programmingLanguages || [])])
    ).slice(0, 30);
    const targetRole =
      roleQuery?.trim() || resume.suitableRoles?.[0] || resume.headline || 'Software Engineer';
    const targetLocation = location?.trim() || 'India or Remote';
    const requestedSources =
      sources && sources.length > 0
        ? sources
        : ['LinkedIn Jobs', 'Naukri.com', 'Indeed', 'Glassdoor', 'Wellfound', 'Company career websites'];

    const searchedAt = new Date().toISOString();
    let jobs: Array<{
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
    }> = [];
    let queriesUsed: string[] = [targetRole];
    let citations: GroundedSource[] = [];
    let notice = '';
    let searchMode: 'gemini_search' | 'live_feeds' = 'gemini_search';

    // Try Gemini Google Search grounding first when configured
    let searchQuotaHit = false;
    if (isGeminiConfigured()) {
      try {
        const ai = getGeminiClient();
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: `Search the live web for real, currently accessible job postings matching this candidate profile.
Focus on these platforms/sources: ${requestedSources.join(', ')}.

CANDIDATE PROFILE:
- Target Role Query: ${targetRole}
- Location Preference: ${targetLocation}
- Experience Level: ${experienceLevel || 'any'} (Resume years: ${resume.yearsExperience ?? 0})
- Headline: ${resume.headline || 'N/A'}
- Key Skills: ${candidateSkills.join(', ') || 'Not specified'}
- Suitable Roles: ${(resume.suitableRoles || []).join(', ') || targetRole}

CRITICAL RULES:
1. Perform concise web searches across the requested sources.
2. NEVER fabricate job listings, company names, salaries, or URLs. Every single job's "originalUrl" MUST be a real URL found in your search results.
3. Deduplicate jobs that have the same company + title.
4. For each real job found, compare its required skills against the candidate's key skills to compute an honest matchScore (0-100), matchingSkills, and missingSkills.
5. If salary or postedDate is not stated in the search result, set it to "Not disclosed".
6. Rank the jobs by matchScore descending (up to 12 real jobs).

Return ONLY valid JSON with this exact shape (no extra commentary):
{
  "queriesUsed": ["string"],
  "jobs": [
    {
      "title": "string",
      "company": "string",
      "location": "string",
      "salary": "string",
      "experienceRequired": "string",
      "description": "concise 2-3 sentence summary from the real listing",
      "skills": ["string"],
      "matchingSkills": ["string"],
      "missingSkills": ["string"],
      "matchScore": 0,
      "source": "LinkedIn | Naukri | Indeed | Glassdoor | Wellfound | Company Careers | Web",
      "originalUrl": "https://...",
      "postedDate": "string"
    }
  ]
}`,
          system_instruction:
            'You are CareerScope AI Job Discovery Agent. Ground every listing and application URL strictly in Google Search results. Never invent URLs or listings. Return valid JSON only.',
          tools: [{ type: 'google_search' }],
          generation_config: { thinking_level: 'low' },
          store: false,
        });

        citations = extractCitations(interaction);
        const parsed = parseJsonFromOutput<{
          queriesUsed?: string[];
          jobs?: Array<Record<string, unknown>>;
        }>(interaction.output_text);

        const seenKeys = new Set<string>();
        for (const raw of parsed.jobs || []) {
          const title = String(raw.title || '').trim();
          const company = String(raw.company || '').trim();
          const originalUrl = sanitizeHttpUrl(raw.originalUrl);
          if (!title || !company || !originalUrl) continue;

          const dedupeKey = `${company.toLowerCase()}::${title.toLowerCase()}`;
          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);

          jobs.push({
            id: `disc_${jobs.length}_${Date.now()}`,
            title: title.slice(0, 180),
            company: company.slice(0, 140),
            location: String(raw.location || targetLocation).slice(0, 140),
            salary: String(raw.salary || 'Not disclosed').slice(0, 100),
            experienceRequired: String(raw.experienceRequired || 'Not specified').slice(0, 100),
            description: String(raw.description || '').slice(0, 1200),
            skills: Array.isArray(raw.skills) ? raw.skills.map(String).slice(0, 20) : [],
            matchingSkills: Array.isArray(raw.matchingSkills)
              ? raw.matchingSkills.map(String).slice(0, 20)
              : [],
            missingSkills: Array.isArray(raw.missingSkills)
              ? raw.missingSkills.map(String).slice(0, 20)
              : [],
            matchScore: Math.min(Math.max(0, Math.round(Number(raw.matchScore) || 50)), 100),
            source: String(raw.source || hostnameLabel(originalUrl)).slice(0, 80),
            originalUrl,
            postedDate: String(raw.postedDate || 'Not disclosed').slice(0, 60),
            discoveredAt: searchedAt,
          });
        }
        if (Array.isArray(parsed.queriesUsed) && parsed.queriesUsed.length > 0) {
          queriesUsed = parsed.queriesUsed.map(String).slice(0, 10);
        }
      } catch (searchErr) {
        if (!isQuotaError(searchErr)) {
          console.warn('Gemini search grounding error, switching to live job feeds:', searchErr);
        } else {
          searchQuotaHit = true;
        }
      }
    } else {
      searchQuotaHit = true;
    }

    // Fallback to real public live job APIs (Remotive, Arbeitnow, Himalayas, Jobicy, + optional SerpApi/Tavily)
    if (jobs.length === 0) {
      searchMode = 'live_feeds';
      const feedResult = await fetchRealJobsFromFeeds({
        roleQuery: targetRole,
        location: targetLocation,
        experienceLevel: experienceLevel || 'any',
        candidateSkills,
      });

      // Optionally enrich via Tavily if configured
      if (isTavilyConfigured() && feedResult.jobs.length < 6) {
        try {
          const tavily = await fetchTavilyWebContext(
            `${targetRole} jobs ${targetLocation} site:linkedin.com/jobs OR site:naukri.com OR site:indeed.com OR site:wellfound.com`,
            6
          );
          for (const s of tavily.sources) {
            feedResult.sources.push(s);
          }
          if (tavily.text && isGeminiConfigured()) {
            const ai = getGeminiClient();
            const parsedTavily = await runWithRetry(() =>
              ai.interactions.create({
                model: GEMINI_MODEL,
                input: `Extract real job postings ONLY from these web search results. Never fabricate URLs.\n\n${tavily.text}\n\nReturn JSON array under "jobs" with keys: title, company, location, salary, experienceRequired, description, skills, source, originalUrl, postedDate.`,
                generation_config: { thinking_level: 'low' },
                response_format: { type: 'text', mime_type: 'application/json' },
                store: false,
              })
            );
            const tObj = parseJsonFromOutput<{ jobs?: Array<Record<string, unknown>> }>(
              parsedTavily.output_text
            );
            for (const raw of tObj.jobs || []) {
              const safeUrl = sanitizeHttpUrl(raw.originalUrl);
              if (!raw.title || !raw.company || !safeUrl) continue;
              feedResult.jobs.unshift({
                title: String(raw.title).slice(0, 180),
                company: String(raw.company).slice(0, 140),
                location: String(raw.location || targetLocation).slice(0, 140),
                salary: String(raw.salary || 'Not disclosed').slice(0, 100),
                experienceRequired: String(raw.experienceRequired || 'Not specified').slice(0, 100),
                description: String(raw.description || '').slice(0, 800),
                skills: Array.isArray(raw.skills) ? raw.skills.map(String).slice(0, 15) : [],
                source: String(raw.source || hostnameLabel(safeUrl)).slice(0, 80),
                originalUrl: safeUrl,
                postedDate: String(raw.postedDate || 'Recent').slice(0, 60),
              });
            }
            feedResult.providersUsed.unshift('Tavily Web Search');
          }
        } catch {
          // Ignore optional enrichment error and proceed with live job feeds
        }
      }

      if (feedResult.jobs.length === 0) {
        res.status(searchQuotaHit ? 429 : 502).json({
          error:
            'Google Search grounding quota is reached on your current API key tier and live job feeds returned no matching postings. Try broadening your role keywords or adding a billed Gemini key in Settings > Secrets.',
        });
        return;
      }

      // Compute deterministic skill matches first (always reliable & instant)
      const prelim = feedResult.jobs.map((raw, idx) => {
        const match = computeSkillMatch(raw, candidateSkills, targetRole);
        return {
          id: `live_${idx}_${Date.now()}`,
          ...raw,
          ...match,
          discoveredAt: searchedAt,
        };
      });

      // Upgrade scores & skill extraction via non-search Gemini when available
      if (isGeminiConfigured() && prelim.length > 0) {
        try {
          const ai = getGeminiClient();
          const compactJobs = prelim.map((j) => ({
            id: j.id,
            title: j.title,
            company: j.company,
            description: j.description.slice(0, 320),
            tags: j.skills.slice(0, 10),
          }));
          const rankingResp = await runWithRetry(() =>
            ai.interactions.create({
              model: GEMINI_MODEL,
              input: `Score how well these REAL job listings match the candidate. Never alter URLs or invent jobs.
Candidate role: ${targetRole}
Candidate skills: ${candidateSkills.join(', ') || 'General'}
Jobs: ${JSON.stringify(compactJobs)}

Return JSON: { "scores": [{ "id": "string", "matchScore": 0-100, "matchingSkills": ["string"], "missingSkills": ["string"] }] }`,
              generation_config: { thinking_level: 'low' },
              response_format: { type: 'text', mime_type: 'application/json' },
              store: false,
            })
          );
          const scoreObj = parseJsonFromOutput<{
            scores?: Array<{
              id: string;
              matchScore: number;
              matchingSkills?: string[];
              missingSkills?: string[];
            }>;
          }>(rankingResp.output_text);
          const byId = new Map((scoreObj.scores || []).map((s) => [s.id, s]));
          for (const j of prelim) {
            const scored = byId.get(j.id);
            if (scored) {
              j.matchScore = Math.min(Math.max(0, Math.round(Number(scored.matchScore) || j.matchScore)), 100);
              if (Array.isArray(scored.matchingSkills) && scored.matchingSkills.length > 0) {
                j.matchingSkills = scored.matchingSkills.map(String).slice(0, 12);
              }
              if (Array.isArray(scored.missingSkills) && scored.missingSkills.length > 0) {
                j.missingSkills = scored.missingSkills.map(String).slice(0, 10);
              }
            }
          }
        } catch {
          // Keep deterministic keyword scores if Gemini non-search call also rate-limits
        }
      }

      jobs = prelim;
      queriesUsed = feedResult.queriesUsed;
      citations = feedResult.sources;
      const providersText = feedResult.providersUsed.join(', ') || 'live job APIs';
      notice = searchQuotaHit
        ? `Google Search grounding quota is reached on your current API key tier, so CareerScope AI pulled live, real job postings directly from ${providersText} and matched them to your resume.`
        : `Showing real, live job postings retrieved from ${providersText} and matched to your resume.`;
    }

    jobs.sort((a, b) => b.matchScore - a.matchScore);

    res.json({
      jobs,
      queriesUsed,
      sources: citations,
      searchedAt,
      searchMode,
      notice: notice || undefined,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 3. Skill Gap Analysis & Resume-to-JD matching
const matchSchema = z.object({
  resume: z
    .object({
      headline: z.string().max(250).optional(),
      summary: z.string().max(3000).optional(),
      education: z.array(z.unknown()).max(20).optional(),
      experience: z.array(z.unknown()).max(25).optional(),
      technicalSkills: z.array(z.string()).max(60).optional(),
      programmingLanguages: z.array(z.string()).max(30).optional(),
      projects: z.array(z.unknown()).max(20).optional(),
      certifications: z.array(z.string()).max(20).optional(),
      yearsExperience: z.number().min(0).max(80).optional(),
    })
    .nullable(),
  jobTitle: z.string().min(2).max(200),
  company: z.string().max(160).optional(),
  jobDescription: z.string().min(30).max(12000),
});

const SKILL_GAP_SCHEMA = {
  type: 'object',
  properties: {
    compatibilityScore: { type: 'number' },
    summary: { type: 'string' },
    educationFit: { type: 'string' },
    experienceFit: { type: 'string' },
    matchingSkills: { type: 'array', items: { type: 'string' } },
    missingSkills: { type: 'array', items: { type: 'string' } },
    recommendedSkills: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          skill: { type: 'string' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          reason: { type: 'string' },
        },
        required: ['skill', 'priority', 'reason'],
      },
    },
    roadmap: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          week: { type: 'string' },
          focus: { type: 'string' },
          actions: { type: 'array', items: { type: 'string' } },
        },
        required: ['week', 'focus', 'actions'],
      },
    },
  },
  required: [
    'compatibilityScore',
    'summary',
    'educationFit',
    'experienceFit',
    'matchingSkills',
    'missingSkills',
    'recommendedSkills',
    'roadmap',
  ],
};

app.post('/api/jobs/match', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = matchSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Provide a job title and at least 30 characters of job description.' });
      return;
    }
    const { resume, jobTitle, company, jobDescription } = body.data;
    const ai = getGeminiClient();

    const resumeContext = resume
      ? JSON.stringify(resume).slice(0, 10000)
      : 'No resume uploaded yet. Base recommendations on standard requirements for this role and clearly note that the candidate profile is missing.';

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: `Compare this candidate resume with the target job description. Give an honest, evidence-based compatibilityScore (0-100), educationFit, experienceFit, exact matchingSkills, missingSkills, prioritized recommendedSkills, and a 4-week preparation roadmap.

TARGET ROLE: ${jobTitle}${company ? ` at ${company}` : ''}
JOB DESCRIPTION:
${jobDescription.slice(0, 11000)}

CANDIDATE RESUME DATA:
${resumeContext}`,
      system_instruction:
        'You are an expert technical recruiter and career coach. Be rigorous and honest about skill gaps; never inflate compatibility scores. Return valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SKILL_GAP_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = parseJsonFromOutput<Record<string, unknown>>(interaction.output_text);
    res.json({
      jobTitle,
      company: company || '',
      jobDescription,
      ...parsed,
      compatibilityScore: Math.min(Math.max(0, Math.round(Number(parsed.compatibilityScore) || 0)), 100),
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 4. Company Research Agent (Google Search Grounded)
const companySchema = z.object({
  companyName: z.string().min(2).max(160),
});

app.post('/api/company/research', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = companySchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Please enter a valid company name.' });
      return;
    }
    const { companyName } = body.data;
    const today = new Date().toISOString().slice(0, 10);
    const ai = getGeminiClient();
    const companyPrompt = `Research "${companyName}" thoroughly as of ${today}.
Produce an accurate, verified company intelligence report covering:
- Overview, industry, headquarters, official website
- Founders and current leadership
- Core products and services
- Main competitors
- Business model & how the company makes money
- Revenue sources
- Financial performance (ONLY state publicly reported numbers with fiscal periods; explicitly label private-company figures as "Not publicly disclosed" or mark analyst estimates as "(Estimate)")
- Technology & AI initiatives
- Growth opportunities
- Recent news (with dates and real URLs ONLY if verified from search results; otherwise leave url empty)
- SWOT analysis
- Clear factVsEstimateNote explaining which figures are reported facts vs estimates or unavailable.

NEVER fabricate financial figures, executives, news headlines, or URLs.

Return ONLY valid JSON with this exact shape:
{
  "companyName": "string",
  "industry": "string",
  "website": "https://...",
  "headquarters": "string",
  "overview": "string",
  "leadership": [{ "name": "string", "role": "string", "note": "string" }],
  "productsServices": ["string"],
  "competitors": ["string"],
  "businessModel": "string",
  "revenueSources": ["string"],
  "howItMakesMoney": "string",
  "financialPerformance": "string",
  "techAndAiInitiatives": ["string"],
  "growthOpportunities": ["string"],
  "recentNews": [{ "title": "string", "date": "string", "summary": "string", "url": "https://..." }],
  "swot": {
    "strengths": ["string"],
    "weaknesses": ["string"],
    "opportunities": ["string"],
    "threats": ["string"]
  },
  "sources": [{ "title": "string", "url": "https://...", "sourceName": "string" }],
  "factVsEstimateNote": "string"
}`;

    let interaction;
    let fallbackSources: GroundedSource[] = [];
    let fallbackNote = '';

    try {
      interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: companyPrompt,
        system_instruction:
          'You are CareerScope AI Company Research Agent. Ground every claim, executive name, financial figure, news item, and URL in Google Search results. Clearly distinguish publicly reported facts from estimates or undisclosed data. Return valid JSON only.',
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        store: false,
      });
    } catch (searchErr) {
      if (!isQuotaError(searchErr)) throw searchErr;

      // Fallback to real Wikipedia + optional Tavily context with non-search Gemini
      const [wiki, tavily] = await Promise.all([
        fetchWikipediaCompanySummary(companyName),
        isTavilyConfigured()
          ? fetchTavilyWebContext(`${companyName} business model revenue financials recent news`, 6).catch(
              () => ({ text: '', sources: [] as GroundedSource[] })
            )
          : Promise.resolve({ text: '', sources: [] as GroundedSource[] }),
      ]);
      if (wiki.source) fallbackSources.push(wiki.source);
      fallbackSources.push(...tavily.sources);

      const contextBlocks = [
        wiki.text ? `WIKIPEDIA SUMMARY:\n${wiki.text}` : '',
        tavily.text ? `LIVE WEB SEARCH RESULTS:\n${tavily.text}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      fallbackNote = tavily.text
        ? 'Google Search grounding quota is reached on your current API key tier. This report was synthesized using Tavily live web results and Wikipedia.'
        : 'Google Search grounding quota is reached on your current API key tier. Verify recent financials and news manually—this report uses Wikipedia plus general model knowledge and omits unverified URLs.';

      interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: `${companyPrompt}\n\n${contextBlocks ? `VERIFIED REFERENCE CONTEXT:\n${contextBlocks}\n\n` : ''}IMPORTANT: Leave "recentNews" URLs empty unless present verbatim in VERIFIED REFERENCE CONTEXT.`,
          system_instruction:
            'You are CareerScope AI Company Research Agent. Never fabricate URLs, exact current stock prices, or recent news dates. Explicitly mark estimates and unavailable data.',
          generation_config: { thinking_level: 'low' },
          response_format: { type: 'text', mime_type: 'application/json' },
          store: false,
        })
      );
    }

    const citations = extractCitations(interaction);
    const parsed = parseJsonFromOutput<Record<string, unknown>>(interaction.output_text);
    const modelSources = Array.isArray(parsed.sources)
      ? (parsed.sources as GroundedSource[])
      : [];
    const allowedFallbackUrls = new Set(fallbackSources.map((s) => s.url));
    const safeNews = Array.isArray(parsed.recentNews)
      ? (parsed.recentNews as Array<Record<string, unknown>>).map((n) => {
          const rawUrl = sanitizeHttpUrl(n.url);
          const verifiedUrl =
            !fallbackNote || allowedFallbackUrls.has(rawUrl) ? rawUrl : '';
          return {
            title: String(n.title || '').slice(0, 200),
            date: String(n.date || 'Recent').slice(0, 50),
            summary: String(n.summary || '').slice(0, 450),
            url: verifiedUrl,
          };
        })
      : [];

    const finalFactNote = [
      fallbackNote,
      String(
        parsed.factVsEstimateNote ||
          'Publicly reported metrics are cited from search sources. Unavailable or private metrics are marked accordingly.'
      ),
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 1400);

    res.json({
      companyName: String(parsed.companyName || companyName).slice(0, 160),
      industry: String(parsed.industry || 'Technology').slice(0, 160),
      website: sanitizeHttpUrl(parsed.website),
      headquarters: String(parsed.headquarters || 'Not disclosed').slice(0, 180),
      overview: String(parsed.overview || '').slice(0, 3400),
      leadership: Array.isArray(parsed.leadership) ? parsed.leadership.slice(0, 15) : [],
      productsServices: Array.isArray(parsed.productsServices)
        ? parsed.productsServices.map(String).slice(0, 20)
        : [],
      competitors: Array.isArray(parsed.competitors)
        ? parsed.competitors.map(String).slice(0, 15)
        : [],
      businessModel: String(parsed.businessModel || '').slice(0, 2900),
      revenueSources: Array.isArray(parsed.revenueSources)
        ? parsed.revenueSources.map(String).slice(0, 15)
        : [],
      howItMakesMoney: String(parsed.howItMakesMoney || '').slice(0, 2900),
      financialPerformance: String(parsed.financialPerformance || 'Not publicly disclosed').slice(0, 2900),
      techAndAiInitiatives: Array.isArray(parsed.techAndAiInitiatives)
        ? parsed.techAndAiInitiatives.map(String).slice(0, 15)
        : [],
      growthOpportunities: Array.isArray(parsed.growthOpportunities)
        ? parsed.growthOpportunities.map(String).slice(0, 15)
        : [],
      recentNews: safeNews.slice(0, 12),
      swot: parsed.swot || { strengths: [], weaknesses: [], opportunities: [], threats: [] },
      sources: fallbackNote
        ? mergeSources(fallbackSources, citations)
        : mergeSources(modelSources, citations),
      researchDate: today,
      factVsEstimateNote: finalFactNote,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 5. Interview Intelligence Agent (Google Search Grounded)
const interviewResearchSchema = z.object({
  companyName: z.string().min(2).max(160),
  role: z.string().min(2).max(160),
});

app.post('/api/interview/research', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = interviewResearchSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Please provide both a company name and role.' });
      return;
    }
    const { companyName, role } = body.data;
    const today = new Date().toISOString().slice(0, 10);
    const ai = getGeminiClient();
    const interviewPrompt = `Research publicly reported interview experiences and questions for "${role}" at "${companyName}".
Organize questions into these exact rounds:
1. Online Assessment
2. Coding and Technical Assessment
3. Technical Interview Round 1
4. Technical Interview Round 2
5. HR and Behavioral Interview

CRITICAL INTEGRITY RULE:
- Label any question genuinely found in verified search results as originType: "historical_reported", with its real sourceName, real sourceUrl, and reportedYear from the source (or "Unknown").
- NEVER fabricate a historical sourceUrl or pretend a generated question was reported by a candidate.
- Any question without a verified source URL MUST be marked originType: "ai_practice", sourceName: "AI Practice", sourceUrl: "".

Return ONLY valid JSON:
{
  "companyName": "string",
  "role": "string",
  "processOverview": "string",
  "commonTopics": ["string"],
  "rounds": [
    {
      "roundName": "Online Assessment",
      "description": "string",
      "questions": [
        {
          "question": "string",
          "topic": "string",
          "difficulty": "Easy | Medium | Hard",
          "reportedYear": "string",
          "originType": "historical_reported | ai_practice",
          "sourceName": "string",
          "sourceUrl": "https://... or empty string for ai_practice"
        }
      ]
    }
  ],
  "sources": [{ "title": "string", "url": "https://...", "sourceName": "string" }]
}`;

    let interaction;
    let fallbackSources: GroundedSource[] = [];
    let usedFallbackWithoutSearch = false;

    try {
      interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: `${interviewPrompt}\nSearch GeeksforGeeks, Glassdoor, LeetCode Discuss, AmbitionBox, Reddit, and public interview blogs.`,
        system_instruction:
          'You are CareerScope AI Interview Intelligence Agent. Never invent historical candidate reports or fake URLs. Clearly separate "historical_reported" (verified via Google Search) from "ai_practice" questions. Return valid JSON only.',
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        store: false,
      });
    } catch (searchErr) {
      if (!isQuotaError(searchErr)) throw searchErr;
      usedFallbackWithoutSearch = true;

      const tavily = isTavilyConfigured()
        ? await fetchTavilyWebContext(
            `${companyName} ${role} interview questions experience site:geeksforgeeks.org OR site:leetcode.com OR site:glassdoor.com OR site:ambitionbox.com OR site:reddit.com`,
            8
          ).catch(() => ({ text: '', sources: [] as GroundedSource[] }))
        : { text: '', sources: [] as GroundedSource[] };
      fallbackSources = tavily.sources;

      interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: `${interviewPrompt}\n\n${
            tavily.text
              ? `VERIFIED SEARCH RESULTS:\n${tavily.text}\nOnly mark questions explicitly found above as "historical_reported" with their exact URL.`
              : 'Live web search is currently quota-limited. Mark EVERY question strictly as originType: "ai_practice", sourceName: "AI Practice", sourceUrl: "". Never invent candidate-reported links.'
          }`,
          system_instruction:
            'You are CareerScope AI Interview Intelligence Agent. Never invent historical source URLs. Return valid JSON only.',
          generation_config: { thinking_level: 'low' },
          response_format: { type: 'text', mime_type: 'application/json' },
          store: false,
        })
      );
    }

    const citations = extractCitations(interaction);
    const parsed = parseJsonFromOutput<{
      companyName?: string;
      role?: string;
      processOverview?: string;
      commonTopics?: string[];
      rounds?: Array<{
        roundName?: string;
        description?: string;
        questions?: Array<Record<string, unknown>>;
      }>;
      sources?: GroundedSource[];
    }>(interaction.output_text);

    const allowedUrls = new Set(fallbackSources.map((s) => s.url));
    const rounds = (parsed.rounds || []).slice(0, 8).map((r) => ({
      roundName: String(r.roundName || 'Technical Round').slice(0, 120),
      description: String(r.description || '').slice(0, 600),
      questions: (r.questions || []).slice(0, 12).map((q) => {
        const rawSafeUrl = sanitizeHttpUrl(q.sourceUrl);
        const safeUrl =
          usedFallbackWithoutSearch && !allowedUrls.has(rawSafeUrl) ? '' : rawSafeUrl;
        const isHistorical = q.originType === 'historical_reported' && Boolean(safeUrl);
        const rawDiff = String(q.difficulty || 'Medium');
        const difficulty =
          rawDiff === 'Easy' || rawDiff === 'Hard' ? rawDiff : 'Medium';
        return {
          question: String(q.question || '').slice(0, 1200),
          topic: String(q.topic || 'General').slice(0, 100),
          difficulty,
          reportedYear: String(q.reportedYear || (isHistorical ? 'Reported' : 'Practice')).slice(0, 30),
          originType: isHistorical ? 'historical_reported' : 'ai_practice',
          sourceName: isHistorical
            ? String(q.sourceName || hostnameLabel(safeUrl)).slice(0, 100)
            : 'AI Practice',
          sourceUrl: isHistorical ? safeUrl : '',
        };
      }),
    }));

    const processOverviewBase = String(parsed.processOverview || '');
    const processOverview =
      usedFallbackWithoutSearch && fallbackSources.length === 0
        ? `Note: Google Search grounding quota is reached on your current API key tier, so all questions below are clearly labeled as AI Practice material. ${processOverviewBase}`.slice(
            0,
            2900
          )
        : processOverviewBase.slice(0, 2900);

    res.json({
      companyName: String(parsed.companyName || companyName).slice(0, 160),
      role: String(parsed.role || role).slice(0, 160),
      processOverview,
      commonTopics: Array.isArray(parsed.commonTopics)
        ? parsed.commonTopics.map(String).slice(0, 25)
        : [],
      rounds,
      sources: usedFallbackWithoutSearch
        ? mergeSources(fallbackSources, citations)
        : mergeSources(parsed.sources || [], citations),
      researchDate: today,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 6. Generate Company-Specific Interview Preparation Kit & Roadmap
const prepSchema = z.object({
  companyName: z.string().min(2).max(160),
  role: z.string().min(2).max(160),
  resumeSkills: z.array(z.string()).max(40).optional(),
  focusAreas: z.array(z.string()).max(15).optional(),
  durationWeeks: z.number().min(1).max(16).optional(),
});

const PREP_SCHEMA = {
  type: 'object',
  properties: {
    practiceQuestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          round: { type: 'string' },
          question: { type: 'string' },
          topic: { type: 'string' },
          difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
          answerGuidance: { type: 'string' },
          followUps: { type: 'array', items: { type: 'string' } },
        },
        required: ['round', 'question', 'topic', 'difficulty', 'answerGuidance', 'followUps'],
      },
    },
    roadmap: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        durationWeeks: { type: 'number' },
        milestones: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              week: { type: 'string' },
              focus: { type: 'string' },
              actions: { type: 'array', items: { type: 'string' } },
            },
            required: ['week', 'focus', 'actions'],
          },
        },
      },
      required: ['summary', 'durationWeeks', 'milestones'],
    },
  },
  required: ['practiceQuestions', 'roadmap'],
};

app.post('/api/interview/prepare', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = prepSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Please provide company name and target role.' });
      return;
    }
    const { companyName, role, resumeSkills, focusAreas, durationWeeks = 4 } = body.data;
    const ai = getGeminiClient();

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: `Create a tailored interview preparation kit for "${role}" at "${companyName}".
Candidate Skills: ${(resumeSkills || []).join(', ') || 'General engineering'}
Focus Areas: ${(focusAreas || []).join(', ') || 'DSA, System Design, Core Fundamentals, Behavioral'}
Target Prep Duration: ${durationWeeks} weeks

Include:
- 8 high-impact AI practice questions spanning Coding/DSA, Technical/System Design, and Behavioral rounds.
- For each question, include crisp answerGuidance (key points/approach/complexity) and 2-3 likely follow-up questions.
- A practical week-by-week preparation roadmap covering ${durationWeeks} weeks with concrete action items.`,
      system_instruction:
        'You are a senior staff engineer and interview coach. All generated questions here are AI-created practice material. Return valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PREP_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = parseJsonFromOutput<{
      practiceQuestions: Array<{
        round: string;
        question: string;
        topic: string;
        difficulty: 'Easy' | 'Medium' | 'Hard';
        answerGuidance: string;
        followUps: string[];
      }>;
      roadmap: {
        summary: string;
        durationWeeks: number;
        milestones: Array<{ week: string; focus: string; actions: string[] }>;
      };
    }>(interaction.output_text);

    res.json({
      practiceQuestions: (parsed.practiceQuestions || []).map((q) => ({
        ...q,
        reportedYear: 'Practice',
        originType: 'ai_practice' as const,
        sourceName: 'AI Practice',
        sourceUrl: '',
      })),
      roadmap: {
        companyName,
        role,
        durationWeeks: parsed.roadmap?.durationWeeks || durationWeeks,
        summary: parsed.roadmap?.summary || '',
        milestones: (parsed.roadmap?.milestones || []).map((m) => ({ ...m, completed: false })),
      },
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// 7. Interactive Mock Interview Coach
const mockSchema = z.object({
  companyName: z.string().min(1).max(160),
  role: z.string().min(1).max(160),
  interviewType: z.string().min(1).max(80),
  resumeSummary: z.string().max(2000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(4000),
      })
    )
    .max(30),
});

const MOCK_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    feedback: {
      type: 'object',
      properties: {
        strengths: { type: 'array', items: { type: 'string' } },
        improvements: { type: 'array', items: { type: 'string' } },
        score: { type: 'number' },
      },
      required: ['strengths', 'improvements', 'score'],
    },
  },
  required: ['reply'],
};

app.post('/api/interview/mock', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = mockSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Invalid mock interview request.' });
      return;
    }
    const { companyName, role, interviewType, resumeSummary, messages } = body.data;
    const ai = getGeminiClient();

    const transcript =
      messages.length === 0
        ? 'No messages yet. Welcome the candidate warmly and ask the first realistic interview question.'
        : messages
            .map((m) => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.content}`)
            .join('\n\n');

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: `You are conducting a realistic ${interviewType} mock interview for the "${role}" role at "${companyName}".
${resumeSummary ? `Candidate Context: ${resumeSummary}` : ''}

Conversation so far:
${transcript}

Instructions:
- If the candidate just answered a question, evaluate their answer concisely in "feedback" (strengths, improvements, score 1-10), then respond naturally in "reply" with brief feedback and the next question or a probing follow-up.
- If no messages exist yet, omit "feedback" or give neutral initial strengths/improvements with score 0, and ask ONE crisp opening question.`,
      system_instruction:
        'You are a sharp, supportive senior interviewer at the target company. Keep replies focused, realistic, and concise (under 180 words). Return valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MOCK_RESPONSE_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = parseJsonFromOutput<{
      reply: string;
      feedback?: { strengths: string[]; improvements: string[]; score: number };
    }>(interaction.output_text);

    res.json({
      reply: parsed.reply,
      feedback:
        parsed.feedback && parsed.feedback.score > 0 ? parsed.feedback : undefined,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Mount Vite in dev, serve dist in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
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
    console.log(`CareerScope AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareerScope AI server:', err);
  process.exit(1);
});
