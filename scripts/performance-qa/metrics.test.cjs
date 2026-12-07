const {test} = require('node:test');
const assert = require('node:assert/strict');
const {cls, compare} = require('./metrics.cjs');
test('CLS uses the largest session window and excludes input', () => {
  assert.equal(cls([{startTime:100,value:.1},{startTime:500,value:.2},{startTime:1600,value:.4},{startTime:1700,value:1,hadRecentInput:true}]), .4);
});
test('comparison rejects missing metrics, scenarios and browser mismatch', () => {
  const results = ['en','ar'].flatMap(l => ['card','banner'].flatMap(k => ['default','slow4','slow6'].map(p => ({scenario:`${l}-${k}-${p}`,fcp:1,lcp:2,cls:0,transferredBytes:3}))));
  const report = {passed:true,browserVersion:'1',window:'same',cache:'same',results,failures:[]};
  assert.equal(compare(report, report).passed, true);
  assert.equal(compare(report, {...report, results:[]}).passed, false);
  assert.equal(compare(report, {...report, browserVersion:'2'}).passed, false);
  assert.equal(compare(report, {...report, results:[{scenario:'a'}]}).passed, false);
});
test('baseline acceptance failures do not prevent comparison, candidate failures do', () => {
  const results = ['en','ar'].flatMap(l => ['card','banner'].flatMap(k => ['default','slow4','slow6'].map(p => ({scenario:`${l}-${k}-${p}`,fcp:1,lcp:2,cls:0,transferredBytes:3}))));
  const report = {passed:true,browserVersion:'1',window:'same',cache:'same',results,failures:[]};
  assert.equal(compare({...report,passed:false,failures:[{scenario:'en-card-default',error:'late'}]}, report).passed, true);
  assert.equal(compare(report, {...report,passed:false,failures:[{scenario:'en-no-js',error:'bad'}]}).passed, false);
  assert.equal(compare(report, {...report,results:[...results,results[0]]}).passed, false);
});
test('comparison fails closed for malformed reports and acceptance flags', () => {
  const results = ['en','ar'].flatMap(l => ['card','banner'].flatMap(k => ['default','slow4','slow6'].map(p => ({scenario:`${l}-${k}-${p}`,fcp:1,lcp:2,cls:0,transferredBytes:3}))));
  const report = {passed:true,browserVersion:'1',window:'same',cache:'same',results,failures:[]};
  for (const bad of [null, {}, {...report, passed:'yes'}, {...report, failures:null}, {...report, results:[null]}, {...report, results:[...results.slice(0,11), {...results[11], fcp:NaN}]}]) {
    assert.doesNotThrow(() => compare(report,bad));
    assert.equal(compare(report,bad).passed,false);
  }
  assert.equal(compare({...report,passed:false,failures:[]},report).passed,false);
});
