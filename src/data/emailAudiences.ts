/**
 * Email audiences: the contact lists a brand can send to (e.g. a brand's HCP list). A stand-in for the brand's
 * contact database. When an email is created, the chosen list's addresses go to the server, which copies them into a
 * Brevo list and sends the email to it.
 *
 * brandIds: the brands that may use the list ('all' = every brand, for test lists).
 */

export interface EmailAudienceList {
  id: string;
  name: string;
  /** e.g. HCP, Patient, Internal test */
  type: string;
  brandIds: string[] | 'all';
  /** true = only for testing the email flow */
  test?: boolean;
  emails: string[];
}

export const EMAIL_AUDIENCES: EmailAudienceList[] = [
  {
    id: 'aud-biz-test',
    name: 'BizInsights test list',
    type: 'Internal test',
    brandIds: 'all',
    test: true,
    emails: ['harsh.pandey2@bizinsights-inc.com', 'harshpandey8754@gmail.com', 'harshpandey6754@gmail.com'],
  },
];

export const audiencesForBrand = (brandId: string) => EMAIL_AUDIENCES.filter(a => a.brandIds === 'all' || a.brandIds.includes(brandId));
export const audienceById = (id: string | undefined) => EMAIL_AUDIENCES.find(a => a.id === id);
