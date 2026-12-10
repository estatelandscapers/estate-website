// Best-effort removal of obvious personal details from free text before it goes to the
// model. This catches the common accidents (someone pastes their email, mobile, street
// address or estimate code into the chat). It is pattern matching: it will miss things,
// and nothing downstream should assume the text is clean.
const RULES = [
  ['email', /[a-z0-9._%+-]+\s?@\s?[a-z0-9.-]+\.[a-z]{2,}/gi],
  // An Australian phone number, or any run of 8+ digits with the usual separators.
  ['phone', /(?:\+?61|\(0\d\)|\b0\d)[\s-]?\d(?:[\s-]?\d){6,9}\b/g],
  ['number', /\b\d(?:[\s-]?\d){7,}\b/g],
  // A 4-digit code, when the words around it say that is what it is.
  ['code', /\b(?:code|pin|passcode|access\s+code)\b([^\d\n]{0,24})\d{4}\b/gi],
  ['code', /\b\d{4}\b(?=[^\d\n]{0,12}\b(?:is|was)\s+(?:my|the)\s+(?:code|pin)\b)/gi],
  // A street address: number, a name or two, a street type.
  ['address', /\b(?:(?:unit|apt|lot)\s*)?\d{1,5}[a-z]?(?:\s*\/\s*\d{1,5})?\s+(?:[a-z'’-]+\s+){1,3}(?:street|st|road|rd|avenue|ave|drive|dr|court|ct|place|pl|crescent|cres|lane|ln|parade|pde|way|close|cl|boulevard|blvd|terrace|tce|highway|hwy|circuit|cct|grove|gr)\b\.?/gi],
  ['name', /\b(my name is|my name's|i am called|this is)\s+[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?/g],
];
export function redact(text) {
  let out = String(text == null ? '' : text), hits = 0;
  for (const [kind, re] of RULES) {
    out = out.replace(re, (m, lead) => {
      hits++;
      if (kind === 'code' && typeof lead === 'string') return m.slice(0, m.length - 4) + '[removed]';
      if (kind === 'name') return lead + ' [removed]';
      return '[removed]';
    });
  }
  return { text: out, redacted: hits > 0 };
}
