// 検索リンク(aff-card)の楽天アフィリエイトリンクは公式「URLからリンク作成」の出力をindex.htmlにそのまま置いている
// (2026-10-17、楽天ガイドライン対応: JSでURLを組み立てない)。ここではジャンルに合う1本の表示を切り替えるだけ。
function showAffLink(category) {
  document.querySelectorAll('#aff-card .aff-link').forEach((el) => {
    el.hidden = el.dataset.category !== category;
  });
}

const RAKUTEN_APP_ID = 'f9f8dd97-c7a4-4ae1-a2c1-38b4572a702e';
const RAKUTEN_ACCESS_KEY = 'pk_gJd3Q0JkttKeBF4DcfYjD8zYljezjxNxEFiUssXZhFs';
const RAKUTEN_API_AFFILIATE_ID = '567fd2ff.507b4e2c.567fd300.5261c56d';

let productRequestId = 0;

// 一般のIchibaItem検索APIには「ふるさと納税」専用の絞り込みパラメータがないため、
// キーワードに「ふるさと納税」を含めて検索する(返礼品は商品名に含まれることがほとんど)。
async function showFurusatoProducts(category, maxPrice) {
  const grid = document.getElementById('product-grid');
  const label = document.getElementById('product-grid-label');
  if (!grid) return;
  const requestId = ++productRequestId;
  grid.setAttribute('aria-busy', 'true');
  // fetch中は無音で空白化せず、スケルトンを表示して「固まった」との誤解を防ぐ(2026-09-12追加、No.15)。
  grid.innerHTML = `<div class="product-band"><div class="product-band-grid">${Array(4).fill('<div class="product-skeleton" aria-hidden="true"></div>').join('')}</div></div>`;
  grid.classList.add('show');
  if (label) label.style.display = 'none';
  const url = new URL('https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701');
  url.searchParams.set('applicationId', RAKUTEN_APP_ID);
  url.searchParams.set('accessKey', RAKUTEN_ACCESS_KEY);
  url.searchParams.set('affiliateId', RAKUTEN_API_AFFILIATE_ID);
  url.searchParams.set('keyword', `ふるさと納税 ${category}`);
  if (maxPrice) url.searchParams.set('maxPrice', String(Math.floor(maxPrice)));
  url.searchParams.set('sort', '-reviewCount');
  url.searchParams.set('hits', '20');
  url.searchParams.set('format', 'json');
  try {
    let res = await fetch(url.toString());
    if (requestId !== productRequestId) return;
    // 楽天APIは1秒以内に続けて呼ぶと429になる。入力を続けて変えた直後でも商品が消えないよう、1.1秒後に1回だけ再試行する。
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
      if (requestId !== productRequestId) return;
      res = await fetch(url.toString());
      if (requestId !== productRequestId) return;
    }
    if (!res.ok) { grid.classList.remove('show'); grid.innerHTML = ''; return; }
    const data = await res.json();
    if (requestId !== productRequestId) return;
    const items = (data.Items || []).map((entry) => entry.Item || entry)
      .filter((item) => !PROMO_WORDS.test(cleanName(item)) && matchesCategory(item, category))
      .slice(0, 4);
    if (!items.length) { grid.classList.remove('show'); grid.innerHTML = ''; return; }
    grid.innerHTML = `<div class="product-band"><div class="product-band-grid">${items.map((item) => cardHtml(item, category)).join('')}</div></div>`;
    grid.classList.add('show');
    if (label) { label.textContent = '上限額の目安以内で選べる返礼品(楽天レビュー件数の多い順)'; label.style.display = ''; }
  } catch (e) {
    // 失敗時は既存の検索リンクCTA(aff-card)に静かにフォールバック、スケルトンも消す
    console.error('楽天APIの返礼品取得に失敗', e);
    grid.classList.remove('show');
    grid.innerHTML = '';
  } finally {
    // 新しいリクエストに追い越されている場合はそちらがaria-busyを管理するので触らない
    if (requestId === productRequestId) grid.setAttribute('aria-busy', 'false');
  }
}

// 上限額が0円(住民税の所得割がかからない)のときは「上限額で選べる返礼品」を出さない。
function hideFurusatoProducts() {
  ++productRequestId;
  const grid = document.getElementById('product-grid');
  const label = document.getElementById('product-grid-label');
  if (grid) { grid.classList.remove('show'); grid.innerHTML = ''; grid.setAttribute('aria-busy', 'false'); }
  if (label) label.style.display = 'none';
}

// 楽天のサムネイルCDNはURL末尾の_ex=WxHパラメータで実際の画素数が変わる
// (mediumImageUrlsは既定で128x128、レスポンシブなカード表示には粗すぎるため300x300に引き上げる)。
function upscaleImage(url) {
  return url.replace(/_ex=\d+x\d+/, '_ex=300x300');
}

// href/src属性への埋め込み用エスケープ(データ源は楽天公式APIのみで実害リスクは低いが、多層防御として追加)。
function escapeAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 返礼品名(装飾除去後)に販促語を含む商品は表示しない(2026-10-17、総務省の「寄附先の選択を阻害する表現」の例に合わせた)。
// 「限定」「購入」「ポイント」は通常の商品名にも入る(数量限定等)ため対象にしない。
const PROMO_WORDS = /お得|コスパ|還元|セール|最安|今だけ|半額|割引|特価|突破|ランキング|[0-9０-９]位|No\.?\s?[1１]|受賞/;

// APIのキーワード検索は商品説明の語にも当たるため、「フルーツ」でトイレットペーパー、「米」で鰹のタタキ等が混ざる(2026-10-17実測)。
// ジャンルごとに、商品名にそのジャンルを表す語を含むものだけ表示する(日用品は対象が広いので絞らない)。
const CATEGORY_TERMS = {
  '肉': /肉|牛|豚|鶏|鳥|ハム|ソーセージ|ベーコン|ハンバーグ|ステーキ|焼き?肉|すき焼|しゃぶしゃぶ|唐揚|からあげ|餃子|ジビエ|馬刺|ラム|羊|ホルモン|もつ|チキン|ローストビーフ|カレー/,
  '海鮮': /海鮮|魚|鮭|サーモン|いくら|イクラ|かに|カニ|蟹|えび|エビ|海老|ホタテ|帆立|うなぎ|鰻|ウナギ|たこ|タコ|いか|イカ|干物|ひもの|刺身|まぐろ|マグロ|鮪|ぶり|ブリ|鯛|あじ|アジ|さば|サバ|牡蠣|カキ|貝|明太子|たらこ|しらす|ウニ|うに|のどぐろ|ノドグロ|鰹|ししゃも|数の子|いわし|ほっけ|ハタハタ|あなご|アナゴ/,
  '米': /米|ごはん|ご飯|コシヒカリ|ひとめぼれ|あきたこまち|ななつぼし|ゆめぴりか|はえぬき|ササニシキ|つや姫|精米|玄米|無洗米|新米|白米|おにぎり|もち/,
  'フルーツ': /フルーツ|果物|くだもの|いちご|イチゴ|苺|あまおう|みかん|ミカン|蜜柑|柑橘|オレンジ|りんご|リンゴ|林檎|桃|もも|ぶどう|ブドウ|葡萄|マスカット|メロン|スイカ|すいか|西瓜|梨|柿|さくらんぼ|サクランボ|マンゴー|パイン|キウイ|ゆず|柚子|レモン|バナナ|びわ|ビワ|ブルーベリー|いよかん|デコポン|不知火|はるか|せとか|紅まどんな|ぽんかん|金柑|無花果|いちじく|ラ・フランス|ドラゴンフルーツ/,
  'スイーツ': /スイーツ|ケーキ|シュー|アイス|ジェラート|プリン|クッキー|チョコ|焼き芋|焼きいも|クレープ|和菓子|洋菓子|菓子|タルト|ロール|ドーナツ|バウム|ソフトクリーム|パフェ|大福|どら焼|羊羹|ようかん|せんべい|煎餅|マカロン|フィナンシェ|ゼリー|モンブラン|パイ|サブレ|ラスク|かりんとう|ぽっちり|もなか|最中|あんこ|餅/,
};
function matchesCategory(item, category) {
  const terms = CATEGORY_TERMS[category];
  // 名前の後半にジャンル語を詰め込んだ商品(トイレットペーパー等)を弾くため、先頭30文字で判定する。
  return !terms || terms.test(cleanName(item).slice(0, 30));
}

// 自治体側の装飾文(【…】・＼…／・≪…≫)は外す(「ポイント」「総合1位」等の訴求が混ざるため)。
function cleanName(item) {
  return String(item.itemName || '')
    .replace(/【[^】]*】/g, '')
    .replace(/＼[^／]*／/g, '')
    .replace(/[≪《][^≫》]*[≫》]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cardHtml(item, category) {
  const imgRaw = item.mediumImageUrls && item.mediumImageUrls[0];
  const img = upscaleImage(typeof imgRaw === 'string' ? imgRaw : (imgRaw && imgRaw.imageUrl) || '');
  const price = Number(item.itemPrice).toLocaleString('ja-JP');
  const name = cleanName(item)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `
    <a class="product-card" href="${escapeAttr(item.itemUrl)}" target="_blank" rel="noopener sponsored" data-category="${escapeAttr(category)}" data-price="${escapeAttr(item.itemPrice)}">
      <span class="pr-badge">PR</span>
      <img src="${escapeAttr(img)}" alt="" loading="lazy" width="300" height="300">
      <p class="product-name">${name}</p>
      <p class="product-price">¥${price}</p>
    </a>`;
}

// --- 給与所得控除(令和8年分。令和8年度税制改正で最低保障額が65万円→74万円) ---
// 74万円は本則69万円+令和8・9年分の特例5万円(国税庁「源泉所得税の改正のあらまし」令和8年4月)。
// 住民税も令和9・10年度分(令和8・9年中の給与)は同じ74万円(仙台市・名古屋市の改正案内)。
// 220万円で「収入×30%+8万円」が74万円に一致するため、220万円超のブラケットは変更なし。
function salaryDeduction(income) {
  if (income <= 2200000) return 740000;
  if (income <= 3600000) return income * 0.3 + 80000;
  if (income <= 6600000) return income * 0.2 + 440000;
  if (income <= 8500000) return income * 0.1 + 1100000;
  return 1950000;
}

// --- 所得税の基礎控除(令和8・9年分、合計所得金額ベース。令和8年度税制改正後) ---
// 本則62万円に、489万円以下は42万円・655万円以下は5万円を加算(国税庁 同上)。住民税の基礎控除43万円は改正なし。
function incomeTaxBasicDeduction(totalIncome) {
  if (totalIncome <= 4890000) return 1040000;
  if (totalIncome <= 6550000) return 670000;
  if (totalIncome <= 23500000) return 620000;
  return 480000;
}

// --- 所得税の限界税率(超過累進、速算表) ---
function marginalIncomeTaxRate(taxableIncome) {
  if (taxableIncome <= 1950000) return 0.05;
  if (taxableIncome <= 3300000) return 0.10;
  if (taxableIncome <= 6950000) return 0.20;
  if (taxableIncome <= 9000000) return 0.23;
  if (taxableIncome <= 18000000) return 0.33;
  if (taxableIncome <= 40000000) return 0.40;
  return 0.45;
}

const SIDE_TYPE_LABEL = {
  zatsu: '雑所得',
  white: '事業所得(白色申告)',
  blue10: '事業所得(青色申告・10万円控除)',
  blue65: '事業所得(青色申告・65万円控除)',
};

function calcResult(input) {
  const salaryIncome = Math.max(0, input.salary - salaryDeduction(input.salary));
  const sideProfit = Math.max(0, input.sideIncome - input.sideExpense);
  const blueDeduction = input.sideType === 'blue65' ? 650000 : input.sideType === 'blue10' ? 100000 : 0;
  const sideTaxableIncome = Math.max(0, sideProfit - blueDeduction);

  const totalIncome = salaryIncome + sideTaxableIncome;
  const socialInsuranceDeduction = input.salary * 0.15;
  // 配偶者控除は本人の合計所得金額で段階的に減る(900万円超で減り、1,000万円超で0円)。
  const spouseStep = totalIncome <= 9000000 ? 0 : totalIncome <= 9500000 ? 1 : totalIncome <= 10000000 ? 2 : 3;
  const spouseDeductionResident = input.hasSpouse ? [330000, 220000, 110000, 0][spouseStep] : 0;
  const spouseDeductionIncomeTax = input.hasSpouse ? [380000, 260000, 130000, 0][spouseStep] : 0;
  const dependentsDeductionResident = input.dependents * 330000;
  const dependentsDeductionIncomeTax = input.dependents * 380000;

  const residentBasicDeduction = 430000;
  const residentTaxableRaw = totalIncome - socialInsuranceDeduction - spouseDeductionResident - dependentsDeductionResident - residentBasicDeduction;
  const residentTaxable = Math.floor(Math.max(0, residentTaxableRaw) / 1000) * 1000;
  const residentIncomeLevy = residentTaxable * 0.10;

  // 特例控除の割合は「住民税の課税総所得−人的控除差−(所得税の基礎控除−48万円)」で判定する(横浜市・川崎市の令和8年度以降の案内)。
  // 人的控除差は所得税と住民税の控除額の差(基礎・扶養5万円、配偶者5万/4万/2万円)なので、所得税の課税所得で判定するのと同じ結果になる。
  const incomeTaxBasic = incomeTaxBasicDeduction(totalIncome);
  const incomeTaxableRaw = totalIncome - socialInsuranceDeduction - spouseDeductionIncomeTax - dependentsDeductionIncomeTax - incomeTaxBasic;
  const incomeTaxable = Math.floor(Math.max(0, incomeTaxableRaw) / 1000) * 1000;
  // 判定に使う額が0円未満(所得税がかからない人)なら、特例控除の割合は90%=所得税率0%扱い(米子市等の計算資料)。
  const rate = incomeTaxableRaw < 0 ? 0 : marginalIncomeTaxRate(incomeTaxable);

  const rawLimit = (residentIncomeLevy * 0.20) / (0.90 - rate * 1.021) + 2000;
  // 住民税の所得割がかからなければ控除の上限もない(式の+2,000円だけが残らないようにする)。
  const limit = residentIncomeLevy > 0 ? Math.max(0, Math.floor(rawLimit / 1000) * 1000) : 0;

  return {
    salaryIncome, sideProfit, blueDeduction, sideTaxableIncome, totalIncome,
    residentIncomeLevy, incomeTaxable, rate, limit,
    needsFinalReturn: sideTaxableIncome > 200000,
    blueAbsorbed: (input.sideType === 'blue10' || input.sideType === 'blue65') && sideProfit <= blueDeduction && sideProfit > 0,
    outOfScope: totalIncome > 24000000,
    noLevy: residentIncomeLevy <= 0,
  };
}

const inputSalary = document.getElementById('input-salary');
const selectSpouse = document.getElementById('select-spouse');
const inputDependents = document.getElementById('input-dependents');
const inputSideIncome = document.getElementById('input-side-income');
const inputSideExpense = document.getElementById('input-side-expense');
const selectSideType = document.getElementById('select-side-type');
const resultCard = document.getElementById('result-card');
const resultAmount = document.getElementById('result-amount');
const resultNote = document.getElementById('result-note');
const resultSub = document.getElementById('result-sub');
const resultAdvice = document.getElementById('result-advice');
const resultClampNotice = document.getElementById('result-clamp-notice');
const affCard = document.getElementById('aff-card');
const rakutenCard = document.getElementById('rakuten-card');
const affSub = document.getElementById('aff-sub');
const resultMeaning = document.getElementById('result-meaning');
const resultJump = document.getElementById('result-jump');
const followCta = document.getElementById('follow-cta');
const otherAspLinks = document.querySelector('.other-asp-links');
const shareRow = document.getElementById('share-row');
const btnCopyLink = document.getElementById('btn-copy-link');
const btnShareX = document.getElementById('btn-share-x');
const citationNote = document.getElementById('citation-note');
const btnCopyCitation = document.getElementById('btn-copy-citation');
const productCategoryField = document.getElementById('product-category-field');
const selectProductCategory = document.getElementById('select-product-category');
let lastLimit = 0;

// 給与・副業収入は現実的な上限(1億円)でクランプする。無クランプだと桁違いの入力で
// 「¥38,588,128,387,000」のような非現実的な結果がそのまま通常表示され、ツールの信頼性を損なう(2026-09-12修正)。
const MAX_INCOME_INPUT = 100000000;

// 桁区切りカンマ表示(2026-09-12追加、No.21)に対応するため、Number変換前にカンマを除去する。
function parseMoneyInput(el) {
  return Number(String(el.value).replace(/,/g, '')) || 0;
}

function rawInputOverMax() {
  return [inputSalary, inputSideIncome, inputSideExpense].some((el) => parseMoneyInput(el) > MAX_INCOME_INPUT);
}

function readInput() {
  return {
    salary: Math.min(MAX_INCOME_INPUT, Math.max(0, parseMoneyInput(inputSalary))),
    hasSpouse: selectSpouse.value === '1',
    dependents: Math.round(Math.min(10, Math.max(0, Number(inputDependents.value) || 0))),
    sideIncome: Math.min(MAX_INCOME_INPUT, Math.max(0, parseMoneyInput(inputSideIncome))),
    sideExpense: Math.min(MAX_INCOME_INPUT, Math.max(0, parseMoneyInput(inputSideExpense))),
    sideType: selectSideType.value,
  };
}

// 金額入力欄への桁区切りカンマ自動整形(2026-09-12追加、No.21)。type="text"化した
// 3フィールド(給与収入・副業収入・副業経費)共通。カーソル位置は末尾固定の簡易実装とする
// (短い数値フィールドのため、途中編集時の使用感より表示の分かりやすさを優先)。
function formatMoneyInput(el) {
  const digits = el.value.replace(/[^0-9]/g, '');
  el.value = digits ? Number(digits).toLocaleString('ja-JP') : '';
}
[inputSalary, inputSideIncome, inputSideExpense].forEach((el) => {
  formatMoneyInput(el);
  el.addEventListener('input', () => formatMoneyInput(el));
});

// 結果金額の短いカウントアップ演出(2026-09-12追加、No.22)。prefers-reduced-motionでは
// 演出をスキップして直接表示する。誠実さ方針との整合のため200〜300ms・イージングのみに
// 限定し、派手な演出(色変化・音等)は加えない。
function animateResultAmount(from, to) {
  if (
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    document.hidden
  ) {
    // バックグラウンドタブではrequestAnimationFrameが停止し表示が更新されないままになるため、
    // reduced-motion時と同様にアニメーションをスキップして直接確定値を表示する(2026-09-12、
    // 実機検証で発見)。
    resultAmount.textContent = to.toLocaleString('ja-JP');
    return;
  }
  const duration = 260;
  const start = performance.now();
  // rAFがタブの可視状態変化等で停止しても最終値は必ず反映されるよう、setTimeoutで保険をかける
  // (タブが非表示になった場合はここで確定値に揃う)。
  const fallback = setTimeout(() => { resultAmount.textContent = to.toLocaleString('ja-JP'); }, duration + 100);
  function step(now) {
    const progress = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(from + (to - from) * eased);
    resultAmount.textContent = current.toLocaleString('ja-JP');
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      clearTimeout(fallback);
    }
  }
  requestAnimationFrame(step);
}

const incomeBarSalary = document.getElementById('income-bar-salary');
const incomeBarSide = document.getElementById('income-bar-side');
// 給与所得/副業所得の内訳比率バー(2026-09-12追加、No.19)。実測値の比率をそのまま
// 表示するのみで、新しい主張・誇張した視覚化は行わない。
function updateIncomeBar(r) {
  if (!incomeBarSalary || !incomeBarSide || r.totalIncome <= 0) return;
  const salaryPct = Math.round((r.salaryIncome / r.totalIncome) * 1000) / 10;
  incomeBarSalary.style.width = salaryPct + '%';
  incomeBarSide.style.width = (100 - salaryPct) + '%';
}

// 早見表(年収×家族構成)で入力値に最も近い行・該当する家族構成の列をハイライト
// (2026-09-12追加、No.20)。`.rate-table-matrix td.highlighted`は既存の強調パターンを流用。
function highlightRateTableRow(salary, hasSpouse, dependents) {
  const table = document.querySelector('.rate-table-matrix');
  if (!table) return;
  table.querySelectorAll('td.highlighted').forEach((td) => td.classList.remove('highlighted'));
  const rows = Array.from(table.querySelectorAll('tr')).slice(1);
  if (!rows.length || salary <= 0) return;
  let closestRow = null;
  let closestDiff = Infinity;
  rows.forEach((row) => {
    const match = row.cells[0].textContent.match(/(\d+)万円/);
    if (!match) return;
    const rowIncome = Number(match[1]) * 10000;
    const diff = Math.abs(rowIncome - salary);
    if (diff < closestDiff) { closestDiff = diff; closestRow = row; }
  });
  if (!closestRow) return;
  const colIndex = !hasSpouse ? 1 : (dependents > 0 ? 3 : 2);
  const cell = closestRow.cells[colIndex];
  if (cell) cell.classList.add('highlighted');
}

// No.54(2026-09-06): 数値計算とテキスト更新だけを担う部分を独立させ、
// 初回計算後の「入力するたびに自動再計算」でも使い回せるようにする。
// このページは返礼品の価格帯検索(showFurusatoProducts)自体が上限額に依存するため、
// 他ページと異なり再計算のたびに再取得する(scheduleLiveRecalcの300msデバウンスで
// キー入力ごとの連打は防いでいる)。
function computeAndRender() {
  const input = readInput();
  const r = calcResult(input);

  // 給与が空欄のまま計算すると上限0円と読めてしまうので、金額は「--」のままにする(2026-10-30)。
  if (String(inputSalary.value).trim() === '') resultAmount.textContent = '--';
  else animateResultAmount(lastLimit, r.limit);
  resultNote.textContent = `給与所得¥${Math.round(r.salaryIncome).toLocaleString('ja-JP')} + 副業所得¥${Math.round(r.sideTaxableIncome).toLocaleString('ja-JP')}(${SIDE_TYPE_LABEL[input.sideType]}) = 総所得金額¥${Math.round(r.totalIncome).toLocaleString('ja-JP')}`;
  resultSub.textContent = `住民税額の基準になる所得割額(概算):¥${Math.round(r.residentIncomeLevy).toLocaleString('ja-JP')} / 適用された所得税率:${Math.round(r.rate * 100)}%`;
  updateIncomeBar(r);
  highlightRateTableRow(input.salary, input.hasSpouse, input.dependents);

  let notices = [];
  if (r.needsFinalReturn) {
    notices.push('副業所得が年20万円を超えているため、原則として確定申告が必要になり、ワンストップ特例制度は利用できません。');
  }
  if (!r.needsFinalReturn && r.sideTaxableIncome > 0) {
    notices.push('副業所得が20万円以下でも、住民税の申告をするとワンストップ特例は対象外になります。ふるさと納税の全額と副業の所得を入れて、確定申告をしてください。');
  }
  if (r.blueAbsorbed) {
    notices.push('副業の利益が青色申告特別控除額の範囲内に収まっているため、総所得金額への算入額は0円です(上限額は給与のみの場合とほぼ変わりません)。');
  }
  if (String(inputSalary.value).trim() === '') {
    notices.push('給与収入(額面)を入力すると計算できます。');
  } else if (r.noLevy) {
    notices.push('住民税の所得割がかからない所得のため、寄附しても税金の控除はほとんど受けられません(寄附額のほぼ全額が自己負担になります)。');
  }
  if (rawInputOverMax()) {
    notices.push('給与収入・副業の金額は1億円までとして計算しています。');
  }
  if (r.outOfScope) {
    notices.push('総所得金額が2,400万円を超えており、この計算機が想定する範囲外です。基礎控除の逓減など考慮していない要素があるため、表示額の精度はさらに低くなります。');
  }
  if (notices.length) {
    resultClampNotice.textContent = `※ ${notices.join(' ')}`;
    resultClampNotice.classList.add('show');
  } else {
    resultClampNotice.classList.remove('show');
  }

  resultAdvice.textContent = 'この金額は概算の目安です(社会保険料控除は給与収入の15%で計算し、住民税の調整控除は含めていません)。実際の上限は変わることがあるため、寄附するときはこの額より少なめにし、前年の住民税課税決定通知書の「所得割額」で確認してください(税務上の最終判断は税理士・税務署にご確認ください)。' + (r.limit > 0 ? '目安がついたら、下から返礼品を探せます。' : '');

  lastLimit = r.limit;
  updateShareUrl(input);

  productCategoryField.style.display = '';
  const category = selectProductCategory.value;
  showAffLink(category);
  // 上限額が0円(控除がほぼ受けられない)のときは、返礼品を探すPRカードも出さない
  affCard.classList.toggle('show', r.limit > 0);
  rakutenCard.classList.toggle('show', r.limit > 0);
  resultMeaning.hidden = r.limit <= 0;
  const procedure = r.needsFinalReturn || r.sideTaxableIncome > 0 ? '確定申告' : '確定申告(または条件を満たす場合はワンストップ特例)';
  resultMeaning.textContent = `この金額までの寄附なら、同じ年の寄附の合計について${procedure}の手続きをした場合、自己負担は2,000円で収まる目安です(概算。他の控除や入力内容により変わります)。`;
  resultJump.hidden = r.limit <= 0;
  affSub.textContent = `楽天ふるさと納税の検索結果が新しいタブで開きます(全価格帯の表示)。寄附額の合計が上限額の目安(¥${Math.round(r.limit).toLocaleString('ja-JP')})より少なめになるように選んでください。`;
  if (r.limit > 0) showFurusatoProducts(category, r.limit);
  else hideFurusatoProducts();
}

// 共有URLから開いたときの自動計算は計算ボタンのクリックとして数えない(calc_clickの水増し防止)。
let calcFromQuery = false;
function calc() {
  // 計算実行率を見るためのGA4イベント(2026-08-31追加)。ローカル環境ではga.jsがgtagを定義しないため存在チェック必須。
  if (!calcFromQuery && typeof gtag === 'function') {
    gtag('event', 'calc_click', { page_path: location.pathname });
  }
  computeAndRender();
  resultCard.classList.add('show');
  // 結果表示のフェードイン(2026-09-12追加、No.18)。display切替の直後だとブラウザが
  // トランジションを認識しないため、2回のrequestAnimationFrameで初期状態の描画を待ってから
  // revealedクラスを付与する。再計算(scheduleLiveRecalc等)はcalc()を経由しないため、
  // 初回表示時のみフェードインし、以降の更新では再アニメーションしない。
  requestAnimationFrame(() => requestAnimationFrame(() => resultCard.classList.add('revealed')));
  // バックグラウンドタブではrequestAnimationFrameが停止しrevealedが付かず結果が見えないままに
  // なりうるため、setTimeoutで保険をかける(2026-09-12、実機検証で発見)。
  setTimeout(() => resultCard.classList.add('revealed'), 400);
  followCta.classList.add('show');
  if (otherAspLinks) otherAspLinks.classList.add('show');
  shareRow.classList.add('show');
  if (citationNote) citationNote.classList.add('show');
  resultCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.getElementById('btn-calc').addEventListener('click', calc);

// 結果直下の「返礼品を探す」: ハッシュ遷移だとGA4の履歴変更検知でPVが水増しされうるため、スクロールとフォーカス移動をJSで行う(hrefはJSなし用のフォールバック)。
resultJump.addEventListener('click', (e) => {
  e.preventDefault();
  affCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  affCard.setAttribute('tabindex', '-1');
  affCard.focus({ preventScroll: true });
});

// スキップリンクもハッシュ遷移させない(GA4の履歴変更でPVが水増しされるため、result-jumpと同じ扱い)
document.querySelector('.skip-link').addEventListener('click', (e) => {
  e.preventDefault();
  const main = document.getElementById('main-content');
  main.scrollIntoView({ block: 'start' });
  main.focus({ preventScroll: true });
});

selectProductCategory.addEventListener('change', () => {
  const category = selectProductCategory.value;
  showAffLink(category);
  if (lastLimit > 0) showFurusatoProducts(category, lastLimit);
  else hideFurusatoProducts();
});

// No.54(2026-09-06): 初回計算より後は、他の入力を変えるたびに再度ボタンを押さなくても
// 結果が自動更新されるようにする。自動スクロールは初回計算の副作用のみに留める。
let liveRecalcTimer = null;
function scheduleLiveRecalc() {
  if (!resultCard.classList.contains('show')) return;
  clearTimeout(liveRecalcTimer);
  liveRecalcTimer = setTimeout(computeAndRender, 300);
}
function liveRecalcNow() {
  if (!resultCard.classList.contains('show')) return;
  computeAndRender();
}
selectSpouse.addEventListener('change', liveRecalcNow);
selectSideType.addEventListener('change', liveRecalcNow);
[inputSalary, inputDependents, inputSideIncome, inputSideExpense].forEach((el) => el.addEventListener('input', scheduleLiveRecalc));

function paramsFromState(input) {
  const params = new URLSearchParams();
  params.set('salary', input.salary);
  params.set('spouse', selectSpouse.value);
  params.set('dependents', input.dependents);
  params.set('sideincome', input.sideIncome);
  params.set('sideexpense', input.sideExpense);
  params.set('sidetype', input.sideType);
  return params;
}

function updateShareUrl(input) {
  const params = paramsFromState(input);
  (window.replaceUrlQuietly || history.replaceState.bind(history))(null, '', `${location.pathname}?${params.toString()}`);
}

// 共有・保存経路の流入計測用(2026-09-02追加)。ブラウザのアドレスバー(history.replaceState)には
// 反映せず、コピー・X投稿の宛先URLにだけutmパラメータを付与する。
function shareUrl(medium) {
  const params = paramsFromState(readInput());
  params.set('utm_source', 'share');
  params.set('utm_medium', medium);
  params.set('utm_campaign', 'result_share');
  return `${location.origin}${location.pathname}?${params.toString()}`;
}

function shareText(limit) {
  return `ふるさと納税の控除上限額(副業ありパターン)を計算しました。\n上限目安:¥${limit.toLocaleString('ja-JP')}\n`;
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

btnCopyLink.addEventListener('click', async () => {
  const original = btnCopyLink.dataset.label || (btnCopyLink.dataset.label = btnCopyLink.textContent); // 2秒以内の2回目でも元の文字に戻す
  const showCopied = () => {
    btnCopyLink.textContent = 'コピーしました ✓';
    btnCopyLink.classList.add('copied');
    clearTimeout(btnCopyLink.resetTimer); btnCopyLink.resetTimer = setTimeout(() => { btnCopyLink.textContent = original; btnCopyLink.classList.remove('copied'); }, 2000);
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
btnShareX.addEventListener('click', () => {
  const text = shareText(lastLimit);
  const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl('x'))}&hashtags=${encodeURIComponent('AI副業そろばん')}`;
  window.open(intentUrl, '_blank', 'noopener');
});

// サイテーション施策(2026-09-10追加): 記事・SNSでこの計算結果を紹介する人が、出典を
// 正確にコピペできるようにする。URLは常に正規URL(furusato-nozei/トップ)を指す
// — シェアURLのようなutm/状態パラメータは、第三者記事に貼られる文言としては不要なため含めない。
function citationText() {
  return `ふるさと納税の控除上限額(副業ありパターン)は「AI副業そろばん」の控除上限額シミュレーターで試算:https://uuhai0625.github.io/side-hustle-calculators/furusato-nozei/`;
}
// 埋め込みウィジェットのコードコピー(2026-09-10追加)。
const btnCopyEmbed = document.getElementById('btn-copy-embed');
const embedCodeField = document.getElementById('embed-code');
if (btnCopyEmbed && embedCodeField) {
  btnCopyEmbed.addEventListener('click', async () => {
    const original = btnCopyEmbed.dataset.label || (btnCopyEmbed.dataset.label = btnCopyEmbed.textContent); // 2秒以内の2回目でも元の文字に戻す
    const showCopied = () => {
      btnCopyEmbed.textContent = 'コピーしました ✓';
      btnCopyEmbed.classList.add('copied');
      clearTimeout(btnCopyEmbed.resetTimer); btnCopyEmbed.resetTimer = setTimeout(() => { btnCopyEmbed.textContent = original; btnCopyEmbed.classList.remove('copied'); }, 2000);
    };
    const text = embedCodeField.value;
    try {
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('clipboard-timeout')), 1500));
      await Promise.race([navigator.clipboard.writeText(text), timeout]);
      showCopied();
      if (typeof gtag === 'function') gtag('event', 'embed_code_copy', { page_path: location.pathname });
    } catch (e) {
      if (legacyCopyFallback(text)) {
        showCopied();
        if (typeof gtag === 'function') gtag('event', 'embed_code_copy', { page_path: location.pathname });
      }
    }
  });
}

if (btnCopyCitation) {
  btnCopyCitation.addEventListener('click', async () => {
    const original = btnCopyCitation.dataset.label || (btnCopyCitation.dataset.label = btnCopyCitation.textContent); // 2秒以内の2回目でも元の文字に戻す
    const showCopied = () => {
      btnCopyCitation.textContent = 'コピーしました ✓';
      btnCopyCitation.classList.add('copied');
      clearTimeout(btnCopyCitation.resetTimer); btnCopyCitation.resetTimer = setTimeout(() => { btnCopyCitation.textContent = original; btnCopyCitation.classList.remove('copied'); }, 2000);
    };
    const text = citationText();
    try {
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('clipboard-timeout')), 1500));
      await Promise.race([navigator.clipboard.writeText(text), timeout]);
      showCopied();
      if (typeof gtag === 'function') gtag('event', 'citation_copy', { page_path: location.pathname });
    } catch (e) {
      if (legacyCopyFallback(text)) {
        showCopied();
        if (typeof gtag === 'function') gtag('event', 'citation_copy', { page_path: location.pathname });
      }
    }
  });
}

// 結果を画像カードとして保存(2026-09-01追加)。X/Instagram等での画像投稿に使ってもらう想定。
function drawResultImage(limit) {
  const W = 900, H = 500;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a0d0c';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#35f2b0';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, W - 12, H - 12);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb454';
  ctx.font = '700 26px "Zen Kaku Gothic New", "Noto Sans JP", sans-serif';
  ctx.fillText('AI副業そろばん', W / 2, 74);

  ctx.fillStyle = '#e8ece9';
  ctx.font = '400 24px "Noto Sans JP", sans-serif';
  ctx.fillText('ふるさと納税 控除上限額の目安(概算)', W / 2, 150);

  ctx.fillStyle = '#35f2b0';
  ctx.font = '700 88px "JetBrains Mono", monospace';
  ctx.fillText('¥' + limit.toLocaleString('ja-JP'), W / 2, 280);

  ctx.fillStyle = '#8a938e';
  ctx.font = '400 18px "Noto Sans JP", sans-serif';
  ctx.fillText('副業のふるさと納税 控除上限額シミュレーター', W / 2, 400);
  ctx.fillText('uuhai0625.github.io/side-hustle-calculators/furusato-nozei/', W / 2, 428);

  return canvas;
}

const btnSaveImage = document.getElementById('btn-save-image');
btnSaveImage.addEventListener('click', async () => {
  if (!lastLimit) return;
  try { await document.fonts.ready; } catch (e) { /* フォント読み込み待機に失敗してもデフォルトフォントで描画を続行 */ }
  const canvas = drawResultImage(lastLimit);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `furusato-nozei-${lastLimit}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    // No.47(2026-09-06): コピー完了表示と同じパターンで、画像保存にも完了フィードバックを統一。
    const savedLabel = btnSaveImage.textContent;
    btnSaveImage.textContent = '保存しました ✓';
    btnSaveImage.classList.add('copied');
    setTimeout(() => { btnSaveImage.textContent = savedLabel; btnSaveImage.classList.remove('copied'); }, 2000);
  }, 'image/png');
});

// 10〜12月の駆け込み需要期(12月31日が寄附期限)のみ季節性リマインドを表示。
function initSeasonalReminder() {
  const banner = document.getElementById('seasonal-reminder');
  if (!banner) return;
  const month = new Date().getMonth() + 1;
  if (month >= 10 && month <= 12) banner.classList.add('show');
}
initSeasonalReminder();

function initFromQuery() {
  const params = new URLSearchParams(location.search);
  // シェア経由の流入を明示イベントで記録(2026-09-02追加、denki-daiと同じ理由)。
  const utmSource = params.get('utm_source');
  if (utmSource && typeof gtag === 'function') {
    gtag('event', 'share_visit', {
      utm_source: utmSource,
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
      page_path: location.pathname,
    });
  }
  const salary = params.get('salary');
  if (!salary) return;
  inputSalary.value = salary;
  formatMoneyInput(inputSalary);
  const spouse = params.get('spouse');
  if (spouse === '0' || spouse === '1') selectSpouse.value = spouse;
  const dependents = params.get('dependents');
  if (dependents) inputDependents.value = dependents;
  const sideIncome = params.get('sideincome');
  if (sideIncome) { inputSideIncome.value = sideIncome; formatMoneyInput(inputSideIncome); }
  const sideExpense = params.get('sideexpense');
  if (sideExpense) { inputSideExpense.value = sideExpense; formatMoneyInput(inputSideExpense); }
  const sideType = params.get('sidetype');
  if (sideType && Object.prototype.hasOwnProperty.call(SIDE_TYPE_LABEL, sideType)) selectSideType.value = sideType;
  calcFromQuery = true;
  try {
    calc();
  } finally {
    calcFromQuery = false;
  }
}

initFromQuery();
// 計算後の表示はJSのshowクラスに任せる(qshowが残ると、JSが隠したPRカード等も見え続ける)
document.documentElement.classList.remove('qshow');
