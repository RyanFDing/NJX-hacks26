// Carrier call-forwarding dial codes, from search summaries of each carrier's help page
// (docs/research/MARKET-CARRIERS-LEGAL.md). Not verified against the pages themselves:
// the dashboard tells the family to check the linked page before relying on a code.
// {n} is the 10-digit GuardLine number.

export interface CarrierCodes {
  name: string;
  /** Forward calls she does not answer or that are busy (route A). */
  on: string;
  off: string;
  /** Forward every call (route A works without it; listed for completeness). */
  all_on?: string;
  all_off?: string;
  note?: string;
  source: string;
  verified: false;
}

export const FORWARDING_CODES: Record<'verizon' | 'att' | 'tmobile', CarrierCodes> = {
  verizon: {
    name: 'Verizon (mobile)',
    on: '*71{n}',
    off: '*73',
    all_on: '*72{n}',
    all_off: '*73',
    note: 'If *71 does not work, Verizon says to call customer service. Verizon home phone uses different codes.',
    source: 'https://www.verizon.com/support/how-to-use-call-forwarding',
    verified: false,
  },
  att: {
    name: 'AT&T (mobile)',
    on: '*61*{n}#  and  *67*{n}#  and  *62*{n}#',
    off: '#61#  and  #67#  and  #62#',
    all_on: '*21*{n}#',
    all_off: '#21#',
    note: 'AT&T documents *21* (all calls). The no-answer (*61*), busy (*67*) and unreachable (*62*) codes are the standard GSM codes and were not found on an AT&T page: test them.',
    source: 'https://www.att.com/device-support/article/wireless/KM1504443/ATT/sms:',
    verified: false,
  },
  tmobile: {
    name: 'T-Mobile',
    on: '**61*1{n}#  and  **67*1{n}#  and  **62*1{n}#',
    off: '##61#  and  ##67#  and  ##62#',
    all_on: '**21*1{n}#',
    all_off: '##21#',
    note: 'Check that each code took effect with *#61#, *#67# and *#62#. ##004# resets all forwarding.',
    source: 'https://www.t-mobile.com/support/plans-features/self-service-short-codes/',
    verified: false,
  },
};
