// Pure helpers shared by the lab and its comparator.
function cls(shifts) {
  let best = 0, sum = 0, first = 0, last = 0;
  for (const {startTime, value, hadRecentInput} of shifts) {
    if (hadRecentInput) continue;
    if (!sum || startTime - last >= 1000 || startTime - first >= 5000) { sum = 0; first = startTime; }
    sum += value; last = startTime; best = Math.max(best, sum);
  }
  return best;
}
const metrics = ['fcp', 'lcp', 'cls', 'transferredBytes'];
function compare(base, candidate) {
  const errors = [], comparisons = [];
  if (!base.passed || !candidate.passed || !base.browserVersion || base.browserVersion !== candidate.browserVersion || !base.window || base.window !== candidate.window || !base.cache || base.cache !== candidate.cache) errors.push('Reports must pass and use the same recorded browser version');
  const index = report => {
    const map = new Map();
    for (const row of report.results || []) {
      if (!row.scenario || map.has(row.scenario)) errors.push('Missing or duplicate scenario');
      map.set(row.scenario, row);
    }
    return map;
  };
  const a = index(base), b = index(candidate);
  const expected = new Set(['en','ar'].flatMap(locale => ['card','banner'].flatMap(kind => ['default','slow4','slow6'].map(profile => `${locale}-${kind}-${profile}`))));
  if (a.size !== expected.size || b.size !== expected.size || [...expected].some(key => !a.has(key) || !b.has(key))) errors.push('Required scenario set is incomplete');
  for (const [scenario, left] of a) {
    const right = b.get(scenario);
    if (!right) { errors.push(`Missing candidate scenario: ${scenario}`); continue; }
    const delta = {};
    for (const metric of metrics) {
      if (![left[metric], right[metric]].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)) errors.push(`Missing ${metric}: ${scenario}`);
      else delta[metric] = right[metric] - left[metric];
    }
    comparisons.push({scenario, delta});
  }
  return {passed: errors.length === 0, errors, comparisons};
}
module.exports = {cls, compare};
