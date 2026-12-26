// 연출 모음: 대진 추첨, 팀 배정, 총점 변화, 최종 결과. 운영 화면과 현황판이 함께 쓴다.
// 데이터는 이미 저장된 뒤에 보여주기만 하므로, 건너뛰거나 닫아도 결과는 같다.
const Fx = (() => {
  const NAME = { blue: '청팀', white: '백팀' };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const style = make('style');
  style.textContent = `
.fx { width: 100%; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: clamp(12px, 2.5vw, 40px); border: 0; border-radius: 0; background: #0f3526; color: #fff; overflow: auto; }
.fx[open] { display: flex; flex-direction: column; gap: clamp(10px, 2vh, 28px); }
.fx h2 { margin: 0; text-align: center; font-size: clamp(24px, 4vw, 56px); line-height: 1.2; }
.fx .stage { flex: 1; min-height: 0; }
.fx .end { align-self: center; min-height: 48px; padding: 10px 28px; border: 1px solid #fff8; border-radius: 10px; background: none; color: #fff; font: inherit; font-size: 17px; cursor: pointer; }
.fx .end:hover { background: #fff2; }
.fx-draw { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: clamp(8px, 1.4vw, 22px); align-content: center; }
.fx-court { display: grid; grid-template-columns: 1fr auto 1fr; border-radius: 12px; overflow: hidden; background: #fff; color: #18211c; opacity: .55; transition: opacity .2s; }
.fx-court.on { opacity: 1; }
.fx-court > div { padding: clamp(8px, 1.3vw, 20px) 8px; text-align: center; font-size: clamp(18px, 2vw, 32px); font-weight: 700; line-height: 1.45; min-width: 0; }
.fx-court span { display: block; overflow: hidden; white-space: nowrap; }
.fx-court .blue { background: #1f5fa8; color: #fff; }
.fx-court .white { background: #edf1ee; }
.fx-court .mid { display: flex; flex-direction: column; justify-content: center; font-size: clamp(14px, 1.3vw, 22px); }
.fx-court .mid b { color: #8a5a00; }
.fx-split { display: grid; grid-template: "blue pool white" 1fr / minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1fr); gap: clamp(12px, 2vw, 36px); align-items: stretch; }
.fx-split section { min-width: 0; border-radius: 16px; padding: clamp(8px, 1.2vw, 20px); }
.fx-split .blue { grid-area: blue; background: #1a4d86; }
.fx-split .white { grid-area: white; background: #dbe4de; color: #18211c; }
.fx-split .pool { grid-area: pool; position: relative; border: 1px solid #ffffff30; }
.fx-split h3 { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 clamp(6px, 1vw, 16px); font-size: clamp(16px, 1.7vw, 30px); }
.fx-split h3 b { font-variant-numeric: tabular-nums; }
.fx-split .grid { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: clamp(4px, .6vw, 10px); }
.fx .stage.fx-split { flex: 1 0 auto; }
.fx-split .card { height: clamp(24px, var(--h), 62px); display: flex; align-items: center; justify-content: center; border-radius: 8px; font-size: clamp(13px, 1.35vw, 25px); font-weight: 700; white-space: nowrap; overflow: hidden; }
.fx-split .pool .card { background: #f6f1e1; color: #18211c; transition: background .25s, color .25s; }
.fx-split .pool .card.left { background: #ffffff14; color: transparent; }
.fx-split .slot { border-radius: 8px; }
.fx-split .blue .slot { background: #ffffff14; }
.fx-split .white .slot { background: #18211c0f; }
.fx-split .slot .card { visibility: hidden; position: relative; }
.fx-split .slot.in .card { visibility: visible; }
.fx-split .slot.fly .card { z-index: 3; box-shadow: 0 10px 24px #0007; }
.fx-split .blue .card { background: #2f7fd6; color: #fff; }
.fx-split .white .card { background: #fff; color: #18211c; }
.fx-split .ready { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: clamp(24px, 3vw, 54px); font-weight: 800; opacity: 0; transition: opacity .4s; pointer-events: none; }
.fx-split.done .ready { opacity: 1; }
.fx-split.done .pool .card { background: none; }
@media (max-width: 759px) { .fx-split { grid-template: "pool pool" auto "blue white" 1fr / minmax(0, 1fr) minmax(0, 1fr); } .fx-split .pool { padding: 8px; } }
.fx-final { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(12px, 3vh, 36px); text-align: center; }
.fx-final .nums { flex-shrink: 0; display: grid; grid-template-columns: 1fr 1fr; width: min(900px, 100%); border-radius: 16px; overflow: hidden; }
.fx-final .nums > div { padding: clamp(10px, min(3vw, 3vh), 40px) 8px; font-size: clamp(18px, 2.4vw, 34px); }
.fx-final .nums b { display: block; font-size: clamp(56px, min(12vw, 20vh), 170px); line-height: 1.1; font-variant-numeric: tabular-nums; }
.fx-final .blue { background: #1f5fa8; color: #fff; }
.fx-final .white { background: #edf1ee; color: #18211c; }
.fx-final .winner { font-size: clamp(38px, min(8vw, 14vh), 110px); font-weight: 800; line-height: 1.1; visibility: hidden; }
.fx-final p { margin: 0; font-size: clamp(17px, 2vw, 30px); visibility: hidden; }
.fx-final.done .winner, .fx-final.done p { visibility: visible; }
.fx canvas { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }`;
  document.head.append(style);

  let now = null; // 지금 떠 있는 연출 (한 번에 하나)
  function open(title, stageClass) {
    now?.close();
    const d = make('dialog', 'fx'), stage = make('div', 'stage ' + stageClass), end = make('button', 'end', '건너뛰기');
    end.type = 'button';
    d.setAttribute('aria-label', title);
    d.append(make('h2', '', title), stage, end);
    document.body.append(d); d.showModal(); now = d;
    const timers = [];
    const closed = new Promise(done => d.addEventListener('close', () => {
      timers.forEach(clearTimeout); d.remove(); if (now === d) now = null; done();
    }));
    return { d, stage, end, closed, later: (fn, ms) => timers.push(setTimeout(fn, ms)) };
  }
  // 끝까지 보여준 뒤 닫기 버튼으로 바꾸고, hold 뒤에 저절로 닫는다
  function settle(s, hold) {
    s.end.textContent = '닫기'; s.end.onclick = () => s.d.close();
    if (hold) s.later(() => s.d.close(), hold);
  }

  function reveal({ title, matches, names }) {
    const s = open(title, 'fx-draw'), courts = matches.map(m => {
      const box = make('div', 'fx-court'), side = t => { const e = make('div', t); e.append(...m[t].map(() => make('span', '', '?'))); return e; };
      const mid = make('div', 'mid', m.label);
      if (m.double) mid.append(make('b', '', '2배'));
      box.append(side('blue'), mid, side('white'));
      s.stage.append(box);
      return { m, box, slots: [...box.querySelectorAll('span')], on: false };
    });
    const pool = names.length ? names : matches.flatMap(m => [...m.blue, ...m.white]);
    const show = c => { c.on = true; c.box.classList.add('on'); [...c.m.blue, ...c.m.white].forEach((n, i) => c.slots[i].textContent = n); };
    let spin, ended = false;
    const finish = () => { if (ended) return; ended = true; clearInterval(spin); courts.forEach(show); settle(s, 4000); };
    if (calm()) finish();
    else {
      spin = setInterval(() => { for (const c of courts) if (!c.on) for (const e of c.slots) e.textContent = pool[Math.floor(Math.random() * pool.length)]; }, 70);
      const gap = Math.min(700, 4200 / courts.length);
      courts.forEach((c, i) => s.later(() => {
        show(c);
        c.box.animate([{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
        if (i === courts.length - 1) finish();
      }, 900 + i * gap));
      s.end.onclick = finish;
    }
    return s.closed.then(() => clearInterval(spin));
  }

  // 가운데에 가나다순으로 놓인 참석자 명단에서 한 명씩 뽑혀 자기 팀 자리로 날아간다
  function split({ blue, white }) {
    const s = open('청백 팀 배정', 'fx-split'), teams = { blue, white }, small = innerWidth < 760;
    const area = (cls, title, cols) => {
      const e = make('section', cls), h = make('h3', '', title), n = make('b', '', 0), grid = make('div', 'grid');
      grid.style.setProperty('--cols', cols); h.append(n); e.append(h, grid); s.stage.append(e);
      return { e, n, grid };
    };
    const names = [...blue, ...white].sort((a, b) => a.localeCompare(b, 'ko'));
    const cols = small || names.length > 20 ? 4 : 3, rows = Math.ceil(names.length / cols), half = Math.ceil(Math.max(blue.length, white.length) / 2);
    // 인원이 많아도 한 화면에 들어오게 카드 높이를 줄 수에 맞춘다
    s.stage.style.setProperty('--h', small ? `${56 / (rows + half)}dvh` : `${50 / Math.max(rows, half)}dvh`);
    const pool = area('pool', '참석자 명단', cols), from = {};
    for (const n of names) pool.grid.append(from[n] = make('div', 'card', n));
    pool.n.textContent = names.length;
    pool.e.append(make('div', 'ready', '배정 완료'));
    const shuffled = list => list.map(n => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const line = Object.fromEntries(Object.entries(teams).map(([t, list]) => {
      const box = area(t, NAME[t], 2);
      return [t, shuffled(list).map(name => { const slot = make('div', 'slot'), card = make('div', 'card', name); slot.append(card); box.grid.append(slot); return { name, slot, card, box }; })];
    }));
    const order = [];
    for (let i = 0; i < Math.max(blue.length, white.length); i++) for (const t of ['blue', 'white']) if (line[t][i]) order.push(line[t][i]);

    const add = (box, d) => { box.n.textContent = Number(box.n.textContent) + d; };
    const moves = [];
    const fly = x => {
      const a = from[x.name].getBoundingClientRect(), b = x.card.getBoundingClientRect(), color = getComputedStyle(x.card);
      const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2;
      from[x.name].classList.add('left'); add(pool, -1);
      x.slot.classList.add('in', 'fly');
      const m = x.card.animate([
        { transform: `translate(${dx}px, ${dy}px)`, backgroundColor: '#f6f1e1', color: '#18211c', easing: 'ease-out' },
        { transform: `translate(${dx}px, ${dy - 8}px) scale(1.18)`, backgroundColor: '#ffe08a', color: '#18211c', offset: .28, easing: 'cubic-bezier(.45, 0, .2, 1)' },
        { transform: 'none', backgroundColor: color.backgroundColor, color: color.color }
      ], { duration: 720 });
      m.onfinish = () => { x.slot.classList.remove('fly'); add(x.box, 1); };
      moves.push(m);
    };
    let next = 0, ended = false;
    const finish = () => {
      if (ended) return; ended = true;
      moves.forEach(m => { m.onfinish = null; m.finish(); });
      for (const x of order) { from[x.name].classList.add('left'); x.slot.classList.add('in'); x.slot.classList.remove('fly'); }
      for (const t in line) if (line[t][0]) line[t][0].box.n.textContent = line[t].length;
      pool.n.textContent = 0; s.stage.classList.add('done'); settle(s, 6000);
    };
    if (calm()) finish();
    else {
      names.forEach((n, i) => from[n].animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 16, fill: 'backwards', easing: 'ease-out' }));
      const gap = Math.min(220, 5200 / order.length);
      const step = () => { if (ended) return; if (next < order.length) { fly(order[next++]); s.later(step, gap); } else s.later(finish, 760); };
      s.later(step, 1300);
      s.end.onclick = finish;
    }
    return s.closed;
  }

  // 지금 보이는 숫자에서 새 숫자까지 이어서 바꾼다
  const running = new WeakMap();
  function count(e, to, ms = 900) {
    const from = Number(e.textContent) || 0;
    running.get(e)?.();
    if (from === to || calm()) { e.textContent = to; return; }
    const t0 = performance.now();
    let frame;
    const stop = () => { cancelAnimationFrame(frame); clearTimeout(last); };
    const last = setTimeout(() => { stop(); e.textContent = to; }, ms + 60); // 숨은 탭에서도 마지막 값은 맞춘다
    const step = t => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      e.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    running.set(e, stop);
  }

  function confetti(d) {
    const c = make('canvas'), g = c.getContext('2d'); d.append(c);
    c.width = innerWidth; c.height = innerHeight;
    const colors = ['#4f9be8', '#ffffff', '#f5c542', '#ef7d6b', '#7fd6a8'];
    const bits = Array.from({ length: 170 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height, w: 6 + Math.random() * 8, v: 2 + Math.random() * 3.5, a: Math.random() * 6, s: Math.random() * .16 - .08, color: colors[i % 5] }));
    const t0 = performance.now();
    const tick = t => {
      g.clearRect(0, 0, c.width, c.height);
      if (!d.open || t - t0 > 9000) return c.remove();
      for (const b of bits) {
        b.y += b.v; b.a += b.s; b.x += Math.sin(b.a) * 1.2;
        if (b.y > c.height && t - t0 < 6000) b.y = -20;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.color; g.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2); g.restore();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function finale({ event, sum, win, honors }) {
    const s = open(event + ' 최종 결과', 'fx-final'), nums = make('div', 'nums');
    const big = ['blue', 'white'].map((t, i) => { const e = make('div', t, NAME[t]), b = make('b', '', 0); e.append(b, make('span', '', win[i] + '승')); nums.append(e); return b; });
    const text = sum[0] === sum[1] ? '무승부' : `${NAME[sum[0] > sum[1] ? 'blue' : 'white']} 우승!`;
    const winner = make('div', 'winner', text);
    s.stage.append(nums, winner, ...honors.map(h => make('p', '', h)));
    let ended = false;
    const finish = () => {
      if (ended) return; ended = true;
      big.forEach((b, i) => count(b, sum[i], 1));
      s.stage.classList.add('done'); settle(s);
      if (calm()) return;
      winner.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: .7 }, { transform: 'none' }], { duration: 650, easing: 'ease-out' });
      confetti(s.d);
    };
    if (calm()) finish();
    else { big.forEach((b, i) => count(b, sum[i], 2600)); s.later(finish, 3300); s.end.onclick = finish; }
    return s.closed;
  }
  return { reveal, split, count, finale, close: () => now?.close(), get open() { return !!now; } };
})();
