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

  // 인원을 반으로 나누고 종합, 전위, 후위 평균과 실력 분포가 비슷해지도록 맞바꾼다
  function splitTeams(players) {
    const half = Math.floor(players.length / 2) + (players.length % 2 && Math.random() < 0.5 ? 1 : 0);
    const mean = avg(players, value);
    const spread = p => (value(p) - mean) ** 2;
    const cost = (a, b) => 4 * Math.abs(avg(a, value) - avg(b, value)) + Math.abs(avg(a, front) - avg(b, front))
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

  // 네 사람을 한 코트에 넣었을 때의 나쁨 점수: 전력 차, 파트너 반복, 상대 반복, 파트너끼리 실력 차, 왕초보와 뛰는 부담
  function judge(pairs, h, { easy, count }) {
    const bonus = Object.fromEntries(pairs.map(x => [key(x.a, x.b), x.bonus])), memo = {};
    const side = (a, b) => {
      const k = key(a.id, b.id);
      return memo[k] ??= {
        power: pairPower(a, b, bonus[k]),
        bad: 12 * (h.partner[k] || 0) + 1.5 * Math.max(0, Math.abs(value(a) - value(b)) - 4) ** 2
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

  // 한 라운드를 짠다. 앞 라운드의 구성만 보고 점수나 끝난 순서는 보지 않으므로, 언제 뽑아도 조건이 같다
  // 적게 뛴 사람, 직전 라운드에 쉰 사람 순으로 넣는다
  function drawRound(players, pairs, rounds, courts, cared) {
    const teams = ['blue', 'white'].map(t => players.filter(p => p.team === t));
    const n = Math.min(courts, ...teams.map(t => Math.floor(t.length / 2)));
    if (n < 1) return [];
    const h = history(rounds), four = judge(pairs, h, cared), first = firsts(rounds);
    const last = new Set((rounds.at(-1)?.matches || []).flatMap(m => [...m.blue, ...m.white]));
    const order = p => first.has(p.id) ? -1 : (h.games[p.id] || 0) * 2 + (last.has(p.id) ? 1 : 0);
    const courtCost = (B, W, i) => four(B[2 * i], B[2 * i + 1], W[2 * i], W[2 * i + 1]);
    let best = null;
    for (let t = 0; t < 120; t++) {
      const [B, W] = teams.map(team => shuffle(shuffle(team).sort((x, y) => order(x) - order(y)).slice(0, 2 * n)));
      const costs = Array.from({ length: n }, (_, i) => courtCost(B, W, i));
      for (let better = true; better;) {
        better = false;
        for (const S of [B, W]) for (let i = 0; i < 2 * n; i++) for (let j = i + 1; j < 2 * n; j++) {
          const p = i >> 1, q = j >> 1;
          if (p === q) continue;
          [S[i], S[j]] = [S[j], S[i]];
          const x = courtCost(B, W, p), y = courtCost(B, W, q);
          if (x + y < costs[p] + costs[q] - 1e-9) { costs[p] = x; costs[q] = y; better = true; }
          else [S[i], S[j]] = [S[j], S[i]];
        }
      }
      const total = costs.reduce((a, b) => a + b, 0);
      if (!best || total < best.total) best = { total, B: [...B], W: [...W] };
    }
    return Array.from({ length: n }, (_, i) => newMatch(best.B[2 * i], best.B[2 * i + 1], best.W[2 * i], best.W[2 * i + 1]));
  }
  const newMatch = (a, b, c, d) => ({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), court: 0, seq: 0,
    blue: [a.id, b.id], white: [c.id, d.id], score: [null, null], double: false
  });

  // 한 경기만 다시 짠다. players: 이 경기에 들어갈 수 있는 사람, avoid: 피할 직전 구성
  function drawOne(players, pairs, rounds, cared, avoid = null) {
    const h = history(rounds), four = judge(pairs, h, cared), first = firsts(rounds), g = p => h.games[p.id] || 0;
    const [B, W] = ['blue', 'white'].map(t => {
      const team = players.filter(p => p.team === t), min = Math.min(...team.map(g)), list = [];
      const wait = p => first.has(p.id) ? -100 : 15 * (g(p) - min); // 많이 뛴 사람은 뒤로
      for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++)
        list.push({ a: team[i], b: team[j], wait: wait(team[i]) + wait(team[j]) });
      return list.sort((x, y) => x.wait - y.wait).slice(0, 80);
    });
    const old = avoid && key(...avoid.blue) + '/' + key(...avoid.white);
    let best = null;
    for (const x of B) for (const y of W) {
      if (old === key(x.a.id, x.b.id) + '/' + key(y.a.id, y.b.id)) continue;
      const cost = x.wait + y.wait + four(x.a, x.b, y.a, y.b) + Math.random() * 8;
      if (!best || cost < best.cost) best = { cost, x, y };
    }
    return best ? newMatch(best.x.a, best.x.b, best.y.a, best.y.b) : null;
  }

  /* ---------- 진행 상황 (화면, 현황판, 서버가 함께 쓴다) ---------- */
  const scored = m => m.score[0] !== null && m.score[1] !== null;
  // 경기 상태: 대기(court 0) → 경기 중(court 있음) → 종료(점수 있음). seq는 코트에 들어간 순서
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
  const ready = d => d.players.filter(p => p.present && !p.out && p.team && p.level);
  const misplaced = (d, m, t, id) => { const p = d.players.find(p => p.id === id); return !scored(m) && (!p.present || p.out || p.team !== t); };
  const freeCourts = d => { const on = new Set(playing(d.rounds).map(x => x.m.court)); return Array.from({ length: d.settings.courts }, (_, i) => i + 1).filter(c => !on.has(c)); };
  // 대기 경기마다 아직 못 오는 사람을 붙인다. 경기 중이거나, 앞 순서의 대기 경기에 먼저 뛰어야 하는 사람이다
  function waiting(d) {
    const busy = new Map(playing(d.rounds).flatMap(x => [...x.m.blue, ...x.m.white].map(id => [id, x])));
    return queue(d.rounds).map(x => {
      const ids = [...x.m.blue, ...x.m.white], blocked = ids.filter(id => busy.has(id)).map(id => ({ id, by: busy.get(id) }));
      const bad = ['blue', 'white'].some(t => x.m[t].some(id => misplaced(d, x.m, t, id)));
      for (const id of ids) if (!busy.has(id)) busy.set(id, x);
      return { ...x, blocked, ok: !blocked.length && !bad };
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
  function records(d) {
    const by = new Map(d.players.map(p => [p.id, { name: p.name, team: p.team, games: 0, win: 0, lose: 0, diff: 0 }]));
    for (const r of d.rounds) for (const m of r.matches) if (scored(m)) ['blue', 'white'].forEach((t, i) => {
      const diff = m.score[i] - m.score[1 - i];
      for (const id of m[t]) { const x = by.get(id); x.games++; x.diff += diff; if (diff > 0) x.win++; if (diff < 0) x.lose++; }
    });
    return [...by.values()].filter(x => x.games).sort((a, b) => b.win - a.win || b.diff - a.diff || a.name.localeCompare(b.name, 'ko'));
  }
  function honors(list) {
    if (!list.length) return [];
    const top = (k, text) => {
      const n = Math.max(...list.map(x => x[k]));
      if (n <= 0) return null;
      const who = list.filter(x => x[k] === n).map(x => x.name);
      return `${text[0]}: ${who.slice(0, 4).join(', ')}${who.length > 4 ? ` 외 ${who.length - 4}명` : ''} (${text[1](n)})`;
    };
    return [top('win', ['최다승', n => n + '승']), top('diff', ['최고 득실', n => '+' + n])].filter(Boolean);
  }
  return { front, back, value, avg, key, pairPower, splitTeams, history, care, drawRound, drawOne, scored, playing, queue, onCourts, ready, misplaced, freeCourts, waiting, resting, totals, records, honors, firsts };
})();
if (typeof module !== 'undefined') module.exports = Engine;
