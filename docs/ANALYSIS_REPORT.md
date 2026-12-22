# Business Sales Performance & Profitability Analysis — US Superstore (2014–2017)

**Client-Ready Executive Report | Project: `FUTURE_DS_01`**  
**Prepared from:** `Sample - Superstore.csv` (Jan 3, 2014 – Dec 30, 2017 · 48 complete months · 9,993 cleaned order lines)  
**Reproducibility:** Zero-dependency Node.js ETL & verification pipeline (`npm run all` — 42/42 automated checks passing)

---

## 1. Executive Summary

Over the four-year period from **2014 to 2017**, US Superstore generated **`$2,296,919.49` in revenue** and **`$286,409.08` in profit** (**`12.47%` net margin**) across **5,009 orders**, **793 unique customers**, and **49 US jurisdictions** (48 contiguous states plus Washington, D.C.; Alaska and Hawaii are not present in this dataset).

Top-line growth is healthy (**`+14.85%` revenue CAGR** and **`+23.54%` profit CAGR**), accelerating sharply after a flat 2015 (`-2.78%` YoY). **However, headline growth hides a massive, preventable profit leak driven almost entirely by undisciplined discounting above 20%:**

- **One single pricing threshold explains nearly all margin destruction:** Orders discounted **0%–20%** (8,601 lines, 86.1% of volume) generated **`+$421,773.08` in profit**. Orders discounted **above 20%** (1,392 lines, just 13.9% of volume) lost **`-$135,364.01`** — erasing **32.1%** of all healthy earnings. **96.8% of order lines discounted >20% lost money**, and **100% of orders discounted 50%–80% (922 lines) were unprofitable.**
- **Revenue growth ≠ profit growth during peak periods:** In **Q4 2017**, revenue jumped **`+18.6%` YoY** (`$280.1K` vs. `$236.1K` in Q4 2016), yet quarterly **profit fell `-28.0%` YoY** (`$27.4K` vs. `$38.1K`). November 2017 hit the all-time monthly sales record (`$118.4K`) at just an `8.18%` margin, whereas December 2016 generated nearly double the profit (`$17.9K`, `18.44%` margin) on `$21.4K` *less* revenue.
- **Extreme geographic & category concentration:** Just two states — **California** and **New York** — represent **33.5% of sales** but **52.5% of total profit**. Conversely, **all 10 loss-making states** in the US (`TX, OH, PA, IL, NC, CO, TN, AZ, FL, OR`) share one common trait: **average discounts of `28.4%`–`39.0%`**. Combined, those 10 states lost **`-$98,234.68`**.
- **Category imbalance:** **Technology** (`36.4%` of sales) produces **`50.8%` of profit** (`17.4%` margin), and **Office Supplies** (`31.3%` of sales) produces **`42.8%` of profit** (`17.0%` margin). **Furniture** (`32.3%` of sales) yields just **`6.4%` of profit** (`2.49%` margin), dragged down by **Tables (`-$17,725`)** and **Bookcases (`-$3,473`)**.

### Headline KPI Scorecard

| KPI | Value | Context / Benchmark |
| --- | ---: | --- |
| **Total Revenue (Cleaned)** | **$2,296,919.49** | `$2,297,200.86` raw (`-$281.37` exact duplicate removed) |
| **Total Profit (Cleaned)** | **$286,409.08** | `$286,397.02` raw (`+$12.06` duplicate loss removed) |
| **Net Profit Margin** | **12.47%** | Range across years: `10.24%` (2014) to `13.43%` (2016) |
| **Revenue CAGR (2014–2017)** | **+14.85%** | `$484.0K` → `$733.2K` |
| **Profit CAGR (2014–2017)** | **+23.54%** | `$49.6K` → `$93.4K` |
| **Total Orders / Units** | **5,009 / 37,871** | `+74.1%` more orders in 2017 vs. 2014 (`969` → `1,687`) |
| **Average Order Value (AOV)** | **$458.56** | Declined `-13.0%` from `$499.45` (2014) to `$434.63` (2017) |
| **Unique Customers** | **793** | `$2,896.49` avg. 4-yr revenue/customer; top 20% = `48.1%` of sales |
| **Unique Product Names / IDs** | **1,850 / 1,862** | Top 20% of products = `76.8%` of sales (Pareto effect) |
| **Total Discounts Granted** | **$566,613.59** | `19.79%` weighted discount (`15.62%` simple line avg.) |
| **Loss-Making Order Lines** | **1,870 (18.71%)** | Total losses on negative lines: **`-$156,119.23`** |
| **Average Ship Lead Time** | **3.96 days** | `0.04d` Same Day · `2.18d` First · `3.24d` Second · `5.01d` Standard |

> **Bottom-line Opportunity:** Enforcing a disciplined **20% discount cap** (with manager sign-off exceptions only) represents a **static upper-bound upside of `+$219.2K` cumulative profit** (lifting margin from `12.5%` to `20.1%`, holding volume constant). Even capturing **25%–40%** of that gap after realistic price-elasticity churn delivers **`+$55K–$88K` in incremental profit** over a comparable 4-year base (~`$14K–$22K`/yr before growth) — without acquiring a single new customer.

---

## 2. Data Cleaning & Governance Audit

Rather than treating `Sample - Superstore.csv` as clean out of the box, the ETL pipeline ([clean_and_analyze.mjs](../scripts/clean_and_analyze.mjs)) decoded, profiled, standardized, deduplicated, and enriched all 9,994 raw records. Full logs are persisted in [cleaning_summary.csv](../outputs/cleaning_summary.csv), [dropped_rows_audit.csv](../outputs/dropped_rows_audit.csv), and [cleaning_audit_log.json](../outputs/cleaning_audit_log.json).

| Stage | Issue Detected | Action Taken | Impact / Count |
| --- | --- | --- | ---: |
| **Encoding** | Windows-1252 / Latin-1 single-byte encoding (naive UTF-8 creates `U+FFFD` corruption) | Decoded as `latin1` with explicit CP1252 punctuation mapping | **624** non-ASCII bytes decoded cleanly |
| **Text Hygiene** | Non-breaking spaces (`U+00A0`) & CP1252 smart quotes (`0x93`/`0x94`) inside `Product Name` | Replaced NBSP with ASCII space, normalized smart quotes to `"`, collapsed repeated spaces | **427** NBSPs, **86** smart quotes (**316** product rows cleaned) |
| **Postal Codes** | Excel/CSV numeric import stripped leading zeros in Northeast states (CT, MA, NJ, etc.) | Zero-padded 4-digit codes to 5-digit strings (`6824` → `06824`) | **438** rows repaired |
| **Dates** | Mixed US `M/D/YYYY` format | Parsed, calendar-validated, converted to ISO `YYYY-MM-DD`; computed `Ship Days` | **19,988** date fields standardized (**0** invalid, **0** `Ship < Order`) |
| **Exact Duplicates** | Row ID `3407` duplicates Row ID `3406` across all 20 business fields (`US-2014-150119`, `FUR-CH-10002965`) | Removed Row ID `3407` (logged in `dropped_rows_audit.csv`) | **1** row dropped (`-$281.37` sales, `+$12.06` profit adjustment) |
| **Split Lines** | 7 additional `Order ID + Product ID` pairs share order & SKU | **Verified & retained** — identical unit price, different quantities (split allocations/backorders) | **7** pairs retained & documented |
| **Master-Data Audit** | `Product ID` collisions (e.g., `FUR-CH-10001146` maps to two distinct chair names) | **Flagged, not silently merged**; product rankings grouped by `Product Name` | **32** IDs with >1 name; **16** names with >1 ID ([audit CSV](../outputs/product_id_collisions_audit.csv)) |
| **Feature Engineering** | Raw table lacks derived time, pricing, and margin dimensions | Added 11 analytical columns (`Order Year`, `Order Quarter`, `Year-Month`, `Ship Days`, `Unit Price`, `Pre-Discount Sales`, `Discount Amount`, `Profit Margin %`, `Discount Band`, `Is Profitable`, `Order Month`) | **9,993** clean rows exported to [superstore_sales_cleaned.csv](../data/cleaned/superstore_sales_cleaned.csv) |

Automated verification ([verify_outputs.mjs](../scripts/verify_outputs.mjs)) confirms **42/42 passing assertions**: exact row accounting (`9,994 = 9,993 + 1`), zero nulls/NBSPs/control chars/duplicates, valid ISO dates & 5-digit zips, valid numeric bounds, exact financial reconciliation across all 13 analytical summary CSVs, and exact row/revenue/profit reconciliation of the interactive dashboard bundle ([dashboard_data.js](../data/dashboard_data.js)).

---

## 3. Revenue Trends, Growth Drivers & Seasonality

![Monthly Revenue and Profit Trend](../outputs/charts/01_monthly_revenue_profit_trend.svg)

![Annual Growth and Quarterly Seasonality](../outputs/charts/06_quarterly_yoy_seasonality.svg)

### Annual Performance Table

| Year | Revenue | YoY Sales | Profit | YoY Profit | Margin % | Orders | Active Customers | AOV | Avg Disc % |
| :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **2014** | `$483,966.13` | — | `$49,556.03` | — | `10.24%` | `969` | `595` | `$499.45` | `15.82%` |
| **2015** | `$470,532.51` | `-2.78%` | `$61,618.60` | `+24.34%` | `13.10%` | `1,038` | `573` | `$453.31` | `15.56%` |
| **2016** | `$609,205.60` | `+29.47%` | `$81,795.17` | `+32.74%` | `13.43%` | `1,315` | `638` | `$463.27` | `15.47%` |
| **2017** | `$733,215.26` | `+20.36%` | `$93,439.27` | `+14.24%` | `12.74%` | `1,687` | `693` | `$434.63` | `15.65%` |

### Key Trend Insights

1. **Order-frequency expansion masks slowing customer acquisition & falling AOV:** From 2014 to 2017, **total orders jumped `+74.1%`**, while **active annual customers grew just `+16.5%`** and **AOV fell `-13.0%`** (`$499.45` → `$434.63`). Growth is healthy, but relies increasingly on smaller, more frequent repeat orders from existing accounts.
2. **Predictable Q3–Q4 revenue concentration:** Every single year, **Q4 is the largest quarter** (`$179.6K` in 2014 → `$280.1K` in 2017), driven by September back-to-business procurement and November–December holiday/year-end budget spend. **Q1** is consistently the trough (especially February).
3. **Warning sign — Q4 2017 profit compression:** While **Q4 2017 revenue rose `+18.6%` YoY**, **profit dropped `-28.0%` YoY** (`$38.1K` in Q4 2016 → `$27.4K` in Q4 2017; margin collapsed from **`16.15%` to `9.80%`**). **November 2017** broke the monthly revenue record (`$118.4K`) yet earned only **`$9.7K` profit (`8.18%` margin)** — nearly **46% less profit** than **December 2016** (`$17.9K`, `18.44%` margin on `$97.0K` sales).
4. **Only 2 of 48 months lost money overall:** **January 2015** (`-$3,281.01`, `-18.05%` margin at `17.79%` avg discount) and **July 2014** (`-$841.48`, `-2.48%` margin).

---

## 4. Category & Sub-Category Profitability

![Sub-Category Profitability vs Revenue](../outputs/charts/02_category_subcategory_performance.svg)

| Category | Sales | Share of Sales | Profit | Share of Profit | Margin % | Loss Rate % | Avg Disc % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Technology** | `$836,154.03` | `36.4%` | `$145,454.95` | **`50.8%`** | **`17.40%`** | `14.7%` | `13.2%` |
| **Office Supplies** | `$719,047.03` | `31.3%` | `$122,490.80` | **`42.8%`** | **`17.04%`** | `14.7%` | `15.7%` |
| **Furniture** | `$741,718.42` | `32.3%` | `$18,463.33` | **`6.4%`** | **`2.49%`** | **`33.6%`** | **`17.4%`** |

### Sub-Category Winners vs. Margin Drains

- **Profit Engines (Top 3 = `49.6%` of total company profit):**
  - **Copiers:** `$149.5K` sales, **`$55.6K` profit (`37.2%` margin, `0%` loss rate)** across just 234 units.
  - **Phones:** `$330.0K` sales (#1 sub-category by revenue), **`$44.5K` profit (`13.5%` margin)**.
  - **Accessories:** `$167.4K` sales, **`$41.9K` profit (`25.1%` margin, `7.9%` avg discount)**.
- **Zero-Loss Staples:** Five sub-categories — **Copiers, Paper (`43.4%` margin), Envelopes (`42.3%`), Art (`24.1%`), and Labels (`44.4%`)** — recorded **zero unprofitable order lines over four full years**.
- **Net-Loss Sub-Categories (combined `-$22,387.14` drag):**
  - **Tables:** `$207.0K` sales, **`-$17,725.48` loss (`-8.56%` margin)** — **63.6% of all Table order lines lose money** (`26.1%` avg discount).
  - **Bookcases:** `$114.9K` sales, **`-$3,472.56` loss (`-3.02%` margin, `47.8%` loss rate)**.
  - **Supplies:** `$46.7K` sales, **`-$1,189.10` loss (`-2.55%` margin)** — notably at a modest `7.7%` avg discount, signaling **base-pricing / COGS / vendor issues** (e.g., electric letter openers), not just discounting.
- **Hidden Watchlist:** **Machines** generates `$189.2K` in revenue yet only **`$3,385` profit (`1.79%` margin)** because of **`30.6%` avg discounting** (`38.3%` loss rate). **Binders** earn `$30.2K` net, but **40.3% of Binder lines lose money** (avg discount **`37.2%`**!).

---

## 5. Top-Selling Products vs. Profit-Destroying Traps

![Top 10 Products Revenue vs Profit](../outputs/charts/05_top_products_revenue_vs_profit.svg)

A classic business trap is rewarding sales teams solely on **top-line product revenue**. **3 of the Top 10 revenue products lose money outright, and a 4th breaks even (`$0`):**

| Rank | Product Name | Sub-Category | Sales | Profit | Margin % | Avg Disc % |
| :---: | --- | --- | ---: | ---: | ---: | ---: |
| 1 | Canon imageCLASS 2200 Advanced Copier | Copiers | `$61,599.82` | **`$25,199.93`** | `40.9%` | `12.0%` |
| 2 | Fellowes PB500 Electric Punch Plastic Comb Binding Machine | Binders | `$27,453.38` | **`$7,753.04`** | `28.2%` | `24.0%` |
| 3 | **Cisco TelePresence System EX90 Videoconferencing Unit** | Machines | `$22,638.48` | **`-$1,811.08`** | **`-8.0%`** | **`50.0%`** |
| 4 | **HON 5400 Series Task Chairs for Big and Tall** | Chairs | `$21,870.58` | **`$0.00`** | **`0.0%`** | `20.0%` |
| 5 | GBC DocuBind TL300 Electric Binding System | Binders | `$19,823.48` | `$2,233.51` | `11.3%` | `30.0%` |
| 6 | GBC Ibimaster 500 Manual ProClick Binding System | Binders | `$19,024.50` | `$760.98` | `4.0%` | `52.2%` |
| 7 | Hewlett Packard LaserJet 3310 Copier | Copiers | `$18,839.69` | **`$6,983.88`** | `37.1%` | `20.0%` |
| 8 | HP Designjet T520 Inkjet Large Format Printer - 24" Color | Machines | `$18,374.90` | `$4,094.98` | `22.3%` | `16.7%` |
| 9 | **GBC DocuBind P400 Electric Binding System** | Binders | `$17,965.07` | **`-$1,878.17`** | **`-10.5%`** | **`45.0%`** |
| 10 | **High Speed Automatic Electric Letter Opener** | Supplies | `$17,030.31` | **`-$262.00`** | **`-1.5%`** | `6.7%` |

### Worst 5 Profit-Destroying Products Overall ([full bottom-15 CSV](../outputs/bottom_15_products_profit.csv))

1. **Cubify CubeX 3D Printer Double Head Print** (Machines): `$11,100` sales, **`-$8,879.97` loss** (`-80.0%` margin, `53.3%` avg disc).
2. **Lexmark MX611dhe Monochrome Laser Printer** (Machines): `$16,830` sales, **`-$4,589.97` loss** (`-27.3%` margin, `40.0%` avg disc).
3. **Cubify CubeX 3D Printer Triple Head Print** (Machines): `$8,000` sales, **`-$3,839.99` loss** (`-48.0%` margin, `50.0%` avg disc).
4. **Chromcraft Bull-Nose Wood Oval Conference Tables & Bases** (Tables): `$9,918` sales, **`-$2,876.12` loss** (`-29.0%` margin, `28.0%` avg disc).
5. **Bush Advantage Collection Racetrack Conference Table** (Tables): `$9,545` sales, **`-$1,934.40` loss** (`-20.3%` margin, `35.0%` avg disc).

---

## 6. Regional, State, Segment & Shipping Performance

![Regional Revenue Profit and Category Mix](../outputs/charts/03_regional_performance.svg)

| Region | Sales | Sales Share | Profit | Profit Share | Margin % | Loss Rate % | Avg Disc % | Orders |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **West** | `$725,457.82` | `31.6%` | **`$108,418.45`** | **`37.9%`** | **`14.94%`** | **`9.9%`** | **`10.9%`** | `1,611` |
| **East** | `$678,499.87` | `29.5%` | `$91,534.84` | `32.0%` | `13.49%` | `19.4%` | `14.5%` | `1,401` |
| **Central** | `$501,239.89` | `21.8%` | `$39,706.36` | `13.9%` | **`7.92%`** | **`31.9%`** | **`24.0%`** | `1,175` |
| **South** | `$391,721.91` | `17.1%` | `$46,749.43` | `16.3%` | `11.93%` | `16.0%` | `14.7%` | `822` |

### State-Level Polarization: Pricing Discipline Explains 100% of Loss-Making States

- **Profit Powerhouses:** **California** (`$457.7K` sales, `$76.4K` profit, `7.3%` avg disc), **New York** (`$310.9K`, `$74.0K`, `5.5%` avg disc), **Washington** (`$138.6K`, `$33.4K`, `6.4%` avg disc), **Michigan** (`$76.3K`, `$24.5K`, `0.7%` avg disc, `0%` loss rate), and **Virginia** (`$70.6K`, `$18.6K`, `0.0%` avg disc, `0%` loss rate).
- **All 10 Loss-Making States (`-$98,234.68` combined loss = `34.3%` of total company profit!):** Every single unprofitable state has an average discount between **`28.35%` and `39.00%`**:

| State | Region | Sales | Net Loss | Margin % | Loss Rate % | Avg Discount % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| **Texas** | Central | `$170,188` | **`-$25,729`** | `-15.1%` | `49.3%` | `37.0%` |
| **Ohio** | East | `$77,977` | **`-$16,959`** | `-21.8%` | `44.4%` | `32.5%` |
| **Pennsylvania** | East | `$116,512` | **`-$15,560`** | `-13.4%` | `47.4%` | `32.9%` |
| **Illinois** | Central | `$80,166` | **`-$12,608`** | `-15.7%` | `51.8%` | `39.0%` |
| **North Carolina** | South | `$55,603` | **`-$7,491`** | `-13.5%` | `27.3%` | `28.4%` |
| Colorado, Tennessee, Arizona, Florida, Oregon | Mixed | `$204,957` | **`-$19,887`** | `-9.7%` | `32.9%–38.0%` | `28.9%–31.7%` |

- **Region × Category hotspot:** Out of all 12 Region × Category cells, **Central Furniture** is the **only unprofitable segment (`-$2,871.05`, `-1.75%` margin, `65.9%` loss rate, `29.7%` avg discount)**, while **East Furniture** barely breaks even (`1.47%` margin).

### Customer Segment & Shipping Mode

![Customer Segment and Shipping Mode Performance](../outputs/charts/07_segment_shipmode_matrix.svg)

- **Consumer** dominates volume (`50.6%` of sales, `2,586` orders) with the lowest margin (`11.55%`) and AOV (`$449.11`).
- **Corporate** provides steady scale (`30.7%` of sales, `13.03%` margin, `$466.41` AOV).
- **Home Office** is the smallest segment (`18.7%` of sales) yet delivers the **highest margin (`14.05%`) and highest AOV (`$472.36`)** — a prime expansion target.
- **Shipping Modes:** Margin varies modestly (`12.08%` Standard to `13.93%` First Class); **Same Day** (`5.3%` of orders, `0.04` days) carries similar net margin (`12.38%`), suggesting freight surcharges are reasonably recovered or bundled — though confirming actual carrier cost allocation outside `Profit` is recommended.

---

## 7. Deep Dive: The Discount Profit Cliff & What-If Cap Analysis

![Discount Profit Cliff](../outputs/charts/04_discount_profit_cliff.svg)

| Discount Tier | Line Items | Sales | Profit | Margin % | Loss Rate % | Discount Given |
| :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **0%** | `4,798` | `$1,087,908` | **`+$320,988`** | **`+29.51%`** | **`0.0%`** | `$0` |
| **10%** | `94` | `$54,369` | `+$9,029` | `+16.61%` | `4.3%` | `$6,041` |
| **15%** | `52` | `$27,559` | `+$1,419` | `+5.15%` | `32.7%` | `$4,863` |
| **20%** | `3,657` | `$764,594` | `+$90,337` | `+11.82%` | `13.7%` | `$191,149` |
| **30–32%** | `253` | `$117,439` | **`-$12,748`** | **`-10.86%`** | **`92.5%`** | `$50,940` |
| **40–45%** | `217` | `$121,903` | **`-$25,550`** | **`-20.96%`** | **`88.0%`** | `$82,100` |
| **50%** | `66` | `$58,919` | **`-$20,506`** | **`-34.80%`** | **`100.0%`** | `$58,919` |
| **60%** | `138` | `$6,645` | **`-$5,945`** | **`-89.46%`** | **`100.0%`** | `$9,967` |
| **70%** | `418` | `$40,620` | **`-$40,075`** | **`-98.66%`** | **`100.0%`** | `$94,781` |
| **80%** | `300` | `$16,964` | **`-$30,539`** | **`-180.03%`** | **`100.0%`** | `$67,855` |

### Category Sensitivity Note (from [discount_by_category.csv](../outputs/discount_by_category.csv))
- **Furniture** turns unprofitable even slightly above 20%: at **11–20%** margin is already thin (**`+3.15%`, `27.4%` loss rate**), and at **21–35%** it flips to **`-11.5%` (`94.0%` loss rate)**. Furniture effectively requires a **≤10%–15% discount cap**!
- **Office Supplies** & **Technology** stay healthy at **11–20%** (`+16.3%` and `+14.6%` margins respectively), but collapse at **51–80%** (`-119.3%` and `-125.5%`).

### Static What-If Discount Cap Simulation (Upper-Bound Directional Estimate)

| Policy Scenario | Affected Lines | Projected Profit | Profit Uplift ($) | Profit Uplift (%) | Projected Margin % |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Baseline (Actual)** | — | `$286,409` | — | — | `12.47%` |
| Cap discounts at **30%** | `1,166` (`11.7%`) | `$432,855` | `+$146,446` | `+51.1%` | `17.72%` |
| Cap discounts at **25%**\* | `1,392` (`13.9%`) | `$469,207` | `+$182,798` | `+63.8%` | `18.92%` |
| Cap discounts at **20%**\* | `1,392` (`13.9%`) | **`$505,560`** | **`+$219,151`** | **`+76.5%`** | **`20.09%`** |

> \*`25%` and `20%` affect the same `1,392` rows because the dataset contains no discrete discount tiers strictly between `20%` and `30%`.  
> **Important Analytical Caveat:** These figures assume **zero demand elasticity** (constant unit volume after raising net price). Real-world customers buying at 70–80% off are highly price-sensitive and may walk away. Still, *eliminating negative-margin sales* guarantees profit never drops below `$0` on lost orders — meaning the true business upside lies between eliminating the `-$135.4K` loss directly (by walking away from unprofitable deals) and capturing partial full-margin retention (**conservatively `$135K+` floor if simply declining loss-making lines** vs. replacing volume with higher-margin SKUs).

---

## 8. Customer Concentration & RFM Retention Analysis

Using snapshot date `2017-12-31`, customers were scored on **Recency, Frequency, and Monetary value (1–5 quintiles)** ([customer_rfm_segments.csv](../outputs/customer_rfm_segments.csv)):

| RFM Segment | Customers | Share | Sales | Sales Share | Profit | Avg Recency | Avg Orders |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Regular** | `296` | `37.3%` | `$529,711` | `23.1%` | `$45,483` | `96d` | `5.0` |
| **Champions** | `85` | `10.7%` | `$455,364` | `19.8%` | `$60,342` | `26d` | `9.9` |
| **At-Risk High-Value** | **`96`** | **`12.1%`** | **`$429,291`** | **`18.7%`** | **`$72,598`** | **`222d`** | **`7.9`** |
| **High-Potential Recent** | `107` | `13.5%` | `$410,655` | `17.9%` | `$55,376` | `27d` | `5.9` |
| **Loyal** | `97` | `12.2%` | `$279,406` | `12.2%` | `$29,972` | `54d` | `9.0` |
| **Dormant / Lost** | `112` | `14.1%` | `$192,493` | `8.4%` | `$22,638` | `511d` | `3.8` |

### Two High-Impact Customer Case Studies ([top_20_customers.csv](../outputs/top_20_customers.csv))
1. **#1 Revenue Customer is Unprofitable:** *Sean Miller (`SM-20320`, Home Office)* generated **`$25,043.05` in revenue** across 5 orders **but lost `-$1,980.74` (`-7.91%` margin)** — proof that account management must track *customer gross profit*, not top-line spend.
2. **#2 Revenue Customer is Dormant:** *Tamara Chand (`TC-20980`, Corporate)* generated **`$19,052.22` in sales and `$8,981.32` in profit (`47.14%` margin)**, yet **has not ordered since Nov 26, 2016** (`400+` days inactive!). Similarly, the **96 `At-Risk High-Value` accounts** generated **`$72,598` profit (25.3% of the entire company!)** and need immediate win-back outreach.

---

## 9. Actionable Recommendations & 90-Day Roadmap

| Priority | Action | Target Scope | Concrete Mechanism | Success Metric / Target | Timeline |
| :---: | --- | --- | --- | --- | :---: |
| **P0** | **Enforce Discount Guardrails** | All regions; start with **TX, OH, PA, IL, NC** | Hard cap in CRM/checkout: **≤15% on Furniture**, **≤20% on Tech & Office Supplies**; require VP approval for any exception >20% | Cut `>20%` order share from `13.9%` → `<2%`; recover `≥$100K` annual/run-rate loss drag | Days 1–30 |
| **P0** | **Reprice or Delist Chronic Loss SKUs** | **Tables, Bookcases, Supplies, CubeX 3D Printers, Lexmark MX611dhe** | Audit supplier COGS & freight on `Supplies` (losses occur at `7.7%` disc); raise list prices or switch to drop-ship/bundle-only for conference tables | Eliminate `-$22.4K` net loss in Tables/Bookcases/Supplies; raise Furniture margin from `2.5%` → `8%+` | Days 1–45 |
| **P1** | **Fix Peak-Season Promo Discipline** | Q4 campaigns (Sep–Dec) | Replace blanket `% off` Q4 promos with **tiered bundle incentives** (e.g., Copier + Paper/Accessories, Chair + Lamp) and **free Standard shipping thresholds** | Prevent repeat of Q4 2017 `-28%` profit drop; maintain Q4 margin `≥14%` | Pre-Q3 / Q4 |
| **P1** | **Re-Activate High-Value At-Risk Accounts** | **96 At-Risk High-Value** + **Tamara Chand (`TC-20980`)** + top profit `Dormant` | Launch personalized account-manager outreach with value-add service/bundle offers (not deep discounts); tie sales reps' commission to **gross profit**, not gross revenue | Reactivate `20%–30%` of the 96 at-risk accounts within 90 days | Days 15–90 |
| **P2** | **Double Down on High-Margin Growth Mix** | **Copiers, Accessories, Paper/Labels** & **Home Office segment** | Cross-sell zero-loss staples (`Paper`, `Envelopes`, `Labels`) into `Phones` & `Copiers` orders; build dedicated **Home Office** bundles (higher `14.05%` margin & `$472` AOV) | Lift net margin `+150–250 bps`; grow AOV back above `$475` | Days 30–90 |
| **P2** | **Remediate Product Master Data** | ERP / Catalog (`32` colliding `Product ID`s) | Assign unique immutable SKUs for all 32 colliding `Product ID`s (see [product_id_collisions_audit.csv](../outputs/product_id_collisions_audit.csv)); enforce UTF-8 & 5-digit text postal codes on export | `0` Product ID-to-Name collisions; accurate automated SKU inventory tracking | Days 30–60 |

---

## 10. Methodology, Limitations & BI Handoff

- **Dataset Scope:** Historical US retail transactions (`2014-01-03` to `2017-12-30`), 48 contiguous states + DC (**Alaska & Hawaii absent**).
- **Cost & Margin Definitions:** `Profit` is given directly in the source file; implied COGS + allocated fulfillment = `Sales - Profit`. `Pre-Discount Sales = Sales / (1 - Discount)`. True marketing CAC, return/refund records, warehouse storage costs, and supplier rebates are not present in this dataset and should be integrated in a live production BI model.
- **Product Aggregation Choice:** Because 32 `Product ID` values map to two distinct `Product Name` strings, product-level rankings aggregate by `Product Name` to prevent merging unrelated items.
- **What-If Modeling Caveat:** Discount-cap scenarios are first-order static bounds (volume held constant) and do not model price-elasticity churn. Before rolling out nationally, **A/B test a 20% discount cap in 1–2 loss-making states (e.g., Ohio or Illinois) for 60 days** and monitor order conversion alongside gross profit dollars.
- **Ready for Power BI / Tableau / Excel:** Load [superstore_sales_cleaned.csv](../data/cleaned/superstore_sales_cleaned.csv) directly into Power BI, Tableau, or Excel PivotTables — all dates are ISO `YYYY-MM-DD`, postal codes are preserved as 5-digit strings (import `Postal Code` as **Text**), and all 11 KPI/time helper columns are precomputed.
