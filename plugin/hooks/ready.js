// The one test for "may this change be merged?". The merge guard refuses by it, the cards on Now ask by it and the Git part of the
// page shows it, so the page never says ready about something the guard would stop. Words only: nothing here runs or asks anything.
// Plain JavaScript, because the browser reads this same file (panel/ready.js is a link to it).

// What the Checker said about exactly this version. A verdict on an older one does not count, and neither does one no Checker gave.
export const verdictFor = (held, head) => (held?.agent && head && held.head === head ? held.result : 'none')

// What still stands in the way, or '' when nothing does. A project without automatic checks needs only the Checker.
export function waitsFor(checks, verdict) {
  if (checks === 'failed') return 'checks-failed'
  if (checks === 'running') return 'checks-running'
  if (checks !== 'passed' && checks !== 'none') return 'checks-unread'
  if (verdict === 'fix-first' || verdict === 'could-not-check') return verdict
  return verdict === 'safe' ? '' : 'not-reviewed'
}
