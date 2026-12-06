// Hermes Weekly Report Renderer
// Loads data.json, renders 6 sections. Vanilla JS, no deps.

async function loadData() {
  // ?week=<end-date> → load that week's archive snapshot; any failure → fall back to latest
  const params = new URLSearchParams(location.search);
  const week = params.get('week');
  if (week) {
    try {
      const res = await fetch(`archive/data-${week}.json`, { cache: 'no-store' });
      if (res.ok) return res.json();
      console.warn(`archive for ${week} not found (HTTP ${res.status}), falling back to latest`);
    } catch (e) {
      console.warn('archive fetch failed, falling back to latest:', e);
    }
  }
  const res = await fetch('data.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`data.json fetch failed: ${res.status}`);
  return res.json();
}

// ===== Archive week navigation (2026-12-06: 历史周报可查) =====
// URL: ?week=2026-12-06 → load archive/data-<week>.json instead of data.json
const ARCHIVE_INDEX_URL = 'archive/index.json';

async function initWeekNav(currentEnd) {
  const sel = document.getElementById('week-select');
  const banner = document.getElementById('archive-banner');
  let weeks = [];
  try {
    const res = await fetch(ARCHIVE_INDEX_URL, { cache: 'no-store' });
    if (res.ok) weeks = await res.json();
  } catch (e) { /* archive not available — leave selector empty */ }
  if (!Array.isArray(weeks) || weeks.length === 0) { sel.closest('.week-nav').style.display = 'none'; return; }

  const params = new URLSearchParams(location.search);
  const asked = params.get('week');

  for (const w of weeks) {
    const opt = document.createElement('option');
    opt.value = w.end;
    opt.textContent = w.range;
    sel.appendChild(opt);
  }

  // isArchive = asked week differs from the LATEST week (weeks[0]), not the loaded data
  const latestEnd = weeks[0] && weeks[0].end;
  const actuallyLoadedAsked = asked && currentEnd && asked === currentEnd;
  const isArchive = actuallyLoadedAsked && latestEnd && asked !== latestEnd;
  if (asked) {
    const known = weeks.find(w => w.end === asked);
    if (known && actuallyLoadedAsked) sel.value = asked;
    if (!actuallyLoadedAsked) {
      // archive fetch failed in loadData → fell back to latest; tell the truth
      banner.innerHTML = '';
      banner.appendChild(el('div', { class: 'archive-banner-inner' }, [
        el('span', { text: `⚠️ 找不到 ${asked} 这一周的归档 — 已回退显示最新周` }),
        el('a', { class: 'back-latest', href: location.pathname, text: '清除参数 →' }),
      ]));
      banner.style.display = 'block';
    } else if (isArchive) {
      banner.innerHTML = '';
      banner.appendChild(el('div', { class: 'archive-banner-inner' }, [
        el('span', { text: `🗂 历史归档 — 你正在看 ${known ? known.range : asked} 这一周（非最新）` }),
        el('a', { class: 'back-latest', href: location.pathname, text: '回到最新周 →' }),
      ]));
      banner.style.display = 'block';
    }
  }

  sel.addEventListener('change', () => {
    const v = sel.value;
    const latest = weeks[0] && weeks[0].end;
    location.href = (v === latest) ? location.pathname : `${location.pathname}?week=${v}`;
  });
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function renderMeta(meta) {
  document.title = meta.title || 'Hermes 团队周报';
  document.getElementById('report-title').textContent = meta.title || 'Hermes 团队周报';
  document.getElementById('date-range').textContent = meta.date_range || '';

  const s = meta.summary || {};
  const parts = [];
  if (s.total_sessions) parts.push(`${s.total_sessions} sessions`);
  if (s.profiles_active) parts.push(`${s.profiles_active} profiles`);
  if (s.real_projects) parts.push(`${s.real_projects} 项目`);
  if (s.rolling_projects) parts.push(`${s.rolling_projects} 滚动`);
  if (s.real_problems) parts.push(`${s.real_problems} 真问题`);
  if (s.new_skills_count) parts.push(`${s.new_skills_count} 新 skill`);
  document.getElementById('meta-summary').textContent = parts.join(' · ');
}

// Profile tag helper (2026-12-06: fei 要求每个 item 显示所属 profile)
function ptag(profile) {
  if (!profile) return null;
  return el('span', { class: `ptag ${String(profile).trim()}`, text: `@${profile}` });
}

function renderOverview(rows) {
  const tbody = document.querySelector('#overview-table tbody');
  tbody.innerHTML = '';
  for (const r of rows) {
    tbody.appendChild(el('tr', {}, [
      el('td', {}, [ptag(r.profile)]),
      el('td', { text: String(r.sessions), class: 'num' }),
      el('td', { text: r.focus }),
    ]));
  }
}

function renderRealProjects(projects) {
  document.getElementById('real-projects-count').textContent = String(projects.length);
  const root = document.getElementById('real-projects');
  root.innerHTML = '';
  for (const p of projects) {
    const card = el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [
        el('span', { text: p.phase_emoji || '📌' }),
        el('span', { text: p.name }),
        el('span', { class: `badge ${p.active_status}`, text: p.active_status }),
        ptag(p.owner_profile),
      ]),
      el('div', { class: 'card-desc', text: p.description }),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: 'phase' }),
        el('span', { class: 'value phase', text: p.phase }),
      ]),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: 'last' }),
        el('span', { class: 'value', text: p.last_active }),
      ]),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: 'progress' }),
        el('span', { class: 'value', text: p.progress }),
      ]),
      p.problem ? el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: '问题' }),
        el('span', { class: 'value', text: p.problem }),
      ]) : null,
      p.solution ? el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: '方案' }),
        el('span', { class: 'value', text: p.solution }),
      ]) : null,
    ]);
    root.appendChild(card);
  }
}

function renderRolling(projects) {
  document.getElementById('rolling-count').textContent = String(projects.length);
  const root = document.getElementById('rolling-projects');
  root.innerHTML = '';
  for (const p of projects) {
    const card = el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [
        el('span', { text: '🔁' }),
        el('span', { text: p.name }),
        el('span', { class: `badge ${p.active_status}`, text: p.active_status }),
        ptag(p.owner_profile),
      ]),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: '进展' }),
        el('span', { class: 'value', text: p.progress }),
      ]),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: '问题' }),
        el('span', { class: 'value', text: p.problem }),
      ]),
      el('div', { class: 'card-row' }, [
        el('span', { class: 'label', text: '方案' }),
        el('span', { class: 'value', text: p.solution }),
      ]),
    ]);
    root.appendChild(card);
  }
}

function renderProblems(rows) {
  document.getElementById('problems-count').textContent = String(rows.length);
  const tbody = document.querySelector('#problems-table tbody');
  tbody.innerHTML = '';
  for (const r of rows) {
    const cls = (r.priority || '').toLowerCase();
    tbody.appendChild(el('tr', {}, [
      el('td', {}, [el('span', { class: `prio ${cls}`, text: r.priority })]),
      el('td', { text: r.project, class: 'mono' }),
      el('td', {}, [ptag(r.profile || r.owner_profile)]),
      el('td', { text: r.issue }),
      el('td', { text: r.solution }),
      el('td', { text: r.time, class: 'mono' }),
    ]));
  }
}

function renderSkills(skillsObj) {
  // 新 shape (2026-09-06+): { total_new, total_patched, bulk_events:[], all_skills_by_category:{} }
  // 旧 shape: { "类别": {category, count, trigger, impact}, ... }
  const total = skillsObj.total_new ?? Object.entries(skillsObj).reduce((s, [, v]) => s + (v.count || 0), 0);
  document.getElementById('skills-count').textContent = String(total);
  const tbody = document.querySelector('#skills-table tbody');
  tbody.innerHTML = '';

  if (skillsObj.all_skills_by_category) {
    // 新 shape: 每类别一行, skills 列在第二列逐行列出 (skill @profile · date)
    for (const [cat, skills] of Object.entries(skillsObj.all_skills_by_category)) {
      const skillLines = skills.map(s => `${s.skill} <span class="mono dim">@${s.profile || '?'} · ${s.mtime || ''}</span>`).join('<br>');
      tbody.appendChild(el('tr', {}, [
        el('td', { text: cat, class: 'mono' }),
        el('td', { html: skillLines }),
        el('td', { text: String(skills.length), class: 'num' }),
        el('td', { text: (skillsObj.bulk_events || []).filter(b => b.purpose && b.skills && b.skills.some(x => skills.some(s => s.skill === x))).map(b => b.purpose).join('；') || '—' }),
      ]));
    }
  } else {
    // 旧 shape 兼容
    for (const [key, v] of Object.entries(skillsObj)) {
      tbody.appendChild(el('tr', {}, [
        el('td', { text: v.category, class: 'mono' }),
        el('td', { text: String(v.count), class: 'num' }),
        el('td', { text: v.trigger }),
        el('td', { text: v.impact }),
      ]));
    }
  }
}

function renderHotTopics(items) {
  const ul = document.getElementById('hot-topics-list');
  ul.innerHTML = '';
  for (const t of items) {
    ul.appendChild(el('li', { text: t }));
  }
}

(async function main() {
  try {
    const data = await loadData();
    if (data.meta) {
      renderMeta(data.meta);
      // week nav needs currentEnd from meta.date_range (non-blocking)
      const m = (data.meta.date_range || '').match(/(\d{4}-\d{2}-\d{2})\s*$/);
      initWeekNav(m ? m[1] : null).catch(e => console.warn('week-nav init failed:', e));
    }
    if (Array.isArray(data.overview)) renderOverview(data.overview);
    if (Array.isArray(data.real_projects)) renderRealProjects(data.real_projects);
    if (Array.isArray(data.rolling_projects)) renderRolling(data.rolling_projects);
    if (Array.isArray(data.problems)) renderProblems(data.problems);
    if (data.new_skills) renderSkills(data.new_skills);
    if (Array.isArray(data.hot_topics)) renderHotTopics(data.hot_topics);
  } catch (e) {
    document.body.innerHTML = `<div style="padding:40px;color:#ef4444;font-family:monospace;">❌ Render failed: ${e.message}<br><br>检查 data.json 是否存在且有效 JSON</div>`;
    console.error(e);
  }
})();
