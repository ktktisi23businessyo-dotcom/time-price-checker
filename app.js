/**
 * 時間の値段チェッカー - app.js
 * 固定費を登録・管理し、時間単位のコストを可視化する（保存はlocalStorage）
 */

// ============================================
// 定数
// ============================================
const STORAGE_KEY = 'fixed_costs_v1';

// ============================================
// DOM要素の参照
// ============================================
const elements = {
  // フォーム関連
  form: document.getElementById('cost-form'),
  categorySelect: document.getElementById('category'),
  itemNameInput: document.getElementById('item-name'),
  itemNameHint: document.getElementById('item-name-hint'), // ← index.htmlで追加
  periodSelect: document.getElementById('period'),         // ← index.htmlで追加
  amountInput: document.getElementById('amount'),
  memoInput: document.getElementById('memo'),
  submitBtn: document.getElementById('submit-btn'),
  cancelBtn: document.getElementById('cancel-btn'),

  // メッセージ関連
  errorMessage: document.getElementById('error-message'),
  emptyMessage: document.getElementById('empty-message'),

  // コスト表示関連
  monthlyTotal: document.getElementById('monthly-total'),
  dailyCost: document.getElementById('daily-cost'),
  hourlyCost: document.getElementById('hourly-cost'),
  minuteCost: document.getElementById('minute-cost'),
  basisDetail: document.getElementById('basis-detail'),

  // テーブル関連
  costList: document.getElementById('cost-list'),
};

// ============================================
// アプリケーション状態
// ============================================
let costs = [];       // 固定費データの配列
let editingId = null; // 編集中のデータID（nullなら新規追加モード）

// ============================================
// ローカルストレージ操作
// ============================================

/**
 * 旧データ含め、1件のデータを正規化（壊れないための補正）
 * 旧形式：{ id, category, name, amount, memo, createdAt } のみ（periodなし）
 * 新形式：{ ..., period, monthlyAmount } を保持
 */
function normalizeItem(item) {
  const normalized = { ...item };

  // periodが無い古いデータは月額扱いにする
  if (!normalized.period) normalized.period = 'monthly';

  // amountを数値に寄せる
  const amountNum = Number(normalized.amount);
  normalized.amount = Number.isFinite(amountNum) ? Math.floor(amountNum) : 0;

  // monthlyAmountが無ければ生成（計算は月額換算だけに寄せる）
  if (normalized.monthlyAmount == null) {
    normalized.monthlyAmount =
      normalized.period === 'yearly'
        ? Math.round(normalized.amount / 12)
        : Math.round(normalized.amount);
  } else {
    const m = Number(normalized.monthlyAmount);
    normalized.monthlyAmount = Number.isFinite(m) ? Math.floor(m) : 0;
  }

  // name/memoの型を寄せる
  normalized.name = (normalized.name ?? '').toString();
  normalized.memo = (normalized.memo ?? '').toString();

  // categoryも文字列化
  normalized.category = (normalized.category ?? '').toString();

  // idが無い場合（基本ないが保険）付与
  if (!normalized.id) normalized.id = generateId();

  return normalized;
}

/**
 * localStorageから固定費データを読み込む
 * @returns {Array}
 */
function loadCosts() {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    const arr = data ? JSON.parse(data) : [];
    if (!Array.isArray(arr)) return [];

    // 旧形式を補正
    const normalized = arr.map(normalizeItem);

    // 補正後を保存しておく（次回以降安定）
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));

    return normalized;
  } catch (error) {
    console.error('データの読み込みに失敗しました:', error);
    return [];
  }
}

/**
 * localStorageに固定費データを保存する
 */
function saveCosts(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('データの保存に失敗しました:', error);
    showError('データの保存に失敗しました。');
  }
}

// ============================================
// ユーティリティ
// ============================================

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
}

function formatCurrency(amount) {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? n : 0;
  return `¥${safe.toLocaleString()}`;
}

function showError(message) {
  elements.errorMessage.textContent = message;
  elements.errorMessage.style.display = 'block';

  setTimeout(() => {
    hideError();
  }, 5000);
}

function hideError() {
  elements.errorMessage.textContent = '';
  elements.errorMessage.style.display = 'none';
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * カテゴリに応じて項目名のヒント表示を更新
 */
function updateItemNameHint() {
  const category = elements.categorySelect.value;
  if (!elements.itemNameHint) return; // index.html未反映でも落ちない

  if (category === 'その他') {
    elements.itemNameHint.textContent = '（必須）';
  } else {
    elements.itemNameHint.textContent = '（任意）';
  }
}

// ============================================
// バリデーション
// ============================================

/**
 * フォーム入力値のバリデーション
 * @returns {Object} {isValid, error, amount, period, monthlyAmount, name}
 */
function validateInput(category, name, period, amountStr) {
  // カテゴリ必須
  if (!category) {
    return { isValid: false, error: 'カテゴリを選択してください。' };
  }

  const trimmedName = (name ?? '').trim();

  // 「その他」の場合のみ項目名必須
  if (category === 'その他' && !trimmedName) {
    return { isValid: false, error: '「その他」を選んだ場合は項目名を入力してください。' };
  }

  // periodチェック（monthly/yearly）
  if (period !== 'monthly' && period !== 'yearly') {
    return { isValid: false, error: '支払い周期を選択してください。' };
  }

  // 金額チェック（0以上→要件上OKだが、実務的には0は意味ないので >0 推奨）
  const raw = Number(amountStr);
  if (!Number.isFinite(raw)) {
    return { isValid: false, error: '金額は数値で入力してください。' };
  }
  if (raw < 0) {
    return { isValid: false, error: '金額は0以上で入力してください。' };
  }

  const amount = Math.floor(raw);

  // 月額換算（ここでルール固定）
  const monthlyAmount =
    period === 'yearly'
      ? Math.round(amount / 12)
      : Math.round(amount);

  return {
    isValid: true,
    error: null,
    category,
    name: trimmedName,
    period,
    amount,
    monthlyAmount,
  };
}

// ============================================
// コスト計算
// ============================================

function calculateTimeCosts(monthlyTotal) {
  const daily = Math.round(monthlyTotal / 30);
  const hourly = Math.round(daily / 24);
  const minute = Math.round(hourly / 60);
  return { daily, hourly, minute };
}

function generateBasisText(monthlyTotal, timeCosts) {
  if (monthlyTotal === 0) {
    return '固定費が登録されると、ここに計算根拠が表示されます。';
  }

  return `月額合計 ${formatCurrency(monthlyTotal)} ÷ 30日 = ${formatCurrency(timeCosts.daily)}/日 → ` +
         `${formatCurrency(timeCosts.daily)} ÷ 24時間 = ${formatCurrency(timeCosts.hourly)}/時間 → ` +
         `${formatCurrency(timeCosts.hourly)} ÷ 60分 = ${formatCurrency(timeCosts.minute)}/分`;
}

// ============================================
// CRUD
// ============================================

function addCost(category, name, period, amount, monthlyAmount, memo) {
  const newCost = {
    id: generateId(),
    category,
    name: (name ?? '').trim(),        // その他以外は空でもOK
    period,                            // monthly / yearly
    amount,                            // 入力された金額（年額なら年額）
    monthlyAmount,                     // 月額換算（計算はこれを使う）
    memo: (memo ?? '').trim(),
    createdAt: new Date().toISOString(),
  };

  costs.push(newCost);
  saveCosts(costs);
}

function updateCost(id, category, name, period, amount, monthlyAmount, memo) {
  const index = costs.findIndex(cost => cost.id === id);
  if (index === -1) return;

  costs[index] = {
    ...costs[index],
    category,
    name: (name ?? '').trim(),
    period,
    amount,
    monthlyAmount,
    memo: (memo ?? '').trim(),
  };

  saveCosts(costs);
}

function deleteCost(id) {
  costs = costs.filter(cost => cost.id !== id);
  saveCosts(costs);
}

// ============================================
// UI描画
// ============================================

function renderSummary() {
  // 月額換算で合計を出す（重要）
  const monthlyTotal = costs.reduce((sum, cost) => {
    const m = Number(cost.monthlyAmount);
    return sum + (Number.isFinite(m) ? m : 0);
  }, 0);

  const timeCosts = calculateTimeCosts(monthlyTotal);

  elements.monthlyTotal.textContent = formatCurrency(monthlyTotal);
  elements.dailyCost.textContent = formatCurrency(timeCosts.daily);
  elements.hourlyCost.textContent = formatCurrency(timeCosts.hourly);
  elements.minuteCost.textContent = formatCurrency(timeCosts.minute);
  elements.basisDetail.textContent = generateBasisText(monthlyTotal, timeCosts);
}

function renderTable() {
  elements.costList.innerHTML = '';

  if (costs.length === 0) {
    elements.emptyMessage.style.display = 'block';
    return;
  }
  elements.emptyMessage.style.display = 'none';

  costs.forEach(cost => {
    const tr = document.createElement('tr');
    tr.dataset.id = cost.id;

    // 表示名：nameが空なら「-」
    const displayName = (cost.name && cost.name.trim()) ? cost.name.trim() : '-';

    // 「月額換算」を表示（年額でもブレない）
    const monthly = Number(cost.monthlyAmount);
    const monthlySafe = Number.isFinite(monthly) ? monthly : 0;

    tr.innerHTML = `
      <td>${escapeHtml(cost.category)}</td>
      <td>${escapeHtml(displayName)}</td>
      <td class="amount-cell">${formatCurrency(monthlySafe)}</td>
      <td>${escapeHtml(cost.memo) || '-'}</td>
      <td class="action-cell">
        <button type="button" class="btn btn-edit" data-id="${cost.id}">編集</button>
        <button type="button" class="btn btn-delete" data-id="${cost.id}">削除</button>
      </td>
    `;

    elements.costList.appendChild(tr);
  });
}

function render() {
  renderSummary();
  renderTable();
}

// ============================================
// フォーム操作
// ============================================

function resetForm() {
  elements.form.reset();
  editingId = null;

  // submit/cancel
  elements.submitBtn.textContent = '追加';
  elements.cancelBtn.style.display = 'none';

  hideError();
  updateItemNameHint();
}

function startEdit(id) {
  const cost = costs.find(c => c.id === id);
  if (!cost) return;

  elements.categorySelect.value = cost.category;
  elements.itemNameInput.value = cost.name;

  // period/amountは「入力された金額」を復元（年額なら年額を入れる）
  if (elements.periodSelect) {
    elements.periodSelect.value = cost.period || 'monthly';
  }
  elements.amountInput.value = cost.amount;

  elements.memoInput.value = cost.memo;

  editingId = id;
  elements.submitBtn.textContent = '更新';
  elements.cancelBtn.style.display = 'inline-block';

  updateItemNameHint();

  elements.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============================================
// イベント
// ============================================

function handleSubmit(e) {
  e.preventDefault();
  hideError();

  const category = elements.categorySelect.value;
  const name = elements.itemNameInput.value;
  const period = elements.periodSelect ? elements.periodSelect.value : 'monthly';
  const amountStr = elements.amountInput.value;
  const memo = elements.memoInput.value;

  const v = validateInput(category, name, period, amountStr);
  if (!v.isValid) {
    showError(v.error);
    return;
  }

  if (editingId) {
    updateCost(editingId, v.category, v.name, v.period, v.amount, v.monthlyAmount, memo);
  } else {
    addCost(v.category, v.name, v.period, v.amount, v.monthlyAmount, memo);
  }

  resetForm();
  render();
}

function handleCancel() {
  resetForm();
}

function handleTableClick(e) {
  const target = e.target;

  if (target.classList.contains('btn-edit')) {
    startEdit(target.dataset.id);
    return;
  }

  if (target.classList.contains('btn-delete')) {
    const id = target.dataset.id;
    if (confirm('この固定費を削除しますか？')) {
      deleteCost(id);

      if (editingId === id) {
        resetForm();
      }

      render();
    }
  }
}

// ============================================
// 初期化
// ============================================

function init() {
  costs = loadCosts();

  elements.form.addEventListener('submit', handleSubmit);
  elements.cancelBtn.addEventListener('click', handleCancel);
  elements.costList.addEventListener('click', handleTableClick);

  // カテゴリ変更で「任意/必須」表示を切り替える
  elements.categorySelect.addEventListener('change', updateItemNameHint);

  updateItemNameHint();
  render();
}

document.addEventListener('DOMContentLoaded', init);
