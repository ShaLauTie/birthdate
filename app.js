(() => {
  const $ = (id) => document.getElementById(id);
  const E = window.Engine;
  const WEEKDAY = '日一二三四五六';
  const DAY_KS = [4, 5, 6, 7, 8, 9]; // 辰～酉
  const FIELDS = ['start', 'end', 'city', 'sect', 'useAlmanac', 'useTongshu', 'trueSolar', 'wBazi', 'dayOnly'];

  let results = new Map();
  let days = [];
  let weeks = [];
  let curWeek = 0;
  let selected = null;
  let worker = null;
  let jobId = 0;
  let lastOpts = null;

  const key = (y, m, d, k) => `${y}-${m}-${d}-${k}`;
  const wB = () => Number($('wBazi').value) / 100;
  const almOn = () => $('useAlmanac').checked;
  const tsOn = () => $('useTongshu').checked;
  const tsCache = new Map();
  const tsOf = (r) => {
    const kk = key(r.y, r.m, r.d, r.k);
    if (!tsCache.has(kk)) tsCache.set(kk, window.Tongshu.evaluate(r.y, r.m, r.d, E.BRANCHES[r.k]));
    return tsCache.get(kk);
  };
  const totalOf = (r) => wB() * r.bazi.score + (1 - wB()) * r.ziwei.score - (r.warnings.length ? 5 : 0)
    + (almOn() ? r.almanac.adj : 0) + (tsOn() ? tsOf(r).adj : 0);
  const sgn = (v) => (v > 0 ? '+' : '') + v;
  const visibleKs = () => ($('dayOnly').checked ? DAY_KS : [...Array(12).keys()]);

  // ---------- 設定存取 ----------
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('birthdate-settings-v2') || '{}');
      FIELDS.forEach((f) => {
        if (s[f] === undefined) return;
        const el = $(f);
        if (el.type === 'checkbox') el.checked = s[f];
        else el.value = s[f];
      });
    } catch (_) { /* ignore */ }
  }
  function saveSettings() {
    const s = {};
    FIELDS.forEach((f) => { const el = $(f); s[f] = el.type === 'checkbox' ? el.checked : el.value; });
    localStorage.setItem('birthdate-settings-v2', JSON.stringify(s));
  }

  function yearBranch(y) {
    if (!y) return null;
    // 生肖以立春為界，這裡用西元年估算（1~2 月初出生者請自行減一年輸入）
    return E.BRANCHES[((Number(y) - 4) % 12 + 12) % 12];
  }

  // 固定設定：爸爸 1984/10/27、媽媽 1984/08/11（年柱、日柱以節氣曆法計算）
  const PARENTS = [['爸爸', 1984, 10, 27], ['媽媽', 1984, 8, 11]].map(([label, y, m, d]) => {
    const ec = Solar.fromYmdHms(y, m, d, 12, 0, 0).getLunar().getEightChar();
    return { label, yearBranch: ec.getYear()[1], dayGz: ec.getDay() };
  });

  function getOpts() {
    return {
      sect: Number($('sect').value),
      trueSolar: $('trueSolar').checked,
      longitude: Number($('city').value),
      tzMeridian: 120,
      gender: $('gender').value,
      wBazi: wB(),
      parents: PARENTS,
    };
  }

  function buildDays() {
    const s = new Date($('start').value + 'T00:00:00Z');
    let e = new Date($('end').value + 'T00:00:00Z');
    if (isNaN(s) || isNaN(e) || e < s) return [];
    if ((e - s) / 86400000 > 92) e = new Date(s.getTime() + 92 * 86400000);
    const out = [];
    for (let t = s.getTime(); t <= e.getTime(); t += 86400000) {
      const d = new Date(t);
      out.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() });
    }
    return out;
  }

  function buildWeeks() {
    weeks = [];
    let cur = [];
    days.forEach((d, i) => {
      if (i > 0 && d.wd === 1) { weeks.push(cur); cur = []; }
      cur.push(d);
    });
    if (cur.length) weeks.push(cur);
  }

  // ---------- 計算 ----------
  function run() {
    saveSettings();
    days = buildDays();
    if (!days.length) { alert('日期範圍不正確'); return; }
    buildWeeks();
    results = new Map();
    selected = null;
    $('detail').hidden = true;
    lastOpts = getOpts();
    renderWeeks();
    renderGrid();
    renderRanking();

    // 目前這一週先算，再算其他週
    const order = [...weeks[curWeek] || [], ...days.filter((d) => !(weeks[curWeek] || []).includes(d))];
    const payload = order.map((d) => [d.y, d.m, d.d]);
    jobId++;
    if (window.Worker && location.protocol !== 'file:') {
      if (!worker) {
        worker = new Worker('worker.js');
        worker.onmessage = onBatch;
      }
      worker.postMessage({ id: jobId, days: payload, opts: lastOpts });
    } else {
      runInline(jobId, payload, lastOpts);
    }
  }

  function runInline(id, payload, opts) {
    const slots = [];
    payload.forEach(([y, m, d]) => { for (let k = 0; k < 12; k++) slots.push([y, m, d, k]); });
    let i = 0;
    const step = () => {
      if (id !== jobId) return;
      const batch = [];
      const end = Math.min(i + 4, slots.length);
      for (; i < end; i++) batch.push(E.evaluateSlot(...slots[i], opts));
      onBatch({ data: { id, batch, done: i, total: slots.length } });
      if (i < slots.length) setTimeout(step, 0);
    };
    step();
  }

  let renderPending = false;
  function onBatch(e) {
    const { id, batch, done, total } = e.data;
    if (id !== jobId) return;
    batch.forEach((r) => { if (!r.error) results.set(key(r.y, r.m, r.d, r.k), r); else console.error(r); });
    $('bar').style.width = (100 * done) / total + '%';
    $('ptext').textContent = done < total ? `計算中… ${done} / ${total} 個時辰` : `完成：共 ${total} 個時辰`;
    if (!renderPending) {
      renderPending = true;
      requestAnimationFrame(() => {
        renderPending = false;
        renderGrid();
        if (done === total || done % 60 < 6) renderRanking();
      });
    }
    if (done === total) renderRanking();
  }

  // ---------- 畫面 ----------
  function renderWeeks() {
    const nav = $('weeks');
    nav.innerHTML = '';
    if (curWeek >= weeks.length) curWeek = 0;
    weeks.forEach((w, i) => {
      const b = document.createElement('button');
      const a = w[0], z = w[w.length - 1];
      b.innerHTML = `第 ${i + 1} 週<small>${a.m}/${a.d}–${z.m}/${z.d}</small>`;
      if (i === curWeek) b.className = 'on';
      b.onclick = () => { curWeek = i; renderWeeks(); renderGrid(); };
      nav.appendChild(b);
    });
  }

  function color(score) {
    const t = Math.max(0, Math.min(1, (score - 35) / 55));
    const l = 96 - t * 58;
    const s = 25 + t * 50;
    const h = 40 - t * 35;
    return `hsl(${h} ${s}% ${l}%)`;
  }

  function renderGrid() {
    $('grid').innerHTML = gridHtml(curWeek);
  }

  function gridHtml(wi) {
    const week = weeks[wi] || [];
    const ks = visibleKs();
    // 本週前三名
    const scored = [];
    week.forEach((d) => ks.forEach((k) => {
      const r = results.get(key(d.y, d.m, d.d, k));
      if (r) scored.push([totalOf(r), key(d.y, d.m, d.d, k)]);
    }));
    scored.sort((a, b) => b[0] - a[0]);
    const top = new Set(scored.slice(0, 3).map((x) => x[1]));

    let html = '<thead><tr><th class="dcol">日期</th>';
    ks.forEach((k) => {
      const sc = E.SHICHEN[k];
      html += `<th>${sc.name}<small>${String(sc.start).padStart(2, '0')}–${String(sc.end).padStart(2, '0')}</small></th>`;
    });
    html += '</tr></thead><tbody>';
    week.forEach((d) => {
      const any = results.get(key(d.y, d.m, d.d, 6)) || results.get(key(d.y, d.m, d.d, ks[0]));
      html += `<tr><th class="dcol"><b>${d.m}/${d.d}</b> 週${WEEKDAY[d.wd]}`;
      if (any) {
        const ad = any.almanac.day;
        html += `<small>${any.gz[2]}日 · 農曆${ad.lunar}${ad.jieQi ? ' · ' + ad.jieQi : ''}</small>`
          + `<small class="alm"><i class="${ad.tianShenType === '黃道' ? 'good' : 'bad'}">${ad.tianShenType}</i>${ad.zhiXing}日 · 沖${ad.chong.animal}</small>`;
        const ts = tsOf(any);
        if (ts.has) {
          const e = ts.entry;
          const tag = e.bad ? `<i class="bad">${(e.bad.match(/月破|受死|紅紗|節後/) || ['凶'])[0]}</i>` : e.de ? `<i class="good">${e.de.replace('日', '')}</i>` : '';
          html += `<small class="alm ts">${tag}通書吉時 ${e.jishi}</small>`;
        }
      }
      html += '</th>';
      ks.forEach((k) => {
        const kk = key(d.y, d.m, d.d, k);
        const r = results.get(kk);
        if (!r) { html += '<td class="pending">…</td>'; return; }
        const t = totalOf(r);
        const dark = t > 63;
        html += `<td data-k="${kk}" class="${kk === selected ? 'sel' : ''} ${dark ? 'dark' : ''}" style="background:${color(t)}">`
          + `${top.has(kk) ? '<span class="star">★</span>' : ''}${r.warnings.length ? '<span class="warn-dot">!</span>' : ''}`
          + `${tsOf(r).lucky ? '<span class="tsdot" title="通書吉時">吉</span>' : ''}`
          + `<b>${t.toFixed(0)}</b><small>八${r.bazi.score.toFixed(0)}·紫${r.ziwei.score.toFixed(0)}${almOn() ? '·曆' + sgn(r.almanac.adj) : ''}${tsOn() && tsOf(r).has ? '·書' + sgn(tsOf(r).adj) : ''}</small>`
          + `<small class="tl">${r.almanac.time.tianShenType}${r.almanac.time.luck}時</small>`
          + `<small class="clk">${E.fmtClock(r.clockStart)}–${E.fmtClock(r.clockEnd)}</small></td>`;
      });
      html += '</tr>';
    });
    html += '</tbody>';
    return html;
  }

  function renderRanking() {
    const ks = new Set(visibleKs());
    const list = [...results.values()].filter((r) => ks.has(r.k)).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 15);
    if (!list.length) { $('ranking').innerHTML = '<p class="hint">計算後顯示</p>'; return; }
    let html = '<table class="rank"><thead><tr><th>#</th><th>日期</th><th>時辰（鐘錶時間）</th><th>四柱</th><th>總分</th><th>八字</th><th>紫微</th><th>農民曆</th><th>通書</th><th>命宮主星</th></tr></thead><tbody>';
    list.forEach((r, i) => {
      const wd = WEEKDAY[new Date(Date.UTC(r.y, r.m - 1, r.d)).getUTCDay()];
      const ming = r.ziwei.four[0];
      html += `<tr data-k="${key(r.y, r.m, r.d, r.k)}"><td>${i + 1}</td><td>${r.m}/${r.d}（${wd}）</td>`
        + `<td>${E.SHICHEN[r.k].name} ${E.fmtClock(r.clockStart)}–${E.fmtClock(r.clockEnd)}</td>`
        + `<td class="gz">${r.gz.join(' ')}</td><td><b>${totalOf(r).toFixed(1)}</b></td>`
        + `<td>${r.bazi.score.toFixed(0)}</td><td>${r.ziwei.score.toFixed(0)}</td>`
        + `<td>${sgn(r.almanac.adj)}　${r.almanac.day.zhiXing}日·${r.almanac.time.tianShenType}${r.almanac.time.luck}時</td>`
        + `<td>${tsOf(r).has ? `${sgn(tsOf(r).adj)}　${tsOf(r).lucky ? '吉時' : '非吉時'}${tsOf(r).entry.bad ? '·凶日' : ''}` : '—'}</td>`
        + `<td>${ming.majors.join('、') || '（無主星）'}</td></tr>`;
    });
    html += '</tbody></table>';
    $('ranking').innerHTML = html;
  }

  function reasonList(reasons) {
    return '<ul class="reasons">' + reasons.map((r) => {
      const cls = r.pts > 0 ? 'pos' : r.pts < 0 ? 'neg' : 'neu';
      return `<li class="${cls}"><span>${r.pts > 0 ? '+' : ''}${r.pts}</span>${r.cat ? `<em>${r.cat}</em>` : ''}${r.text}</li>`;
    }).join('') + '</ul>';
  }

  const ELC = ['#4f9d69', '#d9534f', '#b8860b', '#8a8f98', '#3a78c2'];
  function elOf(ch) {
    const s = E.STEMS.indexOf(ch);
    if (s >= 0) return E.STEM_EL[s];
    return E.BRANCH_EL[E.BRANCHES.indexOf(ch)];
  }
  const ch = (c) => `<span style="color:${ELC[elOf(c)]}">${c}</span>`;

  function showDetail(k) {
    const r = results.get(k);
    if (!r) return;
    selected = k;
    renderGrid();
    const el = $('detail');
    el.innerHTML = '<div class="dbtns"><button id="pdfOne">匯出此時辰 PDF</button><button class="close" id="closeDetail">✕</button></div>' + detailHtml(r);
    el.hidden = false;
    $('closeDetail').onclick = () => { el.hidden = true; selected = null; renderGrid(); };
    $('pdfOne').onclick = () => exportPdf('one');
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function detailHtml(r) {
    const b = r.bazi, z = r.ziwei;
    const opts = getOpts();
    let yun = null;
    try { yun = E.daYun(r.y, r.m, r.d, r.k, opts); } catch (_) { /* ignore */ }
    const wd = WEEKDAY[new Date(Date.UTC(r.y, r.m - 1, r.d)).getUTCDay()];
    const names = ['年柱', '月柱', '日柱', '時柱'];
    let h = `<h2>${r.y}/${r.m}/${r.d}（週${wd}）${E.SHICHEN[r.k].name}　<span class="big">${totalOf(r).toFixed(1)} 分</span></h2>`;
    h += `<p class="clock">建議鐘錶時間：<b>${E.fmtClock(r.clockStart + 15)} – ${E.fmtClock(r.clockEnd - 15)}</b>（完整時辰 ${E.fmtClock(r.clockStart)}–${E.fmtClock(r.clockEnd)}${opts.trueSolar ? `，已校正真太陽時 ${r.offset >= 0 ? '+' : ''}${r.offset.toFixed(1)} 分` : ''}）</p>`;
    r.warnings.forEach((w) => { h += `<p class="warnbox">⚠ ${w}</p>`; });

    h += tongshuHtml(r);
    h += almanacHtml(r);
    h += '<div class="cols"><div>';
    h += `<h3>八字 <span class="pill">${b.score.toFixed(0)} 分</span></h3>`;
    h += '<table class="pillars"><tr><th></th>' + names.map((n) => `<th>${n}</th>`).join('') + '</tr>';
    h += '<tr><th>十神</th>' + b.pillars.map((p) => `<td>${p.stemGod}</td>`).join('') + '</tr>';
    h += '<tr class="gzrow"><th>天干</th>' + b.pillars.map((p) => `<td>${ch(p.gz[0])}</td>`).join('') + '</tr>';
    h += '<tr class="gzrow"><th>地支</th>' + b.pillars.map((p) => `<td>${ch(p.gz[1])}</td>`).join('') + '</tr>';
    h += '<tr><th>藏干</th>' + b.pillars.map((p) => `<td class="hid">${p.hidden.map((x) => `${ch(x.s)}<small>${x.god}</small>`).join('<br>')}</td>`).join('') + '</tr>';
    h += '<tr><th>納音</th>' + b.pillars.map((p) => `<td><small>${p.nayin}</small></td>`).join('') + '</tr></table>';
    h += `<p>日主 <b>${ch(b.dm)}（${E.EL[b.dmEl]}）</b> ${b.strength}　喜用：<b>${b.fav.map((e) => `<span style="color:${ELC[e]}">${E.EL[e]}</span>`).join('、')}</b>　空亡：${b.kong.join('')}</p>`;
    h += '<div class="elbars">' + b.elPts.map((v, i) => `<div><span>${E.EL[i]}</span><i style="width:${(v / b.total) * 100}%;background:${ELC[i]}"></i><em>${((v / b.total) * 100).toFixed(0)}%</em></div>`).join('') + '</div>';
    h += reasonList(b.reasons);
    if (yun) {
      h += `<h4>大運（${opts.gender}命，${yun.start}起運）</h4><div class="yun">`
        + yun.list.map((x) => `<span><small>${x.age}歲</small>${ch(x.gz[0])}${ch(x.gz[1])}</span>`).join('') + '</div>';
    }
    h += '</div><div>';
    h += `<h3>紫微斗數 <span class="pill">${z.score.toFixed(0)} 分</span></h3>`;
    h += `<p>命宮 ${z.mingGz}　身宮在${z.bodyPalace}　${z.fiveElementsClass}　命主 ${z.soul}　身主 ${z.body}</p>`;
    h += ziweiBoard(z, r);
    h += reasonList(z.reasons);
    h += '</div></div>';
    return h;
  }

  // ---------- 匯出 PDF（使用瀏覽器列印，另存為 PDF） ----------
  function buildPrint(mode) {
    const o = getOpts();
    const city = $('city').selectedOptions[0].textContent;
    const today = new Date();
    const stamp = `${today.getFullYear()}/${today.getMonth() + 1}/${today.getDate()}`;
    let h = '';
    if (mode === 'one') {
      const r = results.get(selected);
      h += `<div class="phead"><h1>寶寶剖腹產擇時 · 時辰命盤</h1><p>寶寶男　爸爸 1984/10/27、媽媽 1984/08/11　出生地 ${city}　製表 ${stamp}</p></div>`;
      h += `<div class="pdetail first">${detailHtml(r)}</div>`;
    } else {
      const ks = new Set(visibleKs());
      const top = [...results.values()].filter((r) => ks.has(r.k)).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 5);
      h += `<div class="phead"><h1>寶寶剖腹產擇時報告</h1>`
        + `<p>期間 ${$('start').value} ～ ${$('end').value}　寶寶男　爸爸 1984/10/27、媽媽 1984/08/11　出生地 ${city}</p>`
        + `<p>權重：八字 ${Math.round(o.wBazi * 100)}%、紫微 ${Math.round((1 - o.wBazi) * 100)}%　農民曆${almOn() ? '計入總分' : '不計分'}　通書${tsOn() ? '計入總分' : '不計分'}　`
        + `${o.trueSolar ? '已校正真太陽時' : '未校正真太陽時'}　子時${o.sect === 1 ? ' 23:00 換日' : ' 00:00 換日'}　`
        + `${$('dayOnly').checked ? '只列 07:00–19:00 時段' : '列出全部時辰'}　製表 ${stamp}</p></div>`;
      h += `<h2>排行榜（前 15 名）</h2>${$('ranking').innerHTML}`;
      weeks.forEach((w, i) => {
        const a = w[0], z = w[w.length - 1];
        h += `<div class="pweek"><h2>第 ${i + 1} 週　${a.m}/${a.d}–${z.m}/${z.d}</h2><table class="grid">${gridHtml(i)}</table></div>`;
      });
      h += '<p class="pnote">格內數字為總分；「八」八字分、「紫」紫微分、「曆」農民曆加減分；★ 為該週前三名；時間為實際鐘錶時間。</p>';
      top.forEach((r, i) => { h += `<div class="pdetail"><p class="prank">第 ${i + 1} 名</p>${detailHtml(r)}</div>`; });
      h += '<p class="pnote">本報告的分數是依傳統命理常見原則寫成的程式規則，只供篩選參考，不能代替專業命理師論命。剖腹日期與時段請以婦產科醫師的評估為準。</p>';
    }
    $('printArea').innerHTML = h;
  }

  function exportPdf(mode) {
    if (!results.size || results.size < days.length * 12) { alert('還在計算中，請等計算完成再匯出'); return; }
    if (mode === 'one' && !results.get(selected)) return;
    buildPrint(mode);
    const old = document.title;
    const r = mode === 'one' ? results.get(selected) : null;
    document.title = r ? `寶寶擇時_${r.y}-${r.m}-${r.d}_${E.SHICHEN[r.k].name}` : `寶寶擇時報告_${$('start').value}_${$('end').value}`;
    const restore = () => { document.title = old; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
  }
  window.__buildPrint = buildPrint;

  function tongshuHtml(r) {
    const ts = tsOf(r);
    if (!ts.has) {
      return `<div class="almanac tsbox"><h3>通書（農民曆本）</h3><p class="hint">這一天不在通書資料範圍內（只收錄到剖腹期限 1/15），不加減分。</p></div>`;
    }
    const e = ts.entry;
    const chips = (str, cls) => (str ? str.split('、').map((x) => `<span class="chip ${cls}">${x}</span>`).join('') : '<span class="chip">無</span>');
    const hours = E.BRANCHES.filter((b) => e.jishi.includes(b))
      .map((b) => { const k = E.BRANCHES.indexOf(b); const sc = E.SHICHEN[k]; return `<span class="chip ${k === r.k ? 'yi now' : 'yi'}">${b}時 ${String(sc.start).padStart(2, '0')}–${String(sc.end).padStart(2, '0')}</span>`; }).join('');
    let h = `<div class="almanac tsbox"><h3>通書（農民曆本） <span class="pill">${sgn(ts.adj)} 分${tsOn() ? '' : '（未計入）'}</span></h3><div class="alm-grid">`;
    h += `<div class="wide"><b>每日吉時</b>${hours}</div>`;
    if (e.bad) h += `<div class="wide"><b>日值</b><span class="chip ji">${e.bad}</span></div>`;
    if (e.de) h += `<div><b>德日</b><span class="chip yi">${e.de}</span></div>`;
    h += `<div><b>星宿建除</b>${e.jx}</div>`;
    h += `<div><b>沖煞</b>${e.chong}</div><div><b>胎神</b>${e.tai}</div>`;
    h += `<div class="wide"><b>宜</b>${chips(e.yi, 'yi')}</div>`;
    h += `<div class="wide"><b>忌</b>${chips(e.ji, 'ji')}</div>`;
    h += '</div>' + reasonList(ts.reasons) + '</div>';
    return h;
  }

  function almanacHtml(r) {
    const a = r.almanac, d = a.day, t = a.time;
    const chips = (arr, cls) => (arr.length ? arr.map((x) => `<span class="chip ${cls}">${x}</span>`).join('') : '<span class="chip">無</span>');
    const note = (c) => (c.animal === '鼠' ? '（與爸媽生肖相沖）' : c.animal === '馬' ? '（與寶寶生肖相沖）' : '');
    let h = `<div class="almanac"><h3>農民曆 <span class="pill">${sgn(a.adj)} 分${almOn() ? '' : '（未計入）'}</span></h3>`;
    h += '<div class="alm-grid">';
    h += `<div><b>農曆</b>丙午年 ${d.lunar}${d.jieQi ? '（' + d.jieQi + '）' : ''}　${r.gz[2]}日</div>`;
    h += `<div><b>日沖煞</b>${d.chong.text}${note(d.chong)}</div>`;
    h += `<div><b>建除／天神</b>${d.zhiXing}日　${d.tianShen}（${d.tianShenType}）　${d.xiu}</div>`;
    h += `<div><b>胎神</b>${d.tai}</div>`;
    h += `<div class="wide"><b>今日宜</b>${chips(d.yi, 'yi')}</div>`;
    h += `<div class="wide"><b>今日忌</b>${chips(d.ji, 'ji')}</div>`;
    h += `<div class="wide"><b>吉神宜趨</b>${d.jiShen.join('、') || '無'}</div>`;
    h += `<div class="wide"><b>凶煞宜忌</b>${d.xiongSha.join('、') || '無'}</div>`;
    h += `<div class="wide"><b>彭祖百忌</b>${d.pengzu.join('　')}</div>`;
    h += `<div><b>${E.SHICHEN[r.k].name}吉凶</b><span class="chip ${t.luck === '吉' ? 'yi' : 'ji'}">${t.tianShen}・${t.tianShenType}${t.luck}時</span></div>`;
    h += `<div><b>時沖煞</b>${t.chong.text}${note(t.chong)}</div>`;
    h += `<div class="wide"><b>時宜</b>${chips(t.yi, 'yi')}</div>`;
    h += `<div class="wide"><b>時忌</b>${chips(t.ji, 'ji')}</div>`;
    h += '</div>' + reasonList(a.reasons) + '</div>';
    return h;
  }

  function ziweiBoard(z, r) {
    const layout = ['巳', '午', '未', '申', '辰', null, null, '酉', '卯', null, null, '戌', '寅', '丑', '子', '亥'];
    const byBr = {};
    z.palaces.forEach((p) => { byBr[p.gz[1]] = p; });
    const sf = new Set(z.four.map((p) => p.name));
    let h = '<div class="board">';
    layout.forEach((brn, i) => {
      if (brn === null) {
        if (i === 5) h += `<div class="center"><b>${r.gz.join(' ')}</b><span>${E.SHICHEN[r.k].name}生</span><span>${z.fiveElementsClass}</span><small>粗框＝命宮三方四正</small></div>`;
        return;
      }
      const p = byBr[brn];
      if (!p) { h += '<div class="pal"></div>'; return; }
      const cls = ['pal', p.name === '命宮' ? 'ming' : '', sf.has(p.name) ? 'sf' : ''].join(' ');
      h += `<div class="${cls}"><div class="maj">${p.majors.map(starHtml).join('') || '<i class="empty">無主星</i>'}</div>`
        + `<div class="min">${p.minors.map(starHtml).join(' ')}</div>`
        + `<div class="foot"><span>${p.gz}</span><b>${p.name}${p.isBody ? '·身' : ''}</b></div></div>`;
    });
    return h + '</div>';
  }
  function starHtml(s) {
    const m = s.match(/化(祿|權|科|忌)$/);
    const base = m ? s.slice(0, -2) : s;
    const bad = /擎羊|陀羅|火星|鈴星|地空|地劫/.test(base);
    const good = /左輔|右弼|文昌|文曲|天魁|天鉞|祿存/.test(base);
    return `<span class="st ${bad ? 'bad' : good ? 'good' : ''}">${base}${m ? `<em class="mu-${m[1]}">${m[1]}</em>` : ''}</span>`;
  }

  // ---------- 事件 ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-k]');
    if (t) showDetail(t.dataset.k);
  });
  $('run').onclick = run;
  $('exportPdf').onclick = () => exportPdf('all');
  $('wBazi').oninput = () => {
    $('wbLabel').textContent = $('wBazi').value;
    $('wzLabel').textContent = 100 - $('wBazi').value;
    paintBar();
    saveSettings();
    renderGrid();
    renderRanking();
    if (selected) showDetail(selected);
  };
  $('dayOnly').onchange = () => { saveSettings(); renderGrid(); renderRanking(); };
  $('useAlmanac').onchange = () => { saveSettings(); renderGrid(); renderRanking(); if (selected) showDetail(selected); };
  $('useTongshu').onchange = () => { saveSettings(); renderGrid(); renderRanking(); if (selected) showDetail(selected); };
  const paintBar = () => $('wBazi').style.setProperty('--p', $('wBazi').value + '%');

  loadSettings();
  $('wbLabel').textContent = $('wBazi').value;
  $('wzLabel').textContent = 100 - $('wBazi').value;
  paintBar();
  run();
})();
