/* 八字 + 紫微 評分引擎（瀏覽器與 Node 皆可用）
 * 依賴：lunar-javascript (Solar)、iztro
 * 注意：評分為依傳統命理常見原則所寫的「參考用啟發式規則」，並非定論。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('lunar-javascript'), require('iztro'));
  } else {
    root.Engine = factory({ Solar: root.Solar }, root.iztro);
  }
})(typeof self !== 'undefined' ? self : this, function (Lunar, iztro) {
  const { Solar } = Lunar;

  const STEMS = '甲乙丙丁戊己庚辛壬癸'.split('');
  const BRANCHES = '子丑寅卯辰巳午未申酉戌亥'.split('');
  const ZODIAC = '鼠牛虎兔龍蛇馬羊猴雞狗豬'.split('');
  const EL = ['木', '火', '土', '金', '水'];
  const STEM_EL = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
  const BRANCH_EL = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4];
  const HIDDEN = {
    子: [['癸', 1]],
    丑: [['己', 0.6], ['癸', 0.3], ['辛', 0.1]],
    寅: [['甲', 0.6], ['丙', 0.3], ['戊', 0.1]],
    卯: [['乙', 1]],
    辰: [['戊', 0.6], ['乙', 0.3], ['癸', 0.1]],
    巳: [['丙', 0.6], ['庚', 0.3], ['戊', 0.1]],
    午: [['丁', 0.7], ['己', 0.3]],
    未: [['己', 0.6], ['丁', 0.3], ['乙', 0.1]],
    申: [['庚', 0.6], ['壬', 0.3], ['戊', 0.1]],
    酉: [['辛', 1]],
    戌: [['戊', 0.6], ['辛', 0.3], ['丁', 0.1]],
    亥: [['壬', 0.7], ['甲', 0.3]],
  };
  const NAYIN = ['海中金', '爐中火', '大林木', '路旁土', '劍鋒金', '山頭火', '澗下水', '城頭土', '白蠟金', '楊柳木',
    '泉中水', '屋上土', '霹靂火', '松柏木', '長流水', '沙中金', '山下火', '平地木', '壁上土', '金箔金',
    '覆燈火', '天河水', '大驛土', '釵釧金', '桑柘木', '大溪水', '沙中土', '天上火', '石榴木', '大海水'];
  const SHICHEN = BRANCHES.map((b, i) => ({
    branch: b,
    name: b + '時',
    start: (i * 2 + 23) % 24,
    end: i * 2 + 1,
  }));

  const si = (s) => STEMS.indexOf(s);
  const bi = (b) => BRANCHES.indexOf(b);
  const gen = (a) => (a + 1) % 5; // a 生 gen(a)
  const ctrl = (a) => (a + 2) % 5; // a 剋 ctrl(a)

  function tenGod(dayStem, other) {
    const d = si(dayStem), o = si(other);
    const de = STEM_EL[d], oe = STEM_EL[o];
    const same = (d % 2) === (o % 2);
    if (oe === de) return same ? '比肩' : '劫財';
    if (oe === gen(de)) return same ? '食神' : '傷官';
    if (oe === ctrl(de)) return same ? '偏財' : '正財';
    if (de === ctrl(oe)) return same ? '七殺' : '正官';
    return same ? '偏印' : '正印';
  }
  const nayin = (gz) => {
    const s = si(gz[0]), b = bi(gz[1]);
    for (let k = 0; k < 60; k++) if (k % 10 === s && k % 12 === b) return NAYIN[k >> 1];
    return '';
  };

  // ---------- 地支關係 ----------
  const CHONG = (a, b) => Math.abs(bi(a) - bi(b)) === 6;
  const LIUHE = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未'];
  const isLiuhe = (a, b) => LIUHE.some((p) => p === a + b || p === b + a);
  const SANHE = [['申子辰', 4], ['亥卯未', 0], ['寅午戌', 1], ['巳酉丑', 3]];
  const banhe = (a, b) => {
    for (const [g, e] of SANHE) if (a !== b && g.includes(a) && g.includes(b) && (a === g[1] || b === g[1])) return EL[e];
    return null;
  };
  const XING = ['寅巳', '巳申', '寅申', '丑戌', '戌未', '丑未', '子卯'];
  const isXing = (a, b) => (a === b && '辰午酉亥'.includes(a)) || XING.some((p) => p === a + b || p === b + a);
  const HAI = ['子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌'];
  const isHai = (a, b) => HAI.some((p) => p === a + b || p === b + a);
  const GANHE = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸'];
  const isGanhe = (a, b) => GANHE.some((p) => p === a + b || p === b + a);
  const isGanChong = (a, b) => ['甲庚', '乙辛', '丙壬', '丁癸'].some((p) => p === a + b || p === b + a);

  // ---------- 神煞 ----------
  const TIANYI = { 甲: '丑未', 戊: '丑未', 庚: '丑未', 乙: '子申', 己: '子申', 丙: '亥酉', 丁: '亥酉', 壬: '卯巳', 癸: '卯巳', 辛: '寅午' };
  const WENCHANG = { 甲: '巳', 乙: '午', 丙: '申', 丁: '酉', 戊: '申', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯' };
  const LU = { 甲: '寅', 乙: '卯', 丙: '巳', 丁: '午', 戊: '巳', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' };
  const YANGREN = { 甲: '卯', 丙: '午', 戊: '午', 庚: '酉', 壬: '子' };
  function xunKong(dayGz) {
    const s = si(dayGz[0]), b = bi(dayGz[1]);
    const start = (b - s + 12) % 12; // 旬首地支
    return [BRANCHES[(start + 10) % 12], BRANCHES[(start + 11) % 12]];
  }

  // ---------- 真太陽時 ----------
  function equationOfTime(date) {
    const start = Date.UTC(date.getUTCFullYear(), 0, 0);
    const n = (date - start) / 86400000;
    const B = (2 * Math.PI * (n - 81)) / 364;
    return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // 分鐘
  }
  // 太陽時 = 鐘錶時間 + offset
  function solarOffsetMinutes(y, m, d, longitude, tzMeridian) {
    return 4 * (longitude - tzMeridian) + equationOfTime(new Date(Date.UTC(y, m - 1, d)));
  }

  // ---------- 八字 ----------
  function pillarsAt(y, m, d, h, min, sect) {
    const lunar = Solar.fromYmdHms(y, m, d, h, min, 0).getLunar();
    const ec = lunar.getEightChar();
    ec.setSect(sect);
    return { gz: [ec.getYear(), ec.getMonth(), ec.getDay(), ec.getTime()], lunar };
  }

  function analyzeBazi(gz, opts) {
    const stems = gz.map((p) => p[0]);
    const brs = gz.map((p) => p[1]);
    const dm = stems[2];
    const dmEl = STEM_EL[si(dm)];
    const reasons = [];
    const add = (cat, pts, text) => reasons.push({ cat, pts: Math.round(pts * 10) / 10, text });

    // 五行力量：天干各 1；地支依藏干分配，月令權重 2.5，其餘 1.2
    const elPts = [0, 0, 0, 0, 0];
    stems.forEach((s, i) => { elPts[STEM_EL[si(s)]] += i === 2 ? 0.8 : 1; });
    brs.forEach((b, i) => {
      const w = i === 1 ? 2.5 : 1.2;
      HIDDEN[b].forEach(([s, r]) => { elPts[STEM_EL[si(s)]] += w * r; });
    });
    const total = elPts.reduce((a, b) => a + b, 0);
    const support = elPts[dmEl] + elPts[(dmEl + 4) % 5]; // 比劫 + 印
    const ratio = support / total;
    let strength;
    if (ratio < 0.3) strength = '偏弱';
    else if (ratio < 0.4) strength = '稍弱';
    else if (ratio <= 0.55) strength = '中和';
    else if (ratio <= 0.65) strength = '稍強';
    else strength = '偏強';

    const weak = ratio < 0.47;
    const fav = weak ? [(dmEl + 4) % 5, dmEl] : [gen(dmEl), ctrl(dmEl), (dmEl + 3) % 5];
    const unfav = [0, 1, 2, 3, 4].filter((e) => !fav.includes(e));
    const month = brs[1];
    const winter = '亥子丑'.includes(month);
    const summer = '巳午未'.includes(month);

    // 1. 日主強弱平衡 (30)
    const bal = 30 * Math.max(0, 1 - Math.abs(ratio - 0.47) / 0.32);
    add('平衡', bal, `日主${dm}${EL[dmEl]}，扶助力量占 ${(ratio * 100).toFixed(0)}%（${strength}）`);

    // 2. 五行齊全 / 流通 (15)
    const missing = [0, 1, 2, 3, 4].filter((e) => elPts[e] < 0.15);
    let p = 15 - missing.length * 4;
    const maxShare = Math.max(...elPts) / total;
    if (maxShare > 0.45) p -= (maxShare - 0.45) * 30;
    add('五行', Math.max(0, p), missing.length ? `五行缺${missing.map((e) => EL[e]).join('、')}` : '五行俱全');

    // 3. 喜用神得力 (20)
    const favShare = fav.reduce((a, e) => a + elPts[e], 0) / total;
    let pf = 20 * Math.min(1, favShare / 0.55);
    add('喜用', pf, `喜用神 ${fav.map((e) => EL[e]).join('、')}，占全局 ${(favShare * 100).toFixed(0)}%`);
    const hsEl = STEM_EL[si(stems[3])], hbEl = BRANCH_EL[bi(brs[3])];
    if (fav.includes(hsEl)) add('喜用', 3, `時干 ${stems[3]}${EL[hsEl]} 為喜用`);
    else add('喜用', -2, `時干 ${stems[3]}${EL[hsEl]} 非喜用`);
    if (fav.includes(hbEl)) add('喜用', 2, `時支 ${brs[3]}${EL[hbEl]} 為喜用`);

    // 4. 調候 (10)
    if (winter || summer) {
      const need = winter ? 1 : 4; // 冬需火、夏需水
      const sh = elPts[need] / total;
      const exposed = stems.some((s) => STEM_EL[si(s)] === need);
      let pt = Math.min(10, sh * 40) + (exposed ? 2 : 0);
      pt = Math.min(10, pt);
      add('調候', pt, `${winter ? '冬月寒凍，喜火暖局' : '夏月炎熱，喜水潤局'}：${EL[need]}占 ${(sh * 100).toFixed(0)}%${exposed ? '，且透干' : ''}`);
    } else add('調候', 7, '春秋月份，寒暖適中');

    // 5. 刑沖合會 (基礎 10)
    add('刑沖', 10, '刑沖合會基礎分');
    const [yb, mb, db, hb] = brs;
    if (CHONG(hb, db)) add('刑沖', -7, `時支${hb}沖日支${db}（時日相沖）`);
    if (CHONG(hb, mb)) add('刑沖', -4, `時支${hb}沖月支${mb}`);
    if (CHONG(hb, yb)) add('刑沖', -3, `時支${hb}沖年支${yb}`);
    if (CHONG(db, mb)) add('刑沖', -4, `日支${db}沖月支${mb}`);
    if (CHONG(db, yb)) add('刑沖', -3, `日支${db}沖年支${yb}`);
    if (isXing(hb, db)) add('刑沖', -3, `時日${hb}${db}相刑`);
    if (isXing(db, mb)) add('刑沖', -2, `日月${db}${mb}相刑`);
    if (isHai(hb, db)) add('刑沖', -2, `時日${hb}${db}相害`);
    if (isLiuhe(hb, db)) add('刑沖', 3, `時日${hb}${db}六合`);
    if (isLiuhe(db, mb)) add('刑沖', 2, `日月${db}${mb}六合`);
    const bh = banhe(hb, db);
    if (bh) add('刑沖', 2, `時日${hb}${db}半合${bh}局${fav.includes(EL.indexOf(bh)) ? '（喜用）' : ''}`);
    if (isGanChong(stems[3], dm)) add('刑沖', -2, `時干${stems[3]}沖剋日干${dm}`);
    if (isGanhe(stems[3], dm)) add('刑沖', 2, `時干${stems[3]}與日干${dm}相合`);

    // 6. 神煞 (約 10)
    if (TIANYI[dm].includes(hb)) add('神煞', 5, `時支${hb}為天乙貴人`);
    [['年', yb], ['月', mb]].forEach(([n, b]) => { if (TIANYI[dm].includes(b)) add('神煞', 2, `${n}支${b}為天乙貴人`); });
    if (WENCHANG[dm] === hb) add('神煞', 3, `時支${hb}為文昌`);
    if (LU[dm] === hb) add('神煞', 3, `時支${hb}為日祿（歸祿格）`);
    if (YANGREN[dm] === hb) add('神煞', weak ? 0 : -3, `時支${hb}為羊刃${weak ? '（身弱可幫身）' : '（身強忌刃）'}`);
    const kong = xunKong(gz[2]);
    if (kong.includes(hb)) add('神煞', -3, `時支${hb}落日柱空亡（${kong.join('')}）`);
    if (['庚辰', '庚戌', '壬辰', '戊戌'].includes(gz[2])) add('神煞', 0, `日柱${gz[2]}為魁罡（個性剛強，好壞參半）`);

    // 與父母合盤：年支（生肖）與日柱
    (opts.parents || []).forEach((par) => {
      const pb = par.yearBranch, who = par.label;
      if (pb) {
        if (CHONG(pb, db)) add('親子', -4, `日支${db}沖${who}生肖（${ZODIAC[bi(pb)]}）`);
        if (CHONG(pb, hb)) add('親子', -2, `時支${hb}沖${who}生肖（${ZODIAC[bi(pb)]}）`);
        if (isLiuhe(pb, db) || banhe(pb, db)) add('親子', 1, `日支${db}與${who}生肖（${ZODIAC[bi(pb)]}）相合`);
      }
      if (par.dayGz) {
        const ps = par.dayGz[0], pd = par.dayGz[1];
        const bc = CHONG(pd, db), sc = isGanChong(ps, dm);
        if (bc && sc) add('親子', -6, `日柱${gz[2]}與${who}日柱${par.dayGz}天剋地沖`);
        else if (bc) add('親子', -4, `日支${db}沖${who}日支${pd}`);
        else if (sc) add('親子', -1.5, `日干${dm}沖剋${who}日干${ps}`);
        if (isLiuhe(pd, db)) add('親子', 2, `日支${db}與${who}日支${pd}六合`);
        else if (banhe(pd, db)) add('親子', 1.5, `日支${db}與${who}日支${pd}半合`);
        if (isGanhe(ps, dm)) add('親子', 1.5, `日干${dm}與${who}日干${ps}相合`);
        if (isHai(pd, db)) add('親子', -1, `日支${db}與${who}日支${pd}相害`);
      }
    });

    let score = reasons.reduce((a, r) => a + r.pts, 0);
    score = Math.max(0, Math.min(100, score));

    const pillars = gz.map((g, i) => ({
      gz: g,
      stemGod: i === 2 ? '日主' : tenGod(dm, g[0]),
      hidden: HIDDEN[g[1]].map(([s]) => ({ s, god: tenGod(dm, s) })),
      nayin: nayin(g),
    }));
    return { score, reasons, elPts, total, ratio, strength, fav, unfav, dm, dmEl, pillars, kong };
  }

  // ---------- 紫微 ----------
  const BRIGHT = { 廟: 10, 旺: 8, 得: 6, 利: 4, 平: 1, 不: -2, 陷: -5, '': 2 };
  const GOOD_MAJOR = ['紫微', '天府', '太陽', '太陰', '天同', '天梁', '天機', '武曲', '天相'];
  const LUCKY = ['左輔', '右弼', '文昌', '文曲', '天魁', '天鉞', '祿存'];
  const PAIRS = [['左輔', '右弼'], ['文昌', '文曲'], ['天魁', '天鉞']];
  const SHA = ['擎羊', '陀羅', '火星', '鈴星', '地空', '地劫'];
  const MUT = { 祿: 5, 權: 4, 科: 4, 忌: -8 };

  function analyzeZiwei(dateStr, timeIndex, gender) {
    const a = iztro.astro.bySolar(dateStr, timeIndex, gender, true, 'zh-TW');
    const sp = a.surroundedPalaces('命宮');
    const reasons = [];
    const add = (pts, text) => reasons.push({ pts: Math.round(pts * 10) / 10, text });
    const ming = sp.target;
    let majors = ming.majorStars;
    let borrowed = false;
    if (!majors.length) {
      majors = sp.opposite.majorStars;
      borrowed = true;
      add(-4, `命宮無主星，借遷移宮${majors.map((s) => s.name).join('')}`);
    }
    majors.forEach((s) => {
      let v = BRIGHT[s.brightness || ''] ?? 0;
      if (GOOD_MAJOR.includes(s.name)) v += 2;
      if (borrowed) v *= 0.6;
      add(v, `命宮主星 ${s.name}${s.brightness ? '（' + s.brightness + '）' : ''}`);
    });
    const four = [['命宮', ming, 1], ['遷移', sp.opposite, 0.5], ['財帛', sp.wealth, 0.5], ['官祿', sp.career, 0.5]];
    const allNames = [];
    four.forEach(([nm, pal, w]) => {
      const stars = [...pal.majorStars, ...pal.minorStars];
      stars.forEach((s) => {
        allNames.push(s.name);
        if (LUCKY.includes(s.name)) add(4 * w, `${nm}見${s.name}`);
        if (SHA.includes(s.name)) add(-5 * w, `${nm}見${s.name}`);
        if (s.mutagen && MUT[s.mutagen]) add(MUT[s.mutagen] * (s.mutagen === '忌' ? (w === 1 ? 1 : 0.4) : w), `${nm}${s.name}化${s.mutagen}`);
      });
    });
    PAIRS.forEach(([x, y]) => { if (allNames.includes(x) && allNames.includes(y)) add(3, `三方四正${x}${y}會照`); });
    const raw = reasons.reduce((s, r) => s + r.pts, 0);
    const score = 100 / (1 + Math.exp(-(raw - 8) / 10));
    const brief = (pal) => ({
      name: pal.name,
      gz: pal.heavenlyStem + pal.earthlyBranch,
      majors: pal.majorStars.map((s) => s.name + (s.brightness || '') + (s.mutagen ? '化' + s.mutagen : '')),
      minors: pal.minorStars.map((s) => s.name + (s.mutagen ? '化' + s.mutagen : '')),
      isBody: pal.isBodyPalace,
    });
    return {
      score,
      raw,
      reasons,
      soul: a.soul,
      body: a.body,
      fiveElementsClass: a.fiveElementsClass,
      mingGz: ming.heavenlyStem + ming.earthlyBranch,
      bodyPalace: (a.palaces.find((p) => p.isBodyPalace) || {}).name,
      four: four.map(([, pal]) => brief(pal)),
      palaces: a.palaces.map(brief),
      lunarDate: a.lunarDate,
    };
  }


  // ---------- 農民曆 ----------
  // lunar-javascript 輸出為簡體，這裡轉成繁體（字表涵蓋 2024–2030 所有宜忌、神煞用字）
  const S2T_S = '订开匮黄马财无东盖殓鸡词讼猪进谢启钻坟斋动时厌门仓问祸毕乌诸见贵陈龙纳车庙归宁学医竖丧阴护宝厕长带还乡会亲机涂满驿鸣对虚厨炉灾尝参馀将贼库头疮桥产临圣气栖绘仪摇复并远种执败经络织张坏击酱药肠阳游离难敌强颠轸猎风腊后帐闭续触扫挂补渔饰墙养发阵针娄货内结网专错雇佣废寿惊蛰愿穷习艺筑谷单纯鸟断蚁冲处岁绝闰';
  const S2T_T = '訂開匱黃馬財無東蓋殮雞詞訟豬進謝啟鑽墳齋動時厭門倉問禍畢烏諸見貴陳龍納車廟歸寧學醫豎喪陰護寶廁長帶還鄉會親機塗滿驛鳴對虛廚爐災嘗參餘將賊庫頭瘡橋產臨聖氣棲繪儀搖復並遠種執敗經絡織張壞擊醬藥腸陽遊離難敵強顛軫獵風臘後帳閉續觸掃掛補漁飾牆養髮陣針婁貨內結網專錯僱傭廢壽驚蟄願窮習藝築穀單純鳥斷蟻沖處歲絕閏';
  const s2t = (str) => String(str).split('').map((c) => { const i = S2T_S.indexOf(c); return i < 0 ? c : S2T_T[i]; }).join('').replace(/天後/g, '天后');
  const ZHIXING_PTS = { 破: -3, 成: 2, 開: 2, 定: 1, 除: 1, 危: 1, 執: 1, 閉: -1, 建: 0, 滿: 0, 平: 0, 收: 0 };
  const chongFmt = (desc, sha) => {
    const m = /\((..)\)(.)/.exec(desc);
    return m ? { animal: s2t(m[2]), gz: m[1], sha: s2t(sha), text: `沖${s2t(m[2])}（${m[1]}）煞${s2t(sha)}` } : { animal: '', gz: '', sha: '', text: s2t(desc) };
  };
  function almanacOf(l) {
    const list = (a) => (a || []).map(s2t).filter((x) => x && x !== '無');
    const day = {
      lunar: s2t(l.getMonthInChinese()) + '月' + s2t(l.getDayInChinese()),
      yi: list(l.getDayYi()),
      ji: list(l.getDayJi()),
      chong: chongFmt(l.getDayChongDesc(), l.getDaySha()),
      zhiXing: s2t(l.getZhiXing()),
      tianShen: s2t(l.getDayTianShen()),
      tianShenType: s2t(l.getDayTianShenType()),
      jiShen: list(l.getDayJiShen()),
      xiongSha: list(l.getDayXiongSha()),
      tai: s2t(l.getDayPositionTai()),
      pengzu: [s2t(l.getPengZuGan()), s2t(l.getPengZuZhi())],
      xiu: s2t(l.getXiu()) + '宿（' + s2t(l.getXiuLuck()) + '）',
      jieQi: s2t(l.getJieQi() || ''),
    };
    const time = {
      yi: list(l.getTimeYi()),
      ji: list(l.getTimeJi()),
      tianShen: s2t(l.getTimeTianShen()),
      tianShenType: s2t(l.getTimeTianShenType()),
      luck: s2t(l.getTimeTianShenLuck()),
      chong: chongFmt(l.getTimeChongDesc(), l.getTimeSha()),
    };
    const reasons = [];
    const add = (pts, text) => reasons.push({ cat: '農民曆', pts, text });
    add(day.tianShenType === '黃道' ? 2 : -1, `日值${day.tianShen}（${day.tianShenType}日）`);
    add(ZHIXING_PTS[day.zhiXing] || 0, `建除十二神：${day.zhiXing}日`);
    add(time.luck === '吉' ? 3 : -2, `時辰值${time.tianShen}（${time.tianShenType}${time.luck}時）`);
    return { day, time, reasons, adj: reasons.reduce((a, r) => a + r.pts, 0) };
  }

  // ---------- 一個時辰的完整評估 ----------
  // k: 0..11 (子..亥)
  function evaluateSlot(y, m, d, k, opts) {
    const off = opts.trueSolar ? solarOffsetMinutes(y, m, d, opts.longitude, opts.tzMeridian) : 0;
    // 太陽時中點（子時取 00:30 以避開跨日，其餘取時辰正中）
    const midSolar = k === 0 ? 30 : k * 120;
    const startSolar = k === 0 ? -60 : k * 120 - 60;
    const endSolar = k * 120 + 60;
    const toClock = (mins) => mins - off;
    const at = (solarMins) => {
      const dt = new Date(Date.UTC(y, m - 1, d, 0, Math.round(solarMins)));
      return pillarsAt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCHours(), dt.getUTCMinutes(), opts.sect);
    };
    const mid = at(midSolar);
    const s1 = at(k === 0 ? 0 : startSolar + 1);
    const s2 = at(endSolar - 1);
    const warnings = [];
    if (s1.gz[1] !== s2.gz[1]) warnings.push(`此時辰內交節氣，月柱由${s1.gz[1]}轉${s2.gz[1]}，命盤不同，建議避開`);
    if (s1.gz[0] !== s2.gz[0]) warnings.push(`此時辰內交立春，年柱改變`);

    const bazi = analyzeBazi(mid.gz, opts);
    const dateStr = `${y}-${m}-${d}`;
    const ziwei = analyzeZiwei(dateStr, k, opts.gender);
    const total = opts.wBazi * bazi.score + (1 - opts.wBazi) * ziwei.score;
    return {
      y, m, d, k,
      gz: mid.gz,
      lunarStr: mid.lunar.getMonthInChinese() + '月' + mid.lunar.getDayInChinese(),
      clockStart: toClock(startSolar),
      clockEnd: toClock(endSolar),
      offset: off,
      warnings,
      bazi,
      ziwei,
      almanac: almanacOf(mid.lunar),
      total: warnings.length ? total - 5 : total,
    };
  }

  function daYun(y, m, d, k, opts) {
    const off = opts.trueSolar ? solarOffsetMinutes(y, m, d, opts.longitude, opts.tzMeridian) : 0;
    const mins = (k === 0 ? 30 : k * 120) - off;
    const dt = new Date(Date.UTC(y, m - 1, d, 0, Math.round(mins)));
    const ec = Solar.fromYmdHms(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCHours(), dt.getUTCMinutes(), 0).getLunar().getEightChar();
    ec.setSect(opts.sect);
    const yun = ec.getYun(opts.gender === '男' ? 1 : 0);
    return {
      start: `${yun.getStartYear()}歲${yun.getStartMonth()}個月`,
      list: yun.getDaYun().slice(1, 9).map((x) => ({ age: x.getStartAge(), gz: x.getGanZhi() })),
    };
  }

  function fmtClock(mins) {
    let t = Math.round(mins);
    let prefix = '';
    if (t < 0) { t += 1440; prefix = '前日'; }
    if (t >= 1440) { t -= 1440; prefix = '次日'; }
    return prefix + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }

  return { evaluateSlot, daYun, fmtClock, SHICHEN, EL, BRANCHES, ZODIAC, STEM_EL, BRANCH_EL, STEMS, si, bi };
});
