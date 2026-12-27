// server.js에서 가져온 자료 검사와 현황판 자료 만들기
const Shared = (() => {
function clean(body) {
  if (!body || !Array.isArray(body.players) || !Array.isArray(body.pairs)) return '명단 형식이 올바르지 않습니다.';
  if (!Array.isArray(body.levels) || !Array.isArray(body.rounds) || !body.settings) return '페이지가 예전 버전입니다. 새로고침하세요.';
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!int(body.levels.length, 1, 20)) return '레벨은 1~20단계여야 합니다.';
  const levels = [];
  for (const l of body.levels) {
    if (typeof l?.name !== 'string' || typeof l.meaning !== 'string' || l.name.length > 20 || l.meaning.length > 100) return '레벨 이름은 20자, 설명은 100자까지입니다.';
    if (typeof l.easy !== 'boolean') return '페이지가 예전 버전입니다. 새로고침하세요.';
    levels.push({ name: l.name.trim(), meaning: l.meaning.trim(), easy: l.easy });
  }
  if (!int(body.settings.target, 5, 50) || !int(body.settings.courts, 1, 12)) return '내기 점수나 코트 수가 올바르지 않습니다.';
  const { target, courts, fx, recordsPublic, finale, ended, stopped, staff, together, fixed } = body.settings;
  const bool = v => typeof v === 'boolean';
  if (![fx, recordsPublic, finale, ended, stopped].every(bool) || !Array.isArray(staff) || !Array.isArray(together) || !Array.isArray(fixed)) return '페이지가 예전 버전입니다. 새로고침하세요.';
  const settings = { target, courts, fx, recordsPublic, finale, ended, stopped };
  if (body.players.length > 300) return '인원이 너무 많습니다.';
  const ids = new Set(), names = new Set(), players = [];
  for (const p of body.players) {
    const name = typeof p?.name === 'string' ? p.name.trim() : '';
    if (!name || name.length > 20) return '이름은 1~20자여야 합니다.';
    if (names.has(name)) return `이름이 중복됩니다: ${name}`;
    if (typeof p.id !== 'string' || !p.id || p.id.length > 50 || ids.has(p.id)) return '회원 ID가 올바르지 않습니다.';
    if (p.level !== null && !int(p.level, 1, levels.length)) return `레벨은 1~${levels.length}이어야 합니다: ${name}`;
    if ('style' in p) return '페이지가 예전 버전입니다. 새로고침하세요.';
    if (![p.front, p.back].every(v => Number.isInteger(v) && Math.abs(v) <= 2)) return `전위, 후위 조정은 -2~+2여야 합니다: ${name}`;
    if (![null, 'blue', 'white'].includes(p.team)) return `팀 정보가 올바르지 않습니다: ${name}`;
    if (!bool(p.out)) return '페이지가 예전 버전입니다. 새로고침하세요.';
    ids.add(p.id); names.add(name);
    players.push({ id: p.id, name, level: p.level, front: p.front, back: p.back, team: p.team, present: p.present === true, out: p.out, extra: p.extra === true });
  }
  settings.staff = [...new Set(staff.filter(id => ids.has(id)))];
  settings.together = together.filter(x => Array.isArray(x) && x.length === 2 && x[0] !== x[1] && x.every(id => ids.has(id))).slice(0, 50).map(x => [...x]);
  settings.fixed = fixed.filter(x => Array.isArray(x) && x.length === 4 && new Set(x).size === 4 && x.every(id => ids.has(id))).slice(0, 20).map(x => [...x]);
  const seen = new Set(), pairs = [];
  for (const c of body.pairs) {
    const key = [c?.a, c?.b].sort().join('|');
    if (!ids.has(c?.a) || !ids.has(c?.b) || c.a === c.b || seen.has(key) || ![1, -1].includes(c.bonus)) return '궁합 정보가 올바르지 않습니다.';
    seen.add(key);
    pairs.push({ a: c.a, b: c.b, bonus: c.bonus });
  }
  if (body.rounds.length > 200) return '라운드가 너무 많습니다.';
  const rounds = [], matchIds = new Set();
  for (const x of body.rounds) {
    if (!int(x?.target, 5, 50) || !Array.isArray(x.matches) || !int(x.matches.length, 1, 12) || !Array.isArray(x.pulled) || !x.pulled.every(id => ids.has(id))) return '라운드 정보가 올바르지 않습니다.';
    const matches = [];
    for (const m of x.matches) {
      const used = new Set(); // 먼저 끝난 사람이 같은 라운드의 다른 경기에 대신 들어갈 수 있어, 한 경기 안에서만 중복을 막는다
      for (const side of [m?.blue, m?.white]) {
        if (!Array.isArray(side) || side.length !== 2) return '대진 정보가 올바르지 않습니다.';
        for (const id of side) { if (!ids.has(id) || used.has(id)) return '대진 정보가 올바르지 않습니다.'; used.add(id); }
      }
      if (!Array.isArray(m.score) || m.score.length !== 2 || !m.score.every(v => v === null || int(v, 0, 99))) return '점수가 올바르지 않습니다.';
      if (typeof m.id !== 'string' || !m.id || m.id.length > 30 || matchIds.has(m.id) || !int(m.court, 0, 12) || !bool(m.double) || !bool(m.on)) return '대진 정보가 올바르지 않습니다.';
      if (!int(m.seq, 0, 1e6)) return '페이지가 예전 버전입니다. 새로고침하세요.';
      matchIds.add(m.id);
      matches.push({ id: m.id, court: m.court, seq: m.seq, blue: [...m.blue], white: [...m.white], score: [...m.score], double: m.double, on: m.on });
    }
    rounds.push({ target: x.target, pulled: [...new Set(x.pulled)], matches });
  }
  return { settings, levels, players, pairs, rounds };
}

function boardView(d) {
  const name = Object.fromEntries(d.players.map(p => [p.id, p.name])), list = Engine.records(d);
  const team = t => d.players.filter(p => p.present && !p.out && p.team === t).map(p => p.name).sort((a, b) => a.localeCompare(b, 'ko'));
  const view = ({ m, no, k }) => ({ id: m.id, no, k, court: m.court, blue: m.blue.map(i => name[i]), white: m.white.map(i => name[i]), score: m.score, double: m.double, on: !!m.on });
  const next = Engine.waiting(d), queued = new Set(next.flatMap(x => [...x.m.blue, ...x.m.white]));
  return {
    event: d.event, rev: d.rev,
    target: d.settings.target, fx: d.settings.fx, finale: d.settings.finale, ended: !!d.settings.ended, ...Engine.totals(d.rounds),
    teams: { blue: team('blue'), white: team('white') },
    courts: Engine.onCourts(d.rounds).map(view), next: next.map(x => ({ ...view(x), ok: x.ok })),
    resting: Engine.resting(d).filter(p => !queued.has(p.id)).map(p => ({ name: p.name, team: p.team })),
    records: d.settings.recordsPublic || d.settings.ended ? list : null, honors: d.settings.recordsPublic || d.settings.ended ? Engine.honors(list) : []
  };
}

// 누구나 읽는 자료. 레벨, 전후위 조정, 궁합, 같은 편 조건, 꼭 만들 경기, 왕초보 기준, 불참자와 제외 표시를 뺀다. names: 참석자 이름(가나다순)
function openView(d) {
  const used = new Set(d.rounds.flatMap(r => r.matches.flatMap(m => [...m.blue, ...m.white]))), on = p => p.present && !p.out;
  return {
    event: d.event, settings: { ...d.settings, together: [], fixed: [] }, levels: [{ name: '', meaning: '', easy: false }], pairs: [],
    names: d.players.filter(p => p.present).map(p => p.name).sort((a, b) => a.localeCompare(b, 'ko')),
    players: d.players.filter(p => used.has(p.id) || (on(p) && p.team && p.level)).map(p => ({ id: p.id, name: p.name, level: 1, front: 0, back: 0, team: p.team, present: on(p), out: false, extra: false })),
    rounds: d.rounds.map(r => ({ target: r.target, pulled: r.pulled.filter(id => used.has(id)), matches: r.matches.map(m => ({ ...m, score: [null, null] })) }))
  };
}
return { clean, boardView, openView };
})();
