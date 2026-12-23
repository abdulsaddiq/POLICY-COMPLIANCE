import type { PolicyDocument } from '../types';

export type PolicyDomain = 'all' | 'corporate' | 'jobs' | 'colleges';

export interface DomainMeta {
  id: Exclude<PolicyDomain, 'all'>;
  label: string;
  shortLabel: string;
  fg: string;
  bg: string;
}

export const DOMAIN_META: Record<Exclude<PolicyDomain, 'all'>, DomainMeta> = {
  corporate: {
    id: 'corporate',
    label: 'Corporate',
    shortLabel: 'Corporate',
    fg: 'var(--pg-domain-corp)',
    bg: 'var(--pg-domain-corp-bg)',
  },
  jobs: {
    id: 'jobs',
    label: 'Jobs & HR',
    shortLabel: 'Jobs & HR',
    fg: 'var(--pg-domain-jobs)',
    bg: 'var(--pg-domain-jobs-bg)',
  },
  colleges: {
    id: 'colleges',
    label: 'Colleges',
    shortLabel: 'Colleges',
    fg: 'var(--pg-domain-college)',
    bg: 'var(--pg-domain-college-bg)',
  },
};

export const DOMAIN_TABS: Array<{ id: PolicyDomain; label: string }> = [
  { id: 'all', label: 'All policies' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'jobs', label: 'Jobs & HR' },
  { id: 'colleges', label: 'Colleges' },
];

export function classifyPolicyDomain(doc: Pick<PolicyDocument, 'category' | 'filename' | 'title'>): Exclude<PolicyDomain, 'all'> {
  const hay = `${doc.category} ${doc.filename} ${doc.title}`.toLowerCase();
  // Match college policies cleanly without accidentally grabbing Corporate "leave_attendance"
  if (/college|university|campus|hostel|exam|plagiarism|scholarship|condonation|student|academic/.test(hay)) {
    return 'colleges';
  }
  if (/job|hiring|recruit|referral|intern|apprentice|moonlight|freelanc|outside work|conduct|harassment|career|upskill|learning|tuition/.test(hay)) {
    return 'jobs';
  }
  return 'corporate';
}
