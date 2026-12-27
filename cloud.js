// 웹(GitHub Pages)용 저장소. 노트북 서버 대신 Firebase에 읽고 쓴다.
// open: 레벨을 뺀 공개 자료, scores: 경기별 점수(운영진만 씀), private/<비밀번호로 만든 열쇠>: 레벨을 포함한 전체 자료
// 비밀번호가 맞는지는 Firebase 보안 규칙이 확인하므로, 페이지 소스를 봐도 레벨을 볼 수 없다
const Cloud = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/10.8.0/', ROOT = 'gnclub', KEY = 'gnclubKey';
  const CONFIG = {"databaseURL":"https://gyeongnam-club-default-rtdb.asia-southeast1.firebasedatabase.app"};
  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let key = localStorage.getItem(KEY), D, db, open, scores, all = null; // all: 로그인했을 때의 전체 자료
  let seen = {}; // 화면이 마지막으로 받은 점수
  const path = p => D.ref(db, ROOT + '/' + p);
  const parse = s => { const v = s.val(); return v ? { ...JSON.parse(v.json), rev: v.rev } : null; };
  // 예전 화면을 켜둔 기기가 저장하면 '꼭 만들 경기'와 대진 생성 중지가 통째로 빠진다. 이 화면이 알던 값을 되살린다
  const heal = d => { for (const k of ['fixed', 'stopped']) if (d && all) d.settings[k] ??= all.settings[k]; return d; };
  const at = id => scores[id] || [null, null];
  const boot = (async () => {
    const [app, database] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js')]);
    D = database; db = D.getDatabase(app.initializeApp(CONFIG));
  })();
  const listen = (p, got) => new Promise((ok, no) => D.onValue(path(p), s => { got(s); ok(); }, no));
  const follow = again => Promise.all([
    listen('open', s => { open = parse(s); again?.(); }),
    listen('scores', s => { scores = Object.fromEntries(Object.entries(s.val() || {}).map(([id, v]) => [id, [v.a ?? null, v.b ?? null]])); again?.(); })
  ]);
  const withScores = d => ({ ...d, rounds: d.rounds.map(r => ({ ...r, matches: r.matches.map(m => ({ ...m, score: [...at(m.id)] })) })) });
  const current = () => Engine.upgrade(withScores(key ? all : open));
  const matches = d => d.rounds.flatMap(r => r.matches);

  /* ---------- 현황판 ---------- */
  function board(show, online) {
    let next = null, running = false, timer;
    const run = async () => {
      if (!open || !scores) return;
      next = Shared.boardView(withScores(open));
      if (running) return; running = true;
      try { while (next) { const d = next; next = null; await show(d); } } finally { running = false; }
    };
    boot.then(() => {
      D.onValue(D.ref(db, '.info/connected'), s => { clearTimeout(timer); if (s.val()) online(true); else timer = setTimeout(() => online(false), 5000); }); // 잠깐 끊긴 것은 알리지 않는다
      return follow(run);
    }).catch(() => online(false));
  }

  /* ---------- 비밀번호 ---------- */
  async function keyOf(pw) {
    const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('gyeongnam-club'), iterations: 300000 }, raw, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function sheet(title, ...kids) {
    document.getElementById('cloudSheet')?.remove();
    const box = make('div', { id: 'cloudSheet' }, make('div', {}, make('h1', { textContent: title }), ...kids));
    document.body.append(box); return box;
  }
  const alertLine = () => { const p = make('p', { className: 'alert' }); p.setAttribute('role', 'alert'); return p; };
  const enter = k => { localStorage.setItem(KEY, k); location.reload(); };
  function login() {
    const pw = make('input', { type: 'password', className: 'field', autocomplete: 'current-password', required: true }), go = make('button', { className: 'btn main', textContent: '로그인' }), off = make('button', { type: 'button', className: 'btn', textContent: '닫기' }), msg = alertLine();
    const form = make('form', {}, make('label', {}, '비밀번호', pw), go, off, msg), box = sheet('운영진 로그인', form);
    off.onclick = () => box.remove();
    form.onsubmit = async e => {
      e.preventDefault(); go.disabled = true; msg.textContent = '확인 중';
      try { const k = await keyOf(pw.value); await D.get(path('private/' + k)); enter(k); }
      catch (x) { msg.textContent = /permission/i.test(x.code || x.message) ? '비밀번호가 맞지 않습니다.' : '인터넷 연결을 확인하세요.'; go.disabled = false; }
    };
    pw.focus();
  }
  // 저장된 명단이 없을 때 한 번만 나온다. 비밀번호를 정하고 명단 파일을 올린다
  function setup() {
    const pw = make('input', { type: 'password', className: 'field', autocomplete: 'new-password', minLength: 4, required: true }), pw2 = make('input', { type: 'password', className: 'field', autocomplete: 'new-password', required: true });
    const file = make('input', { type: 'file', accept: '.json,application/json', className: 'field', required: true }), go = make('button', { className: 'btn main', textContent: '시작하기' }), msg = alertLine();
    const form = make('form', {}, make('label', {}, '비밀번호 (4자 이상)', pw), make('label', {}, '비밀번호 한 번 더', pw2), make('label', {}, '명단 파일 (event-app/data/roster.json)', file), go, msg);
    sheet('처음 설정', form);
    form.onsubmit = async e => {
      e.preventDefault();
      if (pw.value !== pw2.value) return msg.textContent = '두 비밀번호가 다릅니다.';
      go.disabled = true; msg.textContent = '저장 중';
      try {
        const d = Engine.upgrade(JSON.parse((await file.files[0].text()).replace(/^\uFEFF/, ''))), bad = Shared.clean(d);
        if (typeof bad === 'string') throw new Error(bad);
        const k = await keyOf(pw.value);
        await D.set(path('secret'), k).catch(() => {}); // 이미 정해져 있으면 그 비밀번호와 같아야 한다
        try { await D.get(path('private/' + k)); } catch { throw new Error('이미 정해진 비밀번호와 다릅니다.'); }
        key = k; const r = await put({ ...d, rev: 0 });
        if (r.code !== 200) throw new Error(r.json.error || '이미 다른 기기에서 시작했습니다. 새로고침하세요.');
        enter(k);
      } catch (x) { msg.textContent = '저장하지 못했습니다. ' + x.message; go.disabled = false; }
    };
  }

  // 새 열쇠 자리에 전체 자료를 옮기고 열쇠를 바꾼다. 다른 기기는 새 비밀번호로 다시 로그인해야 한다
  function changePassword() {
    const pw = make('input', { type: 'password', className: 'field', autocomplete: 'new-password', minLength: 4, required: true }), pw2 = make('input', { type: 'password', className: 'field', autocomplete: 'new-password', required: true });
    const go = make('button', { className: 'btn main', textContent: '바꾸기' }), off = make('button', { type: 'button', className: 'btn', textContent: '닫기' }), msg = alertLine();
    const form = make('form', {}, make('label', {}, '새 비밀번호 (4자 이상)', pw), make('label', {}, '새 비밀번호 한 번 더', pw2), go, off, msg), box = sheet('비밀번호 변경', form);
    off.onclick = () => box.remove();
    form.onsubmit = async e => {
      e.preventDefault();
      if (pw.value !== pw2.value) return msg.textContent = '두 비밀번호가 다릅니다.';
      go.disabled = true; msg.textContent = '저장 중';
      try {
        const k = await keyOf(pw.value);
        if (k === key) throw new Error('지금 쓰는 비밀번호와 같습니다.');
        const { rev: was, ...d } = current(), rev = was + 1, mine = { rev, json: JSON.stringify(d) };
        await D.update(D.ref(db, ROOT), { secret: k, ['private/' + k]: mine, ['private/' + key]: mine, open: { rev, json: JSON.stringify(Shared.openView(d)) } });
        enter(k);
      } catch (x) { msg.textContent = '바꾸지 못했습니다. ' + (/permission/i.test(x.code || x.message) ? '새로고침한 뒤 다시 해보세요.' : x.message); go.disabled = false; }
    };
    pw.focus();
  }

  /* ---------- 읽기, 저장 ---------- */
  const guest = !key;
  const ready = document.currentScript.dataset.role === 'main' ? (async () => {
    document.body.classList.toggle('guest', guest);
    await boot; await follow();
    if (!open) { setup(); return new Promise(() => {}); }
    if (key) await listen('private/' + key, s => { all = heal(parse(s)) || all; }).catch(e => { if (/permission/i.test(e.code || e.message)) { localStorage.removeItem(KEY); location.reload(); } throw e; });
    menu();
  })() : null;
  ready?.catch(e => { console.error(e); sheet('연결하지 못했습니다', make('p', { textContent: '인터넷 연결을 확인한 뒤 새로고침하세요.' })); });

  async function patient(job) {
    const slow = setTimeout(() => status('인터넷 연결을 기다리는 중입니다. 연결되면 저장됩니다. 페이지를 닫지 마세요.', true), 6000);
    try { return await job; } finally { clearTimeout(slow); }
  }
  // 점수는 달라진 것만 따로 쓴다
  async function put(body) {
    const next = Shared.clean(body);
    if (typeof next === 'string') return { code: 400, json: { error: next } };
    const rev = body.rev + 1, saved = { event: body.event, updatedAt: new Date().toISOString(), ...next };
    const write = { ['private/' + key]: { rev, json: JSON.stringify(saved) }, open: { rev, json: JSON.stringify(Shared.openView(saved)) } }, now = {};
    for (const m of matches(next)) now[m.id] = m.score;
    for (const id of new Set([...Object.keys(seen), ...Object.keys(now)])) {
      const a = seen[id] || [null, null], b = now[id] || [null, null];
      if (a[0] !== b[0] || a[1] !== b[1]) write['scores/' + id] = b[0] === null && b[1] === null ? null : { a: b[0], b: b[1] };
    }
    try {
      await patient(D.update(D.ref(db, ROOT), write)); // 규칙이 rev가 1 늘어난 저장만 받으므로, 다른 기기가 먼저 저장했으면 거절된다
      seen = now;
      return { code: 200, json: { ...saved, rev } };
    } catch {
      const was = await D.get(path('private/' + key)).then(parse, () => null);
      if (was && was.rev !== body.rev) { all = heal(was); return { code: 409, json: give() }; }
      throw new Error('새로고침한 뒤 다시 로그인하세요.');
    }
  }
  function give() { const d = structuredClone(current()); seen = Object.fromEntries(matches(d).map(m => [m.id, [...at(m.id)]])); return d; }
  async function api(method, body) {
    await ready;
    return method === 'GET' ? { code: 200, json: give() } : guest ? { code: 200, json: { rev: body.rev } } : put(body);
  }
  const line = d => d.rev + matches(d).map(m => m.id + m.score).join();
  const changed = (a, b) => line(a) !== line(b);
  // 다른 기기에서 바뀐 내용을 바로 반영한다
  function watch(page, load) { setInterval(() => { const d = page(); if (d && open && changed(d, current())) load(); }, 1000); }
  function menu() {
    const top = document.getElementById('cloudTop'), b = (text, fn, cls = '') => { const x = make('button', { type: 'button', className: 'btn ' + cls, textContent: text }); x.onclick = fn; return x; };
    if (guest) return top.append(b('로그인', login));
    top.append(b('로그아웃', () => { localStorage.removeItem(KEY); location.reload(); }));
    document.querySelector('main').append(make('div', { className: 'acts mo', id: 'cloudMenu' }, b('백업 내려받기', () => {
      const a = make('a', { href: URL.createObjectURL(new Blob([JSON.stringify(current(), null, 2) + '\n'], { type: 'application/json' })), download: 'roster.json' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }), b('비밀번호 변경', changePassword)));
  }
  // 회원용 참석 명단. 팀에 아직 들어가지 않은 사람까지 가나다순으로 보여준다
  function people(d) {
    if (!guest) return;
    const list = d.names || d.players.filter(p => p.present).map(p => p.name).sort((a, b) => a.localeCompare(b, 'ko')); // names가 없는 예전 자료 대비
    document.querySelector('.tabs a[href="#roster"]').textContent = `참석 명단 ${list.length}명`;
    document.getElementById('peopleTitle').textContent = `참석 ${list.length}명`;
    document.getElementById('peopleList').replaceChildren(...list.map(n => make('li', { textContent: n })));
  }
  return { api, board, watch, changed, people, guest };
})();
