# SoMeMetric 4.9.15: pre-publication validation report

Release tested: SoMeMetric 4.9.15, asset version `?v=90`. Audit date: 27 December 2026. Authors of the software: Snehasish Paul and Ashish Kumar. Contact: spaul.academic@gmail.com.

> **Note:** Although data retrieval has been tested, users are advised to verify all retrieved data against the original sources before use.

This report records what was tested, with which inputs, what was expected, what was obtained and how the values were checked against the original sources. It separates features that were validated against live services from those that could be exercised only with test doubles or not at all, because they need credentials or an environment that was not available. Live values change over time (citations and attention accrue daily), so the figures below describe the state of the sources on the audit date.

## 1. Scope and test environment

| Item | Value |
|---|---|
| Hosting used for testing | Python `http.server` serving the release folder under the sub-path `/somemetric/`, the same path layout as `https://paulmaababa2.github.io/somemetric/` (static files only, no server code, no rewriting) |
| Browsers | Chromium 156.0.8078.159 (desktop 1440 × 900 and mobile 390 × 844); Firefox 162.0.1. Safari/WebKit was not tested. |
| Automation | Playwright (Python), axe-core 4.10.2 for accessibility |
| Unit test runner | Node.js, `node tests/run_tests.js` (also run by `.github/workflows/tests.yml` on Node 22) |
| Reference statistics | NumPy 1.26.4, SciPy 1.14.1, statsmodels 0.14.4 |
| Live sources contacted | Dimensions Metrics API, public Dimensions badge record, Altmetric badge data, ORCID public API, Wikidata, Elsevier (Scopus) APIs, Crossref REST API, DataCite, DOAJ |
| Credentials available | None (no Dimensions Analytics key, no Elsevier key or institution token, no Altmetric API key) |

## 2. Summary of results

| Area | Tests | Result |
|---|---|---|
| Unit suite (statistics, parsers, identifiers, exports, wiring) | 6,590 | 6,590 passed |
| Statistical cross-validation on 1,000 real DOIs | 54 quantities | 54 passed (largest relative difference 4.6 × 10⁻⁹) |
| Live value audit against the source APIs | 288 values | 0 differences |
| Badge and record cross-check (40 DOIs) | 40 | 40 consistent |
| Crossref metadata cross-check (40 DOIs) | 37 with a Crossref record | year 37/37, journal 34/37 (3 differences explained) |
| ORCID and Scopus identity probes | 8 Author IDs, 8 organisations | all as expected (keyless routes) |
| Journal (ISSN) route, live | 1 journal, 79 articles | list complete; 15/15 sampled values match |
| Failure handling (blocked providers, invalid keys) | 18 | 18 passed |
| Session, export and clear-data | 8 | 8 passed |
| Browser walk-throughs and layout (Chromium) | 29 + 156 + 48 + 73 + 116 + 174 | all passed |
| Firefox smoke test | 29 | 29 passed |
| Accessibility (axe-core, 14 pages) | 14 pages | 0 serious or critical violations |
| GitHub Pages static checks | 12 | 12 passed |
| Issues found in this audit | 3 | 3 corrected, regression passed |

Status labels used below: **Passed (live)** = checked against a live source; **Passed (offline)** = checked with saved records, fixtures or test doubles; **Partial** = only part of the route could be tested; **Not tested** = no means of testing in this environment.

## 3. Data retrieval and source validation

### 3.1 Single DOI and bulk DOI

| Test | Input | Expected | Actual | Status |
|---|---|---|---|---|
| Single-DOI profile | 10.1007/s11192-021-03948-5 and others in the smoke suite | Dimensions citations, FCR, RCR; Altmetric score and sources; provenance table | Values shown with provenance; equal to the Metrics API and badge data | Passed (live) |
| Live value audit | Sample of DOIs, 288 values (citations, recent citations, FCR, RCR, Altmetric score, source counts, Mendeley) | Each value equals the value fetched directly from the source | 0 differences | Passed (live) |
| Bulk run, 1,000 DOIs | Real 1,000-DOI set | Order preserved, no value attached to another DOI, found/not found statuses identical to direct calls | As expected; statistics then computed on this set (section 4) | Passed (live) |
| Bulk run up to 5,000 DOIs | Mock Dimensions search of 5,000 records and the earlier 5,000-DOI live audit (39,778 values) | Limit enforced, split exports | 9/9 mock checks; earlier live audit differences limited to live changes at Altmetric | Passed (live earlier; mock now) |
| Exported values equal displayed values | Excel full workbook, table tab, session JSON | Identical values | Identical | Passed |
| SICI-style DOIs (containing `<`, `>` and `;`) | 5 DOIs such as 10.1130/0091-7613(1994)022<0665:LCFVTW>2.3.CO;2 | DOI kept whole; values equal the Metrics API | Before the fix the DOI was cut at `<` and reported as not indexed. After the fix, citations 0, 4, 5, 21 and 18, equal to the Metrics API | Corrected, Passed (live) |
| Non-existent DOI | 10.9999/somemetric-test-nonexistent | "Please check the DOI", no values | As expected | Passed (live) |

### 3.2 Bibliographic metadata against Crossref

Crossref is not an indicator source in SoMeMetric; it was used here as an independent reference. For a sample of 40 DOIs (20 from an ORCID record, 20 from the bulk set), 37 have a Crossref record. The publication year agrees for 37 of 37 and the journal for 34 of 37. The three differences are not errors: 10.4337/9781802207309.00032 and 10.7551/mitpress/9445.003.0021 are book chapters, for which Dimensions gives no journal while Crossref gives the book title; 10.1002/asi.21662 appears under the current name of JASIST in Dimensions and under its 2011 name in Crossref. The other three DOIs (10.48550/arXiv…) are registered with DataCite, not Crossref. Status: **Passed (live)**.

### 3.3 Journal (ISSN) route without a Dimensions key

| Test | Input | Expected | Actual | Status |
|---|---|---|---|---|
| Journal record | ISSN 0022-0418, 2023–2023, limit 200 | Journal of Documentation, Emerald (MCB UP), ISSNs 0022-0418 and 1758-7379 | As expected; same title, publisher and ISSNs as Crossref `/journals/0022-0418` | Passed (live) |
| Article list | Same | All journal articles registered for 2023, no duplicates | 79 DOIs listed; Crossref reports 79 journal articles for the window; none missing, none extra, 79 unique | Passed (live) |
| Article metrics | 15 DOIs of the window | Citations, recent citations and FCR equal the Metrics API | 15 of 15 equal | Passed (live) |
| Totals | Same | Sum and median consistent with the article rows | 553 citations, median 6, h-index 13, g-index 17, consistent with the Individual_scores sheet | Passed |
| Source caption | Same | Caption names the source actually used | Before the fix it said the list came from the Dimensions Analytics API; now it names Crossref (DOI registration agency; DOI list only) | Corrected |

With a Dimensions key the record and list come from the Dimensions Analytics API through the relay; that route was tested only with a mock relay (section 5).

### 3.4 ORCID, Scopus Author ID and organisation routes

The Scopus and ORCID issues reported before this release were investigated against live records (see CHANGELOG, 4.9.15, `?v=89`). Root causes and corrections: Scopus Author IDs missing from the researcher's ORCID record could not be resolved (Wikidata P1153 to P496 added as a second link); counts on the author card covered only the first 200 works; merged and non-existent IDs were not distinguished; and works whose only DOI was the parent book's (ORCID `part-of`) were analysed as the book.

| Input | Expected (source) | Actual | Status |
|---|---|---|---|
| Scopus Author ID 7005115738 | ORCID 0000-0002-3764-0963 (ORCID record) | Resolved, author listed | Passed (live) |
| 57191861461 | ORCID 0000-0002-6126-1488 via Wikidata Q109562311 | Resolved via Wikidata | Passed (live) |
| 23667762100 | ORCID 0000-0003-0792-5973 via Wikidata Q15968368 | Resolved via Wikidata | Passed (live) |
| 55396590500 | Merged profile (Thelwall) | Reported as no longer in Scopus; ORCID record 0000-0001-6065-205X with 958 works | Passed (live) |
| 99999999999 | Does not exist | Reported as not found | Passed (live) |
| Organisation 60031101 | University of Cambridge (ROR 013meh722) | Resolved | Passed (live) |
| Organisation 60005248 | Johns Hopkins University (ROR 00za53h95) | Resolved | Passed (live) |
| Organisation 69999999 | Does not exist | "Scopus has no organisation" | Passed (live) |
| ORCID route in *Dimensions search*, 0000-0002-3764-0963 | 72 DOIs; 45 in Dimensions, 27 not indexed (direct Metrics API calls) | Before the SICI fix 40 found; after the fix 45 found, 27 not indexed | Corrected, Passed (live) |
| ORCID record DOI counts, three records | 82, 72 and 140 DOIs | Equal on the author page and in *Dimensions search* | Passed (live) |
| Invalid Elsevier key | HTTP 401 from api.elsevier.com | 401 reported to the user; author still found through ORCID; no Scopus values shown | Passed (live) |
| Keyed Scopus profile, documents and h-index | Needs a valid key and entitlement | Code paths exercised with mock answers only (artificial numbers, for example 60 documents and 900 citations, used solely to test parsing and display) | Partial (mock only) |

### 3.5 Zero, unavailable, restricted and failed

The portal distinguishes four states: a true zero from the source is shown as 0; a record that the source does not hold is shown as "not indexed" or "no attention recorded"; a route that needs a key is shown as "Skipped (no key)" or as restricted; a failed request is shown as "–" with the failure named in the provenance table and offered for retry. No route substitutes values from another provider. These states were checked in the failure tests (section 5.2) and in the exports.

### 3.6 Hard-coded or simulated data

A search of the release found no hard-coded indicator values presented as retrieved data. Saved records in `tests/fixtures/` are used only by the unit tests. The mock Elsevier and Dimensions answers used in this audit live outside the release and were used only to exercise code paths.

## 4. Statistical and analytical validation

The portal's statistics engine (`assets/stats.js`) was run in Node.js on the real 1,000-DOI set and on edge cases, and each result was recomputed independently with SciPy and statsmodels.

| Quantity | SoMeMetric | Reference | Relative difference |
|---|---|---|---|
| Citations: n, mean, SD | 1000, 5.989, 9.66594 | same | ≤ 1.8 × 10⁻¹⁵ |
| Citations: median, Q1, Q3 | 4, 1, 7 | same | 0 |
| Citations: skewness, kurtosis | 8.8600, 126.208 | same | ≤ 1.0 × 10⁻¹⁴ |
| Altmetric score: n, mean, median | 357, 9.784, 1.5 | same | ≤ 5.5 × 10⁻¹⁶ |
| FCR: n, mean, median | 998, 3.1316, 1.66 | same | ≤ 5.7 × 10⁻¹⁶ |
| Spearman ρ, citations–Altmetric (p) | 0.0991 (0.0614) | same | ≤ 1.0 × 10⁻¹⁵ |
| Spearman ρ, citations–Mendeley | 0.5578 | same | 2.0 × 10⁻¹⁶ |
| Pearson r, citations–recent citations | 0.99962 | same | 4.7 × 10⁻¹⁵ |
| Mann–Whitney U (p) | 133,312 (2.09 × 10⁻⁵) | same | ≤ 2.8 × 10⁻¹⁵ |
| Welch t (p) | 2.9850 (0.00299) | same | ≤ 8.9 × 10⁻¹⁴ |
| Kruskal–Wallis H (p) | 0.7861 (0.675) | same | ≤ 3.3 × 10⁻¹⁶ |
| OLS: R², adjusted R², F | 0.99943, 0.99943, 311,680 | statsmodels | ≤ 1.1 × 10⁻¹⁵ |
| OLS coefficients and SEs | 3 coefficients, 3 SEs | statsmodels | ≤ 2.9 × 10⁻¹² |
| OLS robust SEs | 3 SEs | statsmodels HC3 | ≤ 1.2 × 10⁻¹³ |
| Gini coefficient of citations | 0.5692 | independent | 2.0 × 10⁻¹⁶ |
| h-index, g-index | 25, 37 | independent | 0 |
| Shapiro–Wilk W | 0.43865 | SciPy | 4.6 × 10⁻⁹ |
| Wilson 95% interval | 0.3279–0.3872 | statsmodels | 0 |

All 54 quantities passed. The Shapiro–Wilk difference reflects a different approximation of the same algorithm and does not affect any reported digit.

Edge cases: empty input and all-missing input give n = 0 and no statistics; a single value gives no SD; all zeros are handled; text values are treated as missing; a constant variable or n = 3 gives no correlation (shown as unavailable, not 0); Mann–Whitney with one value in a group gives no U; collinear predictors in OLS give an explanatory message instead of numbers; the h-index of an empty set is 0; duplicates are counted as entered (h = 5 in the duplicate test); a single extreme outlier is handled without failure.

Existing reference fixtures were also re-run: `stats_reference.json` (1,311 checks), `lab_reference.json` (1,549 checks for the Analysis lab, including Bradford zones, Lotka's law, collaboration indices, Mann–Kendall with Sen's slope, Holm correction and count regression) and `lab_reference2.json`. Largest relative difference across the unit suite: 3.53 × 10⁻¹¹.

Charts and tables: the browser walk-throughs check that every chart is drawn from the same arrays as the adjacent table and that the Excel, CSV and JSON exports carry the same values as the screen (section 6). Interpretation notes in the Analysis lab state that correlations are associations, that older outputs have had longer to accrue citations, that outputs without an Altmetric record are treated as missing rather than zero, and that small samples give wide intervals.

## 5. API and technical validation

### 5.1 Endpoints, parameters and limits

| Source | Route in the portal | Authentication | Tested |
|---|---|---|---|
| Dimensions Metrics API | Citations, recent citations, FCR, RCR per DOI | None | Live |
| Dimensions public record (badge) | Title, authors, journal, date per DOI | None | Live |
| Dimensions Analytics API (DSL) | Search, journal record and list, ORCID search | Dimensions key, through the relay in `proxy/` | Mock relay; invalid key live through a local relay |
| Altmetric badge data | Attention score and source counts | None | Live |
| Altmetric details pages | Attention Score in Context, demographics | None, read through the relay | Saved pages in fixtures; not live in this audit |
| Altmetric API | Full record | User's own key | Not tested (no key) |
| ORCID public API | Works and identifiers | None | Live |
| Wikidata | Scopus Author ID and organisation ID links | None | Live |
| Elsevier (Scopus) APIs | Author, organisation, documents | User's key and, where required, institution token | Invalid key live (401); valid key mock only |
| Crossref REST API | DOI list of a journal without a Dimensions key | None | Live |
| DataCite, DOAJ | DataCite DOIs; DOAJ status | None | Live |

Pagination: ORCID work lists, Crossref journal lists (cursor) and Dimensions search (DSL `limit`/`skip`) were exercised; the journal test returned all 79 records and the 5,000-record mock search was read completely. Rate limits: Crossref answered HTTP 429 when requests were sent in parallel or quickly in this audit; the portal reads lists serially and retries. Altmetric details pages are read slowly through the relay to respect fair use.

### 5.2 Failure handling

Providers were blocked in the browser one at a time and then together.

| Scenario | Expected | Actual | Status |
|---|---|---|---|
| Dimensions blocked | Citations shown as "–", not 0; failure named | "–"; provenance "Dimensions record not reachable" and "Network / CORS block or rate limit"; Altmetric values still shown | Passed |
| Altmetric blocked | Score "–"; Dimensions values kept | As expected; provenance "Altmetric badge script blocked" | Passed |
| All providers blocked | Retrieval failure reported as such | Before the fix the page asked the user to check the DOI; now it states that the providers could not be reached and that this is a retrieval failure, not a missing record | Corrected, Passed |
| Invalid Elsevier key | Error reported; no Scopus values | HTTP 401 reported | Passed (live) |
| Invalid Dimensions key (relay) | Authentication failure reported; nothing listed | As expected | Passed |
| Page errors in all scenarios | None | None | Passed |

### 5.3 Credentials and CORS

No API key, token or secret is stored in the repository. Keys entered by a user are kept only in that browser's local storage (`sp_elskey`, `sp_elsinst`, `sp_dimkey`, `sp_dimproxy`) and can be removed with *Clear settings*. The relay reads its Dimensions key from the `DIMENSIONS_KEY` secret of the user's own Cloudflare Worker. Elsevier's CORS settings accept the key and token headers from a GitHub Pages origin, so Scopus needs no relay; the Dimensions Analytics API and Altmetric details pages do not allow browser calls and therefore need the relay. The relay script (`proxy/dimensions-worker.js`) is unchanged in this release.

## 6. Functional testing

Every page (Start, DOI profile, Bulk DOI analysis, Author metrics, Journal metrics, Identifiers, Compare journals, Dimensions search, Discover, Analysis lab, Watch list, Console, Methods & settings, About) was opened and its controls exercised by the walk-through suites: 156 navigation and control checks, 48 and 73 functional checks, 116 and 174 layout checks at desktop and mobile widths, plus suites for list modes (24 and 16), additional controls (25), the bibliographic and lab modules (32, 55, 39) and large bulk runs (43).

| Function | Result |
|---|---|
| Excel full workbook equals the screen (citations, FCR) | Passed |
| Table tab equals the screen | Passed |
| Session saved as JSON (3 results, version 4.9) | Passed |
| Session restored after reload with identical values | Passed |
| Invalid session file rejected ("Not a SoMeMetric session"), data kept | Passed |
| Clear data removes results and keeps settings | Passed |
| Clear settings removes stored keys | Passed |
| CSV, TSV, JSON, Markdown, HTML, RIS and BibTeX writers | Passed (unit suite) |
| Per-DOI, Book1 layout and Altmetric Excel sheets | Passed (no errors) |

## 7. Interface, accessibility and wording

axe-core 4.10.2 found no serious or critical violations on any of the 14 pages. The layout suites found no overlapping elements or horizontal overflow at 1440 px or 390 px. Performance at 1440 px: first contentful paint 500 ms, largest contentful paint 788 ms, cumulative layout shift 0.0008, 26 requests, about 2.1 MB; at 390 px LCP 496 ms and CLS 0.0001. A spelling check of 585 distinct words in `index.html` and 1,307 in the interface strings flagged only names, technical terms and code tokens. The design and colours were not changed in this audit.

## 8. GitHub Pages readiness

| Check | Result |
|---|---|
| All local references exist and are relative (work under `/somemetric/`) | Passed |
| `index.html`, `404.html` and `.nojekyll` present | Passed |
| Workflow `.github/workflows/tests.yml` runs the unit suite on Node 22 | Passed |
| No `localhost` URLs in the release | Passed |
| Pages URL in README, CITATION.cff, canonical and Open Graph tags | Passed |
| Single asset version `?v=90` across files; CITATION version 4.9 | Passed |
| No file over 25 MB; fewer than 100 files | Passed |
| Vendor libraries match their licences (Chart.js 4.4.1, SheetJS 0.18.5, JSZip 3.10.1) | Passed |
| Console errors and failed local requests in Chromium and Firefox | None |

The release was not tested on the real GitHub Pages host, because the public site still serves an earlier version until the files are uploaded. After upload, open https://paulmaababa2.github.io/somemetric/, refresh with Ctrl+F5 and confirm that the page source references `?v=90`.

## 9. Documentation and academic integrity

The Methods page, README and CHANGELOG were checked against the code: the indicator definitions (Dimensions citations, recent citations, FCR, RCR; the Altmetric Attention Score and its 23 sources), the formulas for the h-index, g-index, Gini coefficient and the statistical tests, and the attribution of every value to its provider. Software versions in CITATION.cff and the vendor licence file match the files shipped. The notice "Although data retrieval has been tested, users are advised to verify all retrieved data against the original sources before use." appears in the footer of every page, as the first item of the responsible-use list and at the top of the README.

## 10. Issues found and corrections

| No. | Issue | Correction | Verified by |
|---|---|---|---|
| 1 | DOIs in the SICI style (with `<`, `>`, `;`) were cut at `<` when read from ORCID records or pasted lists, so they were reported as not indexed | DOI patterns in `assets/core.js` and `assets/dimsearch.js` accept the SICI tail; ORCID identifiers are cleaned as whole fields | ORCID 0000-0002-3764-0963: 45 of 72 found, as by direct API calls; 5 SICI DOIs equal the Metrics API; list splitting unchanged |
| 2 | When every provider failed, the single-DOI page asked the user to check the DOI | `assets/ui.js` now reports a retrieval failure with each provider status | Failure tests 18/18 |
| 3 | Journal metrics without a Dimensions key said that the record and list came from the Dimensions Analytics API | `assets/entity.js` now names the source actually used | Live run on ISSN 0022-0418; unit test |
| 4 | Verification notice missing | Added to footer, responsible-use list and README | Unit tests |
| 5 | README upload step referred to `?v=71` and did not mention the hidden files | Updated to `?v=90`, `.nojekyll` and `.github` | Pages check |
| 6 | Scopus and ORCID route defects (before this audit, `?v=89`) | See section 3.4 | Live probes |

Test-harness note (not a defect of the portal): importing SciPy hung on the 48-core test machine until the BLAS thread count was set to 1.

## 11. Regression after the corrections

After corrections 1, 2 and 4 the complete set of suites was re-run on the release folder: unit suite 6,590/6,590; smoke 29/29 (Chromium) and 29/29 (Firefox); walk-through 156/156; functional 48/48 and 73/73; layout 116/116 and 174/174; bibliographic 32, lab 55, lab 4.9.9 39, bulk 43; per-DOI, Book1 and Altmetric sheets without errors; live value audit 288 values with 0 differences; badge cross-check 40/40; ORCID 40/40; identity probes as in section 3.4; failure handling 18/18; session 8/8; Dimensions ORCID route 45/27; SICI values equal; Pages checks 12/12; statistics 54/54; accessibility 0 serious or critical. Correction 3 (a caption text in `assets/entity.js`) was made afterwards; the unit suite (6,590/6,590), the Chromium smoke test (29/29), the Pages checks (12/12) and the live journal run were then repeated on the rebuilt package. No previously working function was affected.

## 12. Remaining limitations and dependencies

- **Keyed routes not live-validated.** Scopus author and organisation metrics (document counts, citation counts, h-index) need an Elsevier API key with the right entitlement and, off campus, an institution token; they were tested with mock answers and an invalid key only. The Dimensions Analytics API (search, journal record with a key, ORCID search by DSL) needs a Dimensions key and the relay; it was tested with a mock relay and an invalid key. The Altmetric API with a user's own key was not tested.
- **Relay-dependent pages.** Altmetric Attention Score in Context and the Mendeley and X demographics come from Altmetric's public details pages, which are not a documented API and may change without notice; the parser is tested against saved pages.
- **Coverage.** ORCID lists contain only the works a researcher has added. Wikidata links Scopus organisation IDs for only about 475 organisations. Dimensions does not index every DOI (27 of 72 in the ORCID example above).
- **Rate limits.** Crossref and Altmetric throttle fast requests; long runs are slowed on purpose.
- **Live change.** Citations and attention change daily, so a later run can differ from an earlier one without any error.
- **Not tested.** Safari/WebKit; the real GitHub Pages host before upload.

## 13. Deployment readiness

On the evidence above, the release is ready to be uploaded to GitHub Pages for the keyless routes (single and bulk DOI, journal by ISSN, ORCID and keyless Scopus identity resolution, statistics, Analysis lab, exports and sessions), all of which passed live or reference validation. The keyed Scopus, Dimensions Analytics and Altmetric API routes are implemented and handle errors correctly but could not be validated against live data without credentials, so they are not claimed as validated. After upload, a short check on the public URL (page source shows `?v=94`, one DOI profile loads, no console errors) is recommended.

## Addendum: 4.9.16 (`?v=91`), 27 December 2026

**Changes.** The ORCID iD mode was removed from Dimensions search, because without the Analytics API it could not retrieve publications; the tabs are now DOI, PMID and Keywords. Author analysis by ORCID iD remains on the Author metrics page, and the researcher filter under "More filters" remains for keyed searches. Keyword search previously showed only the web-app fallback when no key was saved. It now runs without a key: candidate DOIs are listed from Crossref in relevance order (with year, type and ISSN restrictions where set), only records whose title (or title and abstract) satisfies the query are kept (phrases, AND/OR/NOT, brackets and a trailing `*` are supported, with plural forms matched), and every value shown is then read from the Dimensions Metrics API, the Dimensions badge record and Altmetric. Records not indexed in Dimensions are left out and counted. Records matched only on the Crossref title whose Dimensions title does not match are also left out and counted; this safeguard was added after 10.1038/4681011a was found to carry the title "Bibliometrics: Love thy lab neighbour" in Crossref but "2010 Gallery: images of the year." in Dimensions. The global search bar now sends keywords to Dimensions search. When a saved key or relay fails, the toast and the results line state that the Analytics API request failed and that the keyless route was used. The keyless preview lists the filters that still need the key and relay.

**Live checks.** `altmetrics` (articles, 100 records) on the packaged build: 100 of 100 found in Dimensions, no duplicates, every title contains the term, and citations, recent citations and FCR equal the Dimensions Metrics API for 20 of 20 sampled DOIs. `"institutional repositories" AND India` (2020 to 2024): 7 DOIs, all within the range and all satisfying the query. DOI mode (3 of 3) and PMID 23903748 equal the Metrics API; Excel and CSV row counts equal the screen.

**Regression.** Unit tests 6,606 of 6,606; Dimensions search functional suite 16 of 16 (source and package); smoke 29 of 29 (Chromium) and 29 of 29 (Firefox); walk-through 156 of 156; functional suites 48 of 48 and 73 of 73; layout 116 of 116 and 174 of 174; bibliography, Analysis lab (including 390 px), bulk totals, per-DOI, Book1, Altmetric Excel, performance and rigour checks without errors; list filters 24 of 24 and 16 of 16; more filters 25 of 25; keyword DSL mock 27 of 27; 5,000-record mock 9 of 9; sessions 8 of 8; axe 0 violations. Three earlier test scripts were updated because they expected the removed ORCID tab or the DSL text in the keyless preview.

**Limits of the keyless keyword route.** Only DOIs registered with Crossref are found; full-text and concept searching, the Dimensions publication total and most filters (open access, fields of research, SDGs, organisations, countries, funders and others) need the Analytics API key and relay. At most 10,000 candidate records are scanned per search, so very broad queries may not be exhaustive. Crossref occasionally returns transient errors; these are retried, and a console line may appear.

## Addendum: 4.9.17 (`?v=92`), DJLIT keyword test, 27 December 2026

**Test.** Keywords without a key: `"institutional repositories"`, title and abstract, type article, ISSN 0974-0643 (*DESIDOC Journal of Library & Information Technology*; Crossref lists ISSNs 0974-0643 and 0976-4658, 1,190 records). The reference set was made independently by reading all 1,190 Crossref records of the journal and matching "institutional repository" or "institutional repositories" in the title or abstract.

**Finding and correction.** The 4.9.16 build returned 9 DOIs from 22 candidates. All 8 title matches were found, but records matching only in the abstract were missed, because the Crossref keyword index (both `query` and `query.bibliographic`) covers titles but not abstracts. From 4.9.17, when an ISSN is set and the journal has no more than 10,000 records within the selected years and type, every record of the journal is read and matched in the browser.

**Result after the correction.** The portal read 1,134 journal-article records and returned 18 DOIs, all found in Dimensions. 17 equal the reference set (none missed). The 18th, 10.14429/djlit.21521, writes "institutional-repositories" with a hyphen in its abstract; the reference pattern did not allow a hyphen, so the portal's match is correct. Times cited, recent citations and FCR equal the Dimensions Metrics API for 18 of 18 DOIs. One article is registered under two DOIs (10.14429/djlit.37.5.11723 and 10.14429/djlit.37.11723), and Dimensions holds both with different recent-citation counts (3 and 1); counts of articles should treat them as one.

**Regression.** Unit tests 6,609 of 6,609 (three new tests for the journal scan).

**Remaining limit.** Searches without a journal still use the ranked title index and can miss records that match only in the abstract.

## Addendum: 4.9.18 (`?v=93`), full re-check and the recurring failures, 27 December 2026

**Why problems kept returning.** Two separate causes were found.

1. *In the portal.* Requests to Crossref (used without a key only for the DOI list of a journal and the candidate DOIs of a keyword search) carried no contact address, so they went to Crossref's public pool: one list request a second, one at a time (Crossref, *Access and authentication*, updated October 2025). The portal paced them 350 ms apart. Throttled replies (HTTP 429) carry no CORS header, so the browser reported "Network / CORS block or rate limit", and a long throttle outlasted the retries; this was observed live during the re-check (DJLIT keyword search: 0 rows). Every Crossref request now carries `mailto=spaul.academic@gmail.com` (polite pool: three list requests a second, three at a time) and stays one at a time at least 400 ms apart. Headers confirmed `x-api-pool: public-array`, `x-rate-limit-limit: 1` before and `polite-array`, `3` after. Back-off on 429 and network errors (six attempts, pausing the whole host) was already in place and is unchanged.
2. *In the test environment, not the portal.* The sandbox was reset several times and cleared `/tmp` (local servers, mock relays, the packaged copy, a reference file and the Firefox browser files), which made some suites stop part-way. A single script now rebuilds the environment from the release ZIP before testing.

**External services from the GitHub Pages origin.** Dimensions Metrics API, Dimensions badge details, Altmetric, Crossref, ORCID, DataCite, DOAJ, ROR, Wikidata, Elsevier and World Bank: all HTTP 200 with CORS allowed for `https://paulmaababa2.github.io`.

**Static checks.** JavaScript syntax of every script: no errors; 22 local references in index.html: none missing; no duplicate element IDs; no banned words; 73 files including `.nojekyll` and `.github`.

**Full regression on the packaged build (`?v=93`).** Unit 6,610 of 6,610; statistics 54 of 54 against SciPy/statsmodels (largest relative difference 4.64e-09); GitHub Pages checks 12 of 12; smoke 29 of 29 in Chromium and in Firefox; walk-through of every page 156 of 156; functional 48 of 48 and 73 of 73; layout 116 of 116 and 174 of 174; bibliography, Analysis lab (including 499 and 390 px), bulk totals, per-DOI, Book1, Altmetric Excel, performance and rigour: no errors; list filters 24 of 24 and 16 of 16; more filters 25 of 25; 5,000-record mock 9 of 9; keyword mock 27 of 27; Dimensions search 16 of 16; failure handling 19 of 19; sessions 8 of 8; axe: no violations.

**Live retrieval.** Journal tab, ISSN 0022-0418, 2023: 79 DOIs, identical to Crossref; 15 of 15 sampled values equal the Metrics API. Keyword `altmetrics`, 100 records: all in Dimensions, all titles contain the term, 20 of 20 values equal. DJLIT `"institutional repositories"`: 18 DOIs, identical to an independent full read of the journal's 1,190 records (hyphenated forms now included in the reference), 18 of 18 values equal.

**Not tested.** Safari/WebKit; the public GitHub Pages address before upload; keyed Dimensions, Altmetric and Scopus routes with genuine credentials.


## Addendum: 4.9.19 (`?v=94`)

Issues reported: (1) the bulk results did not give all the Altmetric parameters that the single-DOI page gives; (2) the single-DOI download of the 23 indicators came out vertically (one row per indicator, with a Note column).

Cause: the "Individual scores" table, its Excel and CSV downloads and the `Individual_scores` workbook sheet used a short column list (five Altmetric sources plus Mendeley). The other bulk sheets (`Indicators`, `Per_DOI_with_total`, `All_DOIs_total`, `Per_DOI_profile`) already held all 23.

Change: the column list now reads the shared `ALT_SOURCES` list, adding mentions, accounts, all 23 sources and Mendeley, CiteULike and Connotea readers. No other screen, colour or layout was changed.

Change (2): the single-DOI "Altmetric indicators: all 23 sources" downloads (Indicators (CSV) and the table's Excel, CSV, JSON, TSV, ODS and Markdown buttons) now write one horizontal row: DOI, title and one column per indicator, without the notes. The table on screen keeps its three columns. Downloads of every other table are unchanged.

| Check | Result | Status |
|---|---|---|
| Unit tests | 6,613 of 6,613 (three new tests on the 23 sources in bulk rows, totals and the screen table) | Passed |
| Live bulk run, five DOIs | 44 columns on screen and in Excel; none of the 23 source labels missing; CSV 45 fields (row-check column included) | Passed |
| Bulk values against `Per_DOI_with_total` | 240 of 240 equal | Passed |
| Bulk against single-DOI page (10.1038/nature12373) | 23 of 23 source counts equal | Passed |
| Single-DOI 23 indicators download (10.1038/nature12373, 10.1108/jd-12-2021-0241) | Excel and CSV: 1 data row, 35 columns (DOI, title, 33 indicators), no Note column, every value equal to the screen | Passed |
| Layout | No page overflow at 1440 px or 390 px; table scrolls in its own container; no "undefined" or "NaN" | Passed |
| Full regression on the packaged copy | Smoke 29/29 (Chromium and Firefox), walk 156/156, functions 48/48 and 73/73, layout 116/116 and 174/174, pages 12/12, statistics 54/54, list modes 24/24 and 16/16, keyword and journal checks 25/25, 27/27, 9/9, 16/16, failure handling 19/19, session 8/8, accessibility scan 0 errors, bulk 410, per-DOI, Book1 and Altmetric Excel runs without errors | Passed |
| Live values | Altmetric keyword set 20/20 and DJLIT 18/18 equal to the Metrics API | Passed |

