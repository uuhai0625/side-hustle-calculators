// インボイス登録の判定と消費税の計算機(2026-12-02、No.41)。副業の売上・経費から、インボイスに登録した場合に納める消費税の目安を
// 本則課税・2割特例・3割特例・簡易課税(第五種50%)で比べ、登録しない場合に取引先(一般課税の場合)の負担が増える額の目安も出す。
// 根拠(2026-12-02確認): 財務省「令和8年度 税制改正の解説」消費税法等の改正、国税庁「令和8年度税制改正特集」(インボイス)、
// タックスアンサーNo.6501・6505・6601、質疑応答事例(消費税)20-05・20-07。
// 2割特例=個人は2026年分まで。3割特例=個人の2027年分・2028年分(令和8年法律第12号)。
// 免税事業者からの仕入れの経過措置=2026/9まで80%、2026/10〜2028/9は70%、2028/10〜2030/9は50%、2030/10〜2031/9は30%。
// 2030年分以降は割合が年の途中で変わり続けるので、選択肢は2029年分まで(5名レビュー 2026-12-02)。

// credit: 取引先が差し引ける割合(%)。[1〜9月, 10〜12月]。浮動小数点の誤差を避けるため整数で持つ。
const YEARS = {
  2026: { label: '2026年分', niwari: true, sanwari: false, credit: [80, 70], creditNote: '1〜9月は80%、10〜12月は70%' },
  2027: { label: '2027年分', niwari: false, sanwari: true, credit: [70, 70], creditNote: '1年を通して70%' },
  2028: { label: '2028年分', niwari: false, sanwari: true, credit: [70, 50], creditNote: '1〜9月は70%、10〜12月は50%' },
  2029: { label: '2029年分', niwari: false, sanwari: false, credit: [50, 50], creditNote: '1年を通して50%' },
};
const CLIENTS = {
  business: '会社・個人事業主に売る',
  consumer: '一般の人に売る',
};
const KANI_PCT = 50; // 第五種(サービス業等)で納める割合(100% − みなし仕入率50%)。イラスト・デザイン・文章・動画は第五種(質疑応答事例 消費税20-05・20-07)

// 税込の金額に含まれる消費税(国税7.8%と地方消費税2.2%の合計10%)の目安。
function taxIn(amount) {
  return Math.floor(Math.max(0, amount) * 10 / 110);
}
// 表示は100円未満を切り捨てた目安にする(実際の申告は課税標準額の千円未満切り捨てなどで100円前後ずれることがある)。
function floor100(v) {
  return Math.floor(Math.max(0, v) / 100) * 100;
}
function pctOf(v, pct) {
  return Math.floor(v * pct / 100);
}

function calcResult(input) {
  const y = YEARS[input.year];
  const outTax = taxIn(input.sales);
  const inTax = taxIn(input.expense);
  const special = !input.over;
  const methods = [];
  methods.push({ key: 'honsoku', short: '本則課税', name: '本則課税(普通の計算: 売上の消費税 − 経費の消費税)', amount: floor100(outTax - inTax), ok: true });
  if (y.niwari) methods.push({ key: 'niwari', short: '2割特例', name: '2割特例(売上の消費税 × 20%)', amount: floor100(pctOf(outTax, 20)), ok: special });
  if (y.sanwari) methods.push({ key: 'sanwari', short: '3割特例', name: '3割特例(売上の消費税 × 30%)', amount: floor100(pctOf(outTax, 30)), ok: special });
  methods.push({ key: 'kani', short: '簡易課税', name: '簡易課税・第五種(売上の消費税 × 50%、前もって届出が必要)', amount: floor100(pctOf(outTax, KANI_PCT)), ok: true });
  // 同じ額なら、帳簿の手間が少ない後ろの計算(特例・簡易課税)を選ぶ。
  const best = methods.filter((m) => m.ok).reduce((a, b) => (b.amount <= a.amount ? b : a));
  const lostLow = floor100(pctOf(outTax, 100 - y.credit[0]));
  const lostHigh = floor100(pctOf(outTax, 100 - y.credit[1]));
  return { y, outTax, inTax, methods, best, lostLow, lostHigh };
}

const selectYear = document.getElementById('select-year');
const selectClient = document.getElementById('select-client');
const inputSales = document.getElementById('input-sales');
const inputExpense = document.getElementById('input-expense');
const checkOver = document.getElementById('check-over');
const resultCard = document.getElementById('result-card');
const resultLive = document.getElementById('result-live');
const resultAmount = document.getElementById('result-amount');
const resultNote = document.getElementById('result-note');
const resultJudge = document.getElementById('result-judge');
const resultSub = document.getElementById('result-sub');
const resultAdvice = document.getElementById('result-advice');
const shareRow = document.getElementById('share-row');
const btnCopyLink = document.getElementById('btn-copy-link');
const COPY_LABEL = btnCopyLink.textContent;

function money(v) {
  return Math.round(v).toLocaleString('ja-JP');
}

// 全角数字・「円」・カンマ・「万」を受け付ける。空欄は0、数字でなければNaN。
let overMax = false;
function readMoney(el) {
  let s = String(el.value).normalize('NFKC').replace(/[,\s円¥￥]/g, '');
  if (s === '') return 0;
  let mul = 1;
  if (s.endsWith('万')) { mul = 10000; s = s.slice(0, -1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  let v = Math.round(Number(s) * mul);
  if (v > 100000000) { overMax = true; v = 100000000; }
  return v;
}

function readInput() {
  overMax = false;
  return {
    year: Object.prototype.hasOwnProperty.call(YEARS, selectYear.value) ? selectYear.value : '2027',
    client: Object.prototype.hasOwnProperty.call(CLIENTS, selectClient.value) ? selectClient.value : 'business',
    sales: readMoney(inputSales),
    expense: readMoney(inputExpense),
    over: checkOver.checked,
  };
}

function judgeItem(label, value) {
  const li = document.createElement('li');
  const strong = document.createElement('strong');
  strong.textContent = `${label}: `;
  li.append(strong, value);
  return li;
}

function listItem(text) {
  const li = document.createElement('li');
  li.textContent = text;
  return li;
}

function computeAndRender() {
  const input = readInput();
  resultJudge.replaceChildren();
  resultAdvice.replaceChildren();
  const clear = (msg) => {
    resultAmount.textContent = '--';
    resultNote.textContent = msg;
    resultLive.textContent = msg;
    resultSub.textContent = '';
    updateShareUrl();
  };
  if ([input.sales, input.expense].some(Number.isNaN)) {
    clear('金額は数字で入力してください(例: 600000 や 60万)。');
    return;
  }
  if (input.sales <= 0) { clear('副業の1年間の売上(見込みでも可)を入力してください。'); return; }

  const r = calcResult(input);
  resultAmount.textContent = money(r.best.amount);
  resultLive.textContent = `登録したら納める消費税の目安は${money(r.best.amount)}円(${r.best.short})`;
  let note = `${r.y.label}・売上に含まれる消費税 ¥${money(r.outTax)}・一番少ない計算は「${r.best.short}」`;
  if (overMax) note += '(1億円を超える入力は1億円として計算)';
  resultNote.textContent = note;

  r.methods.forEach((m) => {
    let value = m.ok
      ? `¥${money(m.amount)}`
      : '使えません(前々年などの売上が1,000万円を超えているため)';
    if (m === r.best) value += '(一番少ない)';
    resultJudge.append(judgeItem(m.name, value));
  });

  const lost = r.lostLow === r.lostHigh ? `約¥${money(r.lostHigh)}` : `約¥${money(r.lostLow)}〜¥${money(r.lostHigh)}`;
  let sub;
  if (input.over) {
    sub = '前々年などの売上が1,000万円を超えている人は、登録してもしなくても消費税を納めます。登録しても納める額はほとんど変わりません。';
  } else if (input.client === 'business') {
    sub = `登録しない場合: 取引先が一般課税(本則課税)で申告していると、税込の価格を変えなければ、取引先の負担が${lost}増えます(${r.y.label}は、取引先が差し引ける割合が${r.y.creditNote})。取引先が簡易課税や2割特例・3割特例なら、取引先の負担は変わりません。登録して自分が納める額(¥${money(r.best.amount)})と比べると、値下げの相談に応じるか、登録するかの目安になります。`;
  } else {
    sub = '一般の人に売る場合、買う人は消費税を差し引く手続きをしないので、登録しなくても困りにくいです。登録すると、売上が1,000万円以下でも上の額の消費税を納めることになります。';
  }
  sub += '入力した数字だけで出した目安です。';
  resultSub.textContent = sub;

  const steps = [];
  if (input.client === 'business') {
    steps.push('取引先から登録を頼まれている、または値下げの相談がある: 上の2つの額を比べて、登録するかを決める');
    steps.push('頼まれていない: 登録しなくても困りにくい。頼まれた時に、この計算でもう一度比べる');
  } else {
    steps.push('LINEスタンプやストック素材など販売サイト経由の売上は、サイトの規約で取引の相手(サイトか買う人か)が決まるので、サイトのインボイスの案内を確かめる');
  }
  steps.push('もう登録していてやめたい: やめたい年の前の年の12月17日までに、登録取消届出書を出す(2027年分からなら2026年12月17日まで)');
  steps.push('免税事業者から新しく登録すると、登録した日から2年を過ぎる日を含む年までは、やめても消費税を納める(2027年に登録すると2028年分か2029年分まで)');
  if (r.y.niwari && !input.over) steps.push('2割特例は2026年分が最後。届出は要らず、確定申告書に書くだけで使える');
  if (r.y.sanwari && !input.over) steps.push('3割特例は個人の2027年分・2028年分だけ。届出は要らず、確定申告書に書くだけで使える');
  if (input.year === '2029') steps.push('2029年分からは2割特例も3割特例もない。税込の経費が売上の50%より少なければ、簡易課税のほうが本則課税より少なくなる');
  steps.push('簡易課税を使うには届出が要る(原則は使いたい年の前の年の12月31日まで。2割特例・3割特例を使った翌年は、その年の申告期限まで)。原則2年続ける');
  steps.push('消費税の申告と納税は、翌年3月31日まで');
  const ul = document.createElement('ul');
  steps.forEach((t) => ul.append(listItem(t)));
  resultAdvice.append(ul);
  updateShareUrl();
}

function calc() {
  computeAndRender();
  resultCard.classList.add('show');
  shareRow.classList.add('show');
  resultCard.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

// 計算ボタンを押した数(calc_click)。共有URLから開いたときの自動計算は数えない。
document.getElementById('btn-calc').addEventListener('click', () => {
  if (typeof gtag === 'function') gtag('event', 'calc_click', { page_path: location.pathname });
  calc();
});

let liveRecalcTimer = null;
function scheduleLiveRecalc() {
  if (!resultCard.classList.contains('show')) return;
  clearTimeout(liveRecalcTimer);
  liveRecalcTimer = setTimeout(computeAndRender, 300);
}
[inputSales, inputExpense].forEach((el) => {
  el.addEventListener('input', scheduleLiveRecalc);
  // 変換を確定するEnterと押しっぱなしでは計算しない(calc_clickが余分に数えられるため)。
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && !e.repeat) document.getElementById('btn-calc').click();
  });
});
[selectYear, selectClient, checkOver].forEach((el) => el.addEventListener('change', () => {
  if (resultCard.classList.contains('show')) computeAndRender();
}));

function paramsFromState() {
  const params = new URLSearchParams();
  params.set('year', selectYear.value);
  params.set('client', selectClient.value);
  params.set('sales', inputSales.value);
  params.set('cost', inputExpense.value);
  if (checkOver.checked) params.set('over', '1');
  return params;
}

function updateShareUrl() {
  const params = paramsFromState();
  (window.replaceUrlQuietly || history.replaceState.bind(history))(null, '', `${location.pathname}?${params.toString()}${location.hash}`);
}

function shareUrl(medium) {
  const params = paramsFromState();
  params.set('utm_source', 'share');
  params.set('utm_medium', medium);
  params.set('utm_campaign', 'result_share');
  return `${location.origin}${location.pathname}?${params.toString()}`;
}

function legacyCopyFallback(text) {
  try {
    const input = document.createElement('textarea');
    input.value = text;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(input);
    return ok;
  } catch (e) {
    return false;
  }
}

let copyTimer = null;
btnCopyLink.addEventListener('click', async () => {
  const showCopied = () => {
    btnCopyLink.textContent = 'コピーしました ✓';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { btnCopyLink.textContent = COPY_LABEL; }, 2000);
  };
  const url = shareUrl('copy_link');
  try {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('clipboard-timeout')), 1500));
    await Promise.race([navigator.clipboard.writeText(url), timeout]);
    showCopied();
  } catch (e) {
    if (legacyCopyFallback(url)) showCopied();
  }
});

function initFromQuery() {
  const params = new URLSearchParams(location.search);
  const utmSource = params.get('utm_source');
  if (utmSource && typeof gtag === 'function') {
    gtag('event', 'share_visit', {
      utm_source: utmSource,
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
      page_path: location.pathname,
    });
  }
  if (!params.has('sales')) return;
  const year = params.get('year');
  if (year && Object.prototype.hasOwnProperty.call(YEARS, year)) selectYear.value = year;
  const client = params.get('client');
  if (client && Object.prototype.hasOwnProperty.call(CLIENTS, client)) selectClient.value = client;
  inputSales.value = params.get('sales');
  inputExpense.value = params.get('cost') || '';
  checkOver.checked = params.get('over') === '1';
  calc();
}

initFromQuery();
document.documentElement.classList.remove('qshow');
