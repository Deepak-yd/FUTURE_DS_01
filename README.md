# FUTURE_DS_01 — Business Sales Performance Analytics (US Superstore)

> Client-ready, end-to-end business sales analytics project turning raw retail transactions (`9,994` rows, Windows-1252 encoded) into an **interactive executive web dashboard**, a cleaned analytical dataset, 22 analytical CSV exports, 7 publication-grade SVG charts, automated verification tests (**42/42 passing**), and an executive consulting report.

### Submission Links
- **GitHub Repository:** https://github.com/Deepak-yd/FUTURE_DS_01
- **Interactive Dashboard (GitHub Pages):** https://deepak-yd.github.io/FUTURE_DS_01/ *(enable Pages in repo Settings → Pages → Deploy from `main` `/ (root)`)* — also works **100% offline** by opening [`index.html`](index.html) in any browser.
- **Executive Consulting Report:** [`docs/ANALYSIS_REPORT.md`](docs/ANALYSIS_REPORT.md)
- **Cleaned Dataset (Power BI / Tableau / Excel ready):** [`data/cleaned/superstore_sales_cleaned.csv`](data/cleaned/superstore_sales_cleaned.csv)

## Interactive Executive Dashboard Features
Built with zero external dependencies (fast load, offline-safe, responsive, light/dark mode, print-to-PDF):
- **Cross-filtering across all 5 tabs:** Filter live by `Year`, `Region`, `Category`, and `Segment` — all KPIs, charts, tables, and simulations recalculate instantaneously from the 9,993 cleaned order lines.
- **Pricing & What-If Discount Cap Simulator:** Drag maximum discount cap (`0%–80%`), toggle a stricter `15%` Furniture cap, and adjust expected buyer retention (`0%–100%`) to quantify profit & margin impact honestly.
- **Product, State & RFM Explorers:** Searchable/sortable tables, State Discount-vs-Margin scatter plot, clickable RFM cohort cards, and one-click **Export Filtered CSV**.
- **Governance & Data Audit Tab:** Full cleaning log (`9,994 → 9,993`), 32 colliding `Product ID` audit table, and prioritized 90-day action roadmap.

## Task Objective
Analyze real-world business sales data to answer four core commercial questions:
1. **Which products generate the most revenue** (and which ones silently erode profit)?
2. **How do sales and profit change over time** (trends, seasonality, YoY growth)?
3. **Which categories, sub-categories, segments, and regions are most profitable**?
4. **Where should the business focus next to grow faster and more profitably?**

---

## Key KPIs at a Glance (2014–2017, Cleaned)

| Metric | Value | Notes |
| --- | ---: | --- |
| **Total Revenue** | **$2,296,919.49** | `+14.85%` CAGR (`$484.0K` → `$733.2K`) |
| **Total Profit** | **$286,409.08** | `+23.54%` CAGR · **`12.47%` net margin** |
| **Orders / Units Sold** | **5,009 / 37,871** | `+74.1%` order growth (2014 → 2017) |
| **Customers / Markets** | **793 / 49 states (+DC)** | `604` City-State markets |
| **Average Order Value** | **$458.56** | Down `-13.0%` from `$499.45` (2014) |
| **Loss-Making Order Lines** | **1,870 (`18.71%`)** | Total line-item losses: **`-$156,119.23`** |
| **Weighted Discount Rate** | **19.79%** | `$566,613.59` total discounts granted |

---

## Executive Highlights

- **The Discount Profit Cliff (`>20%`):** Orders discounted **0%–20%** (`8,601` lines) earned **`+$421,773` profit**. Orders discounted **above 20%** (`1,392` lines, `13.9%` of volume) lost **`-$135,364`**, wiping out **32.1%** of healthy gains. **96.8%** of `>20%` lines and **100%** of `50%–80%` lines lost money.
- **Peak Revenue ≠ Peak Profit:** **Q4 2017** sales rose `+18.6%` YoY (`$280.1K`), yet **profit fell `-28.0%` YoY** (`$27.4K` vs. `$38.1K`). November 2017 hit peak monthly sales (`$118.4K`) at `8.18%` margin vs. December 2016's `18.44%` margin.
- **Geographic Polarization:** **California + New York** deliver `33.5%` of sales and **`52.5%` of profit**. All **10 loss-making states** (`TX, OH, PA, IL, NC, CO, TN, AZ, FL, OR`; **`-$98.2K` combined loss**) carry average discounts of **`28.4%`–`39.0%`**.
- **Category & Product Mix:** **Technology** drives `50.8%` of profit (`17.4%` margin) and **Office Supplies** `42.8%` (`17.0%`), while **Furniture** yields just `6.4%` (`2.49%` margin). **Tables (`-$17.7K`), Bookcases (`-$3.5K`), and Supplies (`-$1.2K`)** post net losses — and **3 of the Top 10 revenue products lose money**.
- **Data Cleaning Highlights:** Properly decoded Windows-1252 source bytes (eliminating 624 corrupt UTF-8 risk points), cleaned **427** NBSPs & **86** smart quotes, zero-padded **438** truncated Northeast postal codes, standardized **19,988** dates to ISO `YYYY-MM-DD`, removed **1** exact duplicate (`Row ID 3407`), verified & kept **7** legitimate split-quantity order lines, and flagged **32** `Product ID` collisions for master-data governance.

> Read the full client-ready report with complete tables, RFM analysis, static what-if discount cap scenarios, and a 90-day action plan: **[`docs/ANALYSIS_REPORT.md`](docs/ANALYSIS_REPORT.md)**

---

## Visual Overview

### 1. Monthly Revenue & Profit Trend (2014–2017)
![Monthly Revenue and Profit Trend](outputs/charts/01_monthly_revenue_profit_trend.svg)

### 2. Discount Impact: The Profit Cliff Above 20%
![Discount Profit Cliff](outputs/charts/04_discount_profit_cliff.svg)

### 3. Sub-Category Profitability vs. Revenue
![Sub-Category Profitability vs Revenue](outputs/charts/02_category_subcategory_performance.svg)

### 4. Regional Revenue, Profit & Category Matrix
![Regional Performance](outputs/charts/03_regional_performance.svg)

### 5. Top 10 Products by Revenue vs. Actual Profit
![Top 10 Products Revenue vs Profit](outputs/charts/05_top_products_revenue_vs_profit.svg)

### 6. Annual Growth & Quarterly Seasonality
![Annual Growth and Quarterly Seasonality](outputs/charts/06_quarterly_yoy_seasonality.svg)

### 7. Customer Segment & Shipping Mode Performance
![Segment and Ship Mode Performance](outputs/charts/07_segment_shipmode_matrix.svg)

---

## Repository Structure

```text
FUTURE_DS_01/
├── index.html                                   # Client-ready interactive executive dashboard (GitHub Pages root)
├── assets/
│   ├── dashboard.css                            # Responsive light/dark theme + print-to-PDF styles
│   └── dashboard.js                             # Live cross-filtering, interactive SVGs, What-If simulator & CSV export
├── Sample - Superstore.csv                      # Original raw dataset (read-only, Windows-1252, 9,994 rows)
├── package.json                                 # Zero-dependency npm scripts (analyze, verify, all)
├── README.md                                    # Project overview, submission links & visual summary
├── docs/
│   └── ANALYSIS_REPORT.md                       # Full client-ready executive report & 90-day roadmap
├── data/
│   ├── dashboard_data.js                        # Compact auto-generated bundle powering index.html offline & online
│   └── cleaned/
│       └── superstore_sales_cleaned.csv         # 9,993 validated UTF-8 rows + 11 engineered columns
├── scripts/
│   ├── clean_and_analyze.mjs                    # ETL cleaning, KPI/RFM/what-if analytics, SVGs & dashboard bundle
│   └── verify_outputs.mjs                       # Automated data quality & reconciliation suite (42 checks)
└── outputs/
    ├── kpi_summary.csv                          # Headline KPI scorecard
    ├── summary_metrics.json                     # Full structured JSON summary
    ├── cleaning_summary.csv                     # Step-by-step data cleaning counts
    ├── cleaning_audit_log.json                  # Detailed machine-readable audit log
    ├── dropped_rows_audit.csv                   # Exact removed record(s) with reasons
    ├── product_id_collisions_audit.csv          # 32 colliding Product IDs (governance finding)
    ├── yearly_performance.csv                   # Annual revenue/profit/YoY metrics
    ├── revenue_by_month.csv                     # 48-month trend + 3-month moving average
    ├── quarterly_yoy_seasonality.csv            # Q1–Q4 seasonality & YoY comparisons
    ├── performance_by_category.csv              # Category summary
    ├── performance_by_subcategory.csv           # All 17 sub-categories
    ├── performance_by_region.csv                # 4 US regions
    ├── performance_by_state.csv                 # All 49 jurisdictions (+DC)
    ├── region_category_matrix.csv               # 4 × 3 region-category breakdown
    ├── performance_by_segment.csv               # Consumer, Corporate, Home Office
    ├── performance_by_ship_mode.csv             # Ship modes & lead times
    ├── discount_impact_analysis.csv             # Exact discount-tier cliff table
    ├── discount_by_category.csv                 # Category × discount-band sensitivity
    ├── top_15_products_revenue.csv              # Top 15 products by revenue
    ├── top_15_products_profit.csv               # Top 15 products by profit
    ├── bottom_15_products_profit.csv            # Worst 15 profit-destroying products
    ├── customer_rfm_segments.csv                # RFM cohort summary (snapshot: 2017-12-31)
    ├── top_20_customers.csv                     # Top 20 customers by revenue with margin & RFM
    ├── what_if_discount_cap_scenarios.csv       # Static upper-bound discount-cap simulation
    └── charts/
        ├── 01_monthly_revenue_profit_trend.svg
        ├── 02_category_subcategory_performance.svg
        ├── 03_regional_performance.svg
        ├── 04_discount_profit_cliff.svg
        ├── 05_top_products_revenue_vs_profit.svg
        ├── 06_quarterly_yoy_seasonality.svg
        └── 07_segment_shipmode_matrix.svg
```

---

## How to Reproduce

**Prerequisites:** Node.js `>= 18.0.0` (zero external packages — no `npm install` needed).

```bash
# Run the full cleaning, analytics, SVG generation, and verification suite
npm run all

# Or run each stage independently:
npm run analyze   # Generates data/cleaned/, data/dashboard_data.js, outputs/*.csv, outputs/*.json, outputs/charts/*.svg
npm run verify    # Executes 42 data quality, reconciliation & dashboard bundle checks
```

### Using in Power BI, Tableau, or Excel
Import `data/cleaned/superstore_sales_cleaned.csv` directly:
- Encoding: **UTF-8**
- Dates (`Order Date`, `Ship Date`): **ISO `YYYY-MM-DD`**
- Set `Postal Code` column type to **Text** to preserve Northeast leading zeros (e.g., `06824`).
- Pre-engineered fields ready for slicing: `Order Year`, `Order Quarter`, `Order Month`, `Year-Month`, `Ship Days`, `Unit Price`, `Pre-Discount Sales`, `Discount Amount`, `Profit Margin %`, `Discount Band`, `Is Profitable`.

---

## Data Source & Notes
- **Dataset:** US `Sample - Superstore.csv` (classic public retail benchmark dataset, Jan 2014 – Dec 2017; Alaska & Hawaii not included).
- **Methodology & Caveats:** See Section 10 of [`docs/ANALYSIS_REPORT.md`](docs/ANALYSIS_REPORT.md) for product-ID collision handling, split-line retention rationale, and price-elasticity caveats on discount-cap projections.
