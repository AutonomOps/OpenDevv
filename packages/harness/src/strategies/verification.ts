/** Provider JSON is untrusted. A verdict must cover the whole rubric and the
 * agreed work, including every negative finding the reviewer reported. */
const RUBRIC = ['product_depth', 'functionality', 'visual_design', 'code_quality'] as const;
export type Finding = { criterion: string; status: 'PASS' | 'FAIL'; detail: string };
type Criterion = { id: string; text: string; verify: string; check?: string };

const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

export function approvedCriteria(review: any): Criterion[] {
  const ids = new Set<string>();
  if (review?.approved !== true || !Array.isArray(review.criteria) || !review.criteria.length) {
    throw new Error('The evaluator did not approve any contract criteria.');
  }
  for (const item of review.criteria) {
    if (!nonempty(item?.id) || ids.has(item.id.trim()) || !nonempty(item.text) || !nonempty(item.verify)) {
      throw new Error('Each contract criterion needs a unique ID, description and verification method.');
    }
    ids.add(item.id.trim());
  }
  return review.criteria;
}

export function evaluate(qa: any, threshold: number, required: string[]) {
  const scores: Record<string, number> = {};
  const findings: Finding[] = [];
  function fail(criterion: string, detail: string) {
    findings.push({ criterion, status: 'FAIL', detail });
  }
  if (!Number.isFinite(threshold) || threshold < 1 || threshold > 10) fail('RUBRIC', 'Invalid score threshold.');
  for (const name of RUBRIC) {
    const value = qa?.scores?.[name];
    if (!Number.isFinite(value) || value < 1 || value > 10) fail(name, 'Missing or invalid score.');
    else {
      scores[name] = value;
      if (value < threshold) fail(name, `Score ${value} is below ${threshold}.`);
    }
  }
  if (qa?.verdict !== 'PASS') fail('REVIEW', 'The evaluator did not return an explicit PASS.');
  if (!required.length) fail('REVIEW', 'Nothing was specified for verification.');
  if (Array.isArray(qa?.findings)) {
    for (const item of qa.findings) {
      if (!nonempty(item?.criterion) || !nonempty(item.detail) || !['PASS', 'FAIL'].includes(item.status)) {
        fail('REVIEW', 'Malformed or incomplete finding.');
        continue;
      }
      findings.push({ criterion: item.criterion, status: item.status, detail: item.detail });
    }
  }
  for (const id of required) {
    const matches = findings.filter(f => f.criterion === id);
    if (!matches.length) fail(id, 'Missing evaluator evidence.');
    if (matches.length > 1) fail(id, 'Ambiguous duplicate findings.');
  }
  return { scores, findings };
}

export function specCoverage(spec: any, review: any) {
  const features: string[] = Array.isArray(spec?.features) ? spec.features.map((item: any) => item?.name) : [];
  const entries: any[] = Array.isArray(review?.spec) ? review.spec : [];
  const missing = features.filter(name => {
    const matches = entries.filter(item => item?.feature === name);
    return !nonempty(name) || matches.length !== 1 || matches[0].status !== 'present';
  });
  if (!features.length) return { present: 0, total: 0, missing: ['No features specified'] };
  const present = features.length - missing.length;
  for (const item of entries) {
    if (!features.includes(item?.feature) && item?.status !== 'present') missing.push(item?.feature || 'Unknown feature');
  }
  return { present, total: features.length, missing };
}
