import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CLEAN_CSV = path.join(ROOT, 'data', 'cleaned', 'superstore_sales_cleaned.csv');
const OUT_DIR = path.join(ROOT, 'outputs');
const CHART_DIR = path.join(OUT_DIR, 'charts');

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = []; field = '';
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

function readCSVObjects(filePath) {
  const rows = parseCSV(fs.readFileSync(filePath, 'utf8'));
  const headers = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
}

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  PASS: ${msg}`);
  } else {
    failed++;
    console.error(`  FAIL: ${msg}`);
  }
}

function near(a, b, tol = 0.05) {
  return Math.abs(a - b) <= tol;
}

console.log('=== FUTURE_DS_01 Automated Verification Suite ===\n');

const summary = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'summary_metrics.json'), 'utf8'));
const audit = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'cleaning_audit_log.json'), 'utf8'));
const cleanRows = readCSVObjects(CLEAN_CSV);

// 1. Row-count reconciliation
console.log('[1] Row Accounting & Cleaning Audit');
assert(audit.rawRows === audit.cleanedRows + audit.droppedRows.length, `raw (${audit.rawRows}) = cleaned (${audit.cleanedRows}) + dropped (${audit.droppedRows.length})`);
assert(cleanRows.length === audit.cleanedRows, `Cleaned CSV row count (${cleanRows.length}) matches audit log (${audit.cleanedRows})`);
assert(audit.exactDuplicatesDropped === 1, `Exact duplicate dropped count = 1 (Row 3407)`);

// 2. Data quality invariants on cleaned CSV
console.log('\n[2] Cleaned Dataset Quality Invariants');
let nulls = 0, badDates = 0, badShip = 0, badZip = 0, nbspCount = 0, ctrlCount = 0, badNum = 0;
const seenKeys = new Set();
let dupes = 0;
let totalSales = 0, totalProfit = 0, totalQty = 0;

for (const r of cleanRows) {
  for (const [k, v] of Object.entries(r)) {
    if (v === '' || v === null || v === undefined || v === 'NaN') nulls++;
    if (v.includes('\u00a0')) nbspCount++;
    if (/[\u0080-\u009F\uFFFD]/.test(v)) ctrlCount++;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r['Order Date']) || !/^\d{4}-\d{2}-\d{2}$/.test(r['Ship Date'])) badDates++;
  if (Number(r['Ship Days']) < 0) badShip++;
  if (!/^\d{5}$/.test(r['Postal Code'])) badZip++;
  const s = Number(r['Sales']), q = Number(r['Quantity']), d = Number(r['Discount']), p = Number(r['Profit']);
  if (![s, q, d, p].every(Number.isFinite) || s <= 0 || q <= 0 || d < 0 || d >= 1) badNum++;
  totalSales += s; totalProfit += p; totalQty += q;
  const key = [
    r['Order ID'], r['Order Date'], r['Ship Date'], r['Ship Mode'], r['Customer ID'],
    r['City'], r['State'], r['Postal Code'], r['Region'], r['Product ID'], r['Product Name'],
    s.toFixed(4), String(q), d.toFixed(4), p.toFixed(4),
  ].join('||');
  if (seenKeys.has(key)) dupes++;
  else seenKeys.add(key);
}

assert(nulls === 0, `Zero blank/null/NaN values (${nulls})`);
assert(nbspCount === 0, `Zero non-breaking spaces U+00A0 (${nbspCount})`);
assert(ctrlCount === 0, `Zero C1 control / replacement chars (${ctrlCount})`);
assert(badDates === 0, `All Order/Ship Dates valid ISO YYYY-MM-DD (${badDates} bad)`);
assert(badShip === 0, `All Ship Days >= 0 (${badShip} negative)`);
assert(badZip === 0, `All Postal Codes are 5-digit strings (${badZip} invalid)`);
assert(badNum === 0, `All numeric bounds valid (Sales>0, Qty>0, 0<=Disc<1) (${badNum} bad)`);
assert(dupes === 0, `Zero exact duplicate business records remain (${dupes})`);

// 3. Cross-table financial reconciliation
console.log('\n[3] Cross-Table Financial Reconciliation');
const sumCol = (file, col) => readCSVObjects(path.join(OUT_DIR, file)).reduce((s, r) => s + Number(r[col]), 0);

const kpiSales = summary.kpis.totalSales;
const kpiProfit = summary.kpis.totalProfit;
assert(near(totalSales, kpiSales, 0.05), `Cleaned CSV Sales ($${totalSales.toFixed(2)}) == KPI ($${kpiSales.toFixed(2)})`);
assert(near(totalProfit, kpiProfit, 0.05), `Cleaned CSV Profit ($${totalProfit.toFixed(2)}) == KPI ($${kpiProfit.toFixed(2)})`);
assert(totalQty === summary.kpis.totalUnits, `Cleaned CSV Units (${totalQty}) == KPI (${summary.kpis.totalUnits})`);

for (const [file, sCol, pCol] of [
  ['yearly_performance.csv', 'sales', 'profit'],
  ['revenue_by_month.csv', 'sales', 'profit'],
  ['quarterly_yoy_seasonality.csv', 'sales', 'profit'],
  ['performance_by_category.csv', 'Sales', 'Profit'],
  ['performance_by_subcategory.csv', 'Sales', 'Profit'],
  ['performance_by_region.csv', 'Sales', 'Profit'],
  ['performance_by_state.csv', 'Sales', 'Profit'],
  ['region_category_matrix.csv', 'Sales', 'Profit'],
  ['performance_by_segment.csv', 'Sales', 'Profit'],
  ['performance_by_ship_mode.csv', 'Sales', 'Profit'],
  ['discount_impact_analysis.csv', 'Sales', 'Profit'],
  ['discount_by_category.csv', 'Sales', 'Profit'],
  ['customer_rfm_segments.csv', 'Sales', 'Profit'],
]) {
  const rs = sumCol(file, sCol);
  const rp = sumCol(file, pCol);
  assert(near(rs, kpiSales, 0.25) && near(rp, kpiProfit, 0.25), `${file} reconciles (Sales=$${rs.toFixed(2)}, Profit=$${rp.toFixed(2)})`);
}

// 4. SVG chart integrity checks
console.log('\n[4] SVG Chart Integrity');
const expectedCharts = [
  '01_monthly_revenue_profit_trend.svg',
  '02_category_subcategory_performance.svg',
  '03_regional_performance.svg',
  '04_discount_profit_cliff.svg',
  '05_top_products_revenue_vs_profit.svg',
  '06_quarterly_yoy_seasonality.svg',
  '07_segment_shipmode_matrix.svg',
];
for (const name of expectedCharts) {
  const fp = path.join(CHART_DIR, name);
  const exists = fs.existsSync(fp);
  const content = exists ? fs.readFileSync(fp, 'utf8') : '';
  const valid = exists && content.startsWith('<svg') && content.trim().endsWith('</svg>') && content.length > 1500 && !content.includes('NaN') && !content.includes('undefined');
  assert(valid, `${name} (${content.length} bytes, valid SVG, no NaN/undefined)`);
}

// 5. Interactive Dashboard Integrity & Reconciliation
console.log('\n[5] Interactive Dashboard Integrity & Bundle Reconciliation');
for (const rel of ['index.html', 'assets/dashboard.css', 'assets/dashboard.js', 'data/dashboard_data.js']) {
  const fp = path.join(ROOT, rel);
  assert(fs.existsSync(fp) && fs.statSync(fp).size > 500, `${rel} exists (${fs.existsSync(fp) ? fs.statSync(fp).size : 0} bytes)`);
}
const bundleCode = fs.readFileSync(path.join(ROOT, 'data', 'dashboard_data.js'), 'utf8');
const match = bundleCode.match(/window\.SUPERSTORE_DATA\s*=\s*(\{[\s\S]*\});/);
const bundle = match ? JSON.parse(match[1]) : null;
assert(Boolean(bundle) && Array.isArray(bundle.rows), `data/dashboard_data.js parses cleanly`);
if (bundle) {
  assert(bundle.rows.length === audit.cleanedRows, `Dashboard row count (${bundle.rows.length}) == cleaned (${audit.cleanedRows})`);
  const dSales = bundle.rows.reduce((s, r) => s + r[10], 0);
  const dProfit = bundle.rows.reduce((s, r) => s + r[11], 0);
  const dQty = bundle.rows.reduce((s, r) => s + r[12], 0);
  const dOrders = new Set(bundle.rows.map((r) => r[1])).size;
  assert(near(dSales, kpiSales, 0.5) && near(dProfit, kpiProfit, 0.5), `Dashboard bundle totals reconcile (Sales=$${dSales.toFixed(2)}, Profit=$${dProfit.toFixed(2)})`);
  assert(dQty === summary.kpis.totalUnits && dOrders === summary.kpis.totalOrders, `Dashboard bundle units (${dQty}) & orders (${dOrders}) match KPIs`);
}

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
process.exit(failed === 0 ? 0 : 1);
