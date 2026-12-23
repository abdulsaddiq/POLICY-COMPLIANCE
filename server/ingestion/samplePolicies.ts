import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

interface SamplePolicySpec {
  filename: string;
  title: string;
  category: string;
  effectiveDate: string;
  pages: Array<{
    heading: string;
    paragraphs: string[];
  }>;
}

/**
 * Exactly 10 curated sample policies automatically provisioned into every
 * user's independent workspace (balanced across Corporate, Jobs & HR, and Colleges).
 */
export const DEFAULT_USER_SAMPLE_FILENAMES: string[] = [
  'sample_travel_policy.pdf',
  'sample_expense_policy.pdf',
  'sample_procurement_policy.pdf',
  'sample_data_security_policy.pdf',
  'sample_remote_work_policy.pdf',
  'sample_leave_attendance_policy.pdf',
  'sample_job_recruitment_policy.pdf',
  'sample_freelance_moonlighting_policy.pdf',
  'sample_college_attendance_policy.pdf',
  'sample_college_exam_integrity_policy.pdf',
];

export const SAMPLE_POLICY_SPECS: SamplePolicySpec[] = [
  {
    filename: 'sample_travel_policy.pdf',
    title: 'SAMPLE Corporate Travel Policy v3.1',
    category: 'Travel',
    effectiveDate: '2026-01-01',
    pages: [
      {
        heading: '1. Scope, Purpose & Definitions',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-01. Policy Owner: VP of Finance & Operations. Applies to all full-time, part-time, and contracted employees traveling on company business.',
          'Section 1.1 Definitions. "Domestic travel" means trips entirely within the employee\'s country of employment. "International travel" means trips crossing an international border. "Standard class" refers to Economy class on flights and Second/Standard class on rail. "Business Day" means Monday through Friday excluding statutory holidays.',
          'Section 1.2 Booking Channel. All flights, hotels, and rental cars must be booked through the corporate travel portal unless the portal is unavailable or shows a fare higher than a publicly verifiable direct fare by at least 15%. Screenshots must accompany any direct booking.',
          'Section 1.3 Prior Authorization Window. Domestic trips with estimated total cost at or below $1,500 USD do not require pre-trip approval if the employee\'s budget center has funds available. All international trips require written approval from the Department Head at least 10 business days prior to departure.',
        ],
      },
      {
        heading: '2. Air Travel & Lodging Limits',
        paragraphs: [
          'Section 2.1 Airfare Cabin Class. All flights under 6 hours scheduled flight time must be booked in Economy class. For single-leg flights of 6 hours or longer, Premium Economy is permitted automatically. Business class requires written pre-approval from the VP of Finance at least 5 business days before ticketing.',
          'Section 2.2 First Class Prohibition. First-class commercial airfare is strictly prohibited on all company-funded travel regardless of flight duration, seniority, or budget availability. No waiver or exception is permitted for First Class tickets.',
          'Section 2.3 Lodging Caps (Per Night, Pre-Tax). Standard Tier cities have a lodging cap of $220 USD per night. High-Cost Tier cities (New York, San Francisco, London, Tokyo, Zurich, Singapore) have a lodging cap of $350 USD per night. Rates up to 20% above the applicable city cap require written pre-approval from the employee\'s Director. Rates exceeding 20% above the cap require VP of Finance approval.',
          'Section 2.4 Rail Exception. High-speed rail in First/Business cabin is permitted for intercity journeys under 4 hours when the total rail fare is less than or equal to the lowest available refundable Economy airfare for the same route.',
          'Section 2.5 Loyalty & Personal Extensions. Employees may extend business trips for personal days at their own expense. Lodging, meals, and incremental fare costs for personal days are strictly non-reimbursable.',
        ],
      },
    ],
  },
  {
    filename: 'sample_expense_policy.pdf',
    title: 'SAMPLE Expense & Reimbursement Policy v2.4',
    category: 'Expenses',
    effectiveDate: '2026-02-01',
    pages: [
      {
        heading: '1. Meal Allowances & Receipts',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-02-01. Policy Owner: Corporate Controller. Applies to all reimbursable out-of-pocket expenses submitted through the expense portal.',
          'Section 1.1 Individual Daily Meal Cap. Employees on approved business travel may claim up to $75 USD per day (or equivalent EUR/GBP at the transaction-date corporate FX rate) for personal meals, including tax and tip up to 20%. Exceeding $75 USD per day requires written justification and Manager approval before reimbursement.',
          'Section 1.2 Client Entertainment Meals. Meals hosting external clients or prospects are capped at $120 USD per attendee (inclusive of tax and tip). Client meals above $120 USD per attendee require Director pre-approval and must list attendee names, company, and business purpose.',
          'Section 1.3 Receipt Requirements. Itemized receipts are mandatory for every single expense exceeding $25 USD. Expenses at or below $25 USD may be reimbursed without a receipt only when a clear date, vendor, and business purpose are provided (maximum 3 receipt-less claims per month).',
        ],
      },
      {
        heading: '2. Prohibitions, Deadlines & Conflicts',
        paragraphs: [
          'Section 2.1 Strictly Prohibited Expenses. Company funds may never be used for gambling, casino chips, lottery tickets, adult entertainment, illegal substances, political contributions, personal fines or parking tickets, or cryptocurrency purchases. These expenses are strictly prohibited with no exception or approval pathway.',
          'Section 2.2 Alcohol Limits. Hard liquor and spirits are not reimbursable for solo employee meals. For client entertainment meals, up to 2 alcoholic beverages per attendee are permitted provided local law allows it and the meal remains within the $120 USD per-attendee cap.',
          'Section 2.3 Submission Deadline. All expense reports must be submitted within 30 calendar days of the transaction date. Reports submitted between 31 and 60 days require Corporate Controller approval. Reports submitted more than 60 calendar days after the transaction date are non-reimbursable unless tied to delayed third-party billing.',
          'Section 2.4 Legacy Note on Cash Advances. A 2023 internal memo permitted cash advances up to $500 USD for domestic conferences; however, this policy v2.4 restricts routine cash advances without specifying whether the 2023 memo remains in force for regional field offices. Field staff requesting cash advances must consult the Corporate Controller for clarification.',
        ],
      },
    ],
  },
  {
    filename: 'sample_procurement_policy.pdf',
    title: 'SAMPLE Procurement & Vendor Policy v4.0',
    category: 'Procurement',
    effectiveDate: '2026-01-15',
    pages: [
      {
        heading: '1. Purchase Approval Tiers',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-15. Policy Owner: Head of Procurement. Governs all purchases of goods, software (SaaS), hardware, and external consulting services.',
          'Section 1.1 Tier 1 — Small Purchases (Up to $2,500 USD). Purchases totaling $2,500 USD or less from an existing approved vendor may be approved by the employee\'s direct Manager. One written quote or published price sheet is sufficient.',
          'Section 1.2 Tier 2 — Standard Purchases ($2,500.01 to $25,000 USD). Purchases between $2,500.01 USD and $25,000 USD require at least two written competitive quotes and written approval from both the Department Director and Procurement Manager.',
          'Section 1.3 Tier 3 — Major Purchases (Above $25,000 USD). Purchases exceeding $25,000 USD require a formal RFP with at least three competitive quotes, Legal contract review, and written approval from the CFO.',
        ],
      },
      {
        heading: '2. SaaS Onboarding, Conflicts & Prohibitions',
        paragraphs: [
          'Section 2.1 Software & SaaS Security Gate. Regardless of dollar amount (even free trials handling company data), any new cloud/SaaS vendor must pass an InfoSec Security & Privacy Review before employee signup or data upload.',
          'Section 2.2 Split-Invoice Prohibition. Splitting a single purchase or contract into multiple smaller orders or invoices to stay below an approval tier threshold (e.g., splitting a $4,000 purchase into two $2,000 invoices) is strictly prohibited and cannot be waived by any manager or director.',
          'Section 2.3 Related-Party & Conflict of Interest. Employees must not award contracts to vendors owned or controlled by a family member or personal household without prior written disclosure and approval from the Compliance Committee. Secretly awarding contracts to an undisclosed related party is strictly prohibited.',
          'Section 2.4 Bribery & Kickbacks. Offering, giving, requesting, or accepting bribes, kickbacks, or cash gifts of any value to or from vendors or public officials is strictly prohibited under zero-tolerance rules. No waiver exists.',
          'Section 2.5 Emergency Waiver. In the event of an active production outage threatening customer availability, the CTO and Head of Procurement may jointly authorize an emergency purchase up to $50,000 USD with competitive quotes submitted retroactively within 5 business days.',
        ],
      },
    ],
  },
  {
    filename: 'sample_data_security_policy.pdf',
    title: 'SAMPLE Data Security & AI Use Policy v5.2',
    category: 'Data Security',
    effectiveDate: '2026-03-01',
    pages: [
      {
        heading: '1. Data Classification & Storage',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-03-01. Policy Owner: Chief Information Security Officer (CISO). Applies to all employees, contractors, and automated systems accessing company information.',
          'Section 1.1 Classification Tiers. "Public" data is approved for public release. "Internal" data includes non-sensitive memos and templates. "Confidential" data includes source code, financial forecasts, pricing, and unreleased roadmaps. "Restricted" data includes customer PII, Social Security Numbers, payment card data, health records, and production credentials.',
          'Section 1.2 Approved Cloud Storage. Confidential and Restricted data may only be stored in company-managed encrypted cloud drives and production databases. Uploading Confidential or Restricted data to personal cloud drives (such as personal Dropbox, Google Drive, or iCloud) is strictly prohibited with no exception.',
          'Section 1.3 Removable Media Prohibition. Connecting personal or unencrypted USB flash drives, external hard drives, or SD cards to corporate laptops or production servers is strictly prohibited. No manager approval can waive unencrypted removable media.',
        ],
      },
      {
        heading: '2. Generative AI, Credentials & Exceptions',
        paragraphs: [
          'Section 2.1 Approved AI Tools. Employees may use approved enterprise AI workspaces that hold a signed Zero-Data-Retention DPA with the company for summarizing Public or Internal materials. Entering Confidential or Restricted data, customer PII, or proprietary source code into unapproved free/public consumer AI chatbots is strictly prohibited and cannot be waived.',
          'Section 2.2 Public Data Exception. Using a non-enterprise AI tool strictly for public, non-identifying research (e.g., summarizing published legislation or debugging generic textbook algorithms with zero company data) is permitted.',
          'Section 2.3 Authentication & MFA. Sharing account passwords, API keys, or disabling Multi-Factor Authentication (MFA) on corporate systems is strictly prohibited under all circumstances. No operational convenience exception is allowed.',
          'Section 2.4 Incident Reporting. Suspected phishing clicks, lost devices, or accidental data exposure must be reported to security@company-sample.example within 2 hours of discovery. Delayed reporting beyond 24 hours without justified cause triggers formal review.',
        ],
      },
    ],
  },
  {
    filename: 'sample_remote_work_policy.pdf',
    title: 'SAMPLE Remote & Hybrid Work Policy v2.8',
    category: 'Remote Work',
    effectiveDate: '2026-01-01',
    pages: [
      {
        heading: '1. Hybrid Schedule & Stipends',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-01. Policy Owner: VP of People Operations. Applies to all hybrid and remote-designated employees.',
          'Section 1.1 Hybrid Attendance. Hybrid employees living within 50 km of a hub office are expected to work onsite 3 days per week (Tuesday, Wednesday, and Thursday) unless granted a temporary remote adjustment by their Manager.',
          'Section 1.2 Home Office Equipment Stipend. New full-time hybrid and remote employees are eligible for a one-time $800 USD ergonomic home office stipend (desk, chair, monitor, lighting) purchased within 90 calendar days of start date. Itemized receipts are required. Any request exceeding $800 USD requires VP of People Operations approval.',
          'Section 1.3 Monthly Internet Stipend. Fully remote employees may expense up to $60 USD per month for home broadband internet service. Hybrid employees are eligible for up to $40 USD per month.',
        ],
      },
      {
        heading: '2. International Remote Work & Security',
        paragraphs: [
          'Section 2.1 Temporary Work From Abroad. Employees may request to work remotely from another country for up to 15 business days per calendar year provided the destination is not on the restricted export-control list. Any international remote work exceeding 15 business days per calendar year requires joint approval from People Operations, Tax, and Legal.',
          'Section 2.2 Public Wi-Fi & VPN Requirement. Employees working remotely on public Wi-Fi (cafes, airports, hotels) must keep the corporate VPN enabled continuously for all company systems. Accessing production admin panels over unencrypted public Wi-Fi without VPN is strictly prohibited.',
          'Section 2.3 Restricted Jurisdiction Notice. Working from sanctioned jurisdictions (embargoed countries) is strictly prohibited under export control and legal obligations. No manager or executive can approve work from embargoed countries.',
          'Section 2.4 Policy Alignment Note (Unresolved Addendum). Addendum 2025-B allows up to 20 business days of international remote work for senior engineers, whereas Section 2.1 of this 2026 policy states a 15-business-day annual cap for all employees without explicitly repealing Addendum 2025-B. Requests between 16 and 20 days by senior engineers must be escalated to VP of People Operations.',
        ],
      },
    ],
  },
  {
    filename: 'sample_leave_attendance_policy.pdf',
    title: 'SAMPLE Employee Leave, PTO & Parental Policy v3.0',
    category: 'Leave & PTO',
    effectiveDate: '2026-01-01',
    pages: [
      {
        heading: '1. Annual PTO, Sick Leave & Carryover',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-01. Policy Owner: Head of People Operations. Applies to all regular full-time employees.',
          'Section 1.1 Annual Paid Time Off. Full-time employees accrue 22 days of paid time off (PTO) per calendar year (1.83 days per month). Requests of 5 consecutive business days or fewer require direct Manager approval at least 5 business days in advance.',
          'Section 1.2 Extended Leave Requests. Single PTO requests exceeding 10 consecutive business days require written approval from both the direct Manager and Department Director at least 20 business days before departure.',
          'Section 1.3 Year-End Carryover Cap. Employees may carry over up to 5 unused PTO days into the next calendar year. Unused days above 5 expire on December 31 unless a written deferral exception is approved by People Operations for documented business emergencies.',
        ],
      },
      {
        heading: '2. Sick Leave, Parental & Unpaid Sabbaticals',
        paragraphs: [
          'Section 2.1 Paid Sick & Mental Health Leave. Employees receive 12 paid sick and mental health days per year. Absences of 3 or more consecutive business days require a licensed medical practitioner note submitted to HR upon return.',
          'Section 2.2 Paid Parental Leave. Primary caregivers are eligible for 16 weeks of 100% paid parental leave following birth, adoption, or foster placement; secondary caregivers receive 8 weeks paid. Leave must be taken within 12 months of the qualifying event.',
          'Section 2.3 Bereavement & Emergency Leave. Up to 5 paid days are provided for immediate family bereavement and 2 paid days for extended family. Unpaid sabbaticals longer than 30 calendar days require VP approval and a formal handoff plan.',
          'Section 2.4 Negative Leave Balance Prohibition. Advancing more than 3 PTO days into a negative balance is prohibited without written People Operations sign-off. No employee may waive statutory holiday rest rights under local labor law.',
        ],
      },
    ],
  },
  {
    filename: 'sample_job_recruitment_policy.pdf',
    title: 'SAMPLE Hiring, Recruitment & Referral Policy v2.1',
    category: 'Jobs & Hiring',
    effectiveDate: '2026-02-15',
    pages: [
      {
        heading: '1. Job Postings, Interviews & Candidate Fairness',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-02-15. Policy Owner: Director of Talent Acquisition. Applies to all hiring managers, interviewers, and employees submitting referrals.',
          'Section 1.1 Internal Posting Window. All new full-time roles must be posted internally for at least 5 business days before extending an external offer, unless the VP of People approves a confidential backfill waiver.',
          'Section 1.2 Structured Interviews & Panels. Every finalist must complete a structured rubric-based interview panel with at least 2 trained interviewers. Asking candidates about salary history, marital status, religion, pregnancy, or political affiliation is strictly prohibited.',
          'Section 1.3 Background & Offer Approvals. Written offers may only be issued after HR Compensation signs off on salary band alignment. Offers exceeding the published band midpoint by more than 10% require VP of Finance and VP of People approval.',
        ],
      },
      {
        heading: '2. Employee Referrals & Conflicts of Interest',
        paragraphs: [
          'Section 2.1 Referral Bonus Eligibility. Full-time employees who refer a hired candidate through the official ATS portal prior to the candidate\'s first interview receive a $1,500 USD bonus ($3,000 USD for designated hard-to-fill engineering roles) paid after the new hire completes 90 calendar days of employment.',
          'Section 2.2 Direct Reporting Conflict. Employees may not refer, interview, or supervise an immediate family member, spouse, or household partner for a role within their own reporting chain. Any indirect family referral must be disclosed in writing to HR before screening begins.',
          'Section 2.3 External Recruiter Fees. Hiring managers may not independently sign agency or headhunter agreements. Recruiting agencies must be approved by Procurement and Talent Acquisition before sending candidate resumes.',
        ],
      },
    ],
  },
  {
    filename: 'sample_internship_stipend_policy.pdf',
    title: 'SAMPLE Paid Internship & Apprenticeship Policy v1.8',
    category: 'Internships',
    effectiveDate: '2026-01-20',
    pages: [
      {
        heading: '1. Eligibility, Duration & Monthly Stipend',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-20. Policy Owner: University Programs & Early Careers. Applies to all student interns, co-op fellows, and apprentices.',
          'Section 1.1 Paid Internship Standard. Unpaid internships are strictly prohibited for all operational, engineering, design, or marketing work. All undergraduate interns receive a minimum monthly stipend of $1,800 USD; graduate interns receive $2,400 USD per month.',
          'Section 1.2 Standard Term & Hours. Internships run between 8 and 16 weeks for up to 40 hours per week during academic breaks, or up to 20 hours per week during active university semesters. Extending an internship beyond 16 weeks requires HR and Department Head approval.',
          'Section 1.3 Equipment & Mentor Assignment. Every intern must be assigned a dedicated full-time mentor and issued a company-managed laptop. Interns may not use personal unencrypted devices to store company source code or customer data.',
        ],
      },
      {
        heading: '2. Academic Credit, Leave & Conversion',
        paragraphs: [
          'Section 2.1 Exam & Academic Leave. Interns enrolled in active university courses are entitled to up to 3 paid academic exam days per 12-week term upon providing an official university exam schedule at least 7 calendar days prior.',
          'Section 2.2 Conversion to Full-Time. Return offers for full-time roles require a written midpoint review, a final capstone rubric score of "Meets Expectations" or higher, and Department Director approval.',
          'Section 2.3 Completion Certificate. Certificates of completion and experience letters are issued only after the intern completes at least 90% of scheduled weeks and returns all company hardware, badges, and credentials.',
        ],
      },
    ],
  },
  {
    filename: 'sample_freelance_moonlighting_policy.pdf',
    title: 'SAMPLE Side Projects, Consulting & Moonlighting Policy v2.0',
    category: 'Outside Work',
    effectiveDate: '2026-02-01',
    pages: [
      {
        heading: '1. Permitted Side Projects & Disclosure',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-02-01. Policy Owner: Legal & Ethics Compliance Office. Applies to all full-time employees and salaried staff.',
          'Section 1.1 Non-Competing Creative & Personal Projects. Employees may engage in personal hobbies, blogging, teaching, or non-competing open-source contributions outside working hours without pre-approval, provided zero company time, devices, credentials, or confidential data are used.',
          'Section 1.2 Paid Freelancing & Consulting. Taking on paid freelance work, board advisory seats, or external consulting contracts requires prior written disclosure and approval from both the direct Manager and Legal Compliance before work begins.',
          'Section 1.3 Direct Competitor Prohibition. Working for, advising, or holding an operational role with a direct competitor, active vendor, or customer negotiating an open contract is strictly prohibited with no manager waiver permitted.',
        ],
      },
      {
        heading: '2. Intellectual Property & Equipment Boundaries',
        paragraphs: [
          'Section 2.1 Company Equipment & Software Licenses. Using company-issued laptops, cloud accounts, paid SaaS seats, or corporate AI workspaces to execute personal freelance client work is strictly prohibited.',
          'Section 2.2 Time Commitments. Approved outside consulting may not exceed 10 hours per week or interfere with core job performance, on-call rotations, or scheduled team meetings.',
          'Section 2.3 Intellectual Property Protection. Any code, design, or invention developed using company resources or relating directly to the company\'s confidential product roadmap remains company intellectual property. Employees unsure about overlap must request an IP clearance review from Legal.',
        ],
      },
    ],
  },
  {
    filename: 'sample_code_of_conduct_policy.pdf',
    title: 'SAMPLE Workplace Code of Conduct & Anti-Harassment Policy v4.1',
    category: 'Code of Conduct',
    effectiveDate: '2026-01-10',
    pages: [
      {
        heading: '1. Respectful Workplace & Zero Tolerance Rules',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-01-10. Policy Owner: Chief People Officer & Ethics Committee. Applies to all staff, contractors, interns, and visitors across offices and remote channels.',
          'Section 1.1 Equal Treatment & Respect. Every individual must be treated with dignity regardless of gender, race, age, disability, nationality, religion, or sexual orientation. Harassment, bullying, intimidation, or discriminatory remarks in meetings, chat, or email are strictly prohibited.',
          'Section 1.2 Retaliation Prohibition. Retaliating against any employee, intern, or contractor who reports suspected misconduct in good faith is strictly prohibited and carries disciplinary action up to immediate termination.',
          'Section 1.3 Gifts & Hospitality Limit. Accepting personal gifts, gift cards, or event tickets from vendors or candidates valued over $50 USD per year requires written disclosure to Compliance. Cash gifts of any value are strictly prohibited.',
        ],
      },
      {
        heading: '2. Reporting Channels & Workplace Safety',
        paragraphs: [
          'Section 2.1 Confidential Reporting. Concerns may be reported to HR, the anonymous Ethics Hotline, or ethics@company-sample.example. All credible complaints are acknowledged within 2 business days and investigated confidentially.',
          'Section 2.2 Romantic Relationships at Work. Consensual relationships between a manager and a direct or indirect report create a conflict of interest and must be disclosed immediately to HR so reporting lines can be adjusted.',
          'Section 2.3 Recording Meetings. Audio or video recording of private 1-on-1 conversations, HR meetings, or client calls without the explicit consent of all participants is strictly prohibited unless mandated by law.',
        ],
      },
    ],
  },
  {
    filename: 'sample_learning_career_policy.pdf',
    title: 'SAMPLE Career Growth, Certifications & Upskilling Stipend v1.9',
    category: 'Career & Learning',
    effectiveDate: '2026-02-10',
    pages: [
      {
        heading: '1. Annual Learning Budget & Approvals',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not legal or official corporate policy.',
          'Effective Date: 2026-02-10. Policy Owner: Learning & Development Team. Applies to regular full-time employees after completing 90 days of service.',
          'Section 1.1 Annual Upskilling Allowance. Eligible employees receive $1,500 USD per calendar year for job-related books, online courses, technical certifications, and professional workshops. Individual purchases up to $300 USD may be expensed directly with Manager notice.',
          'Section 1.2 Conferences & Workshops Over $300 USD. Courses, bootcamps, or conferences costing between $300.01 and $1,500 USD require written Manager pre-approval before registration. Total annual spending above $1,500 USD requires Department Director approval.',
          'Section 1.3 Paid Study Days. Employees preparing for an approved role-relevant certification exam may take up to 2 paid study days per calendar year plus the exam day itself.',
        ],
      },
      {
        heading: '2. Tuition Reimbursement & Exclusions',
        paragraphs: [
          'Section 2.1 Degree Tuition Assistance. Accredited university degree programs directly aligned with company needs qualify for up to $5,000 USD per year in tuition reimbursement, subject to VP approval and a 12-month retention agreement after reimbursement.',
          'Section 2.2 Passing Grade Requirement. Certification exam retakes after a first failed attempt are not reimbursable unless pre-approved by the Department Director. Degree courses require a grade of B (or 3.0 GPA / Pass) for reimbursement.',
          'Section 2.3 Non-Eligible Purchases. Personal hobby classes unrelated to career growth, general gym memberships, entertainment subscriptions, and consumer electronics (laptops, tablets, headphones) are excluded from the learning stipend.',
        ],
      },
    ],
  },
  {
    filename: 'sample_college_attendance_policy.pdf',
    title: 'SAMPLE College Attendance & Medical Condonation Policy v3.2',
    category: 'College Attendance',
    effectiveDate: '2026-01-05',
    pages: [
      {
        heading: '1. Minimum Attendance Requirements',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not official university regulations.',
          'Effective Date: 2026-01-05. Policy Owner: Office of the Dean of Academics. Applies to all undergraduate and postgraduate students across all departments.',
          'Section 1.1 Standard 75% Attendance Rule. Every student must maintain at least 75% attendance in each registered lecture, lab, and seminar course to be eligible to sit for semester-end examinations.',
          'Section 1.2 Medical Condonation Band (65% to 74%). Students whose attendance falls between 65% and 74.9% strictly due to documented hospitalization, serious illness, or immediate family bereavement may apply for medical condonation. Approval requires submission of a registered physician certificate within 5 working days of return and sign-off from the Head of Department and Dean.',
          'Section 1.3 Hard Eligibility Floor (Below 65%). Attendance strictly below 65% in any course cannot be condoned for routine illness, travel, or club activities. Such students are automatically detained and must repeat the course in a subsequent semester.',
        ],
      },
      {
        heading: '2. Official Duty Leave & Grace Procedures',
        paragraphs: [
          'Section 2.1 University-Represented On-Duty (OD) Leave. Students representing the college in inter-university sports, accredited hackathons, debates, or academic conferences may claim up to 10 working days of On-Duty attendance credit per semester with prior faculty advisor approval.',
          'Section 2.2 Attendance Forgery Prohibition. Signing attendance sheets for absent classmates or submitting altered medical certificates is strictly prohibited and triggers immediate referral to the Disciplinary Committee with zero waiver option.',
          'Section 2.3 Warning Notices. Course coordinators publish cumulative attendance percentages at Week 6 and Week 10. Students below 80% receive an automated advisory notice to plan make-up tutorials with faculty.',
        ],
      },
    ],
  },
  {
    filename: 'sample_college_exam_integrity_policy.pdf',
    title: 'SAMPLE Examination Rules, Academic Integrity & Plagiarism Policy v2.5',
    category: 'Exams & Integrity',
    effectiveDate: '2026-01-12',
    pages: [
      {
        heading: '1. Examination Hall Conduct & Aids',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not official university regulations.',
          'Effective Date: 2026-01-12. Policy Owner: Controller of Examinations. Applies to all quizzes, midterms, laboratory practicals, and final university exams.',
          'Section 1.1 Entry & Late Arrival Window. Students must carry their valid student ID card and hall ticket. Students arriving up to 20 minutes late may enter without extra time. Entry after 20 minutes from exam start is not permitted without Controller of Examinations emergency approval.',
          'Section 1.2 Permitted vs. Prohibited Items. Only transparent pens, pencils, geometry kits, and non-programmable scientific calculators are allowed on exam desks unless explicitly marked open-book. Smartwatches, mobile phones, earbuds, programmable calculators, and unauthorized notes are strictly prohibited inside the exam hall.',
          'Section 1.3 Accessibility Accommodations. Students registered with the Disability Support Office receive approved accommodations (extra time, quiet room, scribe, or assistive software) upon presenting their term accommodation letter 7 days prior to exams.',
        ],
      },
      {
        heading: '2. Plagiarism, AI Use & Re-evaluation',
        paragraphs: [
          'Section 2.1 Similarity & Citation Threshold. Written assignments and theses must keep unattributed similarity below 15% excluding bibliography and properly quoted sources. Copying peer code, purchasing ghostwritten essays, or fabricating lab data is strictly prohibited.',
          'Section 2.2 Generative AI in Coursework. Using generative AI tools for brainstorming or grammar checking is allowed only when explicitly permitted by the instructor syllabus and disclosed in an acknowledgment note. Submitting unacknowledged AI-generated text or exam answers as original work is an academic integrity violation.',
          'Section 2.3 Grade Re-evaluation Window. Students may request script re-totalling or re-evaluation within 10 calendar days of published results by paying the $15 USD administrative fee (refunded if the grade changes upward).',
        ],
      },
    ],
  },
  {
    filename: 'sample_college_hostel_policy.pdf',
    title: 'SAMPLE University Hostel Curfew, Visitors & Room Policy v2.2',
    category: 'Hostel & Campus',
    effectiveDate: '2026-01-18',
    pages: [
      {
        heading: '1. Curfew, Night-Out Passes & Guests',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not official university regulations.',
          'Effective Date: 2026-01-18. Policy Owner: Chief Warden & Residential Life. Applies to all residents of on-campus university hostels and dormitories.',
          'Section 1.1 Standard Gate Curfew. Hostel main gates close at 10:30 PM on weeknights (Sunday–Thursday) and 11:30 PM on Fridays and Saturdays. Residents returning after curfew for approved lab or library work must show a faculty-signed pass at the gate desk.',
          'Section 1.2 Overnight & Weekend Leave. Residents wishing to stay off-campus overnight must submit an online Night-Out Pass at least 24 hours in advance. For first-year undergraduate students, guardian confirmation is logged automatically prior to Warden approval.',
          'Section 1.3 Visitor Hours & Overnight Guests. Day visitors are permitted in ground-floor common lounges between 9:00 AM and 7:00 PM upon signing the security register. Unregistered overnight guests inside residential rooms are strictly prohibited.',
        ],
      },
      {
        heading: '2. Room Safety, Quiet Hours & Prohibited Items',
        paragraphs: [
          'Section 2.1 Quiet Hours. Mandatory quiet hours run from 11:00 PM to 6:30 AM daily, and continuously from 9:00 PM onward during final examination weeks. Headphones must be used for music or calls after 11:00 PM.',
          'Section 2.2 Electrical Appliances & Fire Safety. Low-wattage study lamps, laptops, phone chargers, and electric kettles up to 1,000 W with auto-shutoff are permitted. Hot plates, induction cooktops, space heaters, candles, incense, and tampering with smoke detectors are strictly prohibited.',
          'Section 2.3 Zero-Tolerance Conduct. Possession or use of illegal drugs, alcohol, weapons, fireworks, or engaging in ragging/hazing inside hostel premises is strictly prohibited with no exception and leads to immediate expulsion.',
        ],
      },
    ],
  },
  {
    filename: 'sample_college_scholarship_policy.pdf',
    title: 'SAMPLE Merit Scholarships, Financial Aid & Fee Refund Policy v1.7',
    category: 'Scholarships',
    effectiveDate: '2026-02-05',
    pages: [
      {
        heading: '1. Merit Awards & Need-Based Financial Aid',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not official university regulations.',
          'Effective Date: 2026-02-05. Policy Owner: Financial Aid & Scholarships Committee. Applies to enrolled degree-seeking students.',
          'Section 1.1 Academic Merit Renewal. Merit tuition scholarships (25% to 100% waivers) require maintaining a minimum cumulative GPA of 3.5 out of 4.0 (or 8.0 out of 10.0), full-time enrollment of at least 12 credits per semester, and zero academic integrity violations.',
          'Section 1.2 Probation Grace Term. If a scholarship recipient\'s GPA dips between 3.2 and 3.49 for one semester, the award enters a single-semester probation warning rather than immediate cancellation. Two consecutive semesters below 3.5 result in scholarship withdrawal unless appealed to the Dean for medical hardship.',
          'Section 1.3 Need-Based Emergency Grants. Students experiencing sudden family financial crisis may apply for one-time emergency grants up to $1,500 USD per academic year by submitting supporting documentation to the Financial Aid Office.',
        ],
      },
      {
        heading: '2. Stacking Limits & Tuition Fee Refunds',
        paragraphs: [
          'Section 2.1 Scholarship Stacking Rule. Combined institutional scholarships and fee waivers may never exceed 100% of billed tuition. External third-party scholarships for books or living stipends may be kept upon notifying the Financial Aid Office.',
          'Section 2.2 Add/Drop Withdrawal Refunds. Students withdrawing from a semester prior to Day 1 of classes receive a 100% tuition refund (minus the $100 USD registration deposit). Withdrawal during Week 1–2 yields an 80% refund; Week 3–4 yields a 50% refund. After Week 4, zero tuition refund is granted except for documented medical withdrawals approved by the Registrar.',
          'Section 2.3 Late Payment Penalties. Semester fees unpaid 15 calendar days after the due date incur a 2% late fee unless the student has an approved installment payment plan signed prior to the deadline.',
        ],
      },
    ],
  },
  {
    filename: 'sample_college_campus_events_policy.pdf',
    title: 'SAMPLE Student Clubs, Fests & Campus Venue Booking Policy v2.0',
    category: 'Campus Events',
    effectiveDate: '2026-02-12',
    pages: [
      {
        heading: '1. Venue Reservations & Event Approvals',
        paragraphs: [
          'SAMPLE POLICY — FOR DEMONSTRATION AND EVALUATION ONLY. Not official university regulations.',
          'Effective Date: 2026-02-12. Policy Owner: Office of Student Affairs. Applies to all registered student clubs, cultural committees, and departmental societies.',
          'Section 1.1 Standard Classroom & Seminar Bookings. Registered clubs may reserve standard classrooms for meetings of up to 60 attendees at least 5 business days in advance through the Student Portal with faculty advisor confirmation.',
          'Section 1.2 Large Fests & External Speakers. Auditorium events, outdoor concerts, or gatherings exceeding 150 attendees—or involving external guest speakers, media, or paid tickets—require written approval from the Dean of Student Affairs and Campus Security at least 21 calendar days prior.',
          'Section 1.3 Sound & Curfew Limits. Outdoor amplified audio and DJ performances must stop by 10:00 PM on weekdays and 10:30 PM on weekends to respect nearby residential hostels and local municipal noise rules.',
        ],
      },
      {
        heading: '2. Sponsorships, Budgets & Prohibited Activities',
        paragraphs: [
          'Section 2.1 Club Sponsorship & Funds. All corporate sponsorships and ticket revenues must pass through the university club account. Accepting cash-only sponsorships from tobacco, alcohol, vaping, betting, or cryptocurrency promotion brands is strictly prohibited.',
          'Section 2.2 Poster & Digital Publicity. Posters may be placed strictly on designated corkboards and digital screens after receiving the Student Affairs stamp. Taping flyers onto painted walls, glass doors, or trees is prohibited and results in a $50 USD cleanup deduction from the club deposit.',
          'Section 2.3 Event Cleanup & Safety. Organizers must complete venue restoration and waste sorting within 2 hours of event end. Blocking fire exits or exceeding posted room occupancy limits is strictly prohibited with no waiver.',
        ],
      },
    ],
  },
];

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateSamplePolicyPdf(spec: SamplePolicySpec): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(spec.title);
  pdfDoc.setAuthor('PolicyGuard Sample Policy Generator');
  pdfDoc.setSubject(`Sample policy covering ${spec.category}`);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 54;
  const contentBottom = 56;

  for (let pIdx = 0; pIdx < spec.pages.length; pIdx++) {
    const pageSpec = spec.pages[pIdx];
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    let y = pageHeight - 54;

    // Warm terracotta top accent bar
    page.drawRectangle({
      x: 0,
      y: pageHeight - 10,
      width: pageWidth,
      height: 10,
      color: rgb(0.78, 0.33, 0.24),
    });

    // Header band
    page.drawText(spec.title, {
      x: marginX,
      y,
      size: 15,
      font: fontBold,
      color: rgb(0.11, 0.10, 0.09),
    });
    y -= 18;
    page.drawText(`Category: ${spec.category}  |  Effective Date: ${spec.effectiveDate}  |  Sample Reference Document`, {
      x: marginX,
      y,
      size: 9,
      font: fontRegular,
      color: rgb(0.35, 0.31, 0.28),
    });
    y -= 14;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.75,
      color: rgb(0.88, 0.84, 0.78),
    });
    y -= 26;

    // Section heading in warm slate-ink
    page.drawText(pageSpec.heading, {
      x: marginX,
      y,
      size: 12.5,
      font: fontBold,
      color: rgb(0.11, 0.29, 0.40),
    });
    y -= 22;

    for (const para of pageSpec.paragraphs) {
      const wrapped = wrapText(para, 86);
      for (const line of wrapped) {
        if (y < contentBottom) break;
        const isSectionStart = /^Section \d+\.\d+/.test(line);
        page.drawText(line, {
          x: marginX,
          y,
          size: 10,
          font: isSectionStart ? fontBold : fontRegular,
          color: rgb(0.12, 0.16, 0.23),
        });
        y -= 15;
      }
      y -= 10;
    }

    // Footer
    page.drawText(`Page ${pIdx + 1} of ${spec.pages.length}`, {
      x: pageWidth - marginX - 64,
      y: 28,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.45, 0.51, 0.59),
    });
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export async function ensureSamplePolicyFiles(samplesDir: string): Promise<Array<{ path: string; category: string }>> {
  fs.mkdirSync(samplesDir, { recursive: true });
  const results: Array<{ path: string; category: string }> = [];

  for (const spec of SAMPLE_POLICY_SPECS) {
    const filePath = path.join(samplesDir, spec.filename);
    if (!fs.existsSync(filePath)) {
      const buffer = await generateSamplePolicyPdf(spec);
      fs.writeFileSync(filePath, buffer);
    }
    results.push({ path: filePath, category: spec.category });
  }

  return results;
}
