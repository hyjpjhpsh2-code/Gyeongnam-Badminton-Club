// 팀 나누기와 대진 계산. 화면과 무관한 순수 계산만 둔다.
const Engine = (() => {
  const CARE = 8; // 왕초보와 처음 뛰는 부담. 같은 파트너 반복(12)보다 작고, 두 번째부터는 3배, 5배로 커진다
  const front = p => p.level + p.front;
  const back = p => p.level + p.back;
  const value = p => (front(p) + back(p)) / 2;
  const avg = (list, f) => list.length ? list.reduce((s, p) => s + f(p), 0) / list.length : 0;
  const key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // 두 사람이 한 조일 때 전력: 잘하는 자리 배치 70%, 자리가 바뀐 배치 30%, 궁합 보정
  function pairPower(a, b, bonus = 0) {
    const x = front(a) + back(b), y = front(b) + back(a);
    return 0.7 * Math.max(x, y) + 0.3 * Math.min(x, y) + bonus;
  }

  // 두 사람이 같은 팀이어야 하는지(참), 상대 팀이어야 하는지(거짓)를 [사람, 사람, 같은 팀] 목록으로 만든다
  const sideLinks = (together, fixed) => [...together.map(([a, b]) => [a, b, true]), ...fixed.flatMap(([a, b, c, d]) => [[a, b, true], [c, d, true], [a, c, false], [a, d, false], [b, c, false], [b, d, false]])];
  // 조건끼리 어긋나 어떻게 나눠도 지킬 수 없으면 참
  function clash(together, fixed) {
    const links = sideLinks(together, fixed), side = new Map();
    for (const [start] of links) {
      if (side.has(start)) continue;
      side.set(start, true);
      for (const list = [start]; list.length;) {
        const p = list.pop();
        for (const [a, b, same] of links) {
          if (a !== p && b !== p) continue;
          const q = a === p ? b : a, want = side.get(p) === same;
          if (!side.has(q)) { side.set(q, want); list.push(q); } else if (side.get(q) !== want) return true;
        }
      }
    }
    return false;
  }

  // 인원을 반으로 나누고 종합, 전위, 후위 평균과 실력 분포가 비슷해지도록 맞바꾼다
  // together: 같은 팀이어야 하는 두 사람 목록, fixed: 꼭 만들 경기 [a, b, c, d] 목록 (a, b 대 c, d)
  function splitTeams(players, together = [], fixed = []) {
    const half = Math.floor(players.length / 2) + (players.length % 2 && Math.random() < 0.5 ? 1 : 0);
    const mean = avg(players, value);
    const spread = p => (value(p) - mean) ** 2;
    const links = sideLinks(together, fixed).map(([x, y, same]) => [players.find(p => p.id === x), players.find(p => p.id === y), same]).filter(([x, y]) => x && y);
    const cost = (a, b) => 100 * links.filter(([x, y, same]) => (a.includes(x) === a.includes(y)) !== same).length + 4 * Math.abs(avg(a, value) - avg(b, value)) + Math.abs(avg(a, front) - avg(b, front))
      + Math.abs(avg(a, back) - avg(b, back)) + 0.3 * Math.abs(avg(a, spread) - avg(b, spread));
    const found = [];
    for (let t = 0; t < 25; t++) {
      const all = shuffle(players), a = all.slice(0, half), b = all.slice(half);
      let now = cost(a, b);
      for (let better = true; better;) {
        better = false;
        for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
          [a[i], b[j]] = [b[j], a[i]];
          const c = cost(a, b);
          if (c < now - 1e-9) { now = c; better = true; } else [a[i], b[j]] = [b[j], a[i]];
        }
      }
      found.push({ now, a, b });
    }
    // 거의 똑같이 좋은 결과 중 하나를 골라, 다시 누르면 다른 팀이 나오게 한다
    const min = Math.min(...found.map(f => f.now));
    const best = shuffle(found.filter(f => f.now <= min + 0.05))[0];
    return { blue: best.a.map(p => p.id), white: best.b.map(p => p.id) };
  }

  function history(rounds) {
    const games = {}, partner = {}, foe = {}, add = (o, k) => o[k] = (o[k] || 0) + 1;
    for (const r of rounds) for (const m of r.matches) {
      for (const id of [...m.blue, ...m.white]) add(games, id);
      add(partner, key(...m.blue)); add(partner, key(...m.white));
      for (const a of m.blue) for (const b of m.white) add(foe, key(a, b));
    }
    return { games, partner, foe };
  }

  // 대진에서 빠져 쉬게 된 뒤 아직 못 뛴 사람. 다음 대진에 가장 먼저 넣는다
  function firsts(rounds) {
    const set = new Set();
    for (const r of rounds) { for (const m of r.matches) for (const id of [...m.blue, ...m.white]) set.delete(id); for (const id of r.pulled) set.add(id); }
    return set;
  }

  // 왕초보(easy 표시가 있는 레벨)와 한 경기에 들어간 횟수. 파트너든 상대든 1회로 센다
  function care(d, rounds = d.rounds) {
    const easy = new Set(d.players.filter(p => p.level && d.levels[p.level - 1].easy).map(p => p.id)), count = {};
    for (const r of rounds) for (const m of r.matches) {
      const ids = [...m.blue, ...m.white];
      if (ids.some(id => easy.has(id))) for (const id of ids) if (!easy.has(id)) count[id] = (count[id] || 0) + 1;
    }
    return { easy, count };
  }

  /* ---------- 현장 조건: 운영진 휴식, 한 번은 같은 편 ---------- */
  // 참석한 운영진과, 동시에 뛸 수 있는 최대 인원. 한 명은 늘 코트 밖에서 진행을 맡는다
  function crew(d) {
    const set = new Set((d.settings.staff || []).filter(id => d.players.some(p => p.id === id && p.present && !p.out)));
    return { set, max: set.size ? set.size - 1 : Infinity };
  }
  const staffIn = (set, matches) => matches.reduce((n, m) => n + [...m.blue, ...m.white].filter(id => set.has(id)).length, 0);
  // 한 라운드나 지금 코트에 운영진이 모두 들어가 있는지
  function crewShort(d) {
    const { set, max } = crew(d);
    return staffIn(set, playing(d.rounds).map(x => x.m)) > max || d.rounds.some(r => staffIn(set, r.matches.filter(m => !scored(m))) > max);
  }
  // 한 번은 같은 편으로 뛰어야 하는데 아직 못 뛴 두 사람
  function musts(d, rounds = d.rounds) {
    const { partner } = history(rounds);
    return (d.settings.together || []).filter(([a, b]) => !partner[key(a, b)] && [a, b].every(id => d.players.some(p => p.id === id)));
  }
  // 꼭 만들 경기 가운데 아직 대진에 없는 것. 청백은 가리지 않는다
  const matchKey = (a, b, c, d) => { const x = key(a, b), y = key(c, d); return x < y ? x + '/' + y : y + '/' + x; };
  function fixtures(d, rounds = d.rounds) {
    const seen = new Set(rounds.flatMap(r => r.matches.map(m => matchKey(...m.blue, ...m.white))));
    return (d.settings.fixed || []).filter(f => !seen.has(matchKey(...f)));
  }
  // 네 사람이 모두 뛸 수 있고 두 명씩 서로 다른 팀이면 청팀을 앞에 둔 네 사람을, 아니면 null을 돌려준다
  function seat(players, four) {
    const [a, b, c, d] = four.map(id => players.find(p => p.id === id));
    if (!a || !b || !c || !d || a.team !== b.team || c.team !== d.team || a.team === c.team) return null;
    return a.team === 'blue' ? [a, b, c, d] : [c, d, a, b];
  }
  // 대진을 짤 때 넘기는 조건. keep: 같은 라운드에 그대로 두는 경기, live: 지금 코트에 있는 경기
  const plan = (d, rounds, keep = [], live = playing(d.rounds).map(x => x.m)) => ({ staff: crew(d), musts: musts(d, [...rounds, { matches: keep }]), fixed: fixtures(d, [...rounds, { matches: keep }]), keep, live });

  // 네 사람을 한 코트에 넣었을 때의 나쁨 점수: 전력 차, 파트너 반복, 상대 반복, 파트너끼리 실력 차, 왕초보와 뛰는 부담
  function judge(pairs, h, { easy, count }, must = []) {
    const want = new Set(must.map(x => key(...x)));
    const bonus = Object.fromEntries(pairs.map(x => [key(x.a, x.b), x.bonus])), memo = {};
    const side = (a, b) => {
      const k = key(a.id, b.id);
      return memo[k] ??= {
        power: pairPower(a, b, bonus[k]),
        bad: (want.has(k) ? -1000 : 0) + 12 * (h.partner[k] || 0) + 1.5 * Math.max(0, Math.abs(value(a) - value(b)) - 4) ** 2
      };
    };
    // 이미 왕초보와 뛴 사람일수록 부담이 커진다. 왕초보끼리 한 경기에 모이면 부담을 지는 사람이 줄어든다
    const load = list => list.some(p => easy.has(p.id)) ? list.reduce((s, p) => s + (easy.has(p.id) ? 0 : CARE * (2 * (count[p.id] || 0) + 1)), 0) : 0;
    const met = (a, b) => easy.has(a.id) && easy.has(b.id) ? 0 : (h.foe[key(a.id, b.id)] || 0) ** 2;
    return (a, b, c, d) => {
      const s = side(a, b), t = side(c, d);
      return 2 * (s.power - t.power) ** 2 + s.bad + t.bad + 1.5 * (met(a, c) + met(a, d) + met(b, c) + met(b, d)) + load([a, b, c, d]);
    };
  }

  // 한 라운드를 짠다. 아직 안 나온 '꼭 만들 경기'를 먼저 넣고 나머지 코트를 채운다. 한 사람은 한 라운드에 한 번만 뛰므로 겹치면 다음 라운드로 미룬다
  function drawRound(players, pairs, rounds, courts, cared, { fixed = [], ...plan } = {}) {
    const { staff, keep = [], live = [] } = plan, picked = [], used = new Set();
    for (const f of fixed) {
      const four = picked.length < courts && !f.some(id => used.has(id)) && seat(players, f);
      if (!four) continue;
      const m = newMatch(...four);
      if (staffIn(staff.set, [...keep, ...picked, m]) > staff.max) continue;
      picked.push(m); f.forEach(id => used.add(id));
    }
    if (!picked.length) return fill(players, pairs, rounds, courts, cared, plan);
    const rest = picked.length < courts ? fill(players.filter(p => !used.has(p.id)), pairs, rounds, courts - picked.length, cared, { ...plan, keep: [...keep, ...picked] }) : [];
    // 네 명이 모두 비어 있는 경기를 앞에 둬 빈 코트에 바로 들어가게 한다
    const busy = new Set(live.flatMap(m => [...m.blue, ...m.white])), free = m => ![...m.blue, ...m.white].some(id => busy.has(id));
    return [...picked.filter(free), ...rest, ...picked.filter(m => !free(m))];
  }
  // 조건에 맞춰 코트를 채운다. 적게 뛴 사람, 직전 라운드에 쉰 사람 순으로 넣는다
  // 앞 라운드가 진행 중이면(live) 첫 경기는 지금 비어 있는 사람끼리 짜서 빈 코트에 바로 들어가게 한다
  const WAIT = 5; // 네 사람이 서로 다른 코트에서 올수록 오래 기다리므로, 코트 하나가 늘 때마다 더하는 부담
  function fill(players, pairs, rounds, courts, cared, { staff = { set: new Set(), max: Infinity }, musts = [], keep = [], live = [] } = {}) {
    const teams = ['blue', 'white'].map(t => players.filter(p => p.team === t));
    const h = history(rounds), four = judge(pairs, h, cared, musts), first = firsts(rounds), crewOf = list => list.filter(p => staff.set.has(p.id)).length;
    const last = new Set((rounds.at(-1)?.matches || []).flatMap(m => [...m.blue, ...m.white]));
    const forced = new Set(musts.map(two => two.map(id => players.find(p => p.id === id))).filter(([a, b]) => a && b && a.team === b.team).flat().map(p => p.id));
    const order = p => forced.has(p.id) ? -2 : first.has(p.id) ? -1 : (h.games[p.id] || 0) * 2 + (last.has(p.id) ? 1 : 0);
    const max = staff.max - staffIn(staff.set, keep), at = new Map(live.flatMap((m, i) => [...m.blue, ...m.white].map(id => [id, i])));
    const room = staff.max - staffIn(staff.set, live);
    // 팀마다 뛸 사람을 고른다. 운영진이 모두 뽑히면 많이 뛴 운영진부터 쉬는 사람과 바꾼다. 바꿀 사람이 없으면 null
    // safe: 이번에 같은 편으로 묶을 두 사람은 빼지 않는다
    const choose = (n, safe) => {
      const lines = teams.map(team => shuffle(team).sort((x, y) => order(x) - order(y))), on = lines.map(l => l.slice(0, 2 * n)), off = lines.map(l => l.slice(2 * n));
      while (crewOf(on.flat()) > max) {
        const out = shuffle(on.flat()).filter(p => staff.set.has(p.id) && !(safe && forced.has(p.id))).sort((x, y) => order(y) - order(x)).find(p => off[p.team === 'blue' ? 0 : 1].some(q => !staff.set.has(q.id)));
        if (!out) return null;
        const t = out.team === 'blue' ? 0 : 1, sub = off[t].find(q => !staff.set.has(q.id));
        on[t][on[t].indexOf(out)] = sub; off[t].splice(off[t].indexOf(sub), 1);
      }
      return on.map(shuffle);
    };
    const now = list => list.every(p => !at.has(p.id)) && crewOf(list) <= room; // 지금 바로 들어갈 수 있는 네 사람
    const courtCost = (B, W, i) => { const list = [B[2 * i], B[2 * i + 1], W[2 * i], W[2 * i + 1]]; return four(...list) + WAIT * Math.max(0, new Set(list.map(p => at.get(p.id)).filter(x => x !== undefined)).size - 1); };
    const head = (B, W) => now([B[0], B[1], W[0], W[1]]);
    for (const safe of forced.size ? [true, false] : [false]) for (let n = Math.min(courts, ...teams.map(t => Math.floor(t.length / 2))); n > 0; n--) {
      let best = null;
      for (let t = 0; t < 120; t++) {
        const squad = choose(n, safe);
        if (!squad) break;
        const [B, W] = squad;
        if (live.length) for (const S of [B, W]) S.sort((x, y) => at.has(x.id) - at.has(y.id) || staff.set.has(x.id) - staff.set.has(y.id));
        const lead = live.length > 0 && head(B, W);
        const costs = Array.from({ length: n }, (_, i) => courtCost(B, W, i));
        for (let better = true; better;) {
          better = false;
          for (const S of [B, W]) for (let i = 0; i < 2 * n; i++) for (let j = i + 1; j < 2 * n; j++) {
            const p = i >> 1, q = j >> 1;
            if (p === q) continue;
            [S[i], S[j]] = [S[j], S[i]];
            const x = courtCost(B, W, p), y = courtCost(B, W, q);
            if (x + y < costs[p] + costs[q] - 1e-9 && (p || !lead || head(B, W))) { costs[p] = x; costs[q] = y; better = true; }
            else [S[i], S[j]] = [S[j], S[i]];
          }
        }
        const total = costs.reduce((a, b) => a + b, 0) + (live.length && !lead ? 1e5 : 0);
        if (!best || total < best.total) best = { total, B: [...B], W: [...W] };
      }
      if (best) return Array.from({ length: n }, (_, i) => newMatch(best.B[2 * i], best.B[2 * i + 1], best.W[2 * i], best.W[2 * i + 1]));
    }
    return [];
  }
  const newMatch = (a, b, c, d) => ({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), court: 0, seq: 0,
    blue: [a.id, b.id], white: [c.id, d.id], score: [null, null], double: false, on: false
  });

  // 한 경기만 다시 짠다. players: 이 경기에 들어갈 수 있는 사람, avoid: 피할 직전 구성
  function drawOne(players, pairs, rounds, cared, avoid = null, { staff = { set: new Set(), max: Infinity }, musts = [], fixed = [], keep = [], live = [], fits = () => true } = {}) {
    const h = history(rounds), four = judge(pairs, h, cared, musts), first = firsts(rounds), g = p => h.games[p.id] || 0;
    const [B, W] = ['blue', 'white'].map(t => {
      const team = players.filter(p => p.team === t), min = Math.min(...team.map(g)), list = [];
      const wait = p => first.has(p.id) ? -100 : 15 * (g(p) - min); // 많이 뛴 사람은 뒤로
      for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++)
        list.push({ a: team[i], b: team[j], wait: (musts.some(x => key(...x) === key(team[i].id, team[j].id)) ? -1000 : 0) + wait(team[i]) + wait(team[j]) });
      return list.sort((x, y) => x.wait - y.wait).slice(0, 80);
    });
    const old = avoid && key(...avoid.blue) + '/' + key(...avoid.white);
    const max = staff.max - Math.max(staffIn(staff.set, keep), staffIn(staff.set, live)), crewOf = x => staff.set.has(x.a.id) + staff.set.has(x.b.id);
    for (const f of fixed) {
      const four = seat(players, f), m = four && newMatch(...four);
      if (m && staffIn(staff.set, [m]) <= max && !(avoid && matchKey(...f) === matchKey(...avoid.blue, ...avoid.white))) return m;
    }
    let best = null;
    for (const x of B) for (const y of W) {
      if (crewOf(x) + crewOf(y) > max) continue;
      if (old === key(x.a.id, x.b.id) + '/' + key(y.a.id, y.b.id)) continue;
      if (!fits([x.a.id, x.b.id], [y.a.id, y.b.id])) continue;
      const cost = x.wait + y.wait + four(x.a, x.b, y.a, y.b) + Math.random() * 8;
      if (!best || cost < best.cost) best = { cost, x, y };
    }
    return best ? newMatch(best.x.a, best.x.b, best.y.a, best.y.b) : null;
  }

  /* ---------- 진행 상황 (화면, 현황판, 서버가 함께 쓴다) ---------- */
  const scored = m => m.score[0] !== null && m.score[1] !== null;
  // 경기 상태: 순서 대기(court 0) → 경기 대기(코트 배정, on 거짓) → 경기 중(on 참) → 종료(점수 있음). seq는 코트에 들어간 순서
  const all = rounds => rounds.flatMap((r, i) => r.matches.map((m, k) => ({ r, m, no: i + 1, k: k + 1 })));
  const playing = rounds => all(rounds).filter(x => x.m.court && !scored(x.m)).sort((a, b) => a.m.court - b.m.court);
  const queue = rounds => all(rounds).filter(x => !x.m.court && !scored(x.m));
  // 코트마다 보여줄 경기: 경기 중이면 그 경기, 비었으면 마지막에 끝난 경기
  function onCourts(rounds) {
    const last = new Map();
    for (const x of all(rounds)) if (x.m.court) {
      const y = last.get(x.m.court);
      if (!y || (scored(y.m) && !scored(x.m)) || (scored(y.m) === scored(x.m) && x.m.seq > y.m.seq)) last.set(x.m.court, x);
    }
    return [...last.values()].sort((a, b) => a.m.court - b.m.court);
  }
  // 코트가 비었는데 기다리는 대진마다 뛰고 있는 사람이 끼어 있을 때, 코트에 안 들어간 대진을 다시 짜서 하나는 바로 넣을 수 있게 한다
  // 꼭 만들 경기, 한 번은 같은 편으로 묶은 경기, 점수 2배로 정한 경기는 그대로 둔다. 같은 파트너 세 번째, 같은 네 명 두 번째가 되는 대진은 만들지 않는다
  // dry: 바꾸지 않고 다시 짤 수 있는지만 본다. 바꿨으면 그 라운드를, 못 바꾸면 null을 돌려준다
  function refill(d, dry = false) {
    const ids = m => [...m.blue, ...m.white], who = list => list.flatMap(ids), live = playing(d.rounds).map(x => x.m), busy = new Set(who(live));
    const must = new Set((d.settings.fixed || []).map(f => matchKey(...f))), waits = m => !m.court && !scored(m), { partner } = history(d.rounds);
    const once = new Set((d.settings.together || []).map(x => key(...x)).filter(k => partner[k] === 1));
    const lock = m => m.double || must.has(matchKey(...m.blue, ...m.white)) || once.has(key(...m.blue)) || once.has(key(...m.white));
    const limit = rounds => {
      const { partner } = history(rounds), seen = new Set(rounds.flatMap(r => r.matches.map(m => ids(m).sort().join())));
      return (b, w) => (partner[key(...b)] || 0) < 2 && (partner[key(...w)] || 0) < 2 && !seen.has([...b, ...w].sort().join());
    };
    for (const [i, r] of d.rounds.entries()) {
      const old = r.matches.filter(m => waits(m) && !lock(m));
      if (!old.length) continue;
      const keep = r.matches.filter(m => !old.includes(m)), open = keep.filter(m => !scored(m)), into = (...more) => d.rounds.map(x => x === r ? { ...r, matches: [...keep, ...more] } : x);
      const ahead = new Set(who(d.rounds.slice(0, i).flatMap(x => x.matches.filter(waits)))), kept = new Set(who(keep)); // 앞 라운드에서 차례를 기다리는 사람은 건드리지 않는다
      const pool = ready(d).filter(p => !kept.has(p.id) && !r.pulled.includes(p.id)), seen = into();
      for (let t = 0; t < 6; t++) {
        const one = drawOne(pool.filter(p => !busy.has(p.id) && !ahead.has(p.id)), d.pairs, seen, care(d, seen), null, { ...plan(d, seen, open, live), fits: limit(seen) });
        if (!one) break;
        if (dry) return r;
        const next = into(one), more = old.length > 1 ? drawRound(pool.filter(p => !ids(one).includes(p.id)), d.pairs, next, old.length - 1, care(d, next), plan(d, next, [...open, one], [...live, one])) : [];
        const ok = limit(next);
        if (more.length < old.length - 1 || !more.every(m => must.has(matchKey(...m.blue, ...m.white)) || ok(m.blue, m.white))) continue;
        [one, ...more].forEach((m, k) => { old[k].blue = m.blue; old[k].white = m.white; });
        return r;
      }
    }
    return null;
  }
  const ready = d => d.players.filter(p => p.present && !p.out && p.team && p.level);
  const misplaced = (d, m, t, id) => { const p = d.players.find(p => p.id === id); return !scored(m) && (!p.present || p.out || p.team !== t); };
  const freeCourts = d => { const on = new Set(playing(d.rounds).map(x => x.m.court)); return Array.from({ length: d.settings.courts }, (_, i) => i + 1).filter(c => !on.has(c)); };
  // 대기 경기마다 아직 못 오는 사람을 붙인다. 경기 중이거나, 앞 순서의 대기 경기에 먼저 뛰어야 하는 사람이다
  function waiting(d) {
    const busy = new Map(playing(d.rounds).flatMap(x => [...x.m.blue, ...x.m.white].map(id => [id, x])));
    const { set, max } = crew(d), room = max - staffIn(set, playing(d.rounds).map(x => x.m));
    return queue(d.rounds).map(x => {
      const ids = [...x.m.blue, ...x.m.white], blocked = ids.filter(id => busy.has(id)).map(id => ({ id, by: busy.get(id) }));
      const bad = ['blue', 'white'].some(t => x.m[t].some(id => misplaced(d, x.m, t, id)));
      for (const id of ids) if (!busy.has(id)) busy.set(id, x);
      const short = staffIn(set, [x.m]) > Math.max(room, 0); // 들어가면 운영진이 모두 코트에 서게 되는 경기
      return { ...x, blocked, short, ok: !blocked.length && !bad && !short };
    });
  }
  const resting = d => { const on = new Set(playing(d.rounds).flatMap(x => [...x.m.blue, ...x.m.white])); return ready(d).filter(p => !on.has(p.id)); };
  // 2배 경기는 총점에만 두 배로 넣고, 승수와 개인 기록은 그대로 센다
  function totals(rounds) {
    const sum = [0, 0], win = [0, 0];
    for (const r of rounds) for (const m of r.matches) {
      if (!scored(m)) continue;
      const k = m.double ? 2 : 1;
      sum[0] += k * m.score[0]; sum[1] += k * m.score[1];
      if (m.score[0] !== m.score[1]) win[m.score[0] > m.score[1] ? 0 : 1]++;
    }
    return { sum, win };
  }
  // MVP와 기록 순서: 승수, 득점, 득실차 순. 점수 2배 경기도 개인 득점은 그대로 센다
  const byRank = (a, b) => b.win - a.win || b.point - a.point || b.diff - a.diff;
  function records(d) {
    const by = new Map(d.players.map(p => [p.id, { name: p.name, team: p.team, games: 0, win: 0, lose: 0, point: 0, diff: 0 }]));
    for (const r of d.rounds) for (const m of r.matches) if (scored(m)) ['blue', 'white'].forEach((t, i) => {
      const diff = m.score[i] - m.score[1 - i];
      for (const id of m[t]) { const x = by.get(id); x.games++; x.point += m.score[i]; x.diff += diff; if (diff > 0) x.win++; if (diff < 0) x.lose++; }
    });
    return [...by.values()].filter(x => x.games).sort((a, b) => byRank(a, b) || a.name.localeCompare(b.name, 'ko'));
  }
  // 전체, 청팀, 백팀의 MVP. 세 기준이 모두 같으면 공동 MVP
  function mvps(list) {
    const top = xs => { const x = [...xs].sort(byRank); return x.length && x[0].win ? x.filter(y => !byRank(x[0], y)) : []; };
    return [['전체 MVP', '', list], ['청팀 MVP', 'blue', list.filter(x => x.team === 'blue')], ['백팀 MVP', 'white', list.filter(x => x.team === 'white')]]
      .map(([title, team, xs]) => { const who = top(xs), x = who[0]; return x && { title, team, names: who.map(y => y.name).join(', '), text: `${x.win}승, ${x.point}득점, 득실 ${x.diff > 0 ? '+' : ''}${x.diff}` }; }).filter(Boolean);
  }
  const honors = list => mvps(list).map(x => `${x.title}: ${x.names} (${x.text})`);
  // 예전에 저장한 자료에 새 항목을 채운다. STAFF: 이번 행사의 운영진 (회원 id)
  const STAFF = ['p12', 'p3', 'p17', 'p19'];
  function upgrade(d) {
    const has = id => d.players.some(p => p.id === id), s = d.settings;
    s.staff ??= STAFF.filter(has); s.together ??= []; s.fixed ??= []; s.ended ??= false;
    for (const r of d.rounds) for (const m of r.matches) m.on ??= false;
    // stopped: 대진 생성 중지, ended: 행사 종료. 종료는 중지한 뒤 남은 경기가 없을 때만 된다
    s.stopped ??= s.ended;
    if (s.ended && d.rounds.some(r => r.matches.some(m => !scored(m)))) s.ended = false;
    return d;
  }
  return { crew, crewShort, musts, fixtures, matchKey, clash, plan, upgrade, front, back, value, avg, key, pairPower, splitTeams, history, care, drawRound, drawOne, refill, scored, playing, queue, onCourts, ready, misplaced, freeCourts, waiting, resting, totals, records, mvps, honors, firsts };
})();
if (typeof module !== 'undefined') module.exports = Engine;
