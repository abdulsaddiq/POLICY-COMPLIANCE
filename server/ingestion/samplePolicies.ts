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

    // Header band
    page.drawText(spec.title, {
      x: marginX,
      y,
      size: 15,
      font: fontBold,
      color: rgb(0.06, 0.12, 0.22),
    });
    y -= 18;
    page.drawText(`Category: ${spec.category}  |  Effective Date: ${spec.effectiveDate}  |  Sample Reference Document`, {
      x: marginX,
      y,
      size: 9,
      font: fontRegular,
      color: rgb(0.32, 0.39, 0.48),
    });
    y -= 14;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.75,
      color: rgb(0.8, 0.84, 0.89),
    });
    y -= 26;

    // Section heading
    page.drawText(pageSpec.heading, {
      x: marginX,
      y,
      size: 12.5,
      font: fontBold,
      color: rgb(0.05, 0.46, 0.43),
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
