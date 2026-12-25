import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const RAW_CSV = path.join(ROOT, 'Sample - Superstore.csv');
const CLEAN_DIR = path.join(ROOT, 'data', 'cleaned');
const CLEAN_CSV = path.join(CLEAN_DIR, 'superstore_sales_cleaned.csv');
const OUT_DIR = path.join(ROOT, 'outputs');
const CHART_DIR = path.join(OUT_DIR, 'charts');

// ---------------------------------------------------------------------------
// CSV Parsing & Writing Helpers (RFC 4180 compliant)
// ---------------------------------------------------------------------------

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

function csvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeCSV(filePath, headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => csvCell(r[h])).join(','));
  }
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
}

// ---------------------------------------------------------------------------
// Formatting & Math Helpers
// ---------------------------------------------------------------------------

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round4 = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const fmtMoney = (n, decimals = 0) => {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};
const fmtShortMoney = (n) => {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
};
const fmtPct = (n, decimals = 1) => `${n.toFixed(decimals)}%`;
const fmtSignedPct = (n, decimals = 1) => `${n >= 0 ? '+' : ''}${n.toFixed(decimals)}%`;
const xmlEsc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function truncate(s, maxLen) {
  return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '…' : s;
}

// ---------------------------------------------------------------------------
// Text, Date & Numeric Normalization
// ---------------------------------------------------------------------------

function decodeRawFile(filePath) {
  const buf = fs.readFileSync(filePath);
  // Sample - Superstore.csv uses Windows-1252 / Latin-1 single-byte encoding.
  // Decode via latin1 first to preserve exact byte values 0x00-0xFF reliably
  // across ICU builds, then map Windows-1252 C1 punctuation explicitly.
  return buf.toString('latin1');
}

function normalizeText(raw, counters) {
  let s = raw;
  if (s.includes('\u00a0')) {
    counters.nbspChars += (s.match(/\u00a0/g) || []).length;
    s = s.replace(/\u00a0/g, ' ');
  }
  const cp1252Map = {
    '\u0091': "'",
    '\u0092': "'",
    '\u0093': '"',
    '\u0094': '"',
    '\u0096': '-',
    '\u0097': '-',
    '\u0085': '...',
  };
  s = s.replace(/[\u0085\u0091-\u0094\u0096\u0097]/g, (m) => {
    counters.cp1252ControlChars++;
    return cp1252Map[m];
  });
  const collapsed = s.replace(/\s+/g, ' ').trim();
  if (collapsed !== raw && !s.includes('\u00a0') && collapsed !== s) {
    counters.whitespaceCollapsed++;
  }
  if (collapsed !== raw) {
    counters.textFieldsNormalized++;
  }
  return collapsed;
}

function parseUSDateToISO(raw) {
  const s = raw.trim();
  // Accept M/D/YYYY or MM/DD/YYYY
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const year = Number(m[3]);
    const month = Number(m[1]);
    const day = Number(m[2]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return dt.toISOString().slice(0, 10);
    }
    return null;
  }
  // Accept ISO YYYY-MM-DD
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return dt.toISOString().slice(0, 10);
    }
  }
  return null;
}

function daysBetween(isoStart, isoEnd) {
  const a = Date.parse(`${isoStart}T00:00:00Z`);
  const b = Date.parse(`${isoEnd}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function getDiscountBand(d) {
  if (d === 0) return '0% (Full Price)';
  if (d <= 0.1) return '1–10%';
  if (d <= 0.2) return '11–20%';
  if (d <= 0.35) return '21–35%';
  if (d <= 0.5) return '36–50%';
  return '51–80%';
}

function getDiscountTier(d) {
  const pct = Math.round(d * 100);
  if (pct === 0) return '0%';
  if (pct === 10) return '10%';
  if (pct === 15) return '15%';
  if (pct === 20) return '20%';
  if (pct === 30 || pct === 32) return '30–32%';
  if (pct === 40 || pct === 45) return '40–45%';
  if (pct === 50) return '50%';
  if (pct === 60) return '60%';
  if (pct === 70) return '70%';
  return '80%';
}

const DISCOUNT_TIER_ORDER = ['0%', '10%', '15%', '20%', '30–32%', '40–45%', '50%', '60%', '70%', '80%'];

// ---------------------------------------------------------------------------
// Stage 1: Load & Clean Data
// ---------------------------------------------------------------------------

function cleanDataset() {
  const rawText = decodeRawFile(RAW_CSV);
  const parsed = parseCSV(rawText);
  const headers = parsed[0].map((h) => h.trim());
  const rawRows = parsed.slice(1);

  const counters = {
    rawRows: rawRows.length,
    wrongColumnCountDropped: 0,
    invalidDateDropped: 0,
    shipBeforeOrderDropped: 0,
    invalidNumericDropped: 0,
    exactDuplicatesDropped: 0,
    splitOrderProductLinesRetained: 0,
    nbspChars: 0,
    cp1252ControlChars: 0,
    whitespaceCollapsed: 0,
    textFieldsNormalized: 0,
    productNameRowsCleaned: 0,
    postalCodesZeroPadded: 0,
    datesConvertedToISO: 0,
    cleanedRows: 0,
    rawTotalSales: 0,
    rawTotalProfit: 0,
    rawTotalQty: 0,
  };

  const droppedRows = [];
  const seenExactKeys = new Map();
  const seenOrderProduct = new Map();
  const splitOrderProductPairs = [];
  const cleaned = [];

  for (let i = 0; i < rawRows.length; i++) {
    const arr = rawRows[i];
    if (arr.length !== headers.length) {
      counters.wrongColumnCountDropped++;
      droppedRows.push({
        rawRowIndex: i + 2,
        rowId: arr[0] ?? '',
        orderId: arr[1] ?? '',
        productId: arr[13] ?? '',
        reason: `Expected ${headers.length} columns, found ${arr.length}`,
      });
      continue;
    }

    const obj = {};
    for (let c = 0; c < headers.length; c++) obj[headers[c]] = arr[c];

    // Track raw financial totals before deduplication
    const rawSalesVal = Number(obj['Sales']);
    const rawProfitVal = Number(obj['Profit']);
    const rawQtyVal = Number(obj['Quantity']);
    if (Number.isFinite(rawSalesVal)) counters.rawTotalSales += rawSalesVal;
    if (Number.isFinite(rawProfitVal)) counters.rawTotalProfit += rawProfitVal;
    if (Number.isFinite(rawQtyVal)) counters.rawTotalQty += rawQtyVal;

    // 1. Clean text fields (Windows-1252 smart punctuation, NBSP, extra spaces)
    const origProductName = obj['Product Name'];
    for (const h of headers) {
      obj[h] = normalizeText(obj[h], counters);
    }
    if (obj['Product Name'] !== origProductName) {
      counters.productNameRowsCleaned++;
    }

    // 2. Pad 4-digit Northeast US Postal Codes with leading zero
    if (/^\d{1,4}$/.test(obj['Postal Code'])) {
      obj['Postal Code'] = obj['Postal Code'].padStart(5, '0');
      counters.postalCodesZeroPadded++;
    }

    // 3. Parse and standardize dates to ISO YYYY-MM-DD
    const origOrderDate = obj['Order Date'];
    const origShipDate = obj['Ship Date'];
    const orderISO = parseUSDateToISO(origOrderDate);
    const shipISO = parseUSDateToISO(origShipDate);
    if (!orderISO || !shipISO) {
      counters.invalidDateDropped++;
      droppedRows.push({
        rawRowIndex: i + 2,
        rowId: obj['Row ID'],
        orderId: obj['Order ID'],
        productId: obj['Product ID'],
        reason: `Invalid date (Order="${origOrderDate}", Ship="${origShipDate}")`,
      });
      continue;
    }
    if (orderISO !== origOrderDate) counters.datesConvertedToISO++;
    if (shipISO !== origShipDate) counters.datesConvertedToISO++;
    const shipDays = daysBetween(orderISO, shipISO);
    if (shipDays < 0) {
      counters.shipBeforeOrderDropped++;
      droppedRows.push({
        rawRowIndex: i + 2,
        rowId: obj['Row ID'],
        orderId: obj['Order ID'],
        productId: obj['Product ID'],
        reason: `Ship Date (${shipISO}) precedes Order Date (${orderISO})`,
      });
      continue;
    }

    // 4. Validate numeric columns
    const sales = Number(obj['Sales']);
    const quantity = Number(obj['Quantity']);
    const discount = Number(obj['Discount']);
    const profit = Number(obj['Profit']);
    if (
      ![sales, quantity, discount, profit].every(Number.isFinite) ||
      sales <= 0 ||
      quantity <= 0 ||
      !Number.isInteger(quantity) ||
      discount < 0 ||
      discount >= 1
    ) {
      counters.invalidNumericDropped++;
      droppedRows.push({
        rawRowIndex: i + 2,
        rowId: obj['Row ID'],
        orderId: obj['Order ID'],
        productId: obj['Product ID'],
        reason: `Invalid numeric (Sales=${obj['Sales']}, Qty=${obj['Quantity']}, Disc=${obj['Discount']}, Profit=${obj['Profit']})`,
      });
      continue;
    }

    // 5. Deduplicate exact duplicate business records (ignoring Row ID)
    const exactKey = [
      obj['Order ID'], orderISO, shipISO, obj['Ship Mode'],
      obj['Customer ID'], obj['Customer Name'], obj['Segment'],
      obj['Country'], obj['City'], obj['State'], obj['Postal Code'], obj['Region'],
      obj['Product ID'], obj['Category'], obj['Sub-Category'], obj['Product Name'],
      sales.toFixed(4), String(quantity), discount.toFixed(4), profit.toFixed(4),
    ].join('||');

    if (seenExactKeys.has(exactKey)) {
      counters.exactDuplicatesDropped++;
      droppedRows.push({
        rawRowIndex: i + 2,
        rowId: obj['Row ID'],
        orderId: obj['Order ID'],
        productId: obj['Product ID'],
        reason: `Exact duplicate of Row ID ${seenExactKeys.get(exactKey)} (Sales=${sales.toFixed(2)}, Qty=${quantity}, Discount=${discount}, Profit=${profit.toFixed(2)})`,
      });
      continue;
    }
    seenExactKeys.set(exactKey, obj['Row ID']);

    // Flag (do NOT drop) distinct split-quantity order lines sharing Order ID + Product ID
    const opKey = `${obj['Order ID']}||${obj['Product ID']}`;
    if (seenOrderProduct.has(opKey)) {
      counters.splitOrderProductLinesRetained++;
      splitOrderProductPairs.push({
        originalRowId: seenOrderProduct.get(opKey),
        retainedRowId: obj['Row ID'],
        orderId: obj['Order ID'],
        productId: obj['Product ID'],
        sales: round2(sales),
        quantity,
      });
    } else {
      seenOrderProduct.set(opKey, obj['Row ID']);
    }

    // 6. Feature engineering
    const year = Number(orderISO.slice(0, 4));
    const month = Number(orderISO.slice(5, 7));
    const quarter = Math.ceil(month / 3);
    const yearMonth = orderISO.slice(0, 7);
    const preDiscountSales = sales / (1 - discount);
    const discountAmount = preDiscountSales - sales;
    const unitPrice = preDiscountSales / quantity;
    const profitMarginPct = (profit / sales) * 100;

    cleaned.push({
      'Row ID': Number(obj['Row ID']),
      'Order ID': obj['Order ID'],
      'Order Date': orderISO,
      'Ship Date': shipISO,
      'Ship Mode': obj['Ship Mode'],
      'Customer ID': obj['Customer ID'],
      'Customer Name': obj['Customer Name'],
      'Segment': obj['Segment'],
      'Country': obj['Country'],
      'City': obj['City'],
      'State': obj['State'],
      'Postal Code': obj['Postal Code'],
      'Region': obj['Region'],
      'Product ID': obj['Product ID'],
      'Category': obj['Category'],
      'Sub-Category': obj['Sub-Category'],
      'Product Name': obj['Product Name'],
      'Sales': round4(sales),
      'Quantity': quantity,
      'Discount': round4(discount),
      'Profit': round4(profit),
      'Order Year': year,
      'Order Quarter': `Q${quarter}`,
      'Order Month': month,
      'Year-Month': yearMonth,
      'Ship Days': shipDays,
      'Unit Price': round4(unitPrice),
      'Pre-Discount Sales': round4(preDiscountSales),
      'Discount Amount': round4(discountAmount),
      'Profit Margin %': round2(profitMarginPct),
      'Discount Band': getDiscountBand(discount),
      'Is Profitable': profit > 0 ? 'Yes' : profit < 0 ? 'No' : 'Breakeven',
    });
  }

  counters.cleanedRows = cleaned.length;
  counters.rawTotalSales = round2(counters.rawTotalSales);
  counters.rawTotalProfit = round2(counters.rawTotalProfit);

  // Master-data audit: detect Product IDs mapped to multiple Product Names
  const pidMap = new Map();
  const pnameMap = new Map();
  for (const r of cleaned) {
    if (!pidMap.has(r['Product ID'])) pidMap.set(r['Product ID'], new Map());
    const nm = pidMap.get(r['Product ID']);
    nm.set(r['Product Name'], (nm.get(r['Product Name']) || 0) + 1);

    if (!pnameMap.has(r['Product Name'])) pnameMap.set(r['Product Name'], new Set());
    pnameMap.get(r['Product Name']).add(r['Product ID']);
  }

  const productIdCollisions = [];
  for (const [pid, nameCounts] of [...pidMap.entries()].sort()) {
    if (nameCounts.size > 1) {
      const names = [...nameCounts.entries()].map(([name, count]) => `${name} (${count} rows)`);
      productIdCollisions.push({
        'Product ID': pid,
        'Distinct Names': nameCounts.size,
        'Mapped Product Names': names.join(' | '),
      });
    }
  }
  const productNamesWithMultipleIds = [...pnameMap.entries()].filter(([, s]) => s.size > 1).length;

  return {
    cleaned,
    counters,
    droppedRows,
    splitOrderProductPairs,
    productIdCollisions,
    productNamesWithMultipleIds,
  };
}

// ---------------------------------------------------------------------------
// Stage 2: Generic Aggregation Helper
// ---------------------------------------------------------------------------

function aggregateBy(rows, keyFn, extraInit = () => ({})) {
  const map = new Map();
  for (const r of rows) {
    const key = keyFn(r);
    if (!map.has(key)) {
      map.set(key, {
        key,
        sales: 0,
        profit: 0,
        qty: 0,
        preDiscountSales: 0,
        discountAmount: 0,
        discountSum: 0,
        shipDaysSum: 0,
        lineItems: 0,
        lossLines: 0,
        orders: new Set(),
        customers: new Set(),
        ...extraInit(r),
      });
    }
    const g = map.get(key);
    g.sales += r['Sales'];
    g.profit += r['Profit'];
    g.qty += r['Quantity'];
    g.preDiscountSales += r['Pre-Discount Sales'];
    g.discountAmount += r['Discount Amount'];
    g.discountSum += r['Discount'];
    g.shipDaysSum += r['Ship Days'];
    g.lineItems += 1;
    if (r['Profit'] < 0) g.lossLines += 1;
    g.orders.add(r['Order ID']);
    g.customers.add(r['Customer ID']);
  }

  return [...map.values()].map((g) => ({
    ...g,
    orderCount: g.orders.size,
    customerCount: g.customers.size,
    marginPct: g.sales > 0 ? (g.profit / g.sales) * 100 : 0,
    avgDiscountPct: g.lineItems > 0 ? (g.discountSum / g.lineItems) * 100 : 0,
    weightedDiscountPct: g.preDiscountSales > 0 ? (g.discountAmount / g.preDiscountSales) * 100 : 0,
    avgOrderValue: g.orders.size > 0 ? g.sales / g.orders.size : 0,
    avgShipDays: g.lineItems > 0 ? g.shipDaysSum / g.lineItems : 0,
    lossRatePct: g.lineItems > 0 ? (g.lossLines / g.lineItems) * 100 : 0,
  }));
}

// ---------------------------------------------------------------------------
// Stage 3: Publication-Grade SVG Charts (zero dependencies)
// ---------------------------------------------------------------------------

const COLORS = {
  bg: '#FFFFFF',
  canvas: '#F8FAFC',
  border: '#E2E8F0',
  grid: '#E2E8F0',
  ink: '#0F172A',
  muted: '#475569',
  subtle: '#64748B',
  blue: '#2563EB',
  blueLight: '#93C5FD',
  teal: '#0D9488',
  tealLight: '#5EEAD4',
  slate: '#334155',
  amber: '#D97706',
  red: '#DC2626',
  redLight: '#FCA5A5',
  violet: '#7C3AED',
  emerald: '#059669',
};

const FONT = `system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;

function svgHeader(width, height, title, subtitle, sourceText) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${xmlEsc(title)}">`,
    `<style>`,
    `  text { font-family: ${FONT}; }`,
    `  .title { font-size: 18px; font-weight: 700; fill: ${COLORS.ink}; }`,
    `  .subtitle { font-size: 12.5px; font-weight: 400; fill: ${COLORS.subtle}; }`,
    `  .axis-label { font-size: 11px; fill: ${COLORS.muted}; }`,
    `  .tick { font-size: 10.5px; fill: ${COLORS.subtle}; }`,
    `  .value-label { font-size: 10.5px; font-weight: 600; fill: ${COLORS.ink}; }`,
    `  .panel-title { font-size: 12.5px; font-weight: 700; fill: ${COLORS.slate}; }`,
    `  .legend { font-size: 11px; fill: ${COLORS.muted}; }`,
    `  .footer { font-size: 10px; fill: #94A3B8; }`,
    `</style>`,
    `<rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="${COLORS.bg}" stroke="${COLORS.border}" stroke-width="1"/>`,
    `<rect x="0" y="0" width="${width}" height="4" rx="2" fill="${COLORS.blue}"/>`,
    `<text x="28" y="34" class="title">${xmlEsc(title)}</text>`,
    `<text x="28" y="54" class="subtitle">${xmlEsc(subtitle)}</text>`,
    `<line x1="28" y1="68" x2="${width - 28}" y2="68" stroke="${COLORS.border}" stroke-width="1"/>`,
    `<text x="28" y="${height - 14}" class="footer">${xmlEsc(sourceText)}</text>`,
  ];
}

function niceMax(val) {
  if (val <= 0) return 10;
  const exp = Math.floor(Math.log10(val));
  const f = val / 10 ** exp;
  let nf = 10;
  if (f <= 1.2) nf = 1.2;
  else if (f <= 1.5) nf = 1.5;
  else if (f <= 2) nf = 2;
  else if (f <= 2.5) nf = 2.5;
  else if (f <= 3) nf = 3;
  else if (f <= 4) nf = 4;
  else if (f <= 5) nf = 5;
  else if (f <= 6) nf = 6;
  else if (f <= 8) nf = 8;
  return nf * 10 ** exp;
}

const SOURCE_NOTE = 'Source: US Sample Superstore Dataset (Jan 2014 – Dec 2017, n = 9,993 cleaned order lines after removing 1 exact duplicate).';

// Chart 1: Monthly Revenue + 3-Month Moving Avg & Monthly Profit (2 panels)
function buildMonthlyTrendSVG(monthly) {
  const W = 1040, H = 560;
  let peakMonth = monthly[0];
  let worstP = monthly[0];
  let bestP = monthly[0];
  monthly.forEach((m) => {
    if (m.sales > peakMonth.sales) peakMonth = m;
    if (m.profit < worstP.profit) worstP = m;
    if (m.profit > bestP.profit) bestP = m;
  });
  const lossMonthCount = monthly.filter((m) => m.profit < 0).length;
  const parts = svgHeader(
    W,
    H,
    'Monthly Revenue & Profit Trend (2014–2017)',
    `Peak revenue hit ${fmtShortMoney(peakMonth.sales)} (${peakMonth.yearMonth}); ${lossMonthCount} of ${monthly.length} months posted net losses (low: ${fmtShortMoney(worstP.profit)} in ${worstP.yearMonth})`,
    SOURCE_NOTE
  );

  const ml = 72, mr = 32, pw = W - ml - mr;
  const n = monthly.length;
  const stepX = pw / n;
  const barW = stepX * 0.68;

  // Legend
  parts.push(`<rect x="${W - 355}" y="30" width="12" height="10" rx="2" fill="${COLORS.blue}" opacity="0.82"/>`);
  parts.push(`<text x="${W - 338}" y="39" class="legend">Monthly Sales</text>`);
  parts.push(`<line x1="${W - 248}" y1="35" x2="${W - 228}" y2="35" stroke="${COLORS.ink}" stroke-width="2.2"/>`);
  parts.push(`<text x="${W - 222}" y="39" class="legend">3-Mo Avg</text>`);
  parts.push(`<rect x="${W - 155}" y="30" width="10" height="10" rx="2" fill="${COLORS.teal}"/>`);
  parts.push(`<rect x="${W - 142}" y="30" width="10" height="10" rx="2" fill="${COLORS.red}"/>`);
  parts.push(`<text x="${W - 127}" y="39" class="legend">Profit / Loss</text>`);

  // Panel 1: Sales
  const p1Top = 98, p1H = 220, p1Bot = p1Top + p1H;
  const maxSales = niceMax(Math.max(...monthly.map((m) => m.sales)));
  parts.push(`<text x="${ml}" y="${p1Top - 10}" class="panel-title">Monthly Revenue ($)</text>`);
  for (let i = 0; i <= 4; i++) {
    const v = (maxSales / 4) * i;
    const y = p1Bot - (v / maxSales) * p1H;
    parts.push(`<line x1="${ml}" y1="${y.toFixed(1)}" x2="${W - mr}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-dasharray="${i === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${ml - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(v)}</text>`);
  }

  // Year dividers & backgrounds
  for (let yIdx = 0; yIdx < 4; yIdx++) {
    const xStart = ml + yIdx * 12 * stepX;
    if (yIdx % 2 === 1) {
      parts.push(`<rect x="${xStart.toFixed(1)}" y="${p1Top}" width="${(12 * stepX).toFixed(1)}" height="${p1H}" fill="#F1F5F9" opacity="0.55"/>`);
      parts.push(`<rect x="${xStart.toFixed(1)}" y="370" width="${(12 * stepX).toFixed(1)}" height="130" fill="#F1F5F9" opacity="0.55"/>`);
    }
    if (yIdx > 0) {
      parts.push(`<line x1="${xStart.toFixed(1)}" y1="${p1Top}" x2="${xStart.toFixed(1)}" y2="500" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="2,3"/>`);
    }
    parts.push(`<text x="${(xStart + 6 * stepX).toFixed(1)}" y="520" text-anchor="middle" class="axis-label" font-weight="700">${2014 + yIdx}</text>`);
  }

  // Sales bars + peak annotation
  monthly.forEach((m, i) => {
    const x = ml + i * stepX + (stepX - barW) / 2;
    const h = (m.sales / maxSales) * p1H;
    const y = p1Bot - h;
    const isPeak = m.yearMonth === peakMonth.yearMonth;
    parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${isPeak ? COLORS.amber : COLORS.blue}" opacity="${isPeak ? '0.95' : '0.78'}"/>`);
  });

  // 3-month moving average line
  const maPts = monthly.map((m, i) => {
    const cx = ml + i * stepX + stepX / 2;
    const cy = p1Bot - (m.salesMA3 / maxSales) * p1H;
    return `${cx.toFixed(1)},${cy.toFixed(1)}`;
  });
  parts.push(`<polyline fill="none" stroke="${COLORS.ink}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${maPts.join(' ')}"/>`);

  // Peak callout
  const pkIdx = monthly.indexOf(peakMonth);
  const pkX = ml + pkIdx * stepX + stepX / 2;
  const pkY = p1Bot - (peakMonth.sales / maxSales) * p1H;
  parts.push(`<text x="${(pkX - 6).toFixed(1)}" y="${(pkY - 7).toFixed(1)}" text-anchor="end" class="value-label" fill="${COLORS.amber}">Peak: ${peakMonth.yearMonth} (${fmtShortMoney(peakMonth.sales)})</text>`);

  // Panel 2: Profit
  const p2Top = 370, p2H = 130, p2Bot = p2Top + p2H;
  const minP = Math.min(...monthly.map((m) => m.profit), 0);
  const maxP = Math.max(...monthly.map((m) => m.profit), 0);
  const pRangeMax = niceMax(Math.max(maxP, Math.abs(minP)));
  const pMinVal = -niceMax(Math.abs(minP));
  const pSpan = pRangeMax - pMinVal;
  const zeroY = p2Top + (pRangeMax / pSpan) * p2H;

  parts.push(`<text x="${ml}" y="${p2Top - 10}" class="panel-title">Monthly Profit / Loss ($)</text>`);
  const ticks = [pRangeMax, pRangeMax / 2, 0, pMinVal];
  for (const tv of ticks) {
    const y = p2Top + ((pRangeMax - tv) / pSpan) * p2H;
    parts.push(`<line x1="${ml}" y1="${y.toFixed(1)}" x2="${W - mr}" y2="${y.toFixed(1)}" stroke="${tv === 0 ? COLORS.slate : COLORS.grid}" stroke-width="${tv === 0 ? 1.1 : 1}" stroke-dasharray="${tv === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${ml - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(tv)}</text>`);
  }

  monthly.forEach((m, i) => {
    const x = ml + i * stepX + (stepX - barW) / 2;
    const yVal = p2Top + ((pRangeMax - m.profit) / pSpan) * p2H;
    const yTop = Math.min(yVal, zeroY);
    const h = Math.max(Math.abs(zeroY - yVal), 1);
    parts.push(`<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${m.profit >= 0 ? COLORS.teal : COLORS.red}" opacity="0.88"/>`);
  });

  // Worst month callout
  const wIdx = monthly.indexOf(worstP);
  const wX = ml + wIdx * stepX + stepX / 2;
  const wY = p2Top + ((pRangeMax - worstP.profit) / pSpan) * p2H;
  parts.push(`<text x="${Math.min(wX + 10, W - 180).toFixed(1)}" y="${(wY + 11).toFixed(1)}" class="value-label" fill="${COLORS.red}">Low: ${worstP.yearMonth} (${fmtShortMoney(worstP.profit)})</text>`);

  const bIdx = monthly.indexOf(bestP);
  const bX = ml + bIdx * stepX + stepX / 2;
  const bY = p2Top + ((pRangeMax - bestP.profit) / pSpan) * p2H;
  parts.push(`<text x="${(bX - 6).toFixed(1)}" y="${(bY - 5).toFixed(1)}" text-anchor="end" class="value-label" fill="${COLORS.teal}">High: ${bestP.yearMonth} (${fmtShortMoney(bestP.profit)})</text>`);

  // Subtle month labels for Jan/Apr/Jul/Oct? Keep super clean with Q markers
  monthly.forEach((m, i) => {
    const mo = Number(m.yearMonth.slice(5, 7));
    if (mo === 1 || mo === 7) {
      const cx = ml + i * stepX + stepX / 2;
      parts.push(`<text x="${cx.toFixed(1)}" y="${p1Bot + 14}" text-anchor="middle" class="tick">${mo === 1 ? 'Jan' : 'Jul'}</text>`);
    }
  });

  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 2: All 17 Sub-Categories — Revenue vs Profit & Margin
function buildSubCategorySVG(subCats) {
  const sorted = [...subCats].sort((a, b) => b.profit - a.profit);
  const totalProfit = sorted.reduce((s, x) => s + x.profit, 0);
  const top3Share = ((sorted[0].profit + sorted[1].profit + sorted[2].profit) / totalProfit) * 100;
  const losers = sorted.filter((x) => x.profit < 0).map((x) => x.key);
  const W = 1040, H = 620;
  const parts = svgHeader(
    W,
    H,
    'Sub-Category Profitability vs. Revenue (All 17 Sub-Categories)',
    `${sorted[0].key}, ${sorted[1].key}, and ${sorted[2].key} generate ${top3Share.toFixed(1)}% of total profit; ${losers.join(', ')} post net losses`,
    SOURCE_NOTE
  );

  const rowH = 26;
  const topY = 104;
  const labelW = 135;
  const revLeft = labelW + 18;
  const revW = 280;
  const profLeft = revLeft + revW + 95;
  const profW = 365;
  const maxSales = niceMax(Math.max(...sorted.map((s) => s.sales)));
  const minProf = Math.min(...sorted.map((s) => s.profit), 0);
  const maxProf = Math.max(...sorted.map((s) => s.profit), 0);
  const profMin = -25000;
  const profMax = 60000;
  const zeroX = profLeft + ((0 - profMin) / (profMax - profMin)) * profW;

  const catColor = {
    Technology: COLORS.blue,
    'Office Supplies': COLORS.teal,
    Furniture: COLORS.amber,
  };

  // Panel headers & legend
  parts.push(`<text x="${revLeft}" y="${topY - 12}" class="panel-title">Total Revenue ($)</text>`);
  parts.push(`<text x="${profLeft}" y="${topY - 12}" class="panel-title">Total Profit ($) &amp; Margin %</text>`);

  let lx = W - 360;
  for (const [cat, col] of Object.entries(catColor)) {
    parts.push(`<rect x="${lx}" y="30" width="11" height="10" rx="2" fill="${col}"/>`);
    parts.push(`<text x="${lx + 15}" y="39" class="legend">${cat}</text>`);
    lx += cat === 'Office Supplies' ? 120 : 95;
  }

  // Zero line for profit
  parts.push(`<line x1="${zeroX.toFixed(1)}" y1="${topY}" x2="${zeroX.toFixed(1)}" y2="${topY + sorted.length * rowH}" stroke="${COLORS.slate}" stroke-width="1.2"/>`);
  for (const gv of [-20000, 0, 20000, 40000, 60000]) {
    const gx = profLeft + ((gv - profMin) / (profMax - profMin)) * profW;
    if (gv !== 0) {
      parts.push(`<line x1="${gx.toFixed(1)}" y1="${topY}" x2="${gx.toFixed(1)}" y2="${topY + sorted.length * rowH}" stroke="${COLORS.grid}" stroke-dasharray="3,3"/>`);
    }
    parts.push(`<text x="${gx.toFixed(1)}" y="${topY + sorted.length * rowH + 16}" text-anchor="middle" class="tick">${fmtShortMoney(gv)}</text>`);
  }
  for (const sv of [0, 100000, 200000, 300000, Math.round(maxSales)]) {
    if (sv > maxSales) continue;
    const sx = revLeft + (sv / maxSales) * revW;
    parts.push(`<line x1="${sx.toFixed(1)}" y1="${topY}" x2="${sx.toFixed(1)}" y2="${topY + sorted.length * rowH}" stroke="${COLORS.grid}" stroke-dasharray="${sv === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${sx.toFixed(1)}" y="${topY + sorted.length * rowH + 16}" text-anchor="middle" class="tick">${fmtShortMoney(sv)}</text>`);
  }

  sorted.forEach((s, i) => {
    const ry = topY + i * rowH;
    const midY = ry + rowH / 2 + 4;
    if (i % 2 === 1) {
      parts.push(`<rect x="28" y="${ry}" width="${W - 56}" height="${rowH}" fill="#F8FAFC"/>`);
    }
    // Label
    parts.push(`<text x="${labelW + 8}" y="${midY}" text-anchor="end" class="axis-label" font-weight="${s.profit < 0 ? '700' : '500'}" fill="${s.profit < 0 ? COLORS.red : COLORS.ink}">${xmlEsc(s.key)}</text>`);

    // Revenue bar
    const rw = (s.sales / maxSales) * revW;
    parts.push(`<rect x="${revLeft}" y="${ry + 6}" width="${Math.max(rw, 1.5).toFixed(1)}" height="${rowH - 12}" rx="2.5" fill="${catColor[s.category]}" opacity="0.82"/>`);
    parts.push(`<text x="${(revLeft + rw + 6).toFixed(1)}" y="${midY}" class="tick" font-weight="600" fill="${COLORS.muted}">${fmtShortMoney(s.sales)}</text>`);

    // Profit bar
    const clampedP = Math.max(profMin, Math.min(profMax, s.profit));
    const px = profLeft + ((clampedP - profMin) / (profMax - profMin)) * profW;
    const bx = Math.min(zeroX, px);
    const bw = Math.max(Math.abs(px - zeroX), 2);
    const pCol = s.profit < 0 ? COLORS.red : s.marginPct >= 25 ? COLORS.emerald : COLORS.teal;
    parts.push(`<rect x="${bx.toFixed(1)}" y="${ry + 6}" width="${bw.toFixed(1)}" height="${rowH - 12}" rx="2.5" fill="${pCol}"/>`);

    const labelStr = `${fmtShortMoney(s.profit)}  (${fmtSignedPct(s.marginPct)})`;
    if (s.profit >= 0) {
      parts.push(`<text x="${(bx + bw + 6).toFixed(1)}" y="${midY}" class="tick" font-weight="600" fill="${COLORS.ink}">${labelStr}</text>`);
    } else {
      parts.push(`<text x="${(zeroX + 6).toFixed(1)}" y="${midY}" class="tick" font-weight="700" fill="${COLORS.red}">${labelStr}</text>`);
    }
  });

  // Note explaining min/max margin
  parts.push(`<text x="${W - 28}" y="${topY + sorted.length * rowH + 34}" text-anchor="end" class="tick" fill="${COLORS.subtle}">Note: Color in Profit panel = Green (≥25% margin), Teal (0–25%), Red (&lt;0% net loss)</text>`);
  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 3: Regional Performance + Category Mix
function buildRegionalSVG(regions, regCatMatrix) {
  const order = ['West', 'East', 'Central', 'South'];
  const sorted = order.map((name) => regions.find((r) => r.key === name));
  const west = sorted[0];
  const central = sorted[2];
  const worstCell = [...regCatMatrix].sort((a, b) => a.profit - b.profit)[0];
  const W = 1040, H = 455;
  const parts = svgHeader(
    W,
    H,
    'Regional Revenue, Profit & Category Mix (2014–2017)',
    `West leads in revenue (${fmtShortMoney(west.sales)}) and margin (${fmtPct(west.marginPct)}), while Central posts the lowest margin (${fmtPct(central.marginPct)})`,
    SOURCE_NOTE
  );

  // Left panel: grouped Sales & Profit bars
  const p1L = 72, p1Top = 108, p1W = 460, p1H = 260, p1Bot = p1Top + p1H;
  const maxS = niceMax(Math.max(...sorted.map((r) => r.sales)));
  parts.push(`<text x="${p1L}" y="${p1Top - 14}" class="panel-title">Revenue vs. Profit &amp; Margin %</text>`);
  for (let i = 0; i <= 4; i++) {
    const v = (maxS / 4) * i;
    const y = p1Bot - (v / maxS) * p1H;
    parts.push(`<line x1="${p1L}" y1="${y.toFixed(1)}" x2="${p1L + p1W}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-dasharray="${i === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${p1L - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(v)}</text>`);
  }

  const slotW = p1W / sorted.length;
  sorted.forEach((r, i) => {
    const cx = p1L + i * slotW + slotW / 2;
    const bw = 34;
    const sh = (r.sales / maxS) * p1H;
    const ph = (Math.max(r.profit, 0) / maxS) * p1H;
    parts.push(`<rect x="${(cx - bw - 3).toFixed(1)}" y="${(p1Bot - sh).toFixed(1)}" width="${bw}" height="${sh.toFixed(1)}" rx="3" fill="${COLORS.blue}"/>`);
    parts.push(`<text x="${(cx - bw / 2 - 3).toFixed(1)}" y="${(p1Bot - sh - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${COLORS.blue}">${fmtShortMoney(r.sales)}</text>`);

    parts.push(`<rect x="${(cx + 3).toFixed(1)}" y="${(p1Bot - ph).toFixed(1)}" width="${bw}" height="${ph.toFixed(1)}" rx="3" fill="${r.marginPct < 10 ? COLORS.amber : COLORS.teal}"/>`);
    parts.push(`<text x="${(cx + bw / 2 + 3).toFixed(1)}" y="${(p1Bot - ph - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${r.marginPct < 10 ? COLORS.amber : COLORS.teal}">${fmtShortMoney(r.profit)}</text>`);

    parts.push(`<text x="${cx.toFixed(1)}" y="${p1Bot + 18}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.ink}">${r.key}</text>`);
    parts.push(`<text x="${cx.toFixed(1)}" y="${p1Bot + 34}" text-anchor="middle" class="tick" font-weight="600" fill="${r.marginPct < 10 ? COLORS.amber : COLORS.emerald}">${fmtPct(r.marginPct)} margin</text>`);
  });

  // Left Legend
  parts.push(`<rect x="${p1L + 235}" y="${p1Top - 24}" width="10" height="10" rx="2" fill="${COLORS.blue}"/>`);
  parts.push(`<text x="${p1L + 250}" y="${p1Top - 15}" class="legend">Sales</text>`);
  parts.push(`<rect x="${p1L + 295}" y="${p1Top - 24}" width="10" height="10" rx="2" fill="${COLORS.teal}"/>`);
  parts.push(`<text x="${p1L + 310}" y="${p1Top - 15}" class="legend">Profit (≥10%)</text>`);
  parts.push(`<rect x="${p1L + 392}" y="${p1Top - 24}" width="10" height="10" rx="2" fill="${COLORS.amber}"/>`);
  parts.push(`<text x="${p1L + 407}" y="${p1Top - 15}" class="legend">&lt;10%</text>`);

  // Right panel: Regional x Category Profit Matrix (Heatmap Table!)
  const p2L = 595, p2Top = 108, p2W = 415;
  parts.push(`<text x="${p2L}" y="${p2Top - 14}" class="panel-title">Profit &amp; Margin Matrix (Region × Category)</text>`);
  const cats = ['Technology', 'Office Supplies', 'Furniture'];
  const colW = 110;
  const rowH = 54;
  const headX = p2L + 84;

  cats.forEach((cat, ci) => {
    parts.push(`<text x="${headX + ci * colW + colW / 2 - 2}" y="${p2Top + 18}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.slate}">${cat === 'Office Supplies' ? 'Office Supp.' : cat}</text>`);
  });

  order.forEach((reg, ri) => {
    const ry = p2Top + 28 + ri * rowH;
    parts.push(`<text x="${headX - 12}" y="${ry + rowH / 2 + 4}" text-anchor="end" class="axis-label" font-weight="700" fill="${COLORS.ink}">${reg}</text>`);
    cats.forEach((cat, ci) => {
      const cell = regCatMatrix.find((x) => x.region === reg && x.category === cat);
      const cx = headX + ci * colW;
      let fill = '#ECFDF5', stroke = '#A7F3D0', txt = COLORS.emerald;
      if (cell.marginPct < 0) { fill = '#FEF2F2'; stroke = '#FECACA'; txt = COLORS.red; }
      else if (cell.marginPct < 6) { fill = '#FFFBEB'; stroke = '#FDE68A'; txt = COLORS.amber; }
      else if (cell.marginPct < 14) { fill = '#F0FDFA'; stroke = '#99F6E4'; txt = COLORS.teal; }

      parts.push(`<rect x="${cx}" y="${ry + 3}" width="${colW - 6}" height="${rowH - 6}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`);
      parts.push(`<text x="${cx + (colW - 6) / 2}" y="${ry + 25}" text-anchor="middle" class="value-label" fill="${txt}">${fmtShortMoney(cell.profit)}</text>`);
      parts.push(`<text x="${cx + (colW - 6) / 2}" y="${ry + 40}" text-anchor="middle" class="tick" fill="${COLORS.muted}">${fmtPct(cell.marginPct)} · avg disc ${fmtPct(cell.avgDiscountPct)}</text>`);
    });
  });

  parts.push(`<text x="${p2L}" y="${p2Top + 28 + 4 * rowH + 22}" class="tick" fill="${COLORS.red}" font-weight="600">Only unprofitable cell: ${worstCell.region} ${worstCell.category} (${fmtShortMoney(worstCell.profit)} at ${fmtPct(worstCell.avgDiscountPct)} avg disc).</text>`);
  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 4: Discount Impact Profit Cliff
function buildDiscountCliffSVG(tiers) {
  const lossSum = tiers.filter((t) => !['0%', '10%', '15%', '20%'].includes(t.tier)).reduce((s, t) => s + t.profit, 0);
  const gainSum = tiers.filter((t) => ['0%', '10%', '15%', '20%'].includes(t.tier)).reduce((s, t) => s + t.profit, 0);
  const W = 1040, H = 450;
  const parts = svgHeader(
    W,
    H,
    'The Discount Profit Cliff: Profit Margin & Total Profit by Discount Tier',
    `Orders at 0–20% discount earn ${fmtShortMoney(gainSum)}, while >20% discounts lose ${fmtShortMoney(lossSum)} (erasing ${((Math.abs(lossSum) / gainSum) * 100).toFixed(1)}% of gains)`,
    SOURCE_NOTE
  );

  const ml = 76, mr = 34, top = 110, h = 250, bot = top + h, pw = W - ml - mr;
  const minM = -110, maxM = 40;
  const span = maxM - minM;
  const zeroY = top + (maxM / span) * h;

  // Shaded danger zone (>20%)
  const slotW = pw / tiers.length;
  const dangerX = ml + 4 * slotW;
  parts.push(`<rect x="${dangerX.toFixed(1)}" y="${top}" width="${(pw - 4 * slotW).toFixed(1)}" height="${h}" fill="#FEF2F2" opacity="0.72"/>`);
  parts.push(`<line x1="${dangerX.toFixed(1)}" y1="${top - 10}" x2="${dangerX.toFixed(1)}" y2="${bot}" stroke="${COLORS.red}" stroke-width="1.4" stroke-dasharray="5,4"/>`);
  parts.push(`<text x="${(dangerX + 8).toFixed(1)}" y="${top + 14}" class="tick" font-weight="700" fill="${COLORS.red}">MARGIN DESTRUCTION ZONE (&gt;20% Discount)</text>`);

  // Horizontal grid
  for (const tv of [40, 20, 0, -20, -40, -60, -80, -100]) {
    const y = top + ((maxM - tv) / span) * h;
    parts.push(`<line x1="${ml}" y1="${y.toFixed(1)}" x2="${W - mr}" y2="${y.toFixed(1)}" stroke="${tv === 0 ? COLORS.slate : COLORS.grid}" stroke-width="${tv === 0 ? 1.3 : 1}" stroke-dasharray="${tv === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${ml - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${tv}%</text>`);
  }

  // Bars
  const bw = Math.min(54, slotW * 0.62);
  tiers.forEach((t, i) => {
    const cx = ml + i * slotW + slotW / 2;
    const clamped = Math.max(minM, Math.min(maxM, t.marginPct));
    const yVal = top + ((maxM - clamped) / span) * h;
    const yTop = Math.min(zeroY, yVal);
    const bh = Math.max(Math.abs(zeroY - yVal), 2);
    const col = t.marginPct >= 20 ? COLORS.emerald : t.marginPct >= 0 ? COLORS.teal : t.marginPct >= -25 ? COLORS.amber : COLORS.red;

    parts.push(`<rect x="${(cx - bw / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${col}"/>`);

    // Margin label (place inside bar near bottom for deep negative bars so it doesn't collide with x-axis labels)
    const insideDeepNeg = clamped <= -30;
    const ly = t.marginPct >= 0 ? yTop - 6 : insideDeepNeg ? yTop + bh - 8 : yTop + bh + 13;
    const lFill = insideDeepNeg ? '#FFFFFF' : t.marginPct < 0 ? COLORS.red : COLORS.ink;
    parts.push(`<text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" class="value-label" fill="${lFill}">${fmtSignedPct(t.marginPct)}</text>`);

    // Tier label + total $ profit + line count below axis
    parts.push(`<text x="${cx.toFixed(1)}" y="${bot + 18}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.ink}">${t.tier}</text>`);
    parts.push(`<text x="${cx.toFixed(1)}" y="${bot + 33}" text-anchor="middle" class="tick" font-weight="600" fill="${t.profit < 0 ? COLORS.red : COLORS.teal}">${fmtShortMoney(t.profit)}</text>`);
    parts.push(`<text x="${cx.toFixed(1)}" y="${bot + 47}" text-anchor="middle" class="tick">n=${t.lineItems.toLocaleString()}</text>`);
  });

  parts.push(`<text x="${ml - 10}" y="${bot + 33}" text-anchor="end" class="tick" font-weight="600">Net Profit</text>`);
  parts.push(`<text x="${ml - 10}" y="${bot + 47}" text-anchor="end" class="tick">Orders</text>`);
  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 5: Top 10 Products by Revenue vs. Actual Profit
function buildTopProductsSVG(topProducts) {
  const top10 = topProducts.slice(0, 10);
  const lossInTop10 = top10.filter((p) => p.profit < 0).length;
  const W = 1040, H = 480;
  const parts = svgHeader(
    W,
    H,
    'Top 10 Products by Revenue vs. Actual Profit Contribution',
    `${lossInTop10} of the top 10 revenue products lose money; #1 ${truncate(top10[0].key, 42)} drives ${fmtShortMoney(top10[0].profit)} (${fmtPct(top10[0].marginPct)} margin)`,
    SOURCE_NOTE
  );

  const labelEnd = 365;
  const revL = labelEnd + 16, revW = 280;
  const profL = revL + revW + 86, profW = 250;
  const top = 108, rowH = 31;
  const maxS = niceMax(Math.max(...top10.map((p) => p.sales)));
  const minP = Math.min(...top10.map((p) => p.profit), -10000);
  const maxP = Math.max(...top10.map((p) => p.profit), 26000);
  const pMin = Math.min(-10000, Math.floor(minP / 5000) * 5000);
  const pMax = niceMax(maxP);
  const zeroX = profL + ((0 - pMin) / (pMax - pMin)) * profW;

  parts.push(`<text x="${revL}" y="${top - 12}" class="panel-title">Total Revenue ($)</text>`);
  parts.push(`<text x="${profL}" y="${top - 12}" class="panel-title">Total Profit ($)</text>`);
  parts.push(`<line x1="${zeroX.toFixed(1)}" y1="${top}" x2="${zeroX.toFixed(1)}" y2="${top + 10 * rowH}" stroke="${COLORS.slate}" stroke-width="1.2"/>`);

  top10.forEach((p, i) => {
    const ry = top + i * rowH;
    const midY = ry + rowH / 2 + 4;
    if (i % 2 === 1) parts.push(`<rect x="28" y="${ry}" width="${W - 56}" height="${rowH}" fill="#F8FAFC"/>`);
    const label = `${i + 1}. ${truncate(p.key, 48)}`;
    parts.push(`<text x="${labelEnd}" y="${midY}" text-anchor="end" class="axis-label" font-weight="${p.profit < 0 ? '700' : '500'}" fill="${p.profit < 0 ? COLORS.red : COLORS.ink}">${xmlEsc(label)}</text>`);

    const rw = (p.sales / maxS) * revW;
    parts.push(`<rect x="${revL}" y="${ry + 7}" width="${rw.toFixed(1)}" height="${rowH - 14}" rx="2.5" fill="${COLORS.blue}" opacity="0.82"/>`);
    parts.push(`<text x="${(revL + rw + 6).toFixed(1)}" y="${midY}" class="tick" font-weight="600" fill="${COLORS.muted}">${fmtShortMoney(p.sales)}</text>`);

    const px = profL + ((p.profit - pMin) / (pMax - pMin)) * profW;
    const bx = Math.min(zeroX, px);
    const bw = Math.max(Math.abs(px - zeroX), 2);
    parts.push(`<rect x="${bx.toFixed(1)}" y="${ry + 7}" width="${bw.toFixed(1)}" height="${rowH - 14}" rx="2.5" fill="${p.profit < 0 ? COLORS.red : COLORS.teal}"/>`);
    const txtX = p.profit >= 0 ? bx + bw + 6 : zeroX + 6;
    parts.push(`<text x="${txtX.toFixed(1)}" y="${midY}" class="tick" font-weight="${p.profit < 0 ? '700' : '600'}" fill="${p.profit < 0 ? COLORS.red : COLORS.teal}">${fmtShortMoney(p.profit)}</text>`);
  });

  // Bottom ticks
  for (const sv of [0, 20000, 40000, 60000]) {
    if (sv > maxS) continue;
    const sx = revL + (sv / maxS) * revW;
    parts.push(`<text x="${sx.toFixed(1)}" y="${top + 10 * rowH + 16}" text-anchor="middle" class="tick">${fmtShortMoney(sv)}</text>`);
  }
  for (const pv of [pMin, 0, Math.round(pMax / 2), pMax]) {
    const gx = profL + ((pv - pMin) / (pMax - pMin)) * profW;
    parts.push(`<text x="${gx.toFixed(1)}" y="${top + 10 * rowH + 16}" text-anchor="middle" class="tick">${fmtShortMoney(pv)}</text>`);
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 6: Annual YoY Growth & Quarterly Seasonality
function buildYearlyQuarterlySVG(yearly, quarterly) {
  const W = 1040, H = 430;
  const parts = svgHeader(
    W,
    H,
    'Annual Growth (2014–2017) & Quarterly Seasonality',
    `Revenue YoY: ${fmtSignedPct(yearly[1].salesYoYPct)} (2015), ${fmtSignedPct(yearly[2].salesYoYPct)} (2016), ${fmtSignedPct(yearly[3].salesYoYPct)} (2017) — Q4 leads every year`,
    SOURCE_NOTE
  );

  // Left: Annual bars
  const p1L = 70, p1T = 108, p1W = 390, p1H = 240, p1Bot = p1T + p1H;
  const maxY = niceMax(Math.max(...yearly.map((y) => y.sales)));
  parts.push(`<text x="${p1L}" y="${p1T - 14}" class="panel-title">Annual Revenue &amp; Profit (YoY %)</text>`);
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    const y = p1Bot - (v / maxY) * p1H;
    parts.push(`<line x1="${p1L}" y1="${y.toFixed(1)}" x2="${p1L + p1W}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-dasharray="${i === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${p1L - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(v)}</text>`);
  }
  const slotW = p1W / yearly.length;
  yearly.forEach((yr, i) => {
    const cx = p1L + i * slotW + slotW / 2;
    const sh = (yr.sales / maxY) * p1H;
    const ph = (yr.profit / maxY) * p1H;
    parts.push(`<rect x="${(cx - 28).toFixed(1)}" y="${(p1Bot - sh).toFixed(1)}" width="26" height="${sh.toFixed(1)}" rx="3" fill="${COLORS.blue}"/>`);
    parts.push(`<rect x="${(cx + 2).toFixed(1)}" y="${(p1Bot - ph).toFixed(1)}" width="26" height="${ph.toFixed(1)}" rx="3" fill="${COLORS.teal}"/>`);
    parts.push(`<text x="${(cx - 15).toFixed(1)}" y="${(p1Bot - sh - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${COLORS.blue}">${fmtShortMoney(yr.sales)}</text>`);
    parts.push(`<text x="${(cx + 15).toFixed(1)}" y="${(p1Bot - ph - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${COLORS.teal}">${fmtShortMoney(yr.profit)}</text>`);
    parts.push(`<text x="${cx.toFixed(1)}" y="${p1Bot + 18}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.ink}">${yr.year}</text>`);
    const yoyTxt = yr.salesYoYPct === null ? 'Baseline' : `YoY ${fmtSignedPct(yr.salesYoYPct)}`;
    const yoyCol = yr.salesYoYPct === null ? COLORS.subtle : yr.salesYoYPct >= 0 ? COLORS.emerald : COLORS.red;
    parts.push(`<text x="${cx.toFixed(1)}" y="${p1Bot + 33}" text-anchor="middle" class="tick" font-weight="600" fill="${yoyCol}">${yoyTxt}</text>`);
  });

  // Right: Quarterly Seasonality Multi-Line
  const p2L = 550, p2T = 108, p2W = 450, p2H = 240, p2Bot = p2T + p2H;
  const maxQ = niceMax(Math.max(...quarterly.map((q) => q.sales)));
  parts.push(`<text x="${p2L}" y="${p2T - 14}" class="panel-title">Quarterly Revenue Seasonality by Year</text>`);
  for (let i = 0; i <= 4; i++) {
    const v = (maxQ / 4) * i;
    const y = p2Bot - (v / maxQ) * p2H;
    parts.push(`<line x1="${p2L}" y1="${y.toFixed(1)}" x2="${p2L + p2W}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-dasharray="${i === 0 ? '' : '3,3'}"/>`);
    parts.push(`<text x="${p2L - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(v)}</text>`);
  }
  const qLabels = ['Q1', 'Q2', 'Q3', 'Q4'];
  const qX = (qi) => p2L + 42 + (qi / 3) * (p2W - 84);
  qLabels.forEach((ql, qi) => {
    parts.push(`<text x="${qX(qi).toFixed(1)}" y="${p2Bot + 18}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.ink}">${ql}</text>`);
  });

  const yrColors = { 2014: '#94A3B8', 2015: '#60A5FA', 2016: COLORS.teal, 2017: COLORS.blue };
  [2014, 2015, 2016, 2017].forEach((yr, yi) => {
    const pts = qLabels.map((ql, qi) => {
      const row = quarterly.find((q) => q.year === yr && q.quarter === ql);
      return { x: qX(qi), y: p2Bot - (row.sales / maxQ) * p2H, val: row.sales };
    });
    const strokeW = yr === 2017 ? 3.0 : 2.0;
    parts.push(`<polyline fill="none" stroke="${yrColors[yr]}" stroke-width="${strokeW}" stroke-linejoin="round" points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`);
    pts.forEach((p) => {
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${yr === 2017 ? 4.5 : 3.2}" fill="${yrColors[yr]}"/>`);
    });
    if (yr === 2017) {
      parts.push(`<text x="${(pts[3].x - 6).toFixed(1)}" y="${(pts[3].y - 10).toFixed(1)}" text-anchor="end" class="value-label" fill="${COLORS.blue}">2017 Q4: ${fmtShortMoney(pts[3].val)}</text>`);
    }
    const lx = p2L + 190 + yi * 66;
    parts.push(`<line x1="${lx}" y1="${p2T - 18}" x2="${lx + 16}" y2="${p2T - 18}" stroke="${yrColors[yr]}" stroke-width="${strokeW}"/>`);
    parts.push(`<text x="${lx + 20}" y="${p2T - 14}" class="legend">${yr}</text>`);
  });

  parts.push(`</svg>`);
  return parts.join('\n');
}

// Chart 7: Customer Segment & Ship Mode Breakdown
function buildSegmentShipSVG(segments, shipModes) {
  const totalSales = segments.reduce((s, x) => s + x.sales, 0);
  const consumer = segments.find((s) => s.key === 'Consumer');
  const homeOffice = segments.find((s) => s.key === 'Home Office');
  const corp = segments.find((s) => s.key === 'Corporate');
  const W = 1040, H = 415;
  const parts = svgHeader(
    W,
    H,
    'Customer Segment & Shipping Mode Performance',
    `Consumer leads sales (${fmtPct((consumer.sales / totalSales) * 100)}), Home Office leads margin (${fmtPct(homeOffice.marginPct)}) & AOV (${fmtMoney(homeOffice.avgOrderValue)}); Corp AOV ${fmtMoney(corp.avgOrderValue)}`,
    SOURCE_NOTE
  );

  // Left: Segments
  const drawGroup = (items, pL, pW, title, colMain) => {
    const pT = 112, pH = 210, pBot = pT + pH;
    const maxS = niceMax(Math.max(...items.map((x) => x.sales)));
    parts.push(`<text x="${pL}" y="${pT - 14}" class="panel-title">${xmlEsc(title)}</text>`);
    for (let i = 0; i <= 4; i++) {
      const v = (maxS / 4) * i;
      const y = pBot - (v / maxS) * pH;
      parts.push(`<line x1="${pL}" y1="${y.toFixed(1)}" x2="${pL + pW}" y2="${y.toFixed(1)}" stroke="${COLORS.grid}" stroke-dasharray="${i === 0 ? '' : '3,3'}"/>`);
      parts.push(`<text x="${pL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="tick">${fmtShortMoney(v)}</text>`);
    }
    const slotW = pW / items.length;
    items.forEach((it, i) => {
      const cx = pL + i * slotW + slotW / 2;
      const bw = Math.min(34, slotW * 0.34);
      const sh = (it.sales / maxS) * pH;
      const ph = (it.profit / maxS) * pH;
      parts.push(`<rect x="${(cx - bw - 2).toFixed(1)}" y="${(pBot - sh).toFixed(1)}" width="${bw}" height="${sh.toFixed(1)}" rx="3" fill="${colMain}"/>`);
      parts.push(`<rect x="${(cx + 2).toFixed(1)}" y="${(pBot - ph).toFixed(1)}" width="${bw}" height="${ph.toFixed(1)}" rx="3" fill="${COLORS.teal}"/>`);
      parts.push(`<text x="${(cx - bw / 2 - 2).toFixed(1)}" y="${(pBot - sh - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${colMain}">${fmtShortMoney(it.sales)}</text>`);
      parts.push(`<text x="${(cx + bw / 2 + 2).toFixed(1)}" y="${(pBot - ph - 6).toFixed(1)}" text-anchor="middle" class="tick" font-weight="600" fill="${COLORS.teal}">${fmtShortMoney(it.profit)}</text>`);
      parts.push(`<text x="${cx.toFixed(1)}" y="${pBot + 17}" text-anchor="middle" class="axis-label" font-weight="700" fill="${COLORS.ink}">${it.key.replace(' Class', '')}</text>`);
      parts.push(`<text x="${cx.toFixed(1)}" y="${pBot + 32}" text-anchor="middle" class="tick" font-weight="600" fill="${COLORS.emerald}">${fmtPct(it.marginPct)} margin</text>`);
      const extra = it.avgShipDays !== undefined && title.includes('Shipping')
        ? `${it.avgShipDays.toFixed(1)}d avg ship`
        : `AOV ${fmtMoney(it.avgOrderValue)}`;
      parts.push(`<text x="${cx.toFixed(1)}" y="${pBot + 46}" text-anchor="middle" class="tick">${extra}</text>`);
    });
  };

  drawGroup(segments, 70, 415, 'Revenue & Profit by Customer Segment', COLORS.blue);
  drawGroup(shipModes, 565, 445, 'Revenue & Profit by Shipping Mode', COLORS.violet);

  parts.push(`<rect x="${W - 210}" y="30" width="11" height="10" rx="2" fill="${COLORS.blue}"/>`);
  parts.push(`<rect x="${W - 196}" y="30" width="11" height="10" rx="2" fill="${COLORS.violet}"/>`);
  parts.push(`<text x="${W - 180}" y="39" class="legend">Sales</text>`);
  parts.push(`<rect x="${W - 130}" y="30" width="11" height="10" rx="2" fill="${COLORS.teal}"/>`);
  parts.push(`<text x="${W - 114}" y="39" class="legend">Profit</text>`);

  parts.push(`</svg>`);
  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// Stage 4: Main Analytics Pipeline & Export
// ---------------------------------------------------------------------------

function main() {
  fs.mkdirSync(CLEAN_DIR, { recursive: true });
  fs.mkdirSync(CHART_DIR, { recursive: true });

  const {
    cleaned,
    counters,
    droppedRows,
    splitOrderProductPairs,
    productIdCollisions,
    productNamesWithMultipleIds,
  } = cleanDataset();

  // Save cleaned dataset
  const cleanHeaders = Object.keys(cleaned[0]);
  writeCSV(CLEAN_CSV, cleanHeaders, cleaned);

  // Save cleaning audit artifacts
  writeCSV(
    path.join(OUT_DIR, 'dropped_rows_audit.csv'),
    ['rawRowIndex', 'rowId', 'orderId', 'productId', 'reason'],
    droppedRows
  );
  writeCSV(
    path.join(OUT_DIR, 'product_id_collisions_audit.csv'),
    ['Product ID', 'Distinct Names', 'Mapped Product Names'],
    productIdCollisions
  );

  const cleaningSummaryRows = [
    { Step: '1. Raw Ingestion (Windows-1252)', Metric: 'Total raw rows read', Count: counters.rawRows, Notes: 'Decoded with latin1 + explicit CP1252 C1 punctuation mapping' },
    { Step: '2. Encoding & Text Cleanup', Metric: 'NBSP (U+00A0) replaced with space', Count: counters.nbspChars, Notes: `${counters.productNameRowsCleaned} Product Name rows cleaned` },
    { Step: '2. Encoding & Text Cleanup', Metric: 'Windows-1252 curly quotes fixed', Count: counters.cp1252ControlChars, Notes: '0x93/0x94 smart quotes converted to ASCII "' },
    { Step: '3. Postal Code Standardization', Metric: '4-digit zips zero-padded to 5 digits', Count: counters.postalCodesZeroPadded, Notes: 'Restored missing leading zeros (Northeast states)' },
    { Step: '4. Date Standardization', Metric: 'Date fields converted to ISO YYYY-MM-DD', Count: counters.datesConvertedToISO, Notes: 'Order Date & Ship Date validated (0 invalid, 0 Ship < Order)' },
    { Step: '5. Deduplication', Metric: 'Exact duplicate rows removed', Count: counters.exactDuplicatesDropped, Notes: 'Row ID 3407 duplicate of 3406 (US-2014-150119, $281.37)' },
    { Step: '5. Deduplication', Metric: 'Split Order+Product lines retained', Count: counters.splitOrderProductLinesRetained, Notes: 'Verified distinct quantities at identical unit price' },
    { Step: '6. Master-Data Governance Flag', Metric: 'Product IDs with >1 Product Name', Count: productIdCollisions.length, Notes: `${productNamesWithMultipleIds} names map to >1 ID; flagged, not altered` },
    { Step: '7. Final Output', Metric: 'Clean validated rows exported', Count: counters.cleanedRows, Notes: '11 engineered KPI/time/margin columns added' },
  ];
  writeCSV(
    path.join(OUT_DIR, 'cleaning_summary.csv'),
    ['Step', 'Metric', 'Count', 'Notes'],
    cleaningSummaryRows
  );

  // Core KPIs
  const totalSales = cleaned.reduce((s, r) => s + r['Sales'], 0);
  const totalProfit = cleaned.reduce((s, r) => s + r['Profit'], 0);
  const totalQty = cleaned.reduce((s, r) => s + r['Quantity'], 0);
  const totalPreDiscount = cleaned.reduce((s, r) => s + r['Pre-Discount Sales'], 0);
  const totalDiscountGiven = cleaned.reduce((s, r) => s + r['Discount Amount'], 0);
  const uniqueOrders = new Set(cleaned.map((r) => r['Order ID'])).size;
  const uniqueCustomers = new Set(cleaned.map((r) => r['Customer ID'])).size;
  const uniqueProducts = new Set(cleaned.map((r) => r['Product Name'])).size;
  const uniqueProductIds = new Set(cleaned.map((r) => r['Product ID'])).size;
  const uniqueStates = new Set(cleaned.map((r) => r['State'])).size;
  const uniqueCities = new Set(cleaned.map((r) => `${r['City']}, ${r['State']}`)).size;
  const lossLines = cleaned.filter((r) => r['Profit'] < 0);
  const lossDollars = lossLines.reduce((s, r) => s + r['Profit'], 0);
  const avgShipDays = cleaned.reduce((s, r) => s + r['Ship Days'], 0) / cleaned.length;
  const avgDiscountPct = (cleaned.reduce((s, r) => s + r['Discount'], 0) / cleaned.length) * 100;
  const weightedDiscountPct = (totalDiscountGiven / totalPreDiscount) * 100;
  const overallMarginPct = (totalProfit / totalSales) * 100;
  const avgOrderValue = totalSales / uniqueOrders;
  const revenuePerCustomer = totalSales / uniqueCustomers;
  const dates = cleaned.map((r) => r['Order Date']).sort();

  // Monthly Trend + 3-mo moving average
  const monthlyRaw = aggregateBy(cleaned, (r) => r['Year-Month']).sort((a, b) => a.key.localeCompare(b.key));
  const monthly = monthlyRaw.map((m, i) => {
    const win = monthlyRaw.slice(Math.max(0, i - 2), i + 1);
    const ma3 = win.reduce((s, x) => s + x.sales, 0) / win.length;
    return {
      yearMonth: m.key,
      year: Number(m.key.slice(0, 4)),
      month: Number(m.key.slice(5, 7)),
      sales: round2(m.sales),
      profit: round2(m.profit),
      marginPct: round2(m.marginPct),
      orders: m.orderCount,
      lineItems: m.lineItems,
      units: m.qty,
      avgDiscountPct: round2(m.avgDiscountPct),
      salesMA3: round2(ma3),
    };
  });
  writeCSV(
    path.join(OUT_DIR, 'revenue_by_month.csv'),
    ['yearMonth', 'year', 'month', 'sales', 'profit', 'marginPct', 'orders', 'lineItems', 'units', 'avgDiscountPct', 'salesMA3'],
    monthly
  );

  // Yearly Performance + YoY
  const yearlyRaw = aggregateBy(cleaned, (r) => r['Order Year']).sort((a, b) => a.key - b.key);
  const yearly = yearlyRaw.map((y, i) => {
    const prev = i > 0 ? yearlyRaw[i - 1] : null;
    return {
      year: y.key,
      sales: round2(y.sales),
      profit: round2(y.profit),
      marginPct: round2(y.marginPct),
      orders: y.orderCount,
      customers: y.customerCount,
      units: y.qty,
      avgOrderValue: round2(y.avgOrderValue),
      avgDiscountPct: round2(y.avgDiscountPct),
      salesYoYPct: prev ? round2(((y.sales - prev.sales) / prev.sales) * 100) : null,
      profitYoYPct: prev ? round2(((y.profit - prev.profit) / prev.profit) * 100) : null,
    };
  });
  writeCSV(
    path.join(OUT_DIR, 'yearly_performance.csv'),
    ['year', 'sales', 'profit', 'marginPct', 'orders', 'customers', 'units', 'avgOrderValue', 'avgDiscountPct', 'salesYoYPct', 'profitYoYPct'],
    yearly
  );

  // Quarterly YoY Seasonality
  const qMap = aggregateBy(cleaned, (r) => `${r['Order Year']}-${r['Order Quarter']}`, (r) => ({
    year: r['Order Year'],
    quarter: r['Order Quarter'],
  })).sort((a, b) => a.key.localeCompare(b.key));
  const quarterly = qMap.map((q) => {
    const prev = qMap.find((x) => x.year === q.year - 1 && x.quarter === q.quarter);
    return {
      year: q.year,
      quarter: q.quarter,
      sales: round2(q.sales),
      profit: round2(q.profit),
      marginPct: round2(q.marginPct),
      orders: q.orderCount,
      salesYoYPct: prev ? round2(((q.sales - prev.sales) / prev.sales) * 100) : null,
    };
  });
  writeCSV(
    path.join(OUT_DIR, 'quarterly_yoy_seasonality.csv'),
    ['year', 'quarter', 'sales', 'profit', 'marginPct', 'orders', 'salesYoYPct'],
    quarterly
  );

  // Category & Sub-Category
  const categories = aggregateBy(cleaned, (r) => r['Category']).sort((a, b) => b.sales - a.sales);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_category.csv'),
    ['Category', 'Sales', 'Sales Share %', 'Profit', 'Profit Share %', 'Margin %', 'Orders', 'Units', 'Line Items', 'Loss Lines', 'Loss Rate %', 'Avg Discount %', 'AOV'],
    categories.map((c) => ({
      Category: c.key,
      Sales: round2(c.sales),
      'Sales Share %': round2((c.sales / totalSales) * 100),
      Profit: round2(c.profit),
      'Profit Share %': round2((c.profit / totalProfit) * 100),
      'Margin %': round2(c.marginPct),
      Orders: c.orderCount,
      Units: c.qty,
      'Line Items': c.lineItems,
      'Loss Lines': c.lossLines,
      'Loss Rate %': round2(c.lossRatePct),
      'Avg Discount %': round2(c.avgDiscountPct),
      AOV: round2(c.avgOrderValue),
    }))
  );

  const subCategories = aggregateBy(cleaned, (r) => r['Sub-Category'], (r) => ({ category: r['Category'] }))
    .sort((a, b) => b.profit - a.profit);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_subcategory.csv'),
    ['Sub-Category', 'Category', 'Sales', 'Sales Share %', 'Profit', 'Profit Share %', 'Margin %', 'Units', 'Line Items', 'Loss Lines', 'Loss Rate %', 'Avg Discount %'],
    subCategories.map((s) => ({
      'Sub-Category': s.key,
      Category: s.category,
      Sales: round2(s.sales),
      'Sales Share %': round2((s.sales / totalSales) * 100),
      Profit: round2(s.profit),
      'Profit Share %': round2((s.profit / totalProfit) * 100),
      'Margin %': round2(s.marginPct),
      Units: s.qty,
      'Line Items': s.lineItems,
      'Loss Lines': s.lossLines,
      'Loss Rate %': round2(s.lossRatePct),
      'Avg Discount %': round2(s.avgDiscountPct),
    }))
  );

  // Region & State
  const regions = aggregateBy(cleaned, (r) => r['Region']).sort((a, b) => b.sales - a.sales);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_region.csv'),
    ['Region', 'Sales', 'Sales Share %', 'Profit', 'Profit Share %', 'Margin %', 'Orders', 'Customers', 'Units', 'Line Items', 'Loss Rate %', 'Avg Discount %', 'Avg Ship Days'],
    regions.map((r) => ({
      Region: r.key,
      Sales: round2(r.sales),
      'Sales Share %': round2((r.sales / totalSales) * 100),
      Profit: round2(r.profit),
      'Profit Share %': round2((r.profit / totalProfit) * 100),
      'Margin %': round2(r.marginPct),
      Orders: r.orderCount,
      Customers: r.customerCount,
      Units: r.qty,
      'Line Items': r.lineItems,
      'Loss Rate %': round2(r.lossRatePct),
      'Avg Discount %': round2(r.avgDiscountPct),
      'Avg Ship Days': round2(r.avgShipDays),
    }))
  );

  const states = aggregateBy(cleaned, (r) => r['State'], (r) => ({ region: r['Region'] }))
    .sort((a, b) => b.sales - a.sales);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_state.csv'),
    ['State', 'Region', 'Sales', 'Profit', 'Margin %', 'Orders', 'Customers', 'Units', 'Loss Rate %', 'Avg Discount %'],
    states.map((s) => ({
      State: s.key,
      Region: s.region,
      Sales: round2(s.sales),
      Profit: round2(s.profit),
      'Margin %': round2(s.marginPct),
      Orders: s.orderCount,
      Customers: s.customerCount,
      Units: s.qty,
      'Loss Rate %': round2(s.lossRatePct),
      'Avg Discount %': round2(s.avgDiscountPct),
    }))
  );

  // Region x Category matrix
  const regCatMatrix = aggregateBy(cleaned, (r) => `${r['Region']}||${r['Category']}`, (r) => ({
    region: r['Region'],
    category: r['Category'],
  })).sort((a, b) => a.region.localeCompare(b.region) || a.category.localeCompare(b.category));
  writeCSV(
    path.join(OUT_DIR, 'region_category_matrix.csv'),
    ['Region', 'Category', 'Sales', 'Profit', 'Margin %', 'Orders', 'Loss Rate %', 'Avg Discount %'],
    regCatMatrix.map((m) => ({
      Region: m.region,
      Category: m.category,
      Sales: round2(m.sales),
      Profit: round2(m.profit),
      'Margin %': round2(m.marginPct),
      Orders: m.orderCount,
      'Loss Rate %': round2(m.lossRatePct),
      'Avg Discount %': round2(m.avgDiscountPct),
    }))
  );

  // Segment & Ship Mode
  const segments = aggregateBy(cleaned, (r) => r['Segment']).sort((a, b) => b.sales - a.sales);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_segment.csv'),
    ['Segment', 'Sales', 'Sales Share %', 'Profit', 'Profit Share %', 'Margin %', 'Orders', 'Customers', 'AOV', 'Avg Discount %'],
    segments.map((s) => ({
      Segment: s.key,
      Sales: round2(s.sales),
      'Sales Share %': round2((s.sales / totalSales) * 100),
      Profit: round2(s.profit),
      'Profit Share %': round2((s.profit / totalProfit) * 100),
      'Margin %': round2(s.marginPct),
      Orders: s.orderCount,
      Customers: s.customerCount,
      AOV: round2(s.avgOrderValue),
      'Avg Discount %': round2(s.avgDiscountPct),
    }))
  );

  const shipModes = aggregateBy(cleaned, (r) => r['Ship Mode']).sort((a, b) => b.orderCount - a.orderCount);
  writeCSV(
    path.join(OUT_DIR, 'performance_by_ship_mode.csv'),
    ['Ship Mode', 'Orders', 'Line Items', 'Sales', 'Profit', 'Margin %', 'Avg Ship Days', 'Avg Discount %'],
    shipModes.map((m) => ({
      'Ship Mode': m.key,
      Orders: m.orderCount,
      'Line Items': m.lineItems,
      Sales: round2(m.sales),
      Profit: round2(m.profit),
      'Margin %': round2(m.marginPct),
      'Avg Ship Days': round2(m.avgShipDays),
      'Avg Discount %': round2(m.avgDiscountPct),
    }))
  );

  // Discount Impact Analysis (exact tiers)
  const discAgg = aggregateBy(cleaned, (r) => getDiscountTier(r['Discount']));
  const discountTiers = DISCOUNT_TIER_ORDER
    .map((tier) => {
      const x = discAgg.find((d) => d.key === tier);
      if (!x) return null;
      return {
        tier,
        lineItems: x.lineItems,
        sales: round2(x.sales),
        profit: round2(x.profit),
        marginPct: round2(x.marginPct),
        lossLines: x.lossLines,
        lossRatePct: round2(x.lossRatePct),
        discountAmount: round2(x.discountAmount),
      };
    })
    .filter(Boolean);
  writeCSV(
    path.join(OUT_DIR, 'discount_impact_analysis.csv'),
    ['Discount Tier', 'Line Items', 'Sales', 'Profit', 'Margin %', 'Loss Lines', 'Loss Rate %', 'Total Discount Given'],
    discountTiers.map((d) => ({
      'Discount Tier': d.tier,
      'Line Items': d.lineItems,
      Sales: d.sales,
      Profit: d.profit,
      'Margin %': d.marginPct,
      'Loss Lines': d.lossLines,
      'Loss Rate %': d.lossRatePct,
      'Total Discount Given': d.discountAmount,
    }))
  );

  // Discount Band x Category
  const discCat = aggregateBy(cleaned, (r) => `${r['Category']}||${r['Discount Band']}`, (r) => ({
    category: r['Category'],
    band: r['Discount Band'],
  }));
  writeCSV(
    path.join(OUT_DIR, 'discount_by_category.csv'),
    ['Category', 'Discount Band', 'Line Items', 'Sales', 'Profit', 'Margin %', 'Loss Rate %'],
    discCat
      .sort((a, b) => a.category.localeCompare(b.category) || a.band.localeCompare(b.band))
      .map((d) => ({
        Category: d.category,
        'Discount Band': d.band,
        'Line Items': d.lineItems,
        Sales: round2(d.sales),
        Profit: round2(d.profit),
        'Margin %': round2(d.marginPct),
        'Loss Rate %': round2(d.lossRatePct),
      }))
  );

  // Products (aggregated by Product Name because 32 Product IDs collide!)
  const products = aggregateBy(cleaned, (r) => r['Product Name'], (r) => ({
    category: r['Category'],
    subCategory: r['Sub-Category'],
  }));
  const topProdRev = [...products].sort((a, b) => b.sales - a.sales);
  const topProdProfit = [...products].sort((a, b) => b.profit - a.profit);
  const botProdProfit = [...products].sort((a, b) => a.profit - b.profit);

  const fmtProdRow = (p, rank) => ({
    Rank: rank,
    'Product Name': p.key,
    Category: p.category,
    'Sub-Category': p.subCategory,
    Sales: round2(p.sales),
    Profit: round2(p.profit),
    'Margin %': round2(p.marginPct),
    Units: p.qty,
    Orders: p.orderCount,
    'Avg Discount %': round2(p.avgDiscountPct),
  });

  writeCSV(
    path.join(OUT_DIR, 'top_15_products_revenue.csv'),
    ['Rank', 'Product Name', 'Category', 'Sub-Category', 'Sales', 'Profit', 'Margin %', 'Units', 'Orders', 'Avg Discount %'],
    topProdRev.slice(0, 15).map((p, i) => fmtProdRow(p, i + 1))
  );
  writeCSV(
    path.join(OUT_DIR, 'top_15_products_profit.csv'),
    ['Rank', 'Product Name', 'Category', 'Sub-Category', 'Sales', 'Profit', 'Margin %', 'Units', 'Orders', 'Avg Discount %'],
    topProdProfit.slice(0, 15).map((p, i) => fmtProdRow(p, i + 1))
  );
  writeCSV(
    path.join(OUT_DIR, 'bottom_15_products_profit.csv'),
    ['Rank', 'Product Name', 'Category', 'Sub-Category', 'Sales', 'Profit', 'Margin %', 'Units', 'Orders', 'Avg Discount %'],
    botProdProfit.slice(0, 15).map((p, i) => fmtProdRow(p, i + 1))
  );

  // Customer RFM Analysis (snapshot date = 2017-12-31, day after max Order Date)
  const snapshotDate = '2017-12-31';
  const custMap = new Map();
  for (const r of cleaned) {
    if (!custMap.has(r['Customer ID'])) {
      custMap.set(r['Customer ID'], {
        id: r['Customer ID'],
        name: r['Customer Name'],
        segment: r['Segment'],
        lastDate: r['Order Date'],
        orders: new Set(),
        sales: 0,
        profit: 0,
      });
    }
    const c = custMap.get(r['Customer ID']);
    if (r['Order Date'] > c.lastDate) c.lastDate = r['Order Date'];
    c.orders.add(r['Order ID']);
    c.sales += r['Sales'];
    c.profit += r['Profit'];
  }

  const custArr = [...custMap.values()].map((c) => ({
    ...c,
    recencyDays: daysBetween(c.lastDate, snapshotDate),
    frequency: c.orders.size,
    monetary: c.sales,
  }));

  function quantileScore(values, val, invert = false) {
    const sorted = [...values].sort((a, b) => a - b);
    let idx = sorted.findIndex((v) => v >= val);
    if (idx < 0) idx = sorted.length - 1;
    const pct = idx / Math.max(1, sorted.length - 1);
    const score = Math.min(5, Math.max(1, Math.floor(pct * 5) + 1));
    return invert ? 6 - score : score;
  }

  const rVals = custArr.map((c) => c.recencyDays);
  const fVals = custArr.map((c) => c.frequency);
  const mVals = custArr.map((c) => c.monetary);
  const rfmCustomers = custArr.map((c) => {
    const R = quantileScore(rVals, c.recencyDays, true);
    const F = quantileScore(fVals, c.frequency, false);
    const M = quantileScore(mVals, c.monetary, false);
    let tier = 'Regular';
    if (R >= 4 && F >= 4 && M >= 4) tier = 'Champions';
    else if (R >= 3 && F >= 4) tier = 'Loyal';
    else if (R >= 4 && M >= 3) tier = 'High-Potential Recent';
    else if (R <= 2 && F >= 3 && M >= 3) tier = 'At-Risk High-Value';
    else if (R <= 2 && c.recencyDays > 270) tier = 'Dormant / Lost';
    return {
      id: c.id,
      name: c.name,
      segment: c.segment,
      lastDate: c.lastDate,
      recencyDays: c.recencyDays,
      frequency: c.frequency,
      monetary: round2(c.monetary),
      profit: round2(c.profit),
      R, F, M,
      rfmCode: `${R}${F}${M}`,
      tier,
    };
  });

  const rfmAgg = new Map();
  for (const c of rfmCustomers) {
    if (!rfmAgg.has(c.tier)) rfmAgg.set(c.tier, { tier: c.tier, customers: 0, sales: 0, profit: 0, recSum: 0, freqSum: 0 });
    const g = rfmAgg.get(c.tier);
    g.customers++;
    g.sales += c.monetary;
    g.profit += c.profit;
    g.recSum += c.recencyDays;
    g.freqSum += c.frequency;
  }
  const rfmSegments = [...rfmAgg.values()].sort((a, b) => b.sales - a.sales).map((g) => ({
    'RFM Segment': g.tier,
    Customers: g.customers,
    'Customer Share %': round2((g.customers / uniqueCustomers) * 100),
    Sales: round2(g.sales),
    'Sales Share %': round2((g.sales / totalSales) * 100),
    Profit: round2(g.profit),
    'Avg Recency (Days)': round2(g.recSum / g.customers),
    'Avg Orders': round2(g.freqSum / g.customers),
  }));
  writeCSV(
    path.join(OUT_DIR, 'customer_rfm_segments.csv'),
    ['RFM Segment', 'Customers', 'Customer Share %', 'Sales', 'Sales Share %', 'Profit', 'Avg Recency (Days)', 'Avg Orders'],
    rfmSegments
  );

  const top20Cust = [...rfmCustomers].sort((a, b) => b.monetary - a.monetary).slice(0, 20).map((c, i) => ({
    Rank: i + 1,
    'Customer ID': c.id,
    'Customer Name': c.name,
    Segment: c.segment,
    'RFM Segment': c.tier,
    Orders: c.frequency,
    Sales: c.monetary,
    Profit: c.profit,
    'Margin %': round2((c.profit / c.monetary) * 100),
    'Last Order': c.lastDate,
  }));
  writeCSV(
    path.join(OUT_DIR, 'top_20_customers.csv'),
    ['Rank', 'Customer ID', 'Customer Name', 'Segment', 'RFM Segment', 'Orders', 'Sales', 'Profit', 'Margin %', 'Last Order'],
    top20Cust
  );

  // Pareto Concentration (top 20% products / customers share of revenue)
  const top20PctProdCount = Math.ceil(topProdRev.length * 0.2);
  const top20PctProdSales = topProdRev.slice(0, top20PctProdCount).reduce((s, p) => s + p.sales, 0);
  const sortedCustBySales = [...rfmCustomers].sort((a, b) => b.monetary - a.monetary);
  const top20PctCustCount = Math.ceil(sortedCustBySales.length * 0.2);
  const top20PctCustSales = sortedCustBySales.slice(0, top20PctCustCount).reduce((s, c) => s + c.monetary, 0);

  // First-order Static What-If Discount Cap Scenarios (holding unit volume & COGS constant!)
  // Formula: COGS = Sales - Profit. At capped discount d_new = min(d, cap), newSales = preDiscount * (1 - d_new), newProfit = newSales - COGS.
  // Clearly labeled as an upper-bound directional estimate ignoring demand elasticity.
  const scenarios = [0.20, 0.25, 0.30].map((cap) => {
    let simSales = 0, simProfit = 0, affectedLines = 0;
    for (const r of cleaned) {
      const cogs = r['Sales'] - r['Profit'];
      const newDisc = Math.min(r['Discount'], cap);
      if (newDisc < r['Discount']) affectedLines++;
      const newSales = r['Pre-Discount Sales'] * (1 - newDisc);
      simSales += newSales;
      simProfit += newSales - cogs;
    }
    return {
      Scenario: `Cap discounts at ${Math.round(cap * 100)}% (static upper bound)`,
      'Affected Lines': affectedLines,
      'Affected Share %': round2((affectedLines / cleaned.length) * 100),
      'Projected Sales': round2(simSales),
      'Sales Uplift $': round2(simSales - totalSales),
      'Projected Profit': round2(simProfit),
      'Profit Uplift $': round2(simProfit - totalProfit),
      'Profit Uplift %': round2(((simProfit - totalProfit) / totalProfit) * 100),
      'Projected Margin %': round2((simProfit / simSales) * 100),
    };
  });
  writeCSV(
    path.join(OUT_DIR, 'what_if_discount_cap_scenarios.csv'),
    ['Scenario', 'Affected Lines', 'Affected Share %', 'Projected Sales', 'Sales Uplift $', 'Projected Profit', 'Profit Uplift $', 'Profit Uplift %', 'Projected Margin %'],
    scenarios
  );

  // KPI Summary CSV
  const kpiRows = [
    { KPI: 'Total Revenue', Value: round2(totalSales), Unit: 'USD' },
    { KPI: 'Total Profit', Value: round2(totalProfit), Unit: 'USD' },
    { KPI: 'Overall Profit Margin', Value: round2(overallMarginPct), Unit: '%' },
    { KPI: 'Total Orders', Value: uniqueOrders, Unit: 'Orders' },
    { KPI: 'Total Line Items (Cleaned)', Value: cleaned.length, Unit: 'Rows' },
    { KPI: 'Total Units Sold', Value: totalQty, Unit: 'Units' },
    { KPI: 'Unique Customers', Value: uniqueCustomers, Unit: 'Customers' },
    { KPI: 'Unique Product Names', Value: uniqueProducts, Unit: 'Products' },
    { KPI: 'Unique Product IDs', Value: uniqueProductIds, Unit: 'SKUs' },
    { KPI: 'States / Jurisdictions Covered', Value: uniqueStates, Unit: 'States (+DC)' },
    { KPI: 'City-State Markets', Value: uniqueCities, Unit: 'Markets' },
    { KPI: 'Average Order Value (AOV)', Value: round2(avgOrderValue), Unit: 'USD' },
    { KPI: 'Revenue per Customer', Value: round2(revenuePerCustomer), Unit: 'USD' },
    { KPI: 'Total Gross Discount Given', Value: round2(totalDiscountGiven), Unit: 'USD' },
    { KPI: 'Average Line-Item Discount', Value: round2(avgDiscountPct), Unit: '%' },
    { KPI: 'Weighted Discount Rate', Value: round2(weightedDiscountPct), Unit: '%' },
    { KPI: 'Loss-Making Order Lines', Value: lossLines.length, Unit: 'Rows' },
    { KPI: 'Loss-Making Line Share', Value: round2((lossLines.length / cleaned.length) * 100), Unit: '%' },
    { KPI: 'Total Losses on Negative Lines', Value: round2(lossDollars), Unit: 'USD' },
    { KPI: 'Average Ship Lead Time', Value: round2(avgShipDays), Unit: 'Days' },
    { KPI: 'Top 20% Products Share of Revenue', Value: round2((top20PctProdSales / totalSales) * 100), Unit: '%' },
    { KPI: 'Top 20% Customers Share of Revenue', Value: round2((top20PctCustSales / totalSales) * 100), Unit: '%' },
    { KPI: 'CAGR (2014–2017 Revenue)', Value: round2((Math.pow(yearly[3].sales / yearly[0].sales, 1 / 3) - 1) * 100), Unit: '%' },
    { KPI: 'CAGR (2014–2017 Profit)', Value: round2((Math.pow(yearly[3].profit / yearly[0].profit, 1 / 3) - 1) * 100), Unit: '%' },
  ];
  writeCSV(path.join(OUT_DIR, 'kpi_summary.csv'), ['KPI', 'Value', 'Unit'], kpiRows);

  // Full JSON summary for verification & programmatic reuse
  const summary = {
    dataset: {
      sourceFile: 'Sample - Superstore.csv',
      dateRange: { start: dates[0], end: dates[dates.length - 1] },
      rawRows: counters.rawRows,
      cleanedRows: counters.cleanedRows,
      droppedRows: droppedRows.length,
    },
    cleaning: {
      ...counters,
      productIdCollisionsCount: productIdCollisions.length,
      productNamesWithMultipleIds,
      splitOrderProductPairs,
    },
    kpis: {
      totalSales: round2(totalSales),
      totalProfit: round2(totalProfit),
      overallMarginPct: round2(overallMarginPct),
      totalOrders: uniqueOrders,
      totalUnits: totalQty,
      uniqueCustomers,
      uniqueProducts,
      uniqueProductIds,
      uniqueStates,
      uniqueCities,
      avgOrderValue: round2(avgOrderValue),
      revenuePerCustomer: round2(revenuePerCustomer),
      totalPreDiscountSales: round2(totalPreDiscount),
      totalDiscountGiven: round2(totalDiscountGiven),
      avgDiscountPct: round2(avgDiscountPct),
      weightedDiscountPct: round2(weightedDiscountPct),
      lossLineCount: lossLines.length,
      lossLineSharePct: round2((lossLines.length / cleaned.length) * 100),
      totalLossDollars: round2(lossDollars),
      avgShipDays: round2(avgShipDays),
      revenueCAGR2014_2017Pct: round2((Math.pow(yearly[3].sales / yearly[0].sales, 1 / 3) - 1) * 100),
      profitCAGR2014_2017Pct: round2((Math.pow(yearly[3].profit / yearly[0].profit, 1 / 3) - 1) * 100),
      top20PctProductsRevenueSharePct: round2((top20PctProdSales / totalSales) * 100),
      top20PctCustomersRevenueSharePct: round2((top20PctCustSales / totalSales) * 100),
    },
    yearly,
    categories: categories.map((c) => ({
      name: c.key, sales: round2(c.sales), profit: round2(c.profit), marginPct: round2(c.marginPct),
      salesSharePct: round2((c.sales / totalSales) * 100), profitSharePct: round2((c.profit / totalProfit) * 100),
      avgDiscountPct: round2(c.avgDiscountPct), lossRatePct: round2(c.lossRatePct), orders: c.orderCount, units: c.qty,
    })),
    regions: regions.map((r) => ({
      name: r.key, sales: round2(r.sales), profit: round2(r.profit), marginPct: round2(r.marginPct),
      salesSharePct: round2((r.sales / totalSales) * 100), profitSharePct: round2((r.profit / totalProfit) * 100),
      avgDiscountPct: round2(r.avgDiscountPct), lossRatePct: round2(r.lossRatePct), orders: r.orderCount, customers: r.customerCount,
    })),
    segments: segments.map((s) => ({
      name: s.key, sales: round2(s.sales), profit: round2(s.profit), marginPct: round2(s.marginPct),
      salesSharePct: round2((s.sales / totalSales) * 100), orders: s.orderCount, customers: s.customerCount, avgOrderValue: round2(s.avgOrderValue),
    })),
    shipModes: shipModes.map((m) => ({
      name: m.key, orders: m.orderCount, lineItems: m.lineItems, sales: round2(m.sales),
      profit: round2(m.profit), marginPct: round2(m.marginPct), avgShipDays: round2(m.avgShipDays),
    })),
    subCategories: subCategories.map((s) => ({
      name: s.key, category: s.category, sales: round2(s.sales), profit: round2(s.profit),
      marginPct: round2(s.marginPct), units: s.qty, avgDiscountPct: round2(s.avgDiscountPct), lossRatePct: round2(s.lossRatePct),
    })),
    top5StatesSales: states.slice(0, 5).map((s) => ({ state: s.key, region: s.region, sales: round2(s.sales), profit: round2(s.profit), marginPct: round2(s.marginPct) })),
    bottom5StatesProfit: [...states].sort((a, b) => a.profit - b.profit).slice(0, 5).map((s) => ({ state: s.key, region: s.region, sales: round2(s.sales), profit: round2(s.profit), marginPct: round2(s.marginPct), avgDiscountPct: round2(s.avgDiscountPct) })),
    discountTiers,
    top10ProductsRevenue: topProdRev.slice(0, 10).map((p) => ({ name: p.key, category: p.category, subCategory: p.subCategory, sales: round2(p.sales), profit: round2(p.profit), marginPct: round2(p.marginPct), units: p.qty, avgDiscountPct: round2(p.avgDiscountPct) })),
    bottom5ProductsProfit: botProdProfit.slice(0, 5).map((p) => ({ name: p.key, category: p.category, subCategory: p.subCategory, sales: round2(p.sales), profit: round2(p.profit), marginPct: round2(p.marginPct), avgDiscountPct: round2(p.avgDiscountPct) })),
    rfmSegments,
    whatIfScenarios: scenarios,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'summary_metrics.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'cleaning_audit_log.json'), JSON.stringify({ ...summary.cleaning, droppedRows }, null, 2) + '\n', 'utf8');

  // Build compact real-time data bundle for interactive client-ready dashboard (works offline via file:// and on GitHub Pages)
  const regionIdxMap = new Map();
  const stateIdxMap = new Map();
  const catIdxMap = new Map();
  const subCatIdxMap = new Map();
  const segIdxMap = new Map();
  const shipIdxMap = new Map();
  const prodIdxMap = new Map();
  const custIdxMap = new Map();
  const orderIdxMap = new Map();
  const ymIdxMap = new Map();

  const dRegions = [];
  const dStates = [];
  const dCats = [];
  const dSubCats = [];
  const dSegs = [];
  const dShips = [];
  const dProds = [];
  const dCusts = [];
  const dYMs = monthly.map((m) => m.yearMonth);
  dYMs.forEach((ym, i) => ymIdxMap.set(ym, i));

  const getIdx = (map, arr, key, value = key) => {
    if (!map.has(key)) {
      map.set(key, arr.length);
      arr.push(value);
    }
    return map.get(key);
  };

  // Lookup RFM metadata per customer ID
  const rfmById = new Map(rfmCustomers.map((c) => [c.id, c]));
  const packedRows = cleaned.map((r) => {
    const rIdx = getIdx(regionIdxMap, dRegions, r['Region']);
    const stIdx = getIdx(stateIdxMap, dStates, r['State'], [r['State'], rIdx]);
    const cIdx = getIdx(catIdxMap, dCats, r['Category']);
    const scIdx = getIdx(subCatIdxMap, dSubCats, r['Sub-Category'], [r['Sub-Category'], cIdx]);
    const sgIdx = getIdx(segIdxMap, dSegs, r['Segment']);
    const shIdx = getIdx(shipIdxMap, dShips, r['Ship Mode']);
    const pIdx = getIdx(prodIdxMap, dProds, r['Product Name'], [r['Product Name'], cIdx, scIdx]);
    const rfm = rfmById.get(r['Customer ID']);
    const cuIdx = getIdx(custIdxMap, dCusts, r['Customer ID'], [
      r['Customer ID'],
      r['Customer Name'],
      sgIdx,
      rfm ? rfm.tier : 'Regular',
      rfm ? rfm.lastDate : r['Order Date'],
      rfm ? rfm.recencyDays : 0,
    ]);
    const oIdx = (() => {
      if (!orderIdxMap.has(r['Order ID'])) orderIdxMap.set(r['Order ID'], orderIdxMap.size);
      return orderIdxMap.get(r['Order ID']);
    })();
    return [
      ymIdxMap.get(r['Year-Month']),
      oIdx,
      rIdx,
      stIdx,
      cIdx,
      scIdx,
      sgIdx,
      shIdx,
      pIdx,
      cuIdx,
      round4(r['Sales']),
      round4(r['Profit']),
      r['Quantity'],
      round4(r['Discount']),
      r['Ship Days'],
    ];
  });

  const dashboardBundle = {
    meta: {
      title: 'US Superstore Sales Analytics',
      dateRange: summary.dataset.dateRange,
      snapshotDate,
      rawRows: counters.rawRows,
      cleanedRows: counters.cleanedRows,
      droppedRows: droppedRows.length,
      totalOrders: uniqueOrders,
      totalCustomers: uniqueCustomers,
      totalProducts: uniqueProducts,
      totalProductIds: uniqueProductIds,
      totalStates: uniqueStates,
    },
    dims: {
      yearMonths: dYMs,
      regions: dRegions,
      states: dStates,
      categories: dCats,
      subCategories: dSubCats,
      segments: dSegs,
      shipModes: dShips,
      products: dProds,
      customers: dCusts,
    },
    cleaning: {
      summary: cleaningSummaryRows,
      droppedRows,
      collisions: productIdCollisions,
      splitPairs: splitOrderProductPairs,
      rawTotalSales: counters.rawTotalSales,
      rawTotalProfit: counters.rawTotalProfit,
      rawTotalQty: counters.rawTotalQty,
    },
    rows: packedRows,
  };

  const dashDataPath = path.join(ROOT, 'data', 'dashboard_data.js');
  fs.writeFileSync(
    dashDataPath,
    `/* Auto-generated by scripts/clean_and_analyze.mjs — do not edit manually. */\nwindow.SUPERSTORE_DATA = ${JSON.stringify(dashboardBundle)};\n`,
    'utf8'
  );

  // Generate 7 SVG Charts
  const charts = [
    ['01_monthly_revenue_profit_trend.svg', buildMonthlyTrendSVG(monthly)],
    ['02_category_subcategory_performance.svg', buildSubCategorySVG(subCategories)],
    ['03_regional_performance.svg', buildRegionalSVG(regions, regCatMatrix)],
    ['04_discount_profit_cliff.svg', buildDiscountCliffSVG(discountTiers)],
    ['05_top_products_revenue_vs_profit.svg', buildTopProductsSVG(topProdRev)],
    ['06_quarterly_yoy_seasonality.svg', buildYearlyQuarterlySVG(yearly, quarterly)],
    ['07_segment_shipmode_matrix.svg', buildSegmentShipSVG(segments, shipModes)],
  ];
  for (const [name, svg] of charts) {
    fs.writeFileSync(path.join(CHART_DIR, name), svg + '\n', 'utf8');
  }

  console.log('Pipeline completed successfully!');
  console.log(`  Raw rows:     ${counters.rawRows}`);
  console.log(`  Dropped rows: ${droppedRows.length}`);
  console.log(`  Cleaned rows: ${counters.cleanedRows}`);
  console.log(`  Total Sales:  ${fmtMoney(totalSales, 2)}`);
  console.log(`  Total Profit: ${fmtMoney(totalProfit, 2)} (${fmtPct(overallMarginPct)})`);
  console.log(`  Orders:       ${uniqueOrders} | Customers: ${uniqueCustomers} | Products: ${uniqueProducts}`);
  console.log(`  Charts saved: ${charts.length} SVGs in outputs/charts/`);
  console.log(`  Dashboard JS: ${(fs.statSync(dashDataPath).size / 1024).toFixed(1)} KB -> data/dashboard_data.js`);
}

main();
