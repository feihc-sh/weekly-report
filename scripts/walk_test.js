// Weekly report walk test — validates data.json against script.js renderer contract.
// Usage: node walk_test.js [/path/to/data.json]
//   default: /tmp/weekly-report-data.json
// Run it TWICE: once on the local file (before push), once on the live deployed
// data.json (after push) to prove the published page really renders.
//
// Why this exists: data.json shape mismatches do NOT break git push or JSON
// parsing — they silently blank out a section of the webpage. This catches them.
//
// Key shim requirement (2026-11-01): document MUST implement createElement(),
// otherwise every renderer throws "document.createElement is not a function"
// and all sections render 0 rows while push still reports success.
const fs = require('fs');
const path = require('path');

const REPO = process.env.WR_REPO || '/Users/tidusmaomao/workspace/weekly-report';
const dataPath = process.argv[2] || '/tmp/weekly-report-data.json';

const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

// ---- minimal DOM shim ----
const registry = { byId: {}, queries: {} };
function makeNode(tag) {
  return {
    tagName: tag, _attrs: {}, _text: '', _html: '', children: [],
    set textContent(v) { this._text = String(v); },
    get textContent() { return this._text; },
    set innerHTML(v) { this._html = String(v); this.children = []; },
    get innerHTML() { return this._html; },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k]; },
    querySelector(sel) { return registry.queries[sel] || null; },
  };
}
global.document = {
  getElementById(id) {
    if (!registry.byId[id]) registry.byId[id] = makeNode('div');
    return registry.byId[id];
  },
  querySelector(sel) {
    if (!registry.queries[sel]) registry.queries[sel] = makeNode('tbody');
    return registry.queries[sel];
  },
  createElement(tag) { return makeNode(tag); },   // ← REQUIRED
};

// ---- load renderer functions from the real script.js ----
const src = fs.readFileSync(path.join(REPO, 'script.js'), 'utf8');
const body = src.replace(/\(async function main\(\)[\s\S]*$/, '');
const fn = new Function('document', 'loadData', body + [
  'return {renderMeta,renderOverview,renderRealProjects,renderRolling,',
  'renderProblems,renderSkills,renderHotTopics};',
].join(''));
const R = fn(global.document, null);

// ---- run every renderer ----
const errors = [];
function guard(name, f) { try { f(); } catch (e) { errors.push(name + ': ' + e.message); } }
guard('renderMeta', () => R.renderMeta(data.meta));
guard('renderOverview', () => R.renderOverview(data.overview));
guard('renderRealProjects', () => R.renderRealProjects(data.real_projects));
guard('renderRolling', () => R.renderRolling(data.rolling_projects));
guard('renderProblems', () => R.renderProblems(data.problems));
guard('renderSkills', () => R.renderSkills(data.new_skills));
guard('renderHotTopics', () => R.renderHotTopics(data.hot_topics));

// ---- assertions ----
const fail = [];
function chk(cond, msg) { if (!cond) fail.push(msg); }

chk(!errors.length, 'renderer threw: ' + errors.join(' | '));

['total_sessions','substantive_sessions','profiles_active','real_projects',
 'rolling_projects','real_problems','new_skills_count'].forEach(k =>
  chk(data.meta.summary[k] !== undefined, 'meta.summary.' + k + ' undefined'));
chk(!!data.meta.date_range, 'meta.date_range missing');
chk(!!data.meta.generated_at, 'meta.generated_at missing');

// overview: profile / sessions / focus  (focus missing = blank column on page)
data.overview.forEach((r, i) => {
  chk(!!r.profile, 'overview[' + i + '].profile missing');
  chk(r.sessions !== undefined, 'overview[' + i + '].sessions undefined');
  chk(r.focus !== undefined && String(r.focus).trim() !== '',
    'overview[' + i + '].focus EMPTY (web focus column would be blank)');
});
const ovRows = registry.queries['#overview-table tbody']
  ? registry.queries['#overview-table tbody'].children.length : 0;
chk(ovRows === data.overview.length, `overview rows ${ovRows} != data ${data.overview.length}`);

// project cards
['name','owner_profile','session_count','phase_emoji','phase','active_status',
 'last_active','description','progress','problem','solution'].forEach(f => {
  data.real_projects.forEach((p, i) =>
    chk(p[f] !== undefined && String(p[f]).trim() !== '', `real_projects[${i}].${f} empty`));
  data.rolling_projects.forEach((p, i) =>
    chk(p[f] !== undefined && String(p[f]).trim() !== '', `rolling_projects[${i}].${f} empty`));
});

// problems
['priority','project','profile','issue','solution','time'].forEach(f => {
  data.problems.forEach((p, i) =>
    chk(p[f] !== undefined && String(p[f]).trim() !== '', `problems[${i}].${f} empty`));
});
const PRIO = ['P0','P1','P2','P3'];
let lastRank = -1;
data.problems.forEach((p, i) => {
  const r = PRIO.indexOf(p.priority);
  chk(r >= 0, `problems[${i}].priority invalid: ${p.priority}`);
  if (r < lastRank) fail.push(`problems not sorted by priority at index ${i} (${p.priority})`);
  lastRank = r;
});

// skills
chk(data.new_skills.total_new !== undefined, 'new_skills.total_new undefined');
const catItems = Object.values(data.new_skills.all_skills_by_category).flat();
chk(catItems.length === data.new_skills.total_new,
  `skill count mismatch: items=${catItems.length} total_new=${data.new_skills.total_new}`);
catItems.forEach((s, i) => {
  chk(!!s.skill, 'skill item ' + i + ' missing skill');
  chk(!!s.profile, 'skill item ' + i + ' missing profile');
  chk(!!s.mtime, 'skill item ' + i + ' missing mtime');
});
const skillRows = registry.queries['#skills-table tbody']
  ? registry.queries['#skills-table tbody'].children.length : 0;
chk(skillRows === Object.keys(data.new_skills.all_skills_by_category).length,
  `skills table rows ${skillRows} != categories ${Object.keys(data.new_skills.all_skills_by_category).length}`);
chk(registry.byId['skills-count'] &&
  registry.byId['skills-count'].textContent === String(data.new_skills.total_new),
  'skills-count badge mismatch');
chk(registry.byId['problems-count'] &&
  registry.byId['problems-count'].textContent === String(data.problems.length),
  'problems-count badge mismatch');

// hot topics
data.hot_topics.forEach((t, i) =>
  chk(typeof t === 'string' && t.trim() !== '', 'hot_topics[' + i + '] empty'));
const htItems = registry.byId['hot-topics-list']
  ? registry.byId['hot-topics-list'].children.length : 0;
chk(htItems === data.hot_topics.length, 'hot-topics-list items mismatch');

// every id script.js touches must exist in index.html
const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
[...src.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]).forEach(id =>
  chk(html.includes('id="' + id + '"'), 'index.html missing id=' + id));

console.log('renderer errors:', errors.length ? errors : 'none');
console.log('overview rows rendered:', ovRows, '/', data.overview.length);
console.log('skills table rows:', skillRows, '| badge:', registry.byId['skills-count'] && registry.byId['skills-count'].textContent);
console.log('problems badge:', registry.byId['problems-count'] && registry.byId['problems-count'].textContent);
console.log('hot topics items:', htItems);

if (fail.length) {
  console.log('\n=== WALK TEST FAILED (' + fail.length + ') ===');
  fail.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('\n=== WALK TEST PASSED ===');
