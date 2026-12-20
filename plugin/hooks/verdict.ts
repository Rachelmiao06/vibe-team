// Reads the Checker's verdict out of its own report. Words only: nothing here runs or asks anything.
// The chat cannot give a verdict: only a report from the Checker that ends with this one line counts.

export type Found = { result: 'safe' | 'fix-first' | 'could-not-check'; project: string; pr: number; head: string }

const LINE = /^verdict:\s*(safe|fix-first|could-not-check)\s*\|\s*project\s+([A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}?)\s*\|\s*pr\s+#?([1-9]\d{0,6})\s*\|\s*commit\s+([0-9a-f]{40})\s*$/i
const bare = (line: string) => line.replace(/[`*>]/g, '').trim()

export function verdictIn(report: string): Found | { why: string } {
  const lines = report.split('\n').map(bare).filter(line => line !== '')
  const found = LINE.exec(lines.at(-1) ?? '')
  if (!found || (found[2] ?? '').includes('..')) return { why: 'the report does not end with a full verdict line (verdict, project, pull request and whole commit)' }
  if (lines.filter(line => LINE.test(line)).length > 1) return { why: 'the report has more than one verdict line' }
  const result = (found[1] ?? '').toLowerCase() as Found['result']
  if (result === 'safe' && lines.some(line => /^(fix first|could not check)\b/i.test(line))) return { why: 'the report says both safe and not safe' }
  return { result, project: (found[2] ?? '').trim(), pr: Number(found[3]), head: (found[4] ?? '').toLowerCase() }
}
