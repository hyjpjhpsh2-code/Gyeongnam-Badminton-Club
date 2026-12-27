// 팀, 대진, 점수 화면. index.html의 data, el, $, change 등을 함께 쓴다.
const VIEW_ONLY = Cloud.guest; // 웹에서 로그인하지 않은 회원이면 참. 진행 버튼을 모두 뺀다
const TEAM = { blue: '청팀', white: '백팀' }, SIDES = ['blue', 'white'];
let picked = null, showPower = false; // picked: { id, x } 고른 사람과 앉은 경기(쉬는 사람이면 x가 없음)
const openedSetup = { done: false };
let view = -1; // 보고 있는 화면. -1: 진행카드(경기 중, 경기 대기, 순서 대기), 0부터: 그 라운드의 대진과 결과
const { scored } = Engine;
const byId = id => data.players.find(p => p.id === id);
const nameOf = id => byId(id).name;
const hasTeams = () => data.players.some(p => p.team);
const members = t => data.players.filter(p => p.present && !p.out && p.team === t);
const ready = () => Engine.ready(data);
const resting = () => Engine.resting(data);
const playing = () => Engine.playing(data.rounds), queue = () => Engine.queue(data.rounds);
const unfinished = () => [...playing(), ...queue()]; // { r: 라운드, m: 경기, no: 라운드 번호, k: 라운드 안 순번 }
const idsOf = m => [...m.blue, ...m.white];
const inMatch = (m, id) => idsOf(m).includes(id);
const touched = m => m.score.some(v => v !== null);
const played = id => data.rounds.some(r => r.pulled.includes(id) || r.matches.some(m => inMatch(m, id)));
const newcomers = () => hasTeams() ? data.players.filter(p => p.present && !p.out && !p.team) : [];
const misplaced = (m, t, id) => Engine.misplaced(data, m, t, id);

/* ---------- 대진 되돌리기 ---------- */
// 팀, 대진, 점수, 경기 설정의 변경을 최근 30번까지 기억한다. 명단 되돌리기와는 따로 움직인다
let mundos = [], mbase = null;
const TRACK = ['team', 'present', 'out'];
const msnap = () => ({
  rounds: JSON.stringify(data.rounds),
  set: JSON.stringify({ target: data.settings.target, courts: data.settings.courts, ended: data.settings.ended, stopped: data.settings.stopped }),
  who: new Map(data.players.map(p => [p.id, TRACK.map(k => p[k])]))
});
function recordMatch(text) {
  const b = mbase, now = mbase = msnap();
  if (!b) return;
  const who = []; // [회원 id, 항목, 이전 값]
  for (const [id, was] of b.who) now.who.get(id)?.forEach((v, i) => { if (v !== was[i]) who.push([id, TRACK[i], was[i]]); });
  if (now.rounds === b.rounds && now.set === b.set && !who.some(x => x[1] !== 'present')) return; // 참석 여부만 바뀐 것은 명단 쪽 변경이다
  mundos.push({ v: 2, text, rounds: b.rounds, set: b.set, who });
  if (mundos.length > 30) mundos.shift();
}
function undoMatch() {
  const u = mundos.at(-1);
  if (!u) return;
  const rounds = JSON.parse(u.rounds);
  if (rounds.some(r => r.matches.some(m => idsOf(m).some(id => !byId(id))) || r.pulled.some(id => !byId(id)))) return status('그때 대진에 있던 사람이 명단에서 삭제되어 되돌릴 수 없습니다. 명단 탭에서 삭제를 먼저 되돌리세요.', true);
  mundos.pop();
  data.rounds = rounds; Object.assign(data.settings, JSON.parse(u.set));
  for (const [id, k, v] of u.who) if (byId(id)) byId(id)[k] = v;
  mbase = msnap(); picked = null;
  change('대진 되돌리기');
  toast(`되돌렸습니다: ${u.text}`);
}

/* ---------- 대진 만들기 ---------- */
// 새 라운드를 모든 코트만큼 짠다. 만든 경기들을 돌려준다. 대진 생성을 중지한 뒤에는 만들지 않는다
function nextRound() {
  if (data.settings.stopped || data.rounds.length >= 200) return [];
  const matches = Engine.drawRound(ready(), data.pairs, data.rounds, data.settings.courts, Engine.care(data), Engine.plan(data, data.rounds));
  if (!matches.length) return [];
  data.rounds.push({ target: data.settings.target, pulled: [], matches });
  if (!playing().length) putReady(); // 뛰는 사람이 없으면 바로 코트에 배정한다
  return matches;
}
const nextSeq = () => Math.max(0, ...data.rounds.flatMap(r => r.matches.map(m => m.seq))) + 1;
function putOn(m, court) { m.court = court; m.seq = nextSeq(); m.on = false; }
// 네 명이 모두 빈 경기를 순서대로 빈 코트에 배정한다
function putReady() {
  const put = [];
  for (;;) {
    const court = Engine.freeCourts(data)[0], x = court && Engine.waiting(data).find(x => x.ok);
    if (!x) return put;
    putOn(x.m, court); put.push(x);
  }
}
const pairText = m => `${m.blue.map(nameOf).join(', ')} vs ${m.white.map(nameOf).join(', ')}`;
// 이 코트에 다음 경기를 배정한다. 짜둔 대진이 없으면 새 라운드를 모든 코트만큼 만든다. 다른 빈 코트도 함께 채운다
// want: 직접 고른 경기. 배정한 경기들을 돌려준다
let remade = false; // 방금 넣은 경기 때문에 기다리던 대진을 다시 짰는지
function nextGame(court, want) {
  const from = nextSeq();
  if (!queue().length) nextRound();
  const x = Engine.waiting(data).find(x => x.ok && (!want || x.m.id === want));
  if (x && Engine.freeCourts(data).includes(court)) putOn(x.m, court);
  putReady();
  // 그래도 빈 코트가 있으면 기다리는 대진을 지금 쉬는 사람들로 다시 짜서 넣는다
  remade = false;
  for (let n = 0; n < 24 && Engine.freeCourts(data).length; n++) {
    if (!queue().length) { if (!nextRound().length) break; }
    else if (Engine.refill(data)) remade = true;
    else break;
    if (!putReady().length && !playing().length) break;
  }
  return data.rounds.flatMap(r => r.matches).filter(m => m.court && !scored(m) && m.seq >= from).sort((a, b) => a.court - b.court);
}
function removeMatch(m) {
  for (const r of data.rounds) r.matches = r.matches.filter(x => x !== m);
  data.rounds = data.rounds.filter(r => r.matches.length);
}
const labelOf = (m, k) => m.court ? `${m.court}코트` : `${k}경기`;
/* ---------- 진행 중 추가, 빼기 ---------- */
// 팀을 나눈 뒤 새로 온 사람은 인원이 적은 팀(같으면 평균이 낮은 팀)에 넣는다
function assignLate() {
  // 같은 편이나 꼭 만들 경기로 묶인 사람이 이미 팀에 있으면 그에 맞는 팀
  const wish = p => {
    const mates = [...data.settings.together, ...data.settings.fixed.flatMap(([a, b, c, d]) => [[a, b], [c, d]])].filter(two => two.includes(p.id)).map(two => byId(two.find(id => id !== p.id))).find(q => q?.team);
    const foe = data.settings.fixed.filter(f => f.includes(p.id)).flatMap(f => f.indexOf(p.id) < 2 ? f.slice(2) : f.slice(0, 2)).map(byId).find(q => q?.team);
    return mates?.team || (foe && (foe.team === 'blue' ? 'white' : 'blue'));
  };
  for (const p of newcomers().filter(p => p.level).sort((a, b) => Engine.value(b) - Engine.value(a))) {
    const [b, w] = SIDES.map(t => members(t).filter(q => q.level));
    p.team = wish(p) || (b.length !== w.length ? (b.length < w.length ? 'blue' : 'white')
      : Engine.avg(b, Engine.value) <= Engine.avg(w, Engine.value) ? 'blue' : 'white');
  }
}
function moveTeam(id, team) {
  const p = byId(id);
  if (p.team === team) return;
  const isNew = !p.team && p.level;
  p.team = team;
  const got = isNew ? seatNew() : null;
  change(`${p.name} ${TEAM[team]}으로 이동`);
  if (got) toast(`${p.name}: ${TEAM[team]}. ${got.text}`);
}
// 새로 배치한 사람이 뛸 대진을 마련한다. 진행 중인 경기는 건드리지 않는다
function seatNew() {
  if (data.settings.stopped) return { made: [], text: '대진 생성을 중지해 새 대진은 만들지 않습니다.' };
  if (!queue().length) {
    const made = nextRound();
    return { made, text: made.length ? `${data.rounds.length}라운드 대진을 짰습니다.` : '대진은 팀마다 2명 이상일 때 짤 수 있습니다.' };
  }
  return { made: [], text: `${data.rounds.length}라운드 대진은 이미 나와 있어, 다음에 뽑는 대진에 먼저 들어갑니다.` };
}
$('place').onclick = () => {
  const list = newcomers().filter(p => p.level);
  if (!list.length) return;
  assignLate();
  const got = seatNew();
  change(`추가자 ${list.length}명 배치`);
  toast(`${list.map(p => `${p.name} ${TEAM[p.team]}`).join(', ')}. ${got.text}`);
};
// id가 라운드 r의 경기 m에 앉을 수 있는지. 같은 라운드의 다른 미종료 경기에 있거나, 경기 중인 자리인데 다른 코트에서 뛰고 있으면 안 된다
// free: 자리를 맞바꾸느라 비울 경기
const canSit = (id, r, m, free) => !inMatch(m, id) && !r.matches.some(x => x !== m && x !== free && !scored(x) && inMatch(x, id))
  && !(m.court && playing().some(x => x.m !== free && inMatch(x.m, id)));
// 대신 들어갈 같은 팀 사람. 이번 라운드를 쉬는 사람, 우선 순번, 왕초보 부담이 적은 사람, 적게 뛴 사람, 실력이 비슷한 사람 순
function substitute(r, m, t, out) {
  const games = Engine.history(data.rounds).games, first = Engine.firsts(data.rounds), power = p => p.level ? Engine.value(p) : 0;
  const rank = p => r.pulled.includes(p.id) ? 3 : r.matches.some(x => inMatch(x, p.id)) ? 2 : first.has(p.id) ? 0 : 1;
  const { easy, count } = Engine.care(data), mixed = idsOf(m).some(id => id !== out.id && easy.has(id));
  const load = p => mixed ? (easy.has(p.id) ? 0 : count[p.id] || 0) : easy.has(p.id) ? 1 : 0;
  // 대신 들어가면 운영진이 모두 뛰게 되는 사람은 뺀다
  const { set } = Engine.crew(data), i = m[t].indexOf(out.id), fine = p => { if (!set.has(p.id)) return true; m[t][i] = p.id; const bad = Engine.crewShort(data); m[t][i] = out.id; return !bad; };
  return ready().filter(p => p.team === t && p !== out && canSit(p.id, r, m) && fine(p)).sort((a, b) => rank(a) - rank(b) || load(a) - load(b) || (games[a.id] || 0) - (games[b.id] || 0)
    || Math.abs(power(a) - power(out)) - Math.abs(power(b) - power(out)))[0];
}
// 자리에 앉은 사람은 우선 순번에서 지운다
const unpull = id => { for (const r of data.rounds) r.pulled = r.pulled.filter(x => x !== id); };
// 점수가 안 난 경기의 빈자리를 쉬는 사람으로 채운다
function fillGaps() {
  const done = [], open = [];
  for (const { r, m } of unfinished()) for (const t of SIDES) m[t].forEach((id, i) => {
    if (!misplaced(m, t, id)) return;
    const out = byId(id), sub = substitute(r, m, t, out);
    if (!sub) return open.push({ m, out });
    m[t][i] = sub.id; unpull(sub.id); done.push(`${out.name} 자리에 ${sub.name}`);
  });
  return { done, open };
}
const whereOf = m => { const x = unfinished().find(x => x.m === m); return `${x.no}라운드 ${labelOf(m, x.k)}`; };
function fillAndTell(first) {
  const { done, open } = fillGaps(), say = [first, ...done].filter(Boolean);
  for (const m of new Set(open.map(x => x.m))) {
    const names = open.filter(x => x.m === m).map(x => x.out.name).join(', ');
    if (confirm(`${names} 님 대신 들어갈 같은 팀의 쉬는 사람이 없습니다.\n${whereOf(m)} 경기를 취소할까요?\n취소하지 않으면 자리를 직접 바꿀 수 있습니다.`)) {
      removeMatch(m); say.push('경기 1개 취소');
    } else say.push(`${names} 자리는 비어 있음`);
  }
  picked = null;
  toast(say.join(', '));
}
// 대진에서 빼서 휴식으로 내린다. 다음 대진에 우선으로 들어간다
const seatOf = id => unfinished().find(x => !touched(x.m) && inMatch(x.m, id));
function pull(id, { r, m } = seatOf(id)) {
  const p = byId(id), t = m.blue.includes(id) ? 'blue' : 'white', sub = substitute(r, m, t, p);
  if (!sub && !confirm(`${p.name} 님 대신 들어갈 같은 팀의 쉬는 사람이 없습니다.\n${whereOf(m)} 경기를 취소하고 뺄까요?`)) return;
  unpull(id); r.pulled.push(id); picked = null;
  const where = whereOf(m);
  if (sub) { m[t][m[t].indexOf(id)] = sub.id; unpull(sub.id); } else removeMatch(m);
  change(`${p.name} 휴식으로 빼기`);
  toast(`${p.name} 님은 쉬고 다음 대진에 먼저 들어갑니다. ${sub ? `${sub.name} 님이 대신 뜁니다.` : `${where} 경기는 취소했습니다.`}`);
}
// 귀가, 부상 등으로 이후 대진에서 제외한다. 명단의 참석 표시는 그대로 둔다
function exclude(id) {
  const p = byId(id);
  p.out = true;
  fillAndTell(`${p.name} 님을 경기에서 제외했습니다`);
  change(`${p.name} 경기 제외`);
}
function comeBack(id) {
  const p = byId(id);
  p.present = true; p.out = false;
  change(`${p.name} 복귀`);
  toast(`${p.name} 님이 ${p.team ? TEAM[p.team] + '으로 돌아왔습니다. 다음에 뽑는 대진부터 들어갑니다.' : '추가자 명단으로 돌아왔습니다.'}`);
}
function openMan(id) {
  const p = byId(id), games = Engine.history(data.rounds).games[id] || 0, cared = Engine.care(data);
  $('manTitle').textContent = p.name; $('manEdit').textContent = master ? '이름, 레벨 수정' : '이름 수정, 불참';
  $('manInfo').textContent = !master ? `${TEAM[p.team]}, ${games}경기` : `${TEAM[p.team]}, ${p.level ? '레벨 ' + p.level : '레벨 미정'}, ${games}경기${cared.easy.has(id) ? ', 왕초보' : `, 왕초보와 ${cared.count[id] || 0}경기`}`;
  $('manMove').textContent = `${TEAM[p.team === 'blue' ? 'white' : 'blue']}으로 옮기기`;
  const go = fn => () => { $('man').close(); fn(); };
  const seat = seatOf(id);
  $('manRest').hidden = !seat;
  if (seat) $('manRest').textContent = `${whereOf(seat.m)}에서 빼기 (휴식)`;
  $('manRest').onclick = go(() => pull(id));
  $('manOut').onclick = go(() => exclude(id));
  $('manMove').onclick = go(() => moveTeam(id, byId(id).team === 'blue' ? 'white' : 'blue'));
  $('manEdit').onclick = go(() => openEdit(id));
  $('man').showModal();
}
$('manClose').onclick = () => $('man').close();
$('pickOut').onclick = () => picked.x ? pull(picked.id, picked.x) : exclude(picked.id);
$('pickOff').onclick = () => { picked = null; renderMatch(); };
// 두 사람의 자리를 맞바꾸거나, 쉬는 사람을 넣는다. x: 누른 사람이 앉은 경기(쉬는 사람이면 없음)
function pick(id, x) {
  if (VIEW_ONLY) return;
  const was = picked;
  if (was && was.id === id && was.x?.m === x?.m) { picked = null; return renderMatch(); }
  if (!was || byId(was.id).team !== byId(id).team || (!was.x && !x) || was.id === id || was.x?.m === x?.m) { picked = { id, x }; return renderMatch(); }
  const fits = (who, to, from) => !to || canSit(who, to.r, to.m, from?.m);
  if (!fits(id, was.x, x) || !fits(was.id, x, was.x)) {
    return status(`${nameOf(was.id)}, ${nameOf(id)} 님은 그 라운드의 다른 경기에 있거나 지금 뛰는 중이라 바꿀 수 없습니다.`, true);
  }
  const seat = (to, out, into) => { for (const t of SIDES) { const i = to.m[t].indexOf(out); if (i >= 0) to.m[t][i] = into; } };
  const short = Engine.crewShort(data), swap = (a, b) => { if (was.x) seat(was.x, a, b); if (x) seat(x, b, a); };
  swap(was.id, id);
  if (!short && Engine.crewShort(data) && !confirm('이렇게 바꾸면 운영진이 모두 경기에 들어가 쉬는 운영진이 없습니다. 그래도 바꿀까요?')) { swap(id, was.id); picked = null; return renderMatch(); }
  if (was.x && !x) unpull(id);
  if (x && !was.x) unpull(was.id);
  picked = null; change(`${nameOf(was.id)}, ${nameOf(id)} 자리 교체`);
}

/* ---------- 화면 ---------- */
function renderMatch() {
  Cloud.people(data);
  const s = data.settings;
  if (document.activeElement !== $('courts')) $('courts').value = s.courts;
  for (const b of $('presets').children) b.setAttribute('aria-pressed', Number(b.value) === s.target);
  const top = data.levels.filter(l => l.easy).length;
  $('easy').replaceChildren(...[0, ...data.levels.map((_, i) => i + 1)].map(l => new Option(l ? `레벨 ${l} 이하` : '적용 안 함', l, false, l === top)));
  $('fx').checked = s.fx; $('recordsPublic').checked = s.recordsPublic;

  const teams = hasTeams(), noLevel = data.players.filter(p => p.present && !p.level && (p.team || !teams));
  renderRules(teams);
  if (!openedSetup.done) { openedSetup.done = true; $('setup').open = !teams; }
  if (picked && (!byId(picked.id) || (picked.x && !unfinished().some(x => x.m === picked.x.m && inMatch(x.m, picked.id))))) picked = null;
  renderLate();
  $('split').textContent = teams ? '팀 다시 나누기' : '청백 팀 나누기';
  $('split').classList.toggle('main', !teams);
  $('reset').hidden = !teams && !data.rounds.length;
  const outs = data.players.filter(p => p.present && p.out);
  $('teamWarn').textContent = [[(master ? '레벨' : '실력') + ' 미정이라 팀과 대진에서 빠지는 사람', noLevel], ['경기에서 제외한 사람', outs]].filter(x => x[1].length).map(([t, l]) => `${t}: ${l.map(p => p.name).join(', ')}`).join('. ');
  $('teamBox').hidden = $('roundBox').hidden = !teams;
  $('undoMatch').hidden = $('undoMatch2').hidden = !mundos.length;
  $('undoMatch2').hidden ||= teams; // 팀이 없을 때만 설정 쪽에 보인다
  $('undoMatch').textContent = $('undoMatch2').textContent = mundos.length ? `되돌리기 (${mundos.at(-1).text})` : '';
  if (!teams) return syncGame();

  const games = Engine.history(data.rounds).games;
  $('teams').replaceChildren(...SIDES.map(t => {
    const list = members(t).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const box = el('section', 'team zone ' + t); box.dataset.zone = 'team:' + t;
    const chips = el('div', 'chips');
    chips.append(...list.map(p => {
      const c = el('div', 'chip'); c.dataset.id = p.id;
      const g = el('span', 'grip', '⠿'); g.setAttribute('aria-hidden', 'true');
      const n = el('button', 'name', p.name); n.type = 'button';
      const x = el('button', 'swap', '⇄'); x.type = 'button';
      x.setAttribute('aria-label', `${p.name} 상대 팀으로 옮기기`); x.title = '상대 팀으로 옮기기';
      c.append(g, n);
      if (showPower) c.append(el('span', 'tag none', p.level ? Engine.value(p) : '미정'));
      else if (data.rounds.length) c.append(el('span', 'tag none', (games[p.id] || 0) + '회'));
      c.append(x);
      return c;
    }));
    box.append(el('h3', '', `${TEAM[t]} ${list.length}명`), chips);
    return box;
  }));
  const [b, w] = SIDES.map(t => members(t).filter(p => p.level));
  const line = (name, f) => `${name} ${Engine.avg(b, f).toFixed(1)} : ${Engine.avg(w, f).toFixed(1)}`;
  $('balance').textContent = '팀 평균 (청 : 백)  ' + [line('종합', Engine.value), line('전위', Engine.front), line('후위', Engine.back)].join('  /  ');
  const { easy, count } = Engine.care(data), groups = new Map(); // 왕초보와 같은 경기에 들어간 횟수별 사람
  for (const p of data.players) if (!easy.has(p.id) && (count[p.id] || (p.team && p.present && !p.out && p.level))) groups.set(count[p.id] || 0, [...(groups.get(count[p.id] || 0) || []), p.name]);
  $('careInfo').textContent = easy.size && data.rounds.length ? '왕초보와 함께 뛴 횟수  ' + [...groups].sort((a, b) => b[0] - a[0]).map(([n, l]) => `${n}회 ${l.length}명${n ? ` (${l.join(', ')})` : ''}`).join('  /  ') : '';
  $('uneven').textContent = Math.abs(b.length - w.length) >= 2 ? '두 팀 인원이 2명 이상 차이 납니다. ⇄로 옮기면 더 고르게 뛸 수 있습니다.' : '';
  $('power').textContent = showPower ? '전력 숨기기' : '전력 보기';
  renderRounds(); renderScore(); renderNow(); settle(); syncGame();
}
const pickNames = () => data.players.filter(p => p.present).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
const fixText = ([a, b, c, d]) => `${nameOf(a)}, ${nameOf(b)} vs ${nameOf(c)}, ${nameOf(d)}`;
// 꼭 만들 경기가 지금 어떤 상태인지
function fixState(f, teams, todo) {
  if (!todo.includes(f)) return ['대진에 나옴'];
  const off = f.map(byId).filter(p => !p.present || p.out || !p.level), side = f.map(id => byId(id).team);
  if (off.length) return [`보류: ${off.map(p => p.name + (!p.present ? ' 불참' : p.out ? ' 경기 제외' : ' 레벨 미정')).join(', ')}`];
  if (teams && side.every(Boolean) && (side[0] !== side[1] || side[2] !== side[3] || side[0] === side[2])) return ['팀이 안 맞음', true];
  const { set, max } = Engine.crew(data);
  if (f.filter(id => set.has(id)).length > max) return ['보류: 쉴 운영진 없음'];
  return ['다음 대진에 넣음'];
}
// 경기 설정의 운영진, 한 번은 같은 편으로 뛸 두 사람, 꼭 만들 경기
function renderRules(teams) {
  const s = data.settings, tag = (text, fn) => { const b = button(text + '  ✕', '', fn); b.setAttribute('aria-label', text + ' 빼기'); return b; };
  $('staffList').replaceChildren(...s.staff.filter(byId).map(id => tag(nameOf(id) + (byId(id).present ? '' : ' (불참)'), () => { s.staff = s.staff.filter(x => x !== id); change('운영진 변경'); })));
  $('duoList').replaceChildren(...s.together.map(two => tag(two.map(nameOf).join(', '), () => { s.together = s.together.filter(x => x !== two); change('같은 편 조건 변경'); })));
  const opts = (sel, first, list) => { const v = sel.value; sel.replaceChildren(new Option(first, ''), ...list.map(p => new Option(p.name, p.id))); sel.value = list.some(p => p.id === v) ? v : ''; };
  opts($('staffAdd'), '＋ 추가', pickNames().filter(p => !s.staff.includes(p.id)));
  opts($('duoA'), '첫 번째 사람', pickNames()); opts($('duoB'), '두 번째 사람', pickNames());
  for (const [id, text] of [['fixA', '첫 번째 사람'], ['fixB', '두 번째 사람'], ['fixC', '상대 첫 번째'], ['fixD', '상대 두 번째']]) opts($(id), text, pickNames());
  const todo = Engine.fixtures(data), wrong = s.fixed.filter(f => fixState(f, teams, todo)[1]);
  $('fixList').replaceChildren(...s.fixed.map(f => tag(`${fixText(f)} (${fixState(f, teams, todo)[0]})`, () => { s.fixed = s.fixed.filter(x => x !== f); change('꼭 만들 경기 변경'); })));
  const apart = Engine.musts(data).filter(([a, b]) => byId(a).team && byId(b).team && byId(a).team !== byId(b).team);
  const trouble = [...apart.map(two => `${two.map(nameOf).join(', ')} 님이 서로 다른 팀이라 같은 편으로 뛸 수 없습니다.`), ...wrong.map(f => `'${fixText(f)}' 경기는 지금 팀으로는 만들 수 없습니다.`)];
  $('duoWarn').textContent = teams && trouble.length ? trouble.join(' ') + ' 팀을 다시 나누거나 ⇄로 한 명을 옮기세요.' : '';
}
function renderLate() {
  const list = newcomers(), noLevel = list.filter(p => !p.level);
  $('lateBadge').hidden = $('late').hidden = !list.length;
  $('lateBadge').textContent = list.length;
  $('lateBadge').setAttribute('aria-label', `배치를 기다리는 추가자 ${list.length}명`);
  $('lateTitle').textContent = `추가자 명단 ${list.length}명`;
  $('lateHint').textContent = noLevel.length ? `${master ? '레벨' : '실력'} 미정인 사람은 이름을 눌러 ${master ? '레벨을' : '실력을'} 정해야 배치됩니다.` : '인원과 실력이 맞는 팀에 자동으로 넣고 대진까지 짭니다.';
  $('place').disabled = noLevel.length === list.length;
  $('lateList').replaceChildren(...list.map(p => {
    const c = el('div', 'chip'); c.dataset.id = p.id;
    const g = el('span', 'grip', '⠿'); g.setAttribute('aria-hidden', 'true');
    const n = el('button', 'name', p.name); n.type = 'button';
    c.append(g, n);
    if (master || !p.level) c.append(el('span', 'tag none', p.level ? 'Lv.' + p.level : master ? '레벨 미정' : '실력 미정'));
    return c;
  }));
  const gone = data.players.filter(p => p.out || (!p.present && p.team));
  $('gone').hidden = !gone.length;
  $('goneList').replaceChildren(...gone.map(p => {
    const b = el('button', 'btn'); b.type = 'button'; b.append(el('span', '', p.name), '복귀');
    b.onclick = () => comeBack(p.id); return b;
  }));
  $('pickBar').hidden = !picked;
  if (!picked) return;
  $('pickText').textContent = `${nameOf(picked.id)}${picked.x ? '' : ' (휴식)'}: 바꿀 같은 팀 사람을 누르세요`;
  $('pickOut').textContent = picked.x ? '빼기' : '경기 제외';
}
let shownEnd = false; // 최종 결과가 나오면 개인 기록을 한 번 펼친다
// 총점, 종료 안내, 개인 기록
function renderScore() {
  const { sum, win } = Engine.totals(data.rounds), all = sum[0] + sum[1];
  SIDES.forEach((t, i) => { Fx.count($('sum-' + t), sum[i]); $('win-' + t).textContent = win[i] + '승'; });
  $('tug').firstElementChild.style.width = (all ? sum[0] / all * 100 : 50) + '%';
  $('finale').textContent = data.settings.finale ? '현황판의 결과 발표 끝내기' : '최종 결과 발표';
  const { ended, stopped } = data.settings, left = unfinished(), idle = left.filter(x => !x.m.on), some = data.rounds.some(r => r.matches.some(scored));
  $('finale').hidden = !data.settings.finale && !(ended && some);
  $('finale').classList.toggle('main', !data.settings.finale && !left.length);
  $('stop').hidden = !data.rounds.length || stopped;
  $('endBox').hidden = VIEW_ONLY ? !ended : !stopped;
  $('endTitle').textContent = !ended ? '대진 생성 중지됨' : sum[0] === sum[1] ? '최종 결과: 무승부' : `최종 결과: ${TEAM[SIDES[sum[0] > sum[1] ? 0 : 1]]} 우승`;
  $('endText').textContent = ended ? `청팀 ${sum[0]}점 ${win[0]}승, 백팀 ${sum[1]}점 ${win[1]}승`
    : left.length ? `남은 경기 ${left.length}개 (${[left.length > idle.length ? `경기 중 ${left.length - idle.length}` : '', idle.length ? `시작 전 ${idle.length}` : ''].filter(Boolean).join(', ')}). 점수를 모두 넣거나 대진을 삭제하면 행사 종료를 누를 수 있습니다.`
    : some ? '남은 경기가 없습니다. 행사 종료를 누르면 최종 결과가 나옵니다.' : '점수를 넣은 경기가 없습니다.';
  $('shots').hidden = !ended;
  if (ended && $('shotList').childElementCount !== data.rounds.length + 1) $('shotList').replaceChildren(button('전체 결과', 'main', () => copyShot(data.rounds.map((_, i) => i))), ...data.rounds.map((_, i) => button(`${i + 1}라운드`, '', () => copyShot([i]))));
  $('end').hidden = ended; $('end').disabled = left.length > 0 || !some;
  $('resume').textContent = ended ? '행사 종료 취소' : '대진 생성 다시 시작';
  $('dropIdle').hidden = !idle.length || VIEW_ONLY;
  $('dropIdle').textContent = `시작하지 않은 대진 ${idle.length}경기 모두 삭제`;

  const list = Engine.records(data);
  $('records').hidden = !list.length || (VIEW_ONLY && !data.settings.recordsPublic && !ended);
  if (ended && !left.length && !shownEnd) $('records').open = true;
  shownEnd = ended && !left.length;
  $('honors').textContent = Engine.honors(list).join(', ');
  $('recordRows').replaceChildren(...list.map(x => {
    const tr = el('tr'), who = el('th', x.team || '', x.name); who.scope = 'row';
    tr.append(who, ...[x.games, x.win, x.lose, (x.diff > 0 ? '+' : '') + x.diff].map(v => el('td', '', v)));
    return tr;
  }));

  $('draw').hidden = data.rounds.length > 0 || stopped;
  $('draw').textContent = '1라운드 대진 뽑기';
  $('addRound').textContent = `${data.rounds.length + 1}라운드 대진 미리 만들기`;
}
// 한쪽 두 명. 점수를 넣기 전이면 눌러서 바꿀 수 있다. blocked: 대기 경기에서 아직 못 오는 사람들
function names(x, t, blocked) {
  const s = el('div', 'pair'), { m } = x;
  for (const id of m[t]) {
    if (touched(m)) { s.append(el('span', 'who', nameOf(id))); continue; }
    const bad = misplaced(m, t, id), b = who(id, t, bad, x), by = blocked?.find(y => y.id === id)?.by;
    if (by) { b.classList.add('busy'); b.append(el('span', 'at', by.m.court ? `${by.m.court}코트` : `${by.no}라운드`)); }
    else if (blocked && !bad) { const dot = el('span', 'free'); dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', '투입 가능'); b.append(dot); }
    s.append(b);
  }
  if (showPower && m[t].every(id => byId(id).level)) {
    const link = data.pairs.find(x => Engine.key(x.a, x.b) === Engine.key(...m[t]));
    s.append(el('small', '', '전력 ' + Engine.pairPower(...m[t].map(byId), link?.bonus).toFixed(1)));
  }
  return s;
}
// 카드 위쪽 줄. ⋯를 누르면 자주 쓰지 않는 버튼이 펼쳐진다
function tools(state, foot, where, list) {
  const b = el('button', 'tool', '⋯'); b.type = 'button';
  const show = on => { foot.hidden = !on; b.setAttribute('aria-expanded', on); };
  b.setAttribute('aria-label', `${where} 메뉴`); b.onclick = () => show(foot.hidden);
  state.append(...list, b); show(false);
}
const button = (text, cls, fn) => { const b = el('button', 'btn ' + cls, text); b.type = 'button'; b.onclick = fn; return b; };
const twiceButton = (m, where) => {
  const b = button(m.double ? '점수 2배 적용 중' : '점수 2배', 'twice', () => { m.double = !m.double; change(`${where} 2배 ${m.double ? '적용' : '해제'}`); });
  b.setAttribute('aria-pressed', m.double); return b;
};
const dropButton = (m, where) => button('대진 삭제', 'warn', () => {
  if ((m.on || scored(m)) && !confirm(`${where} ${scored(m) ? '점수까지' : '진행 중인 경기를'} 삭제할까요?`)) return;
  picked = null; removeMatch(m); change(`${where} 대진 삭제`);
});
// 경기 카드. 순서 대기 → (코트 배정) 경기 대기 → (입장 완료) 경기 중 → (종료, 점수 입력) 종료
// w: 아직 코트를 받지 않은 경기면 Engine.waiting의 항목
// all: 여러 라운드가 섞인 진행카드 화면이면 참. 몇 라운드인지 함께 적는다
function card(x, w, free, all) {
  const { r, m, no, k } = x, over = scored(m), go = !!w?.ok && free.length > 0, where = `${no}라운드 ${labelOf(m, k)}`;
  const box = el('div', 'court ' + (over ? 'over' : m.court ? (m.on ? 'live' : 'call') : go ? 'go' : 'hold') + (m.double ? ' double' : ''));
  const state = el('div', 'state'), mid = el('div', 'mid'), foot = el('div', 'foot');
  const text = over ? '종료' : m.court ? (m.on ? '경기 중' : '경기 대기') : go ? '배정 가능' : w.blocked.length ? `${w.blocked.length}명 기다리는 중` : w.short ? '운영진 교대를 기다리는 중' : w.ok ? '빈 코트 기다리는 중' : '빠진 사람 교체 필요';
  box.dataset.r = (no - 1) % 6; // 라운드 색
  const list = [...(all ? [el('strong', 'rno', `${no}라운드`)] : []), el('b', '', labelOf(m, k)), el('span', '', text + (m.double ? ', 점수 2배' : ''))];
  if (over) mid.append(VIEW_ONLY ? el('b', 'result', m.score.join(' : ')) : button(m.score.join(' : '), 'result', () => openGame({ step: 'score', id: m.id })));
  else if (VIEW_ONLY || (!m.court && !go)) mid.append(el('small', '', 'vs'));
  else if (!m.court) mid.append(button(`${free[0]}코트\n배정`, 'main', () => assign(free[0], m.id)));
  else if (!m.on) mid.append(button('입장\n완료', 'main', () => enter(m)));
  else mid.append(button('종료', 'stop', () => openGame({ step: 'score', id: m.id })));
  if (over && !VIEW_ONLY) mid.firstChild.setAttribute('aria-label', `${where} ${m.score.join(' 대 ')}, 점수 수정`);
  foot.append(twiceButton(m, where));
  if (!over && !m.on) foot.append(button('다시 뽑기', '', () => redraw(x)));
  if (m.on && !over) foot.append(button('입장 취소', '', () => { m.on = false; change(`${where} 입장 취소`); }));
  foot.append(dropButton(m, where));
  tools(state, foot, where, list);
  const side = t => { const s = el('div', 'side ' + t + (over && m.score[SIDES.indexOf(t)] < m.score[1 - SIDES.indexOf(t)] ? ' lost' : '')); s.append(names(x, t, w?.blocked)); return s; };
  box.append(state, side('blue'), mid, side('white'), foot);
  return box;
}
function enter(m) { m.on = true; change(`${m.court}코트 입장 완료`); }
function who(id, t, bad, x) {
  const on = !!picked && picked.id === id && picked.x?.m === x?.m;
  const b = el('button', 'who' + (bad ? ' bad' : '') + (on ? ' picked' : ''), nameOf(id));
  b.type = 'button'; b.setAttribute('aria-pressed', on);
  b.onclick = () => pick(id, x);
  return b;
}
// 한 경기만 새로 짠다. 연출 없이 바로 바꾼다. 이 경기의 네 명과, 이번 라운드를 쉬는 사람 중에서 고른다
function redraw({ r, m, no, k }) {
  const keep = r.matches.filter(y => y !== m), rounds = data.rounds.map(x => x === r ? { ...r, matches: keep } : x);
  const pool = ready().filter(p => inMatch(m, p.id) || (!r.pulled.includes(p.id) && canSit(p.id, r, m) && !keep.some(y => inMatch(y, p.id))));
  const live = m.court ? playing().map(x => x.m).filter(y => y !== m) : [];
  const made = Engine.drawOne(pool, data.pairs, rounds, Engine.care(data, rounds), m, Engine.plan(data, rounds, keep.filter(y => !scored(y)), live));
  if (!made) return status('지금 쉬는 사람으로는 다른 조합이 없습니다.', true);
  m.blue = made.blue; m.white = made.white; picked = null;
  for (const id of idsOf(m)) unpull(id);
  change(`${no}라운드 ${labelOf(m, k)} 다시 뽑기`);
}
// 마지막 라운드에서 아직 입장하지 않은 경기를 새로 짠다
const fresh = r => r.matches.filter(m => !m.on && !touched(m));
function redrawRound() {
  const r = data.rounds.at(-1), old = fresh(r), keep = r.matches.filter(m => !old.includes(m)), before = data.rounds.slice(0, -1);
  const pool = ready().filter(p => !r.pulled.includes(p.id) && !keep.some(m => inMatch(m, p.id)));
  const live = playing().map(x => x.m).filter(m => !old.includes(m)), seen = [...before, { matches: keep, pulled: [] }];
  const made = Engine.drawRound(pool, data.pairs, before, keep.length ? old.length : data.settings.courts, Engine.care(data, seen), Engine.plan(data, before, keep, live));
  if (!made.length) return status('다시 뽑을 수 있는 사람이 부족합니다.', true);
  made.forEach((m, i) => { if (old[i]) Object.assign(m, { id: old[i].id, double: old[i].double }); });
  r.matches = [...keep, ...made]; picked = null;
  if (old.some(m => m.court)) putReady(); // 코트를 받았던 경기였으면 빈 코트에 다시 배정한다
  change(`${data.rounds.length}라운드 다시 뽑기`);
}
/* ---------- 라운드 넘기기 ---------- */
const cards = new Map(); // 경기 id → 카드
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
function renderRounds() {
  const n = data.rounds.length;
  view = Math.min(view, n - 1);
  const waits = new Map(Engine.waiting(data).map(x => [x.m, x])), free = Engine.freeCourts(data);
  const rank = x => x.m.court || 100 + x.k; // 코트 번호순, 그다음 순서 대기. 버튼을 눌러도 카드가 자리를 옮기지 않는다
  cards.clear();
  $('rounds').hidden = $('roundBar').hidden = !n;
  const all = data.rounds.map((r, i) => r.matches.map((m, k) => ({ r, m, no: i + 1, k: k + 1 })));
  const slide = (label, list, live) => {
    const box = el('section', 'slide'), grid = el('div', 'courts');
    box.setAttribute('aria-label', label);
    for (const x of list) {
      const c = card(x, waits.get(x.m), free, live);
      if (live) cards.set(x.m.id, c);
      grid.append(c);
    }
    if (!list.length) grid.append(el('p', 'hint', '진행 중이거나 기다리는 경기가 없습니다.'));
    box.append(grid); return box;
  };
  // 진행카드는 코트 수만큼만 보여준다. 코트에 있는 경기를 번호순으로 놓고, 빈 코트가 있으면 바로 넣을 수 있는 경기, 다음 순서 경기로 채운다
  const open = all.flat().filter(x => !scored(x.m)), on = open.filter(x => x.m.court).sort((a, b) => a.m.court - b.m.court), wait = open.filter(x => !x.m.court);
  const left = [...on, ...wait.sort((a, b) => !!waits.get(b.m)?.ok - !!waits.get(a.m)?.ok).slice(0, Math.max(0, data.settings.courts - on.length))];
  $('slides').replaceChildren(slide('진행카드', left, true), ...all.map((list, i) => slide(`${i + 1}라운드`, list.sort((a, b) => rank(a) - rank(b)))));
}
// 코트 줄, 라운드 표시, 휴식 명단
function renderNow() {
  const list = Engine.waiting(data), free = Engine.freeCourts(data), can = list.some(x => x.ok) || (!list.length ? !data.settings.stopped : free.length > 0 && !!Engine.refill(data, true));
  const on = playing(), courts = [...new Set([...Array.from({ length: data.settings.courts }, (_, i) => i + 1), ...on.map(x => x.m.court)])].sort((a, b) => a - b);
  $('strip').hidden = !data.rounds.length;
  $('strip').replaceChildren(...courts.map(c => {
    const x = on.find(x => x.m.court === c), b = el('button', x ? (x.m.on ? '' : 'call') : 'free' + (can && !VIEW_ONLY ? ' can' : '')); b.type = 'button';
    b.append(el('b', '', `${c}코트`), el('span', '', x ? (x.m.on ? '경기 중' : '경기 대기') : can && !VIEW_ONLY ? '다음 경기' : '비어 있음'));
    b.onclick = () => { if (x) return showCard(x); if (!VIEW_ONLY) openGame({ step: 'next', court: c }); };
    return b;
  }));
  renderTabs();

  const queued = new Map(); for (const x of list) for (const id of idsOf(x.m)) if (!queued.has(id)) queued.set(id, x);
  const first = Engine.firsts(data.rounds), rest = resting().sort((a, b) => queued.has(a.id) - queued.has(b.id) || first.has(b.id) - first.has(a.id));
  $('restBox').hidden = !data.rounds.length;
  $('restHint').hidden = !rest.length;
  $('rest').replaceChildren(el('strong', '', `휴식 ${rest.length}명`), ...rest.map(p => {
    const b = who(p.id, p.team, false); b.classList.add(p.team);
    const note = [data.settings.staff.includes(p.id) && !VIEW_ONLY ? '운영진' : '', queued.has(p.id) ? `${queued.get(p.id).no}라운드 대기` : first.has(p.id) ? '다음 우선' : ''].filter(Boolean).join(', ');
    if (note) b.append(el('em', '', note));
    return b;
  }));
  $('badBox').hidden = !unfinished().some(({ m }) => SIDES.some(t => m[t].some(id => misplaced(m, t, id))));
}
let tabCount = 0;
function renderTabs() {
  if (!data.rounds.length) return;
  const live = playing().filter(x => x.m.on).length, calls = playing().length - live, waits = queue().length;
  $('liveTab').setAttribute('aria-pressed', view < 0);
  $('liveTab').replaceChildren('진행카드', el('span', '', calls ? `경기 대기 ${calls}` : live ? `경기 중 ${live}` : waits ? `순서 대기 ${waits}` : '없음'));
  const free = Engine.freeCourts(data).length, ok = new Set(free ? Engine.waiting(data).filter(x => x.ok).map(x => x.m) : []);
  $('roundTabs').replaceChildren(...data.rounds.map((r, i) => {
    const can = r.matches.filter(m => ok.has(m)).length, on = r.matches.filter(m => m.on && !scored(m)).length, call = r.matches.filter(m => m.court && !m.on && !scored(m)).length, wait = r.matches.filter(m => !m.court && !scored(m)).length;
    const b = el('button', (can || call) && !VIEW_ONLY ? 'can' : '', `${i + 1}라운드`); b.type = 'button'; b.dataset.r = i % 6;
    b.setAttribute('aria-pressed', i === view);
    b.append(el('span', '', can && !VIEW_ONLY ? `배정 가능 ${can}` : call ? `경기 대기 ${call}` : on ? `경기 중 ${on}` : wait ? `순서 대기 ${wait}` : '종료'));
    b.onclick = () => showRound(i); return b;
  }));
  // 고른 라운드가 줄 밖에 있으면 보이게 넘긴다. 진행카드를 볼 때는 라운드 수가 바뀐 때만 마지막 라운드 쪽으로 넘긴다
  const bar = $('roundTabs'), tab = view >= 0 ? bar.children[view] : tabCount !== data.rounds.length && bar.lastChild;
  if (bar.clientWidth) tabCount = data.rounds.length;
  if (tab && (tab.offsetLeft < bar.scrollLeft || tab.offsetLeft + tab.offsetWidth > bar.scrollLeft + bar.clientWidth)) bar.scrollLeft = tab.offsetLeft - 40;

  $('stepText').textContent = view < 0 ? '진행카드' : `${view + 1} / ${data.rounds.length} 라운드`;
  $('stepPrev').disabled = view < 0; $('stepNext').disabled = view === data.rounds.length - 1;
  $('addRound').hidden = view >= 0 || data.settings.stopped;
  for (const id of ['roundTitle', 'copyImage', 'copyText', 'allTwice', 'again', 'dropRound']) $(id).hidden = view < 0;
  if (view < 0) return;
  const r = data.rounds[view], last = view === data.rounds.length - 1, open = fresh(r).length;
  $('roundTitle').textContent = `${view + 1}라운드 전체 (${r.target}점 내기)`;
  $('allTwice').textContent = r.matches.every(m => m.double) ? '전체 2배 해제' : '전체 2배';
  $('dropRound').hidden = !last; $('again').hidden = !last || !open || data.settings.stopped; // 뒤 라운드가 앞 라운드를 보고 짜였으므로 마지막 라운드만 새로 짜거나 지운다
  $('again').textContent = open < r.matches.length ? `입장 전 ${open}경기 다시 뽑기` : '전체 다시 뽑기';
}
const slideSeen = s => { const b = $('slides'); return s.offsetLeft >= b.scrollLeft - 8 && s.offsetLeft + s.offsetWidth <= b.scrollLeft + b.clientWidth + 8; };
// 보고 있던 라운드가 화면에서 벗어나 있으면 제자리로 돌린다
function settle() {
  const s = data?.rounds.length ? $('slides').children[view + 1] : null;
  if (s && $('slides').clientWidth && !slideSeen(s)) $('slides').scrollLeft = s.offsetLeft;
}
let moving = 0; // 버튼으로 넘기는 동안에는 지나가는 라운드를 고른 것으로 치지 않는다
function showRound(i, force) {
  view = i; renderTabs();
  const s = $('slides').children[i + 1];
  if (slideSeen(s) && !force) return;
  clearTimeout(moving); moving = setTimeout(() => { moving = 0; settle(); }, 150);
  $('slides').scrollTo({ left: s.offsetLeft, behavior: 'instant' }); // 부드럽게 넘기면 느린 휴대폰에서 옆 라운드로 밀릴 수 있다
}
$('slides').addEventListener('scroll', () => {
  const list = [...$('slides').children];
  if (moving || !data?.rounds.length || !list[view + 1] || slideSeen(list[view + 1])) return;
  const far = s => Math.abs(s.offsetLeft - $('slides').scrollLeft);
  const i = list.reduce((best, s, j) => far(s) < far(list[best]) ? j : best, 0) - 1;
  if (i !== view) { view = i; renderTabs(); }
}, { passive: true });
new ResizeObserver(settle).observe($('slides')); // 탭을 열거나 화면을 돌렸을 때
$('stepPrev').onclick = () => showRound(view - 1);
$('stepNext').onclick = () => showRound(view + 1);
$('liveTab').onclick = () => showRound(-1);
// 마우스로도 카드를 잡아 끌어 넘긴다. 휴대폰은 손가락으로 밀면 브라우저가 넘겨준다
{
  const box = $('slides'); let grab = null;
  box.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button && data?.rounds.length) grab = { x: e.clientX, left: box.scrollLeft, from: view, on: false }; });
  window.addEventListener('pointermove', e => {
    if (!grab) return;
    const d = e.clientX - grab.x;
    if (!grab.on && Math.abs(d) < 8) return;
    if (!grab.on) { grab.on = true; box.classList.add('grab'); clearTimeout(moving); moving = -1; }
    box.scrollLeft = grab.left - d;
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => {
    const g = grab; grab = null;
    if (!g?.on) return;
    const d = e.clientX - g.x, to = Math.abs(d) < 50 ? g.from : g.from + (d < 0 ? 1 : -1);
    window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, true), 0); // 끌다가 놓은 것을 누른 것으로 치지 않는다
    showRound(Math.max(-1, Math.min(data.rounds.length - 1, to)), true);
    setTimeout(() => box.classList.remove('grab'), 100);
  });
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
}
function showCard(x) {
  showRound(-1);
  const c = cards.get(x.m.id), box = c.getBoundingClientRect();
  scrollTo({ top: scrollY + box.top - Math.max(90, (innerHeight - box.height) / 2), behavior: smooth() });
  flash(x.m.id);
}

function flash(id) { const c = cards.get(id); c?.classList.add('flash'); setTimeout(() => c?.classList.remove('flash'), 1500); }

/* ---------- 진행 창: 점수 입력, 빈 코트에 다음 경기 ---------- */
// step: score(점수 입력, 수정), next(빈 코트에 다음 경기). 자료가 새로 와도 이어지게 경기 id로 기억한다
let game = null;
const findMatch = id => data.rounds.flatMap((r, i) => r.matches.map((m, k) => ({ r, m, no: i + 1, k: k + 1 }))).find(x => x.m.id === id);
function openGame(g) {
  game = g; drawGame();
  if (game && !$('game').open) $('game').showModal();
  $('game').scrollTop = 0;
}
const closeGame = () => { game = null; if ($('game').open) $('game').close(); };
$('game').addEventListener('close', () => { game = null; });
// 다른 기기의 변경이나 되돌리기로 창의 내용이 맞지 않게 되면 고치거나 닫는다
function syncGame() {
  if (!game) return;
  if (game.step === 'score') {
    const x = findMatch(game.id);
    if (!x || scored(x.m) !== game.edit || (!scored(x.m) && !x.m.on)) { closeGame(); toast('그사이 이 경기가 바뀌어 점수 창을 닫았습니다.'); }
  } else if (game.step === 'next' && !Engine.freeCourts(data).includes(game.court)) closeGame();
  else drawGame();
}
function assign(court, want) {
  const put = nextGame(court, want);
  picked = null;
  if (!put.length) {
    if (!data.rounds.length || !queue().length) return $('gameErr') ? $('gameErr').textContent = '대진을 짜려면 팀마다 2명 이상 있어야 합니다.' : status('대진을 짜려면 팀마다 2명 이상 있어야 합니다.', true);
    closeGame(); change('다음 라운드 대진'); return toast('대진을 만들었습니다. 뛰는 사람이 나오면 배정할 수 있습니다.');
  }
  closeGame(); view = -1;
  change(put.map(m => `${m.court}코트`).join(', ') + ' 배정');
  landed(put);
}
// 새로 코트에 들어간 경기를 알리고 카드를 잠깐 밝힌다
function landed(put) {
  toast(put.map(m => `${m.court}코트 다음 경기: ${pairText(m)}`).join('\n') + (remade ? '\n쉬는 사람들로 대진을 다시 짰습니다.' : ''));
  put.forEach(m => flash(m.id));
}
// 몇 코트가 끝나야 어떤 경기를 넣을 수 있는지, 가장 적게 기다리는 두 경기만 알려준다
function waitHint(list) {
  const near = list.filter(x => x.blocked.length && x.blocked.every(y => y.by.m.court)).map(x => ({ x, on: [...new Set(x.blocked.map(y => y.by.m.court))].sort((a, b) => a - b) })).sort((a, b) => a.on.length - b.on.length).slice(0, 2);
  if (near.length) return near.map(({ x, on }) => `${on.join(', ')}코트가 끝나면 ${x.no}라운드 ${x.k}경기를 넣을 수 있습니다.`);
  return [list.some(x => x.short) ? '지금 넣으면 운영진이 모두 경기에 들어가게 됩니다. 운영진이 뛰는 코트가 끝나면 넣을 수 있습니다.' : '빠진 사람을 바꾸면 넣을 수 있습니다.'];
}
function drawGame() {
  const box = $('gameBody'), shut = (text = '닫기') => button(text, 'grow', closeGame), acts = (...list) => { const a = el('div', 'acts'); a.append(...list); return a; };
  if (game.step === 'score') {
    const { r, m, no, k } = findMatch(game.id), form = el('form'), err = el('p', 'alert'), row = el('div', 'duel');
    game.edit = scored(m); err.setAttribute('role', 'alert');
    const inputs = SIDES.map((t, j) => {
      const n = el('input', 'score'); n.type = 'number'; n.min = 0; n.max = r.target; n.inputMode = 'numeric'; n.value = m.score[j] ?? ''; n.setAttribute('aria-label', TEAM[t] + ' 점수'); return n;
    });
    let won = game.edit ? (m.score[0] > m.score[1] ? 0 : 1) : -1;
    // 이긴 팀은 내기 점수로 고정하고, 진 팀 칸에는 그보다 낮은 점수만 받는다
    const picks = [], high = () => won >= 0 && Number(inputs[1 - won].value) >= r.target, limit = () => `진 팀 점수는 0~${r.target - 1}점까지 넣을 수 있습니다.`;
    const mark = () => {
      picks.forEach((b, j) => { b.setAttribute('aria-pressed', j === won); b.lastChild.textContent = j === won ? '승리' : '이겼으면 누르기'; });
      inputs.forEach((n, j) => { n.readOnly = won < 0 || j === won; if (j === won) n.value = r.target; });
    };
    const win = j => {
      const was = won; won = j; err.textContent = '';
      const lose = inputs[1 - j];
      if (was === 1 - j) lose.value = inputs[j].value; // 이긴 팀을 잘못 골랐던 것이면 진 팀 점수를 옮긴다
      mark(); if (high()) lose.value = '';
      lose.focus(); lose.select();
    };
    row.append(...SIDES.map((t, j) => {
      const s = el('div', 'half ' + t), b = button('', 'pickWin', () => win(j));
      b.append(el('b', '', TEAM[t]), ...m[t].map(id => el('span', '', nameOf(id))), el('em')); picks.push(b);
      inputs[j].oninput = () => { err.textContent = high() ? limit() : ''; };
      inputs[j].onclick = () => { if (won < 0) err.textContent = '이긴 팀을 먼저 눌러주세요.'; };
      s.append(b, inputs[j]); return s;
    }));
    mark(); if (high()) err.textContent = limit();
    form.append(el('h2', '', `${m.court}코트 점수 ${game.edit ? '수정' : '입력'}`), el('p', 'hint', `${no}라운드, ${r.target}점 내기${m.double ? ', 점수 2배' : ''}. 이긴 팀을 누르고 진 팀 점수를 넣으세요.`), row, err);
    const ok = el('button', 'btn main grow', '저장'); form.append(acts(ok, shut()));
    form.noValidate = true;
    form.onsubmit = e => {
      e.preventDefault();
      const v = inputs.map(n => n.value.trim() === '' ? NaN : Number(n.value));
      if (v.some(Number.isNaN)) return err.textContent = won < 0 ? '이긴 팀을 눌러주세요.' : `${TEAM[SIDES[1 - won]]} 점수를 넣어주세요.`;
      if (!Number.isInteger(v[1 - won]) || v[1 - won] < 0 || high()) return err.textContent = limit();
      const now = findMatch(game.id).m, edit = game.edit, court = now.court, before = new Set(playing().map(x => x.m.id));
      now.score = v; closeGame();
      if (edit) { change(`${court}코트 점수`); return toast(`${court}코트 점수를 ${v.join(' : ')}로 고쳤습니다.`); }
      // 짜둔 대진이 없으면 다음 라운드를 만들고, 바로 뛸 수 있는 경기를 빈 코트에 넣는다
      const { stopped } = data.settings, put = nextGame(court).filter(m => !m.on && !before.has(m.id));
      picked = null; view = -1;
      change(`${court}코트 점수`);
      if (put.length) return landed(put);
      toast(`${court}코트 점수를 저장했습니다.${!unfinished().length && stopped ? ' 남은 경기가 없습니다. 행사 종료를 누르세요.' : stopped && !queue().length ? ' 대진 생성을 중지해 새 경기는 넣지 않습니다.' : ' 바로 넣을 수 있는 경기가 없습니다. ' + (queue().length ? waitHint(Engine.waiting(data))[0] : '대진을 짜려면 팀마다 2명 이상 있어야 합니다.')}`);
    };
    return box.replaceChildren(form);
  }
  if (game.step === 'next') {
    const { court } = game, list = Engine.waiting(data), ok = list.filter(x => x.ok), err = el('p', 'alert'), out = [];
    err.id = 'gameErr';
    out.push(el('h2', '', `${court}코트가 비어 있습니다`));
    if (data.settings.stopped && !list.length) out.push(el('p', '', '대진 생성을 중지해 새 경기를 넣지 않습니다.'));
    else if (ok.length || !list.length) {
      const x = ok[0];
      out.push(el('p', '', x ? `${x.no}라운드 ${x.k}경기: ${pairText(x.m)}` : `${data.rounds.length + 1}라운드 대진을 ${data.settings.courts}개 코트만큼 한꺼번에 만들고, 바로 뛸 수 있는 경기를 이 코트에 넣습니다.`));
      out.push(button(x ? '다음 경기' : `다음 경기 (${data.rounds.length + 1}라운드 대진 뽑기)`, 'main big', () => assign(court)));
      if (ok.length > 1) { const d = el('details'); d.append(el('summary', '', '다른 경기 고르기'), ...ok.slice(1).map(y => button(`${y.no}라운드 ${y.k}경기: ${pairText(y.m)}`, 'pickGame', () => assign(court, y.m.id)))); out.push(d); }
    } else if (Engine.refill(data, true)) out.push(el('p', '', '기다리는 대진마다 뛰고 있는 사람이 있습니다. 쉬는 사람들로 대진을 다시 짜서 이 코트에 넣습니다.'), button('다시 짜서 다음 경기', 'main big', () => assign(court)));
    else out.push(el('p', '', '지금 바로 넣을 수 있는 경기가 없습니다.'), ...waitHint(list).map(t => el('p', 'hint', t)));
    return box.replaceChildren(...out, err, acts(shut()));
  }
}

/* ---------- 버튼 ---------- */
function addRound() {
  if (data.settings.stopped) return status('대진 생성을 중지한 뒤에는 새 대진을 만들지 않습니다.', true);
  if (data.rounds.length >= 200) return status('라운드를 더 만들 수 없습니다.', true);
  const made = nextRound();
  if (!made.length) return status('대진을 짜려면 팀마다 2명 이상 있어야 합니다.', true);
  picked = null; if (data.rounds.length > 1) view = data.rounds.length - 1;
  change(`${data.rounds.length}라운드 뽑기`);
}
$('draw').onclick = $('addRound').onclick = addRound;
$('again').onclick = redrawRound;
$('dropRound').onclick = () => {
  if (data.rounds.at(-1).matches.some(m => m.on || touched(m)) && !confirm('이 라운드의 대진과 점수를 모두 삭제할까요?')) return;
  picked = null; data.rounds.pop(); change('라운드 삭제');
};
$('fixBad').onclick = () => { fillAndTell(''); change('빠진 자리 교체'); };
$('undoMatch').onclick = $('undoMatch2').onclick = undoMatch;
$('allTwice').onclick = () => {
  const list = data.rounds[view].matches, on = !list.every(m => m.double);
  for (const m of list) m.double = on;
  change(`${view + 1}라운드 전체 2배 ${on ? '적용' : '해제'}`);
};
$('split').onclick = () => {
  if (!data) return;
  const list = data.players.filter(p => p.present && !p.out && p.level);
  if (list.length < 4) return status((master ? '레벨' : '실력') + '이 정해진 참석자가 4명 이상 있어야 합니다.', true);
  if (master && FIX.some(id => $(id).value)) { $('fixBox').scrollIntoView({ block: 'center' }); return status('꼭 만들 경기를 아직 저장하지 않았습니다. 네 사람을 모두 고르거나 고른 사람을 지워주세요.', true); }
  if (data.rounds.length && !confirm('팀을 다시 나누면 지금까지의 대진과 점수가 모두 지워집니다. 계속할까요?')) return;
  const t = Engine.splitTeams(list, data.settings.together, data.settings.fixed);
  for (const p of data.players) p.team = t.blue.includes(p.id) ? 'blue' : t.white.includes(p.id) ? 'white' : null;
  data.rounds = []; data.settings.finale = data.settings.ended = data.settings.stopped = false; picked = null; view = -1;
  change('팀 나누기');
  // 조건대로 나뉘었는지 확인해 알려준다. 일반 운영진 화면에는 조건이 있다는 것도 보이지 않는다
  const s = data.settings, todo = s.fixed.map(f => [f, fixState(f, true, [f])]), off = todo.filter(([, st]) => st[0] !== '다음 대진에 넣음');
  const say = () => { if (master && s.fixed.length) toast(`꼭 만들 경기 ${s.fixed.length}개 중 ${s.fixed.length - off.length}개에 맞춰 팀을 나눴습니다.${off.map(([f, st]) => `\n${fixText(f)}: ${st[0]}`).join('')}`); };
  if (s.fx) Fx.split({ blue: members('blue').map(p => p.name), white: members('white').map(p => p.name) }).then(say); else say();
};
// 팀, 대진, 점수, 경기 제외를 모두 비운다. 명단, 레벨, 참석 여부, 경기 설정은 그대로 둔다
$('reset').onclick = () => {
  if (!data || !confirm('팀, 대진, 점수를 모두 지우고 처음 상태로 돌아갈까요?\n명단과 참석 여부는 그대로 남습니다.')) return;
  for (const p of data.players) { p.team = null; p.out = false; }
  data.rounds = []; data.settings.finale = data.settings.ended = data.settings.stopped = false; picked = null; view = -1;
  $('setup').open = true;
  change('팀, 대진 초기화');
  toast('팀과 대진을 모두 비웠습니다. 잘못 눌렀다면 되돌리기를 누르세요.');
};
function setTarget(v) {
  if (!data) return;
  data.settings.target = v;
  for (const r of data.rounds) if (!r.matches.some(m => m.on || touched(m))) r.target = v; // 아직 시작하지 않은 라운드에는 바로 적용
  change(`${v}점 내기로 변경`);
}
$('presets').append(...[21, 25].map(v => {
  const b = el('button', 'btn', v + '점'); b.type = 'button'; b.value = v; b.onclick = () => setTarget(v);
  return b;
}));
$('staffAdd').onchange = () => { const id = $('staffAdd').value; if (id) { data.settings.staff.push(id); change('운영진 변경'); } };
for (const id of ['duoA', 'duoB']) $(id).onchange = () => {
  const two = [$('duoA').value, $('duoB').value], s = data.settings;
  if (!two[0] || !two[1]) return;
  $('duoA').value = $('duoB').value = '';
  if (two[0] === two[1]) return status('서로 다른 두 사람을 골라주세요.', true);
  if (Engine.clash([...s.together, two], s.fixed)) return status('이미 정한 같은 편이나 꼭 만들 경기와 어긋나 추가할 수 없습니다.', true);
  if (!s.together.some(x => Engine.key(...x) === Engine.key(...two))) { s.together.push(two); change('같은 편 조건 변경'); }
};
// 네 사람을 모두 고르면 바로 저장한다
const FIX = ['fixA', 'fixB', 'fixC', 'fixD'];
for (const id of FIX) $(id).onchange = () => {
  const boxes = FIX.map($), f = boxes.map(b => b.value), s = data.settings, staff = s.staff.filter(byId), bad = text => { $('fixErr').textContent = text; }, left = f.filter(v => !v).length;
  if (left) return bad(left < 4 ? `${left}명을 더 고르면 저장됩니다.` : '');
  if (new Set(f).size < 4) return bad('서로 다른 네 사람을 골라주세요.');
  if (s.fixed.some(x => Engine.matchKey(...x) === Engine.matchKey(...f))) return bad('이미 추가한 경기입니다.');
  if (s.fixed.length >= 20) return bad('꼭 만들 경기는 20개까지 정할 수 있습니다.');
  if (staff.length && staff.every(id => f.includes(id))) return bad('운영진이 모두 들어가는 경기는 만들 수 없습니다. 한 명은 쉬면서 진행을 맡아야 합니다.');
  if (Engine.clash(s.together, [...s.fixed, f])) return bad('이미 정한 같은 편이나 꼭 만들 경기와 팀이 어긋나 추가할 수 없습니다.');
  bad(''); for (const b of boxes) b.value = '';
  s.fixed.push(f); change('꼭 만들 경기 변경');
  toast(`저장했습니다: ${fixText(f)}.${data.players.some(p => p.team) && fixState(f, true, [f])[1] ? ' 지금 팀과 맞지 않으니 팀을 다시 나누세요.' : ''}`);
};
$('courts').onchange = () => {
  if (!data) return;
  const v = Number($('courts').value);
  if (!Number.isInteger(v) || v < 1 || v > 12) { $('courts').value = data.settings.courts; return status('코트는 1~12면으로 정해주세요.', true); }
  data.settings.courts = v; change(`코트 ${v}면으로 변경`);
};
$('easy').onchange = () => {
  if (!data) return;
  const top = Number($('easy').value);
  data.levels.forEach((l, i) => { l.easy = i < top; });
  change(top ? `왕초보 기준 레벨 ${top} 이하` : '왕초보 기준 해제');
};
for (const id of ['fx', 'recordsPublic']) $(id).onchange = () => { if (data) { data.settings[id] = $(id).checked; change(); } };
$('power').onclick = () => { showPower = !showPower; renderMatch(); };
// 종료하면 새 라운드와 대진을 만들지 않는다. 이미 만든 대진은 남겨두고, 필요하면 지운다
// 끝내기는 두 단계: 대진 생성 중지 → 남은 경기를 마치거나 삭제 → 행사 종료
// 중지하면 코트를 받지 않은 대진은 지운다. 경기 중, 경기 대기, 점수가 있는 경기는 남긴다
$('stop').onclick = () => {
  const list = queue(), on = playing().length;
  if (!confirm(`대진 생성을 중지할까요?\n${list.length ? `코트에 배정되지 않은 대진 ${list.length}경기를 삭제하고, ` : ''}새 대진은 더 만들지 않습니다.\n경기 중이거나 경기 대기인 ${on}경기와 끝난 경기의 점수는 그대로 남습니다.`)) return;
  for (const x of list) removeMatch(x.m);
  data.settings.stopped = true; picked = null; view = -1; change('대진 생성 중지');
  toast(`대진 생성을 중지했습니다.${list.length ? ` 기다리던 대진 ${list.length}경기를 삭제했습니다.` : ''} 남은 경기는 ${on}경기입니다.`);
  $('endBox').scrollIntoView({ block: 'center', behavior: smooth() });
};
$('end').onclick = () => {
  if (unfinished().length || !confirm('행사를 종료하고 최종 결과를 보여줄까요?')) return;
  data.settings.ended = true; change('행사 종료');
  $('endBox').scrollIntoView({ block: 'center', behavior: smooth() });
};
$('resume').onclick = () => {
  const s = data.settings;
  if (s.ended) { s.ended = s.finale = false; return change('행사 종료 취소'); }
  s.stopped = false; change('대진 생성 다시 시작');
};
$('dropIdle').onclick = () => {
  const list = unfinished().filter(x => !x.m.on);
  if (!confirm(`시작하지 않은 대진 ${list.length}경기를 모두 삭제할까요?\n경기 중이거나 점수가 있는 경기는 그대로 남습니다.`)) return;
  for (const x of list) removeMatch(x.m);
  picked = null; change(`남은 대진 ${list.length}경기 삭제`);
};
$('finale').onclick = () => {
  const s = data.settings;
  if (s.finale) { s.finale = false; return change(); }
  const left = playing().filter(x => x.m.on).length;
  if (left && !confirm(`아직 끝나지 않은 경기가 ${left}개 있습니다. 지금 점수로 발표할까요?`)) return;
  s.finale = true; change();
  Fx.finale({ event: data.event, ...Engine.totals(data.rounds), honors: s.recordsPublic || s.ended ? Engine.honors(Engine.records(data)) : [] });
};

/* ---------- 대진 복사 ---------- */
const copyList = () => (data.rounds[view]?.matches || []).map((m, i) => ({ m, label: labelOf(m, i + 1) }));
const copyTitle = () => `${view + 1}라운드 대진 (${data.rounds[view].target}점 내기)`;
async function copyText() {
  const list = copyList();
  if (!list.length) return status('복사할 대진이 없습니다.', true);
  const rest = ready().filter(p => !list.some(x => inMatch(x.m, p.id))).map(p => p.name);
  const text = [data.event, copyTitle(), '', ...list.map(({ m, label }) => `${label}  청 ${m.blue.map(nameOf).join(', ')}  vs  백 ${m.white.map(nameOf).join(', ')}${m.double ? '  (점수 2배)' : ''}`),
    ...(rest.length ? ['', `휴식  ${rest.join(', ')}`] : [])].join('\n');
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { // https가 아닌 주소에서는 예전 방식으로 복사한다
    const t = el('textarea'); t.value = text; t.style.position = 'fixed'; document.body.append(t); t.select();
    ok = document.execCommand('copy'); t.remove();
  }
  ok ? status('대진을 글로 복사했습니다.') : status('복사하지 못했습니다.', true);
}
// 보고 있는 라운드를 한 장으로 정리한다: 지금까지의 팀 합계, 앞 라운드 결과, 이 라운드 대진(점수가 있으면 점수까지), 쉬는 사람, 기준 시각
// shot: 행사가 끝난 뒤 결과만 담을 라운드 번호들. 최종 합계와 그 라운드들의 결과를 그린다
function drawImage(shot) {
  const W = 1080, now = data.rounds[shot ? shot[0] : view], prev = shot ? null : data.rounds[view - 1], { sum, win } = Engine.totals(data.rounds), any = data.rounds.some(r => r.matches.some(scored));
  const c = el('canvas'), g = c.getContext('2d'), rest = ready().filter(p => !now.matches.some(m => inMatch(m, p.id))).map(p => p.name);
  const font = (px, bold) => g.font = `${bold ? '700 ' : ''}${px}px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  const text = (s, x, y, px, color, max, bold = true) => { font(px, bold); while (g.measureText(s).width > max && px > 14) font(--px, bold); g.fillStyle = color; g.fillText(s, x, y); };
  const lines = []; font(32, false); // 쉬는 사람은 이름이 끊기지 않게 줄을 나눈다
  const extra = shot && shot.length > 1 ? Engine.honors(Engine.records(data)) : [];
  if (!shot) for (const n of rest) { const s = lines.length ? lines.at(-1) + ', ' + n : '휴식  ' + n; if (lines.length && g.measureText(s).width > W - 90) lines.push(n); else lines[Math.max(0, lines.length - 1)] = s; }
  const small = 92, big = 132, over = r => r.matches.every(scored);
  c.width = W; c.height = 100 + (any ? 170 : 0) + (prev ? 80 + small * prev.matches.length + 20 : 0) + 84 + big * now.matches.length + 10 + lines.length * 46 + 84;
  if (shot) c.height = 100 + 170 + 90 + shot.reduce((h, i) => h + 84 + big * data.rounds[i].matches.length + 14, 0) + (extra.length ? 20 + extra.length * 50 : 0) + 76;
  g.fillStyle = '#0f3526'; g.fillRect(0, 0, W, c.height);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let y = 100;
  text(data.event, W / 2, 56, 40, '#ffffff', W - 80);
  if (any) {
    g.fillStyle = '#1f5fa8'; g.fillRect(40, y, 500, 140); g.fillStyle = '#e3eae5'; g.fillRect(540, y, 500, 140);
    [['청팀', 290, '#ffffff'], ['백팀', 790, '#18211c']].forEach(([t, x, col], i) => { text(t, x - 165, y + 74, 36, col, 100); text(String(sum[i]), x, y + 72, 92, col, 200); text(win[i] + '승', x + 165, y + 74, 36, col, 100, false); });
    y += 170;
  }
  const rows = (r, h, px) => r.matches.forEach((m, i) => {
    const done = scored(m), mid = y + (h - 12) / 2, label = labelOf(m, i + 1), dim = j => done && m.score[j] < m.score[1 - j] ? 0.68 : 1;
    [['#1f5fa8', 40, 400, '#ffffff', m.blue], ['#e3eae5', 640, 400, '#18211c', m.white]].forEach(([bg, x, w, col, ids], j) => {
      g.fillStyle = bg; g.fillRect(x, y, w, h - 12);
      g.globalAlpha = dim(j); text(ids.map(nameOf).join('  '), x + w / 2, mid, px, col, w - 30); g.globalAlpha = 1; // 진 팀은 흐리게
    });
    g.fillStyle = '#ffffff'; g.fillRect(440, y, 200, h - 12);
    const sub = [done ? label : '', m.double ? '점수 2배' : ''].filter(Boolean).join(' ');
    text(done ? m.score.join(' : ') : label, W / 2, sub ? mid - 14 : mid, done ? 42 : 40, '#18211c', 180);
    if (sub) text(sub, W / 2, mid + 24, 24, m.double ? '#8a5a00' : '#46534b', 180, m.double);
    y += h;
  });
  const t = new Date(), at = `${t.getMonth() + 1}월 ${t.getDate()}일 ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
  const blob = () => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('image')), 'image/png'));
  if (shot) {
    text(sum[0] === sum[1] ? '최종 결과: 무승부' : `최종 결과: ${TEAM[SIDES[sum[0] > sum[1] ? 0 : 1]]} 우승`, W / 2, y + 34, 54, '#ffe08a', W - 80); y += 90;
    for (const i of shot) { const r = data.rounds[i]; text(`${i + 1}라운드 결과 (${r.target}점 내기)`, W / 2, y + 40, 46, '#ffffff', W - 80); y += 84; rows(r, big, 46); y += 14; }
    if (extra.length) { y += 20; for (const s of extra) { text(s, W / 2, y + 20, 34, '#cfe2d8', W - 80); y += 50; } }
    text(`${at} 기준`, W / 2, y + 34, 28, '#cfe2d8', W - 80, false);
    return blob();
  }
  if (prev) { text(`${view}라운드 ${over(prev) ? '결과' : '진행 상황'}`, W / 2, y + 36, 42, '#cfe2d8', W - 80); y += 80; rows(prev, small, 38); y += 20; }
  text(`${view + 1}라운드 ${over(now) ? '결과' : '대진'} (${now.target}점 내기)`, W / 2, y + 38, 52, '#ffffff', W - 80); y += 84;
  rows(now, big, 46); y += 10;
  for (const s of lines) { text(s, W / 2, y + 22, 32, '#cfe2d8', W - 80, false); y += 46; }
  text(`${at} 기준, 이후 변경은 현장 화면 확인`, W / 2, y + 42, 32, '#ffe08a', W - 80);
  return blob();
}
async function copyShot(shot) {
  const name = shot.length > 1 ? '전체 결과' : `${shot[0] + 1}라운드 결과`;
  $('shotText').textContent = await sendImage(drawImage(shot), name) ? `${name} 이미지를 복사했습니다. 카톡 대화창에 붙여넣으세요.` : `이 브라우저는 이미지 복사를 지원하지 않아 '${name}' 파일로 저장했습니다.`;
}
// 이미지를 복사하고 true를 돌려준다. 이미지 복사를 막는 브라우저에서는 파일로 저장하고 false를 돌려준다
async function sendImage(blob, name) {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return true; } catch {
    const a = el('a'); a.href = URL.createObjectURL(await blob); a.download = `${name}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return false;
  }
}
async function copyImage() {
  const list = copyList();
  if (!list.length) return status('복사할 대진이 없습니다.', true);
  status(await sendImage(drawImage(), `${view + 1}라운드`) ? '대진 이미지를 복사했습니다. 카톡에 붙여넣으세요.' : '이 브라우저는 이미지 복사를 지원하지 않아 파일로 저장했습니다.');
}
$('copyText').onclick = copyText;
$('copyImage').onclick = copyImage;

function showView() {
  const match = Cloud.guest ? location.hash !== '#roster' : location.hash === '#match';
  $('viewPeople').hidden = !Cloud.guest || match;
  $('viewRoster').hidden = Cloud.guest || match; $('viewMatch').hidden = !match;
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', (a.hash === '#match') === match);
}
window.addEventListener('hashchange', () => { showView(); scrollTo(0, 0); });
showView();
load();
