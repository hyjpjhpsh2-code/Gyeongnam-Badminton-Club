// 팀, 대진, 점수 화면. index.html의 data, el, $, change 등을 함께 쓴다.
const TEAM = { blue: '청팀', white: '백팀' }, SIDES = ['blue', 'white'];
let picked = null, showPower = false; // picked: { id, x } 고른 사람과 앉은 경기(쉬는 사람이면 x가 없음)
const openedSetup = { done: false };
let view = null, dock = null; // view: 보고 있는 라운드(0부터), dock: 아래 투입 창에 띄운 빈 코트 번호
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
  set: JSON.stringify({ target: data.settings.target, courts: data.settings.courts }),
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
// 새 라운드를 짠다. 앞 라운드의 구성만 보므로 점수를 넣는 순서와 상관없다. 만든 경기들을 돌려준다
function nextRound() {
  const matches = data.rounds.length < 200 ? Engine.drawRound(ready(), data.pairs, data.rounds, data.settings.courts, Engine.care(data)) : [];
  if (!matches.length) return [];
  data.rounds.push({ target: data.settings.target, pulled: [], matches });
  view = data.rounds.length - 1;
  if (!playing().length) putReady(); // 뛰는 사람이 없으면 바로 코트에 넣는다
  return matches;
}
const nextSeq = () => Math.max(0, ...data.rounds.flatMap(r => r.matches.map(m => m.seq))) + 1;
function putOn(m, court) { m.court = court; m.seq = nextSeq(); }
// 네 명이 모두 빈 대기 경기를 순서대로 빈 코트에 넣는다
function putReady() {
  const put = [];
  for (;;) {
    const court = Engine.freeCourts(data)[0], x = court && Engine.waiting(data).find(x => x.ok);
    if (!x) return put;
    putOn(x.m, court); put.push(x);
  }
}
const pairText = m => `${m.blue.map(nameOf).join(', ')} vs ${m.white.map(nameOf).join(', ')}`;
function start(x, court) {
  putOn(x.m, court); picked = null;
  change(`${court}코트 투입`);
  toast(`${court}코트 입장: ${pairText(x.m)}`);
}
function removeMatch(m) {
  for (const r of data.rounds) r.matches = r.matches.filter(x => x !== m);
  data.rounds = data.rounds.filter(r => r.matches.length);
}
const labelOf = (m, k) => m.court ? `${m.court}코트` : `${k}경기`;
// 저장한 뒤 추첨 장면을 보여주고, 끝나면 안내 문구를 띄운다
function announce(matches, text) {
  const say = () => text && toast(text);
  if (!matches.length || !data.settings.fx) return say();
  Fx.reveal({ title: `${data.rounds.length}라운드 대진`, names: ready().map(p => p.name), matches: matches.map((m, i) => ({ ...m, label: labelOf(m, i + 1), blue: m.blue.map(nameOf), white: m.white.map(nameOf) })) }).then(say);
}

/* ---------- 진행 중 추가, 빼기 ---------- */
// 팀을 나눈 뒤 새로 온 사람은 인원이 적은 팀(같으면 평균이 낮은 팀)에 넣는다
function assignLate() {
  for (const p of newcomers().filter(p => p.level).sort((a, b) => Engine.value(b) - Engine.value(a))) {
    const [b, w] = SIDES.map(t => members(t).filter(q => q.level));
    p.team = b.length !== w.length ? (b.length < w.length ? 'blue' : 'white')
      : Engine.avg(b, Engine.value) <= Engine.avg(w, Engine.value) ? 'blue' : 'white';
  }
}
function moveTeam(id, team) {
  const p = byId(id);
  if (p.team === team) return;
  const isNew = !p.team && p.level;
  p.team = team;
  const got = isNew ? seatNew() : null;
  change(`${p.name} ${TEAM[team]}으로 이동`);
  if (got) announce(got.made, `${p.name}: ${TEAM[team]}. ${got.text}`);
}
// 새로 배치한 사람이 뛸 대진을 마련한다. 진행 중인 경기는 건드리지 않는다
function seatNew() {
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
  announce(got.made, `${list.map(p => `${p.name} ${TEAM[p.team]}`).join(', ')}. ${got.text}`);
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
  return ready().filter(p => p.team === t && p !== out && canSit(p.id, r, m)).sort((a, b) => rank(a) - rank(b) || load(a) - load(b) || (games[a.id] || 0) - (games[b.id] || 0)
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
  $('manTitle').textContent = p.name;
  $('manInfo').textContent = `${TEAM[p.team]}, ${p.level ? '레벨 ' + p.level : '레벨 미정'}, ${games}경기${cared.easy.has(id) ? ', 왕초보' : `, 왕초보와 ${cared.count[id] || 0}경기`}`;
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
  if (Cloud.guest) return;
  const was = picked;
  if (was && was.id === id && was.x?.m === x?.m) { picked = null; return renderMatch(); }
  if (!was || byId(was.id).team !== byId(id).team || (!was.x && !x) || was.id === id || was.x?.m === x?.m) { picked = { id, x }; return renderMatch(); }
  const fits = (who, to, from) => !to || canSit(who, to.r, to.m, from?.m);
  if (!fits(id, was.x, x) || !fits(was.id, x, was.x)) {
    return status(`${nameOf(was.id)}, ${nameOf(id)} 님은 그 라운드의 다른 경기에 있거나 지금 뛰는 중이라 바꿀 수 없습니다.`, true);
  }
  const seat = (to, out, into) => { for (const t of SIDES) { const i = to.m[t].indexOf(out); if (i >= 0) to.m[t][i] = into; } };
  if (was.x) { seat(was.x, was.id, id); if (!x) unpull(id); }
  if (x) { seat(x, id, was.id); if (!was.x) unpull(was.id); }
  picked = null; change(`${nameOf(was.id)}, ${nameOf(id)} 자리 교체`);
}

/* ---------- 화면 ---------- */
function renderMatch() {
  Cloud.people(data);
  const s = data.settings;
  if (document.activeElement !== $('target')) $('target').value = s.target;
  if (document.activeElement !== $('courts')) $('courts').value = s.courts;
  for (const b of $('presets').children) b.setAttribute('aria-pressed', Number(b.value) === s.target);
  const top = data.levels.filter(l => l.easy).length;
  $('easy').replaceChildren(...[0, ...data.levels.map((_, i) => i + 1)].map(l => new Option(l ? `레벨 ${l} 이하` : '적용 안 함', l, false, l === top)));
  $('fx').checked = s.fx; $('recordsPublic').checked = s.recordsPublic;

  const teams = hasTeams(), noLevel = data.players.filter(p => p.present && !p.level && (p.team || !teams));
  if (!openedSetup.done) { openedSetup.done = true; $('setup').open = !teams; }
  if (picked && (!byId(picked.id) || (picked.x && !unfinished().some(x => x.m === picked.x.m && inMatch(x.m, picked.id))))) picked = null;
  renderLate();
  $('split').textContent = teams ? '팀 다시 나누기' : '청백 팀 나누기';
  $('split').classList.toggle('main', !teams);
  $('reset').hidden = !teams && !data.rounds.length;
  const outs = data.players.filter(p => p.present && p.out);
  $('teamWarn').textContent = [['레벨 미정이라 팀과 대진에서 빠지는 사람', noLevel], ['경기에서 제외한 사람', outs]].filter(x => x[1].length).map(([t, l]) => `${t}: ${l.map(p => p.name).join(', ')}`).join('. ');
  $('teamBox').hidden = $('roundBox').hidden = !teams;
  $('undoMatch').hidden = $('undoMatch2').hidden = !mundos.length;
  $('undoMatch2').hidden ||= teams; // 팀이 없을 때만 설정 쪽에 보인다
  $('undoMatch').textContent = $('undoMatch2').textContent = mundos.length ? `되돌리기 (${mundos.at(-1).text})` : '';
  if (!teams) return;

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
  renderRounds(); renderScore(); settle();
}
function renderLate() {
  const list = newcomers(), noLevel = list.filter(p => !p.level);
  $('lateBadge').hidden = $('late').hidden = !list.length;
  $('lateBadge').textContent = list.length;
  $('lateBadge').setAttribute('aria-label', `배치를 기다리는 추가자 ${list.length}명`);
  $('lateTitle').textContent = `추가자 명단 ${list.length}명`;
  $('lateHint').textContent = noLevel.length ? '레벨 미정인 사람은 이름을 눌러 레벨을 정해야 배치됩니다.' : '인원과 실력이 맞는 팀에 자동으로 넣고 대진까지 짭니다.';
  $('place').disabled = noLevel.length === list.length;
  $('lateList').replaceChildren(...list.map(p => {
    const c = el('div', 'chip'); c.dataset.id = p.id;
    const g = el('span', 'grip', '⠿'); g.setAttribute('aria-hidden', 'true');
    const n = el('button', 'name', p.name); n.type = 'button';
    c.append(g, n, el('span', 'tag none', p.level ? 'Lv.' + p.level : '레벨 미정'));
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
// 점수를 넣는 동안 화면 전체를 다시 그리지 않도록, 점수에 따라 바뀌는 것만 모아 갱신한다
function renderScore() {
  const { sum, win } = Engine.totals(data.rounds), all = sum[0] + sum[1];
  SIDES.forEach((t, i) => { Fx.count($('sum-' + t), sum[i]); $('win-' + t).textContent = win[i] + '승'; });
  $('tug').firstElementChild.style.width = (all ? sum[0] / all * 100 : 50) + '%';
  $('finale').textContent = data.settings.finale ? '현황판의 결과 발표 끝내기' : '최종 결과 발표';
  $('finale').hidden = !data.settings.finale && !data.rounds.some(r => r.matches.some(scored));

  const list = Engine.records(data);
  $('records').hidden = !list.length || (Cloud.guest && !data.settings.recordsPublic);
  $('honors').textContent = Engine.honors(list).join(', ');
  $('recordRows').replaceChildren(...list.map(x => {
    const tr = el('tr'), who = el('th', x.team || '', x.name); who.scope = 'row';
    tr.append(who, ...[x.games, x.win, x.lose, (x.diff > 0 ? '+' : '') + x.diff].map(v => el('td', '', v)));
    return tr;
  }));

  $('draw').hidden = data.rounds.length > 0;
  $('draw').textContent = '1라운드 대진 뽑기';
  $('addRound').setAttribute('aria-label', `${data.rounds.length + 1}라운드 대진 만들기`); $('addRound').title = `${data.rounds.length + 1}라운드 만들기`;
  renderWaiting();
  $('undoMatch').hidden = !mundos.length;
  $('undoMatch').textContent = mundos.length ? `되돌리기 (${mundos.at(-1).text})` : '';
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
// 코트에 들어간 경기 카드
function card(x) {
  const { r, m } = x, box = el('div', 'court' + (m.double ? ' double' : '')), state = el('div', 'state'), label = el('span');
  const side = t => {
    const s = el('div', 'side ' + t);
    const j = SIDES.indexOf(t), v = el('button', 'victory', '승리'); v.type = 'button';
    v.setAttribute('aria-label', `${m.court}코트 ${TEAM[t]} 승리`);
    v.onclick = () => win(j);
    s.append(...(j ? [v, names(x, t)] : [names(x, t), v])); victory[j] = v;
    return s;
  };
  const victory = [], mid = el('div', 'mid'), scores = el('div', 'scores'), foot = el('div', 'foot');
  const inputs = [0, 1].map(j => {
    const n = el('input', 'score'); n.type = 'number'; n.min = 0; n.max = 99; n.inputMode = 'numeric';
    n.value = m.score[j] ?? '';
    n.setAttribute('aria-label', `${m.court}코트 ${TEAM[SIDES[j]]} 점수`);
    n.onchange = () => {
      const v = n.value.trim() === '' ? null : Number(n.value);
      // 듀스로 내기 점수를 넘길 수 있으니 99점까지 받고, 잘못 넣어도 지우지 않고 표시만 한다
      const wrong = v !== null && (!Number.isInteger(v) || v < 0 || v > 99);
      n.classList.toggle('wrong', wrong);
      if (wrong) return status('점수는 0~99 사이 숫자로 넣어주세요. 이 칸은 아직 저장되지 않았습니다.', true);
      m.score[j] = v; keep();
      if (scored(m) && m.score[0] === m.score[1]) toast(`${m.court}코트 점수가 ${v}:${v}로 같습니다. 이긴 팀 점수를 확인하세요.`);
    };
    return n;
  });
  // 다음 칸 입력이 끊기지 않게 화면 전체를 다시 그리지 않고 저장한다
  let over = scored(m);
  const keep = () => {
    const ended = scored(m) && !over; over = scored(m);
    if (ended && Engine.freeCourts(data).includes(m.court)) dock = m.court; // 끝난 코트에 넣을 경기를 아래에 띄운다
    recordMatch(`${m.court}코트 점수`); mark(); renderScore(); dirty = true; save();
  };
  // 이긴 팀에 내기 점수를 넣고 진 팀 점수 칸으로 옮긴다. 반대 팀이 이긴 것으로 되어 있었으면 두 점수를 맞바꾼다
  const win = j => {
    const mine = m.score[j], other = m.score[1 - j];
    if (mine === null && (other === null || other < r.target)) m.score[j] = r.target;
    else if (other !== null && (mine === null || mine < other)) m.score = [m.score[1], m.score[0]];
    inputs.forEach((n, i) => { n.value = m.score[i] ?? ''; n.classList.remove('wrong'); });
    keep();
    inputs[1 - j].focus(); inputs[1 - j].select();
  };
  const again = button('다시 뽑기', '', () => redraw(x)), cancel = button('경기 취소', 'warn', () => { picked = null; removeMatch(m); change(`${m.court}코트 경기 취소`); });
  const mark = () => {
    inputs.forEach((n, j) => {
      n.classList.toggle('win', scored(m) && m.score[j] > m.score[1 - j]);
      victory[j].setAttribute('aria-pressed', m.score[j] !== null && m.score[j] > (m.score[1 - j] ?? -1) && (scored(m) || m.score[j] >= r.target));
    });
    again.hidden = cancel.hidden = touched(m);
    for (const e of [...inputs, ...victory]) e.disabled = Cloud.guest && scored(m); // 저장된 점수는 운영진만 고친다
    box.classList.toggle('over', scored(m)); box.classList.toggle('live', !scored(m));
    label.textContent = (scored(m) ? '종료' : '경기 중') + (m.double ? ', 점수 2배' : '');
  };
  const sides = SIDES.map(side);
  mark();
  scores.append(inputs[0], ':', inputs[1]);
  mid.append(scores);
  foot.append(twiceButton(m, `${m.court}코트`), again, cancel);
  tools(state, foot, `${m.court}코트`, [el('b', '', `${m.court}코트`), label]);
  box.append(state, sides[0], mid, sides[1], foot);
  return box;
}
// 아직 코트에 들어가지 않은 경기 카드. x: Engine.waiting의 항목
function waitCard(x, free) {
  const { m, no, k } = x, go = x.ok && free.length > 0, where = `${no}라운드 ${k}경기`;
  const box = el('div', 'court ' + (go ? 'go' : 'hold') + (m.double ? ' double' : '')), state = el('div', 'state'), mid = el('div', 'mid'), foot = el('div', 'foot');
  tools(state, foot, where, [el('b', '', `${k}경기`), el('span', '', (go ? '투입 가능' : x.blocked.length ? `${x.blocked.length}명 기다리는 중` : x.ok ? '빈 코트 기다리는 중' : '빠진 사람 교체 필요') + (m.double ? ', 점수 2배' : ''))]);
  mid.append(go && !Cloud.guest ? button(`${free[0]}코트\n투입`, 'main put', () => start(x, free[0])) : el('small', '', 'vs'));
  foot.append(twiceButton(m, where), button('다시 뽑기', '', () => redraw(x)), button('경기 취소', 'warn', () => { picked = null; removeMatch(m); change(`${where} 취소`); }));
  const side = t => { const s = el('div', 'side ' + t); s.append(names(x, t, x.blocked)); return s; };
  box.append(state, side('blue'), mid, side('white'), foot);
  return box;
}
function who(id, t, bad, x) {
  const on = !!picked && picked.id === id && picked.x?.m === x?.m;
  const b = el('button', 'who' + (bad ? ' bad' : '') + (on ? ' picked' : ''), nameOf(id));
  b.type = 'button'; b.setAttribute('aria-pressed', on);
  b.onclick = () => pick(id, x);
  return b;
}
// 한 경기만 새로 짠다. 연출 없이 바로 바꾼다. 이 경기의 네 명과, 이번 라운드를 쉬는 사람 중에서 고른다
function redraw({ r, m, no, k }) {
  const rounds = data.rounds.map(x => x === r ? { ...r, matches: r.matches.filter(y => y !== m) } : x);
  const pool = ready().filter(p => inMatch(m, p.id) || (!r.pulled.includes(p.id) && canSit(p.id, r, m) && !r.matches.some(y => inMatch(y, p.id))));
  const made = Engine.drawOne(pool, data.pairs, rounds, Engine.care(data, rounds), m);
  if (!made) return status('지금 쉬는 사람으로는 다른 조합이 없습니다.', true);
  m.blue = made.blue; m.white = made.white; picked = null;
  for (const id of idsOf(m)) unpull(id);
  change(`${no}라운드 ${labelOf(m, k)} 다시 뽑기`);
}
// 마지막 라운드를 새로 짠다. 이미 코트에 들어간 경기가 있으면 대기 중인 경기만 바꾼다
function redrawRound() {
  const r = data.rounds.at(-1), wait = r.matches.filter(m => !m.court), whole = !wait.length || wait.length === r.matches.length;
  const before = data.rounds.slice(0, -1), keep = whole ? [] : r.matches.filter(m => m.court), old = whole ? r.matches : wait;
  // 이미 코트에 들어간 라운드를 통째로 바꿀 때는, 앞 라운드에서 아직 뛰는 사람을 넣으면 안 된다
  const on = wait.length ? [] : playing().filter(x => x.r !== r).map(x => x.m);
  const pool = ready().filter(p => !r.pulled.includes(p.id) && ![...keep, ...on].some(m => inMatch(m, p.id)));
  const made = Engine.drawRound(pool, data.pairs, before, whole ? data.settings.courts : old.length, Engine.care(data, [...before, { matches: keep }]));
  if (!made.length) return status('다시 뽑을 수 있는 사람이 부족합니다.', true);
  // 경기 번호와 코트를 물려줘 현황판에 추첨 연출이 또 나오지 않게 한다
  made.forEach((m, i) => { if (old[i]) Object.assign(m, { id: old[i].id, court: old[i].court, seq: old[i].seq, double: old[i].double }); });
  r.matches = [...keep, ...made]; picked = null;
  if (!playing().length) putReady();
  change(`${data.rounds.length}라운드 다시 뽑기`);
}
/* ---------- 라운드 넘기기 ---------- */
const cards = new Map(); // 경기 id → 카드. 점수를 넣는 동안 대기 카드만 갈아 끼운다
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
function renderRounds() {
  const n = data.rounds.length, going = data.rounds.findIndex(r => r.matches.some(m => !scored(m)));
  view = n ? Math.min(view ?? (going < 0 ? n - 1 : going), n - 1) : null;
  const waits = new Map(Engine.waiting(data).map(x => [x.m, x])), free = Engine.freeCourts(data);
  const rank = ({ m }) => waits.get(m)?.ok && free.length ? 0 : scored(m) ? 3 : m.court ? 1 : 2; // 투입 가능, 경기 중, 대기, 종료 순
  cards.clear();
  $('rounds').hidden = $('roundBar').hidden = !n;
  $('slides').replaceChildren(...data.rounds.map((r, i) => {
    const box = el('section', 'slide'), grid = el('div', 'courts');
    box.setAttribute('aria-label', `${i + 1}라운드`);
    for (const x of r.matches.map((m, k) => ({ r, m, no: i + 1, k: k + 1 })).sort((a, b) => rank(a) - rank(b))) {
      const c = waits.has(x.m) ? waitCard(waits.get(x.m), free) : card(x);
      cards.set(x.m.id, c); grid.append(c);
    }
    box.append(grid); return box;
  }));
}
// 점수에 따라 달라지는 것: 코트 줄, 라운드 표시, 대기 카드, 휴식 명단, 투입 창
function renderWaiting() {
  const list = Engine.waiting(data), free = Engine.freeCourts(data), ok = free.length ? list.filter(x => x.ok) : [];
  for (const x of [...list].reverse()) { // 투입할 수 있게 된 카드는 그 라운드 맨 위로 올린다
    const was = cards.get(x.m.id), now = waitCard(x, free), rise = ok.includes(x) && !was.classList.contains('go'), grid = was.parentNode;
    was.replaceWith(now); cards.set(x.m.id, now);
    if (rise) grid.prepend(now);
  }
  const on = playing(), courts = [...new Set([...Array.from({ length: data.settings.courts }, (_, i) => i + 1), ...on.map(x => x.m.court)])].sort((a, b) => a - b);
  $('strip').hidden = !data.rounds.length;
  $('strip').replaceChildren(...courts.map(c => {
    const x = on.find(x => x.m.court === c), b = el('button', x ? '' : 'free' + (ok.length ? ' can' : '')); b.type = 'button';
    b.append(el('b', '', `${c}코트`), el('span', '', x ? '경기 중' : ok.length ? '투입 가능' : '비어 있음'));
    b.onclick = () => { if (x) return showCard(x); dock = c; renderDock(); };
    return b;
  }));
  renderTabs(); renderDock();

  const queued = new Map(); for (const x of list) for (const id of idsOf(x.m)) if (!queued.has(id)) queued.set(id, x);
  const first = Engine.firsts(data.rounds), rest = resting().sort((a, b) => queued.has(a.id) - queued.has(b.id) || first.has(b.id) - first.has(a.id));
  $('restBox').hidden = !data.rounds.length;
  $('restHint').hidden = !rest.length;
  $('rest').replaceChildren(el('strong', '', `휴식 ${rest.length}명`), ...rest.map(p => {
    const b = who(p.id, p.team, false); b.classList.add(p.team);
    const note = queued.has(p.id) ? `${queued.get(p.id).no}라운드 대기` : first.has(p.id) ? '다음 우선' : '';
    if (note) b.append(el('em', '', note));
    return b;
  }));
  $('badBox').hidden = !unfinished().some(({ m }) => SIDES.some(t => m[t].some(id => misplaced(m, t, id))));
}
function renderTabs() {
  if (view === null) return;
  const free = Engine.freeCourts(data).length, ok = new Set(free ? Engine.waiting(data).filter(x => x.ok).map(x => x.m) : []);
  $('roundTabs').replaceChildren(...data.rounds.map((r, i) => {
    const can = r.matches.filter(m => ok.has(m)).length, on = r.matches.filter(m => m.court && !scored(m)).length, wait = r.matches.filter(m => !m.court && !scored(m)).length;
    const b = el('button', can ? 'can' : '', `${i + 1}라운드`); b.type = 'button';
    b.setAttribute('aria-pressed', i === view);
    b.append(el('span', '', can ? `투입 가능 ${can}` : on ? `경기 중 ${on}` : wait ? `대기 ${wait}` : '종료'));
    b.onclick = () => showRound(i); return b;
  }));
  const tab = $('roundTabs').children[view], bar = $('roundTabs');
  if (tab.offsetLeft < bar.scrollLeft + bar.offsetLeft || tab.offsetLeft + tab.offsetWidth > bar.scrollLeft + bar.offsetLeft + bar.clientWidth) bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - 40;

  const r = data.rounds[view], last = view === data.rounds.length - 1, wait = r.matches.filter(m => !m.court).length;
  $('roundTitle').textContent = `${view + 1}라운드 전체 (${r.target}점 내기)`;
  $('allTwice').textContent = r.matches.every(m => m.double) ? '전체 2배 해제' : '전체 2배';
  $('again').hidden = $('dropRound').hidden = !last; // 뒤 라운드가 앞 라운드를 보고 짜였으므로 마지막 라운드만 새로 짜거나 지운다
  $('again').textContent = wait && wait < r.matches.length ? `대기 ${wait}경기 다시 뽑기` : '전체 다시 뽑기';
}
const slideSeen = s => { const b = $('slides'); return s.offsetLeft >= b.scrollLeft - 8 && s.offsetLeft + s.offsetWidth <= b.scrollLeft + b.clientWidth + 8; };
// 보고 있던 라운드가 화면에서 벗어나 있으면 제자리로 돌린다
function settle() {
  const s = view === null ? null : $('slides').children[view];
  if (s && $('slides').clientWidth && !slideSeen(s)) $('slides').scrollLeft = s.offsetLeft;
}
let moving = 0; // 버튼으로 넘기는 동안에는 지나가는 라운드를 고른 것으로 치지 않는다
function showRound(i) {
  view = i; renderTabs();
  const s = $('slides').children[i];
  if (slideSeen(s)) return;
  clearTimeout(moving); moving = setTimeout(() => { moving = 0; settle(); }, 700);
  $('slides').scrollTo({ left: s.offsetLeft, behavior: smooth() });
}
$('slides').addEventListener('scroll', () => {
  const list = [...$('slides').children];
  if (moving || view === null || !list[view] || slideSeen(list[view])) return;
  const far = s => Math.abs(s.offsetLeft - $('slides').scrollLeft);
  const i = list.reduce((best, s, j) => far(s) < far(list[best]) ? j : best, 0);
  if (i !== view) { view = i; renderTabs(); }
}, { passive: true });
new ResizeObserver(settle).observe($('slides')); // 탭을 열거나 화면을 돌렸을 때
function showCard(x) {
  showRound(x.no - 1);
  const c = cards.get(x.m.id), box = c.getBoundingClientRect();
  scrollTo({ top: scrollY + box.top - Math.max(90, (innerHeight - box.height) / 2), behavior: smooth() });
  c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1500);
}

/* ---------- 빈 코트 투입 창 ---------- */
function renderDock() {
  const free = Engine.freeCourts(data), list = Engine.waiting(data), ok = list.filter(x => x.ok);
  if (dock && !free.includes(dock)) dock = ok.length && free.length ? free[0] : null; // 넣고 나면 다음 빈 코트로 이어간다
  const box = $('entry'), open = !Cloud.guest && !!dock && !picked && !!data.rounds.length;
  box.hidden = !open;
  if (open) {
    const head = el('div', 'head'), off = button('✕', '', () => { dock = null; renderDock(); });
    off.setAttribute('aria-label', '닫기'); off.title = '닫기';
    head.append(el('strong', '', `${dock}코트가 비어 있습니다`), off);
    box.replaceChildren(head);
    if (free.length > 1) {
      const seg = el('div', 'seg');
      seg.append(...free.map(c => { const b = button(`${c}코트`, '', () => { dock = c; renderDock(); }); b.setAttribute('aria-pressed', c === dock); return b; }));
      box.append(seg);
    }
    const both = Math.min(free.length, ok.length);
    if (both > 1) box.append(button(`빈 코트에 ${both}경기 한꺼번에 투입`, 'main', putAll));
    for (const x of ok) {
      const b = el('button', 'go'); b.type = 'button';
      b.append(el('small', '', `${x.no}라운드 ${x.k}경기${x.m.double ? ', 점수 2배' : ''}`), el('span', '', pairText(x.m)), el('b', '', '투입'));
      b.onclick = () => start(x, dock); box.append(b);
    }
    if (!ok.length) {
      // 몇 코트가 끝나야 어떤 경기를 넣을 수 있는지, 가장 적게 기다리는 두 경기만 알려준다
      const hint = list.filter(x => x.blocked.length && x.blocked.every(y => y.by.m.court)).map(x => ({ x, on: [...new Set(x.blocked.map(y => y.by.m.court))].sort((a, b) => a - b) })).sort((a, b) => a.on.length - b.on.length).slice(0, 2);
      box.append(...hint.map(({ x, on }) => el('p', '', `${on.join(', ')}코트가 끝나면 ${x.no}라운드 ${x.k}경기 투입 가능`)));
      if (!list.length) box.append(el('p', '', '대기 중인 대진이 없습니다.'), button(`＋ ${data.rounds.length + 1}라운드 대진 만들기`, 'main', () => addRound()));
      else if (!hint.length) box.append(el('p', '', '빠진 사람을 바꾸면 투입할 수 있습니다.'));
    }
  }
  $('viewMatch').style.paddingBottom = open ? box.offsetHeight + 'px' : '';
}
function putAll() { const put = putReady(); picked = null; change(`${put.length}경기 투입`); toast(put.map(x => `${x.m.court}코트 ${pairText(x.m)}`).join(', ')); }

/* ---------- 버튼 ---------- */
// 1라운드는 추첨 연출을 보여주고, 다음 라운드부터는 +로 바로 만든다
function addRound(show) {
  if (data.rounds.length >= 200) return status('라운드를 더 만들 수 없습니다.', true);
  const made = nextRound();
  if (!made.length) return status('대진을 짜려면 팀마다 2명 이상 있어야 합니다.', true);
  picked = null; change(`${data.rounds.length}라운드 뽑기`);
  if (show) announce(made);
}
$('draw').onclick = () => addRound(true);
$('addRound').onclick = () => addRound();
$('again').onclick = () => {
  const r = data.rounds.at(-1);
  if (!r.matches.some(m => !m.court) && r.matches.some(touched) && !confirm('이 라운드에 입력한 점수가 지워집니다. 다시 뽑을까요?')) return;
  redrawRound();
};
$('dropRound').onclick = () => {
  if (data.rounds.at(-1).matches.some(touched) && !confirm('이 라운드의 대진과 점수를 모두 삭제할까요?')) return;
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
  if (list.length < 4) return status('레벨이 정해진 참석자가 4명 이상 있어야 합니다.', true);
  if (data.rounds.length && !confirm('팀을 다시 나누면 지금까지의 대진과 점수가 모두 지워집니다. 계속할까요?')) return;
  const t = Engine.splitTeams(list);
  for (const p of data.players) p.team = t.blue.includes(p.id) ? 'blue' : t.white.includes(p.id) ? 'white' : null;
  data.rounds = []; data.settings.finale = false; picked = null; view = dock = null;
  change('팀 나누기');
  if (data.settings.fx) Fx.split({ blue: members('blue').map(p => p.name), white: members('white').map(p => p.name) });
};
// 팀, 대진, 점수, 경기 제외를 모두 비운다. 명단, 레벨, 참석 여부, 경기 설정은 그대로 둔다
$('reset').onclick = () => {
  if (!data || !confirm('팀, 대진, 점수를 모두 지우고 처음 상태로 돌아갈까요?\n명단, 레벨, 참석 여부는 그대로 남습니다.')) return;
  for (const p of data.players) { p.team = null; p.out = false; }
  data.rounds = []; data.settings.finale = false; picked = null; view = dock = null;
  $('setup').open = true;
  change('팀, 대진 초기화');
  toast('팀과 대진을 모두 비웠습니다. 잘못 눌렀다면 되돌리기를 누르세요.');
};
function setTarget(v) {
  if (!data) return;
  if (!Number.isInteger(v) || v < 5 || v > 50) { $('target').value = data.settings.target; return status('내기 점수는 5~50점으로 정해주세요.', true); }
  data.settings.target = v;
  for (const r of data.rounds) if (!r.matches.some(touched)) r.target = v; // 아직 시작하지 않은 경기에는 바로 적용
  change(`${v}점 내기로 변경`);
}
$('presets').append(...[11, 15, 21, 25].map(v => {
  const b = el('button', 'btn', v + '점'); b.type = 'button'; b.value = v; b.onclick = () => { $('target').value = v; setTarget(v); };
  return b;
}));
$('target').onchange = () => setTarget(Number($('target').value));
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
$('finale').onclick = () => {
  const s = data.settings;
  if (s.finale) { s.finale = false; return change(); }
  const left = playing().length;
  if (left && !confirm(`아직 끝나지 않은 경기가 ${left}개 있습니다. 지금 점수로 발표할까요?`)) return;
  s.finale = true; change();
  Fx.finale({ event: data.event, ...Engine.totals(data.rounds), honors: s.recordsPublic ? Engine.honors(Engine.records(data)) : [] });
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
  ok ? toast('대진을 글로 복사했습니다.') : status('복사하지 못했습니다.', true);
}
// 보고 있는 라운드를 한 장으로 정리한다: 지금까지의 팀 합계, 앞 라운드 결과, 이 라운드 대진(점수가 있으면 점수까지), 쉬는 사람, 기준 시각
function drawImage() {
  const W = 1080, now = data.rounds[view], prev = data.rounds[view - 1], { sum, win } = Engine.totals(data.rounds), any = data.rounds.some(r => r.matches.some(scored));
  const c = el('canvas'), g = c.getContext('2d'), rest = ready().filter(p => !now.matches.some(m => inMatch(m, p.id))).map(p => p.name);
  const font = (px, bold) => g.font = `${bold ? '700 ' : ''}${px}px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  const text = (s, x, y, px, color, max, bold = true) => { font(px, bold); while (g.measureText(s).width > max && px > 14) font(--px, bold); g.fillStyle = color; g.fillText(s, x, y); };
  const lines = []; font(32, false); // 쉬는 사람은 이름이 끊기지 않게 줄을 나눈다
  for (const n of rest) { const s = lines.length ? lines.at(-1) + ', ' + n : '휴식  ' + n; if (lines.length && g.measureText(s).width > W - 90) lines.push(n); else lines[Math.max(0, lines.length - 1)] = s; }
  const small = 92, big = 132, over = r => r.matches.every(scored);
  c.width = W; c.height = 100 + (any ? 170 : 0) + (prev ? 80 + small * prev.matches.length + 20 : 0) + 84 + big * now.matches.length + 10 + lines.length * 46 + 84;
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
  if (prev) { text(`${view}라운드 ${over(prev) ? '결과' : '진행 상황'}`, W / 2, y + 36, 42, '#cfe2d8', W - 80); y += 80; rows(prev, small, 38); y += 20; }
  text(`${view + 1}라운드 ${over(now) ? '결과' : '대진'} (${now.target}점 내기)`, W / 2, y + 38, 52, '#ffffff', W - 80); y += 84;
  rows(now, big, 46); y += 10;
  for (const s of lines) { text(s, W / 2, y + 22, 32, '#cfe2d8', W - 80, false); y += 46; }
  const t = new Date(), at = `${t.getMonth() + 1}월 ${t.getDate()}일 ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
  text(`${at} 기준, 이후 변경은 현장 화면 확인`, W / 2, y + 42, 32, '#ffe08a', W - 80);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('image')), 'image/png'));
}
async function copyImage() {
  const list = copyList();
  if (!list.length) return status('복사할 대진이 없습니다.', true);
  const blob = drawImage();
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('대진 이미지를 복사했습니다. 카톡에 붙여넣으세요.');
  } catch { // 이미지 복사를 막는 브라우저에서는 파일로 저장한다
    const a = el('a'); a.href = URL.createObjectURL(await blob); a.download = `${view + 1}라운드.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('이 브라우저는 이미지 복사를 지원하지 않아 파일로 저장했습니다.');
  }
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
