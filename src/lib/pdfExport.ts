import { jsPDF } from 'jspdf';
import type { CompanyReport, InterviewReport, SkillGapAnalysis } from '../types/career';

function writeWrapped(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight = 5.5
): number {
  const lines = doc.splitTextToSize(text || '', maxWidth);
  for (const line of lines) {
    if (y > 276) {
      doc.addPage();
      y = 18;
    }
    doc.text(String(line), x, y);
    y += lineHeight;
  }
  return y;
}

function addHeading(doc: jsPDF, title: string, y: number): number {
  if (y > 265) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 58, 138);
  doc.text(title, 16, y);
  y += 2;
  doc.setDrawColor(203, 213, 225);
  doc.line(16, y, 194, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  return y;
}

export function exportCompanyReportPdf(report: CompanyReport): void {
  const doc = new jsPDF();
  let y = 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text(`${report.companyName} — Research Report`, 16, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Industry: ${report.industry || 'N/A'}  |  HQ: ${report.headquarters || 'N/A'}  |  Researched: ${report.researchDate}`,
    16,
    y
  );
  y += 10;

  y = addHeading(doc, 'Company Overview', y);
  y = writeWrapped(doc, report.overview, 16, y, 178) + 4;

  y = addHeading(doc, 'Business Model & How It Makes Money', y);
  y = writeWrapped(doc, report.businessModel, 16, y, 178) + 2;
  y = writeWrapped(doc, report.howItMakesMoney, 16, y, 178) + 4;

  if (report.revenueSources.length > 0) {
    y = addHeading(doc, 'Revenue Sources', y);
    for (const r of report.revenueSources) {
      y = writeWrapped(doc, `• ${r}`, 18, y, 174);
    }
    y += 4;
  }

  y = addHeading(doc, 'Financial Performance (Facts vs Estimates)', y);
  y = writeWrapped(doc, report.financialPerformance, 16, y, 178) + 2;
  if (report.factVsEstimateNote) {
    doc.setFont('helvetica', 'italic');
    y = writeWrapped(doc, `Note: ${report.factVsEstimateNote}`, 16, y, 178);
    doc.setFont('helvetica', 'normal');
  }
  y += 4;

  if (report.leadership.length > 0) {
    y = addHeading(doc, 'Founders & Leadership', y);
    for (const l of report.leadership) {
      y = writeWrapped(doc, `• ${l.name} — ${l.role}${l.note ? ` (${l.note})` : ''}`, 18, y, 174);
    }
    y += 4;
  }

  if (report.techAndAiInitiatives.length > 0) {
    y = addHeading(doc, 'Technology & AI Initiatives', y);
    for (const t of report.techAndAiInitiatives) {
      y = writeWrapped(doc, `• ${t}`, 18, y, 174);
    }
    y += 4;
  }

  y = addHeading(doc, 'SWOT Analysis', y);
  const swotEntries: Array<[string, string[]]> = [
    ['Strengths', report.swot?.strengths || []],
    ['Weaknesses', report.swot?.weaknesses || []],
    ['Opportunities', report.swot?.opportunities || []],
    ['Threats', report.swot?.threats || []],
  ];
  for (const [label, items] of swotEntries) {
    doc.setFont('helvetica', 'bold');
    y = writeWrapped(doc, label, 16, y, 178);
    doc.setFont('helvetica', 'normal');
    for (const item of items) {
      y = writeWrapped(doc, `• ${item}`, 20, y, 172);
    }
    y += 2;
  }

  if (report.sources.length > 0) {
    y = addHeading(doc, 'Sources', y);
    for (const s of report.sources) {
      y = writeWrapped(doc, `• ${s.title || s.sourceName || 'Source'}: ${s.url}`, 18, y, 174);
    }
  }

  const slug = report.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`careerscope-${slug}-report.pdf`);
}

export function exportSkillGapPdf(analysis: SkillGapAnalysis): void {
  const doc = new jsPDF();
  let y = 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`Skill Gap Analysis — ${analysis.jobTitle}`, 16, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${analysis.company ? `${analysis.company}  |  ` : ''}Compatibility Score: ${analysis.compatibilityScore}%`,
    16,
    y
  );
  y += 10;

  y = addHeading(doc, 'Executive Summary', y);
  y = writeWrapped(doc, analysis.summary, 16, y, 178) + 4;

  y = addHeading(doc, 'Education & Experience Fit', y);
  y = writeWrapped(doc, `Education: ${analysis.educationFit}`, 16, y, 178) + 2;
  y = writeWrapped(doc, `Experience: ${analysis.experienceFit}`, 16, y, 178) + 4;

  y = addHeading(doc, 'Matching Skills', y);
  y = writeWrapped(doc, analysis.matchingSkills.join(', ') || 'None identified', 16, y, 178) + 4;

  y = addHeading(doc, 'Missing Skills', y);
  y = writeWrapped(doc, analysis.missingSkills.join(', ') || 'None identified', 16, y, 178) + 4;

  if (analysis.roadmap.length > 0) {
    y = addHeading(doc, 'Preparation Roadmap', y);
    for (const step of analysis.roadmap) {
      doc.setFont('helvetica', 'bold');
      y = writeWrapped(doc, `${step.week}: ${step.focus}`, 16, y, 178);
      doc.setFont('helvetica', 'normal');
      for (const act of step.actions) {
        y = writeWrapped(doc, `• ${act}`, 20, y, 172);
      }
      y += 2;
    }
  }

  doc.save(`careerscope-skill-gap-${Date.now()}.pdf`);
}

export function exportInterviewReportPdf(report: InterviewReport): void {
  const doc = new jsPDF();
  let y = 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`${report.companyName} — ${report.role}`, 16, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Interview Intelligence Report  |  Researched: ${report.researchDate}`, 16, y);
  y += 10;

  y = addHeading(doc, 'Process Overview', y);
  y = writeWrapped(doc, report.processOverview, 16, y, 178) + 4;

  for (const round of report.rounds) {
    y = addHeading(doc, round.roundName, y);
    if (round.description) {
      y = writeWrapped(doc, round.description, 16, y, 178) + 2;
    }
    for (const q of round.questions) {
      const originLabel = q.originType === 'historical_reported' ? 'Reported' : 'Practice';
      doc.setFont('helvetica', 'bold');
      y = writeWrapped(doc, `[${originLabel} · ${q.difficulty}] ${q.question}`, 16, y, 178);
      doc.setFont('helvetica', 'normal');
      y = writeWrapped(
        doc,
        `Topic: ${q.topic} · Year: ${q.reportedYear || 'N/A'} · Source: ${q.sourceName} ${q.sourceUrl ? `(${q.sourceUrl})` : ''}`,
        20,
        y,
        172
      );
      y += 2;
    }
    y += 3;
  }

  const slug = report.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`careerscope-${slug}-interviews.pdf`);
}
