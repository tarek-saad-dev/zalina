const fs = require('node:fs');
const {compare} = require('./metrics.cjs');
const [base, candidate, output] = process.argv.slice(2);
if (!base || !candidate || !output) throw Error('Usage: node compare.cjs <base.json> <candidate.json> <output.json>');
const result = compare(JSON.parse(fs.readFileSync(base)), JSON.parse(fs.readFileSync(candidate)));
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
if (!result.passed) process.exitCode = 1;
