/**
 * AFPC Company Abbreviation Registry (AFPC-0012-06, as of 12/20/2019): the manufacturer
 * abbreviations used in IPDS replies and in the names of device-dependent CMRs.
 */

/** Abbreviation → company name. */
export const COMPANIES = {
  ACT: 'Actuate - Xenos Group', ASG: 'ASG Software Solutions', AST: 'Assentis Technologies AG', CAJ: 'Canon Inc',
  CDO: 'CRE-DO GmbH', CDP: 'CDP Communications Inc.', CIN: 'Cincom Systems, Inc.', CPI: 'Copi', CPT: 'Compart AG',
  CTI: 'Crawford Technologies', DOC: 'DocPath', DOX: 'Doxee', EBL: 'eBilling', EFI: 'EFI', EK: 'Kodak', EKC: 'Kodak',
  ELX: 'Elixir Technologies Corporation', FIS: 'FIS (Metavante)', GEM: 'Gemadec SA', GMC: 'GMC Software Technology',
  HPQ: 'Hewlett-Packard Development Company, LP', IBM: 'International Business Machines', IND: 'Inventive Designers n.v.',
  IPS: 'Ricoh Production Print Solutions (InfoPrint)', LRS: 'Levi, Ray & Shoup, Inc.', LXK: 'Lexmark', MPI: 'MPI Tech A/S, MPI Tech S.A.',
  OPS: 'Océ', ORC: 'Oracle', OTC: 'OpenText Corporation (StreamServe)', PAP: 'ISIS Papyrus Software AG', PBI: 'Pitney Bowes',
  PRS: 'PrintSoft', PTX: 'Printronix', RIH: 'Ricoh', RPS: 'Ricoh', RIS: 'RISO Kagaku Corporation', SFS: 'Sefas Innovation',
  SOL: 'Solimar Systems, Inc.', STS: 'StreamServe', TAG: 'TAGG Informatique', XKN: 'Xeikon', XRX: 'Xerox',
};

/**
 * Names a manufacturer abbreviation with its company, e.g. "IBM (International Business Machines)".
 * @param {string|null|undefined} code Abbreviation (padding removed).
 * @returns {string|null} Text, the code alone if unknown, or null without a code.
 */
export function manufacturerText(code) {
  const c = code?.replace(/[@\s]+$/, '').trim();
  if (!c) return null;
  return COMPANIES[c.toUpperCase()] ? `${c} (${COMPANIES[c.toUpperCase()]})` : c;
}
