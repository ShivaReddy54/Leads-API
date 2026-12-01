// Seeds ~30 realistic fake leads for demos and the video walkthrough.
// All data is fictional: 555-01xx numbers are the reserved NANP fictional range
// and all emails use example.com.
//
// Wipes existing data first (truncate) so it can be re-run safely.
// Run against the same database the API uses (DATABASE_URL).
import 'dotenv/config';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Missing DATABASE_URL — set it in .env (see .env.example).');
  process.exit(1);
}
const sql = postgres(url, { prepare: false, max: 1 });

interface SeedLead {
  name: string;
  phone: string;
  email: string | null;
  source: 'website' | 'instagram' | 'facebook' | 'phone' | 'referral';
  budget: number | null;
  looking_for: string | null;
  status: 'new' | 'contacted' | 'qualified' | 'closed_won' | 'closed_lost';
}

const LEADS: SeedLead[] = [
  { name: 'Amarjeet Kaur', phone: '+14165550101', email: 'amarjeet.kaur@example.com', source: 'website', budget: 650000, looking_for: '3-bed detached in Brampton', status: 'new' },
  { name: 'Marcus Chen', phone: '+19055550102', email: 'marcus.chen@example.com', source: 'instagram', budget: 420000, looking_for: 'condo near Square One, Mississauga', status: 'new' },
  { name: 'Sofia Rossi', phone: '+14165550103', email: 'sofia.rossi@example.com', source: 'facebook', budget: null, looking_for: 'semi-detached in Etobicoke', status: 'contacted' },
  { name: 'Jamal Thompson', phone: '+16475550104', email: 'jamal.thompson@example.com', source: 'phone', budget: 950000, looking_for: '4-bed detached in Vaughan', status: 'qualified' },
  { name: 'Priya Sharma', phone: '+12895550105', email: null, source: 'referral', budget: 550000, looking_for: 'townhouse in Milton', status: 'new' },
  { name: 'Daniel Kim', phone: '+14165550106', email: 'daniel.kim@example.com', source: 'website', budget: 380000, looking_for: '1-bed condo downtown Toronto', status: 'contacted' },
  { name: 'Emily Watson', phone: '+19055550107', email: 'emily.watson@example.com', source: 'instagram', budget: 690000, looking_for: 'bungalow in Georgetown', status: 'qualified' },
  { name: 'Harpreet Singh', phone: '+13655550108', email: 'harpreet.singh@example.com', source: 'phone', budget: 1100000, looking_for: 'estate home in Caledon', status: 'closed_won' },
  { name: 'Lucia Fernandez', phone: '+14165550109', email: null, source: 'facebook', budget: 295000, looking_for: 'starter condo in Scarborough', status: 'new' },
  { name: 'Wei Zhang', phone: '+16475550110', email: 'wei.zhang@example.com', source: 'referral', budget: 720000, looking_for: 'detached in Markham', status: 'contacted' },
  { name: 'Olivia Brown', phone: '+19055550111', email: 'olivia.brown@example.com', source: 'website', budget: 500000, looking_for: 'semi in Bramalea', status: 'closed_lost' },
  { name: 'Ahmed Hassan', phone: '+14165550112', email: 'ahmed.hassan@example.com', source: 'phone', budget: 850000, looking_for: 'duplex in Mississauga', status: 'new' },
  { name: 'Grace Okafor', phone: '+12895550113', email: 'grace.okafor@example.com', source: 'instagram', budget: 460000, looking_for: '2-bed condo in Oakville', status: 'contacted' },
  { name: 'Liam Tremblay', phone: '+14165550114', email: null, source: 'referral', budget: 1250000, looking_for: 'lakefront in Port Credit', status: 'qualified' },
  { name: 'Simran Gill', phone: '+19055550115', email: 'simran.gill@example.com', source: 'facebook', budget: 525000, looking_for: 'townhouse in Churchville', status: 'new' },
  { name: 'Nathan Cohen', phone: '+16475550116', email: 'nathan.cohen@example.com', source: 'website', budget: 610000, looking_for: 'detached in Pickering', status: 'contacted' },
  { name: 'Aisha Mohammed', phone: '+14165550117', email: 'aisha.mohammed@example.com', source: 'phone', budget: 475000, looking_for: 'condo in North York', status: 'qualified' },
  { name: 'Tyler McKenzie', phone: '+13655550118', email: 'tyler.mckenzie@example.com', source: 'instagram', budget: 990000, looking_for: 'custom build in Kleinburg', status: 'closed_won' },
  { name: 'Mei Lin', phone: '+19055550119', email: null, source: 'referral', budget: 350000, looking_for: 'bachelor condo near McMaster, Hamilton', status: 'new' },
  { name: 'Carlos Mendes', phone: '+14165550120', email: 'carlos.mendes@example.com', source: 'website', budget: 675000, looking_for: 'semi in Mississauga', status: 'contacted' },
  { name: 'Hannah Patel', phone: '+16475550121', email: 'hannah.patel@example.com', source: 'facebook', budget: 800000, looking_for: 'detached in Ajax', status: 'closed_lost' },
  { name: 'Viktor Novak', phone: '+14165550122', email: null, source: 'phone', budget: 430000, looking_for: 'condo in Brampton West', status: 'new' },
  { name: 'Jasmine Kaur', phone: '+19055550123', email: 'jasmine.kaur@example.com', source: 'referral', budget: 730000, looking_for: '3-bed in Burlington', status: 'contacted' },
  { name: 'Owen Fitzgerald', phone: '+14165550124', email: 'owen.fitzgerald@example.com', source: 'website', budget: 1050000, looking_for: 'home with a pool in Oakville', status: 'qualified' },
  { name: 'Fatima Ali', phone: '+16475550125', email: 'fatima.ali@example.com', source: 'instagram', budget: 480000, looking_for: 'townhouse in Whitby', status: 'new' },
  { name: 'George Papadopoulos', phone: '+12895550126', email: null, source: 'phone', budget: 620000, looking_for: 'bungalow in Oshawa', status: 'contacted' },
  { name: 'Chloe Martin', phone: '+14165550127', email: 'chloe.martin@example.com', source: 'website', budget: 880000, looking_for: 'detached in Richmond Hill', status: 'closed_won' },
  { name: 'Raj Malhotra', phone: '+19055550128', email: 'raj.malhotra@example.com', source: 'referral', budget: 940000, looking_for: 'new build in Vaughan', status: 'new' },
  { name: 'Nicole Dubois', phone: '+13655550129', email: 'nicole.dubois@example.com', source: 'facebook', budget: 560000, looking_for: 'loft in Liberty Village', status: 'contacted' },
  { name: 'Samuel Osei', phone: '+14165550130', email: 'samuel.osei@example.com', source: 'website', budget: 700000, looking_for: 'detached in Brampton North', status: 'qualified' },
];

// Notes by lead index — a handful of leads with realistic agent notes.
const NOTES: Record<number, string[]> = {
  0: ['Filled the website contact form twice in one week — motivated.'],
  2: ['Called, left voicemail.', 'Prefers evening showings.'],
  3: ['Pre-approved for 950k with RBC, letter on file.', 'Wants to close before the school year starts.'],
  5: ['Only available on weekends.'],
  7: ['Deal closed — 1087 King Street, Caledon.'],
  9: ['Referred by past client Harpreet Singh.'],
  10: ['Went with another agent; budget too low for the area.'],
  13: ['Cash buyer, flexible closing.'],
  16: ['Wants a locker and parking spot included.'],
  17: ['Deal closed — Kleinburg custom build.'],
  20: ['Lost to a competing offer; may come back in spring.'],
  23: ['Asked for recent sold comparables in Old Oakville.'],
};

await sql.begin(async (tx) => {
  await tx`truncate table lead_notes, leads`;

  for (let i = 0; i < LEADS.length; i++) {
    const lead = LEADS[i]!;
    const daysAgo = ((i * 7) % 60) + 1; // spread created_at across the past ~60 days

    const inserted = await tx<{ id: string }[]>`
      insert into leads (name, phone, email, source, budget, looking_for, status, created_at, updated_at)
      values (
        ${lead.name}, ${lead.phone}, ${lead.email}, ${lead.source}, ${lead.budget}, ${lead.looking_for}, ${lead.status},
        date_trunc('milliseconds', now() - (${daysAgo} * interval '1 day')),
        date_trunc('milliseconds', now() - (${daysAgo} * interval '1 day') + interval '3 hours')
      )
      returning id`;

    const leadId = inserted[0]!.id;
    const notes = NOTES[i] ?? [];
    for (let n = 0; n < notes.length; n++) {
      await tx`
        insert into lead_notes (lead_id, body, created_at)
        values (
          ${leadId}, ${notes[n]!},
          date_trunc('milliseconds', now() - (${daysAgo} * interval '1 day') + interval '4 hours' + (${n} * interval '1 hour'))
        )`;
    }
  }
});

console.log(`seeded ${LEADS.length} leads (with notes on ${Object.keys(NOTES).length} of them)`);
await sql.end();
