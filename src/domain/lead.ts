// Shared lead domain constants — the single source of truth for enums.
export const LEAD_SOURCES = ['website', 'instagram', 'facebook', 'phone', 'referral'] as const;
export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'closed_won', 'closed_lost'] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const isLeadSource = (v: unknown): v is LeadSource =>
  typeof v === 'string' && (LEAD_SOURCES as readonly string[]).includes(v);

export const isLeadStatus = (v: unknown): v is LeadStatus =>
  typeof v === 'string' && (LEAD_STATUSES as readonly string[]).includes(v);
