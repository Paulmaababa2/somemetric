# SoMeMetric 4.9: Research Impact Analytics with Dimensions and Altmetric

Live application: https://paulmaababa2.github.io/somemetric/  

Designed and developed by Snehasish Paul and Ashish Kumar. © 2026 SoMeMetric. All rights reserved, subject to the approved software licence.

A static, subscription-free workbench that retrieves research-impact indicators for any DOI from two providers only: **Dimensions** (times cited, recent citations, Field Citation Ratio, Relative Citation Ratio) and **Altmetric** (the Altmetric Attention Score as published by Altmetric, all 23 attention sources, Mendeley readers and Altmetric's own journal context). The public Dimensions record, DataCite (DataCite DOIs only) and ORCID are used for bibliographic metadata and identifiers only, and DOAJ for journal facts (APC, licence); none of them contributes an indicator. Every request runs in the user's browser; no server, database or login is required, and each value is recorded with its provider and retrieval time.

Release notes, audits and the history of each version are in [CHANGELOG.md](CHANGELOG.md).


> Note: Although data retrieval has been tested, users are advised to verify all retrieved data against the original sources before use.

## Pages
- **Start**: a plain-language entry page with the four main tasks (one publication, a list of DOIs, an author, a journal), shortcuts to the Analysis lab, dataset builder, comparison and saved sessions, an outline of a typical session and notes to read before starting.
- **Dimensions search**: DOI, PubMed ID (PMID) or keyword searches with values from Dimensions (see the section below).
- **Global search bar**: accepts a DOI (opens the output profile), one or more PMIDs (Dimensions search), a list of DOIs (opens Bulk DOIs), an ORCID iD (Author metrics), an ISSN (Journal metrics) or keywords (Dimensions search).
- **Author metrics**: works retrieved from the public ORCID record, with year range and cap. Overview tab with h-, g- and i10-index, m-quotient, mean and median FCR, share of outputs with FCR of at least 1 and 2, uncited share, Altmetric coverage, sum, median and highest Altmetric Attention Score, and Mendeley, news, policy, Wikipedia and X counts from Altmetric, author position (sole, first, middle, last), co-authors, venues, outputs by year and ORCID affiliation history. Extra Excel sheets: Author_indicators, Author_by_year, Coauthors, Venues, Affiliations_ORCID, ORCID_works.
- **Journal metrics**: ISSN or title; the journal record and a year-stratified article list from the Dimensions Analytics API (key and relay), DOAJ record (APC, licence, review process, time to publication), and the sampled articles analysed through the full pipeline: citations per paper, median, recent citations, window h- and g-index, FCR, uncited share, Gini, top authors, and a **Journal attention (Altmetric)** panel: share of articles tracked by Altmetric, mean, median and highest Attention Score, mentions by each of the 23 sources, the ten most-mentioned articles with their percentile in the journal, and, through the relay, Altmetric's own figures for the journal (number of outputs Altmetric has tracked from it and their mean Attention Score). These are cumulative citation indicators for the sample and are not the Journal Impact Factor or CiteScore.
- **Altmetrics analysis** (tab in every bulk, author and journal analysis): per-source coverage of the Altmetric score, the 23 Altmetric sources, total mentions and Mendeley readers, share with at least one event, total, mean, median of non-zero values, top-10% share, Gini, Spearman correlation with citations, median citations with and without the event, attention by publication year, a written interpretation and a list of methodological cautions. Exported as the Altmetrics_analysis sheet.
- **Output profile**: one DOI; APA 7 reference, the Altmetric donut beside the Dimensions citation count and FCR, KPI strip, Dimensions citation indicators, Altmetric attention, all 23 Altmetric indicators, **Journal attention: Altmetric Attention Score in Context** (rank and percentile among all outputs, outputs from the same journal, outputs of similar age and outputs of similar age from the same journal, with the journal's mean Attention Score, exactly as on the Altmetric details page; needs the relay), figures, and a data-provenance table. Downloads: Excel, CSV, TSV, flat JSON and raw JSON.
- **Bulk DOIs**: up to 5,000 DOIs (paste, or upload .txt/.csv/.ris/.bib). A ten-worker per-DOI pipeline (bibliographic metadata from the public Dimensions record) with per-host rate limiting, 429 back-off, live per-provider tallies, ETA, Stop and Retry-failed. Tabs: Summary (with a suggested methods paragraph), Figures (12 publication figures), Statistics (descriptives, Spearman matrix with p-values, h/g-index, Gini), Data table (core, bibliographic, citations, attention and journal-context views, sorting, filter), Coverage and log, Export (all formats, see below).
- **Build a dataset**: the works with a DOI on an ORCID record, with a year range, sent directly to the workbench. Topic, journal and institution sets come from *Dimensions search* or from a DOI list exported from Dimensions or Altmetric Explorer.
- **Compare outputs**: up to six DOIs on a log-scaled radar chart, table and Excel file.
- **Live watchlist**: snapshot history, deltas, sparklines, optional auto-refresh, Excel time series.
- **API console**: query any provider for a DOI, view the raw JSON and copy ready-made curl, Python and R snippets; live connectivity test of all providers.
- **Method and settings**: optional contact e-mail, optional Altmetric key, Dimensions relay and key, Elsevier key and institution token, figure palette (Okabe-Ito, Paul Tol, greyscale) and export resolution (300, 600 or 1200 dpi); full data dictionary.
- **Analysis lab**: statistical analysis after retrieval, available as a tab in every Bulk DOIs, Author and Journal analysis and as a separate page that also accepts an uploaded SoMeMetric workbook, any CSV/XLSX table or a session file. Analyses: descriptive statistics (with 95% CI, skewness, kurtosis, zero share, optional grouping); Spearman and Pearson correlation with Fisher-z confidence intervals; Mann–Whitney U (tie- and continuity-corrected) with rank-biserial r and Welch t with Hedges g; Kruskal–Wallis with epsilon squared and Dunn post-hoc tests (Holm correction); chi-square with Yates correction, Fisher exact test, Cramér's V and odds ratio; OLS regression with HC3 robust standard errors, VIF and percentage-change interpretation for log outcomes. Added in 4.9.3: distribution and inequality (Gini coefficient with seeded 1,000-resample bootstrap CI, small-sample corrected Gini, top 1%, 10% and 20% and bottom 50% shares, Lorenz curve, optional comparison of groups); coverage of indicators (share of records above zero with Wilson 95% CI, optionally by group); correlation matrix (Spearman or Pearson, Holm-adjusted p-values, heatmap); trend over publication years (Mann–Kendall test with tie and continuity correction, Kendall's τ, Sen's slope with its 95% CI, median with interquartile band); count regression (negative binomial NB2 or Poisson by maximum likelihood, incidence rate ratios with 95% CI and forest plot, overdispersion α with a likelihood-ratio test against Poisson, McFadden pseudo-R², AIC and BIC, Pearson dispersion). Optional subsetting, automatic methodological cautions, a report-ready sentence, one or more figures and a CSV for every result. Every figure downloads as PNG (300 or 600 dpi) or TIFF (RGB, PackBits compression, resolution stored in the file), at the default size or at journal column widths of 7, 5.5 or 3.5 inches. The analysis log is exported as the Analysis_log sheet, and *All results (Excel)* writes one workbook with the log, one sheet per analysis and the data behind each figure. The statistics engine (assets/stats.js) was validated against SciPy 1.14 and statsmodels on 237 quantities (maximum relative difference 3.5e-11). The 4.9.3 methods were validated on 130 further cases and 1,302 quantities (tests/build_lab_fixtures.py, fixture tests/fixtures/lab_reference.json): negative binomial and Poisson coefficients, standard errors, α, log-likelihoods, AIC, BIC and pseudo-R² against statsmodels 0.14 (largest relative difference 8e-10), Sen's slope and its interval against scipy.stats.theilslopes, Wilson intervals against statsmodels proportion_confint, Holm-adjusted correlation p-values against statsmodels multipletests, and Gini, shares and the Mann–Kendall statistic against independent Python implementations. Added in 4.9.4: bibliographic records (authors, year, title, journal or source title, volume, issue, pages, publisher, type and DOI for every record, sortable by any indicator); journal analysis (records, share and cumulative share per journal, Bradford zones with zone multipliers and a Bradford curve, first and last year, total, mean and median citations, h-index within the set, share of records with attention); author analysis (full and fractional counts, first-author records, full and fractional citations, h-index within the set, journals, years and co-authors, Lotka's law with the Pao least-squares exponent and a Kolmogorov–Smirnov test, collaborative index, degree of collaboration, collaboration coefficient and modified collaboration coefficient). Journal and author fields are taken from the Dimensions record for retrievals and detected automatically in uploaded Scopus and SoMeMetric exports. The *All results (Excel)* workbook includes a Bibliographic_records sheet.
- **Verify with Dimensions** (tab in every bulk, author and journal analysis, and a button on each output profile): re-queries the public Dimensions Metrics API at the moment of checking and compares times cited, recent citations, FCR and RCR with the retrieved values. Each row links to the Dimensions details page, the raw API JSON and a Dimensions search. Rows are classed as identical, updated since retrieval, lower than retrieved, differing, or not in Dimensions; the results download as CSV and are added to the Excel workbook as the Dimensions_verification sheet.
- **Scopus Author and Organization ID** (Scopus-only since 4.9.5): Scopus Author ID, Scopus Organization (Affiliation) ID and Scopus exports (CSV, RIS or BibTeX); the DOIs found are passed to Bulk DOIs for Dimensions and Altmetric indicators (see the section below).
- **About & citation**: credit, licence statement, responsible-use guidance and disclaimer, and the citation in APA 7 and BibTeX.

## Scopus and ORCID: what works with and without a key

**Scopus Author ID.** Without an Elsevier key, Scopus only confirms whether a profile with that ID exists; it gives no name, counts or documents. SoMeMetric therefore checks the ID with Scopus, then looks for the public ORCID record that lists it and, if none does, for a Wikidata item that links the Scopus Author ID (P1153) to an ORCID iD (P496). The works on that ORCID record are then analysed with Dimensions and Altmetric. An ID that Scopus no longer holds (usually a merged profile) is flagged as such, and an ID that neither Scopus nor any open record knows is reported as not found.

**Scopus Organization ID.** Without a key, Scopus confirms the ID but gives no name. Wikidata links only a few hundred Scopus Organization IDs (P1155) to ROR, so for most organisations the name shown on the Scopus affiliation page has to be typed into *Organisation name*; SoMeMetric then traces it in ROR (name variants, city, country, GRID, ISNI) and counts the researchers who name it on ORCID.

**With an Elsevier key.** Enter the key, and the institution token if your library has one, under *Methods & settings* and press *Test Scopus access*. Profile counts, the Scopus h-index and document lists need both a key and a Scopus entitlement (your institution's network or VPN, or the token). If the profile view is refused but Scopus Search is allowed, the documents are still listed and the profile counts are left blank with a note. If every request is refused, the keyless route above is used and the reason is shown.

**Author by ORCID iD.** The *Author metrics* page reads the public ORCID record and analyses every work with its own DOI. A chapter or encyclopedia entry that lists only the DOI of the book it belongs to (marked "part-of" on ORCID) is left out and counted, because the book's citations and attention are not the author's.

## Dimensions search (DOI, PMID, keywords)
The **Dimensions search** page takes every value it shows from Dimensions (and Altmetric for the attention columns). Without a Dimensions API key, only the candidate DOIs of a keyword search come from another service, the DOI registration agency Crossref.

| Mode | Dimensions service | Key needed | What is returned |
| --- | --- | --- | --- |
| DOI (single or list, up to 5,000) | Metrics API `metrics-api.dimensions.ai/doi/{doi}` | No | Times cited, recent citations (two years), FCR, RCR, link to the Dimensions record |
| PubMed ID (single or list, up to 5,000) | Metrics API `metrics-api.dimensions.ai/pmid/{pmid}` | No | As above; PMIDs may be pasted as numbers, `PMID: …` or PubMed links |
| Keywords | Analytics API (DSL v2), `search publications in … for "…"` | Yes, plus relay | Title, year, source, authors, type, open access, times cited, recent citations, FCR, RCR, Altmetric score, up to 5,000 records |
| Keywords, without a key | Candidate DOIs from the Crossref bibliographic search (`api.crossref.org/works?query.bibliographic=…`), or every record of the journal when an ISSN is set (up to 10,000 records); a DOI is kept only when the keywords match its title, or title and abstract; then the Metrics API and badge record of each kept DOI | No | Times cited, recent citations, FCR, RCR, title, year, source and the Altmetric score of each matched DOI that Dimensions indexes |

When a relay is configured, DOI and PMID lists are also answered by the Analytics API, which adds titles, years and sources.
The Analytics API sends no CORS headers, so a browser cannot call it directly (a request from the page fails with *Failed to fetch*).
`proxy/dimensions-worker.js` is a relay of about fifty lines that forwards only the two Dimensions endpoints; `proxy/README.md`
explains how to deploy it as a free Cloudflare Worker and how to obtain a key. Without a key, a keyword search runs through the keyless route in the table, which
supports phrases in double quotes, AND, OR, NOT, brackets and a trailing `*`; terms side by side must all match, and plural forms are matched. It covers
Crossref DOIs only, cannot search full text or concepts, gives no Dimensions publication total, and applies only the year, type, ISSN, source title and
times-cited filters (the others are reported as not applied). For a search answered entirely by Dimensions, run it in the Dimensions web app and import its CSV export.
Author-level analysis by ORCID iD is on the *Author metrics* page. Results open with summary indicators (times cited, h-index of the set, median FCR, share above the
field average, mean RCR), two figures and a sortable table, and download as CSV or as an Excel workbook (records, summary, by year, FCR distribution).

## Design
Version 3.5 uses a white and cool-grey interface with a deep indigo navigation bar, Roboto type and a hexagon-and-pulse logo whose six coloured segments stand for indicator families. Figure palettes remain colour-blind safe (Okabe–Ito) or greyscale. The Start page offers four task cards (one publication, a list of DOIs, an author, a journal) and quick actions for the Analysis lab, dataset builder, comparison and saved sessions.

## Speed
Dimensions (metrics and the public record) and Altmetric are queried per DOI by ten workers with per-host rate limits. Most of the time is spent waiting for provider servers.

## Comparing several journals (for example, all LIS journals)

Journal metrics has two modes. *One journal* analyses a single title in depth. *Several journals (compare)* accepts up to 60 journals, one per line, as ISSNs or exact titles. The list can be typed, loaded from the built-in LIS core list, extended with the open-access titles that DOAJ classifies under "Bibliography. Library science. Information resources", or combined from all three. Journal records and article lists come from the Dimensions Analytics API, so a Dimensions key and the relay are needed (see `proxy/README.md`).

Two depths of comparison are offered:

1. **Compare journal records** reads, in one Dimensions request per journal, the journal title, publisher, ISSNs and the number of articles in the chosen window, and the DOAJ status and APC of each journal.
2. **Analyse article samples** draws an equal sample of articles in the window from every journal (Dimensions order) (10, 25, 50 or 100 per journal; at most 5,000 DOIs in total, so 50 journals × 100 or 60 journals × 83) and retrieves every indicator for each article. The result opens with a ranked comparison table (citations per article, median citations, h-index of the sample, mean and median Field Citation Ratio, share with FCR ≥ 1, share uncited, open-access share, Mendeley readers and online attention) and four figures; all other tabs (figures, altmetrics, statistics, analysis lab, verification with Dimensions and the workbook) work as in a normal bulk analysis.

Because LIS journals differ in age, size and subject mix, the Field Citation Ratio is the fairest single basis for ranking; raw citations per article favour older, larger and more technical titles. Differences between journals should be tested before they are reported: open the Lab tab, choose Kruskal–Wallis, the FCR as the variable and *Journal* as the grouping. The values are sample estimates and are not a replacement for the Journal Impact Factor or CiteScore, which are proprietary.

## Refresh and Clear data

**Refresh** (top bar) repeats the current analysis on the open page (single DOI, bulk list, author, journal or journal comparison, or the watchlist) with the browser cache bypassed, so every value is fetched again from the providers. **Clear data** opens a dialog in which any combination of the following can be removed from the browser: results and figures of the session, entered queries, the watchlist with its snapshots, and saved settings and keys. SoMeMetric stores nothing on any server.

## How to cite
Paul, S., & Kumar, A. (2026). *SoMeMetric: Research Impact Analytics with Dimensions and Altmetric* (Version 4.9) [Web application]. https://paulmaababa2.github.io/somemetric/

BibTeX:
```
@software{paul2026somemetric,
  author  = {Paul, Snehasish and Kumar, Ashish},
  title   = {SoMeMetric: Research Impact Analytics with Dimensions and Altmetric},
  year    = {2026},
  version = {4.6},
  url     = {https://paulmaababa2.github.io/somemetric/},
  note    = {Web application}
}
```

GitHub also offers this citation through the "Cite this repository" button, generated from `CITATION.cff`.

## Research exports
Every result can be downloaded in every common format:
- **All formats at once (ZIP)** on the Export tab of any bulk, author or journal analysis: the indicator table as Excel (.xlsx), OpenDocument (.ods), CSV, TSV, JSON, JSON Lines, HTML and Markdown; the tidy long table (CSV, Excel, JSON); the 23 Altmetric sources (CSV, Excel); Altmetric journal context (CSV, Excel, when present); RIS and BibTeX references; raw JSON; and a README.
- **One format at a time**: a button for each of the eight formats, plus the full Excel workbook, tidy long table, authors, funders, RIS, BibTeX, raw JSON and a session file that reloads without re-querying.
- **Every table on every page** carries a small download bar (CSV, Excel, JSON, TSV, ODS, Markdown), so any table shown can be saved as it appears.
- Excel workbook for bulk analyses: Summary, Indicators, Tidy_long, Descriptives, Altmetrics_analysis, Analysis_log (when analyses have been run), Spearman_rho, Correlation_pairs, Source_coverage, Authors, Funders, Altmetric_journal_context (when read), Abstracts, Retrieval_log, Data_dictionary, API_sources, Altmetric_indicators; author and journal analyses add their own sheets (for journals, Journal_Altmetric_sources and Journal_Altmetric_context).
- Every figure as PNG with embedded resolution plus the CSV data behind it; all figures as one ZIP.

## Providers
**Indicators:** Dimensions (Metrics API without a key; Analytics API through the relay with a key) and Altmetric (free badge data for the Attention Score and 23 sources; the Altmetric API with the user's own key; the public details page, through the relay, for the Attention Score in Context).
**Metadata only:** the public Dimensions record (badge.dimensions.ai: title, authors, journal, date, PubMed ID), DataCite (DataCite DOIs only), ORCID public API (works and affiliations), ROR and Wikidata (organisations) and DOAJ (journal APC, licence and review).

Version 4.1 redesigns the Start page without changing any colours. *What would you like to analyse?* is now a single ruled list of four routes (one publication, a list of DOIs, an author, a journal), each with what it gives and a worked example, followed by a plain list of other starting points. *How a session usually runs* is a four-step timeline (Retrieve, Review, Verify, Export) that names the page or tab where each step happens; it folds to two columns on tablets and a vertical line on phones. The hero now counts two indicator providers.

Removed in version 4.0: PlumX, the SoMeMetric open attention score and its weights, OpenAlex, Semantic Scholar, OpenCitations, Europe PMC, Unpaywall (open-access status), Wikipedia, Hacker News and GitHub look-ups. Wikipedia, news, blog, policy and other mention counts now come from Altmetric only.

## Altmetric Attention Score and the 23 indicators

**Altmetric Attention Score (altmetric.com).** Since 10 November 2025 the Altmetric Details Page API requires a key. SoMeMetric therefore reads the Attention Score through Altmetric's free, publicly embeddable badge (`embed.altmetric.com/assets/embed.js`), which carries the same data as altmetric.com: the whole-number score (Altmetric rounds fractional scores up, so 1.35 is shown as 2) and Altmetric's counts of X, news, blog, policy, patent, Wikipedia, Bluesky, Reddit, Facebook Page and YouTube mentions. When a key is entered under *Methods & settings*, the Altmetric API is used instead. When Altmetric has recorded no attention for a DOI, its badge returns no data; SoMeMetric then reports "No Altmetric attention recorded" and leaves the score blank (altmetric.com shows either a score of 0 or no record). In a live check on 23 December 2026, the scores retrieved for 160 DOIs were identical to those on the altmetric.com details pages (89 with a score, 71 with no attention).

**All 23 Altmetric indicators (v3.9).** Altmetric's badge code defines 23 attention sources, and SoMeMetric captures every one of them, summing the count fields exactly as Altmetric does: news outlets, book reviews, blogs, policy sources, X (Twitter) users, syllabi, patents, peer review sites, Weibo users, Facebook Pages, Wikipedia pages, Google+ users, LinkedIn forums, Reddit users, Pinterest users, research highlight platforms (F1000 / Faculty Opinions, including `cited_by_rh_count`), Q&A threads (forums, Q&A and Stack Exchange fields), videos, miscellaneous posts, clinical guideline sources, Bluesky users, podcast episodes and seminar series. Alongside them it records total mentions, unique accounts, Mendeley readers, CiteULike and Connotea bookmarks, total readers, the number of sources with attention and the Altmetric ID. They appear in the output profile (panel "Altmetric indicators: all 23 sources", with CSV download), in the bulk table's attention view, in the `Altmetric_indicators` Excel sheet, and on the Dimensions search page, where every record found by DOI or PubMed ID is enriched with the Altmetric score and all 23 counts. The Dimensions `altmetric` field is the Altmetric Attention Score; Dimensions record pages display Altmetric's donut. A cross-check of 160 DOIs against altmetric.com details pages (23 December 2026) found 155 records identical on every indicator. The other five differed only because Altmetric's badge feed and its details page are refreshed at different times (one X user, a 1-point score difference that later disappeared, or Mendeley reader counts, which are not part of the score).

**Journal attention as Altmetric gives it (v4.0).** Every Altmetric details page has an *Attention Score in Context* section: the output's rank and percentile among all outputs Altmetric has tracked, among outputs from the same journal (with the journal's mean Attention Score and the number of its outputs tracked), among outputs of similar age (published within six weeks either side), and among outputs of similar age from the same journal. Altmetric's details pages send no CORS headers, so SoMeMetric reads them through the same relay as the Dimensions Analytics API (`GET /altmetric/details?doi=…`, see `proxy/README.md`). Without a relay, journal attention is still summarised from the badge data of the analysed articles. In a check on 23 December 2026, the values read through the relay for 24 DOIs agreed with an independent parser of the pages fetched directly in 182 of 182 comparisons; DOIs that Altmetric tracks without an Attention Score (for example, Mendeley readers only) correctly show no context. For lists, reading the context is optional (one extra request per DOI); author and journal analyses read it on request.


Use of the Altmetric badge is subject to Altmetric's terms (altmetric.com/terms-of-use). Users should respect each provider's terms of use and rate limits.

## Publish on GitHub Pages

No build step, server or secret is needed: the site is plain HTML, CSS and JavaScript with relative paths, and every request goes from the visitor's browser directly to the public APIs.

**A. Create the repository**
1. Sign in at https://github.com/Paulmaababa2/ and choose *New repository*.
2. Name it exactly `somemetric`, set it to *Public*, leave "Add a README" unticked and choose *Create repository*.

**B. Upload the files (web browser, no Git needed)**
1. Unzip `somemetric_github_v4.9.zip`. It contains one folder, `somemetric`.
2. Open that folder, so that `index.html`, `assets`, `tests`, `README.md` and `CITATION.cff` are visible.
3. In the new repository choose *uploading an existing file* (or *Add file > Upload files*), select everything **inside** the folder (not the folder itself) and drag it into the page. `index.html` must sit at the top level of the repository; if it ends up inside a `somemetric/` subfolder the site will open at the wrong address.
4. Write a commit message such as "SoMeMetric 4.9" and choose *Commit changes*.
5. Hidden items (`.nojekyll` and `.github/workflows/tests.yml`) are skipped by some browsers. They are optional: `.nojekyll` only tells GitHub to serve the files unchanged, and `tests.yml` runs the test suite after each upload. To add them, choose *Add file > Create new file*, type `.nojekyll` as the name and commit an empty file; for the workflow, type `.github/workflows/tests.yml` and paste the contents of that file.

**C. Switch on Pages**
1. In the repository open *Settings > Pages*.
2. Under *Build and deployment* choose *Source: Deploy from a branch*, branch `main`, folder `/ (root)`, and save.
3. After one or two minutes the site is live at https://paulmaababa2.github.io/somemetric/ (the *Actions* tab shows the "pages build and deployment" run turning green).

**D. Check it**
Open the address, press Ctrl+F5 (Cmd+Shift+R on a Mac) once, and analyse one DOI, for example `10.1038/nature12373`. The footer and *About & citation* should show Version 4.9.

**Updating an existing repository (for example from 4.8 to 4.9)**
1. Unzip `somemetric_github_v4.9.zip` and open the `somemetric` folder inside it.
2. In the repository on GitHub choose *Add file > Upload files*, select everything inside the folder (including the `assets`, `tests` and `proxy` folders and the hidden `.nojekyll` file and `.github` folder; show hidden files first if needed) and drag it into the page. Files with the same name are replaced and nothing needs deleting first. Version 4.9 adds `assets/population.js` (the World Bank country size snapshot), one test fixture, the folder `assets/vendor` (Chart.js, SheetJS and JSZip, so the site no longer depends on an outside CDN) and `404.html`; the repository then holds 60 files. GitHub accepts up to 100 files per web upload, so one drag and drop is enough.
3. Commit with a message such as "SoMeMetric 4.9". GitHub republishes within one or two minutes.
4. Open https://paulmaababa2.github.io/somemetric/, press Ctrl+F5 (Cmd+Shift+R on a Mac) once, and check that the header reads SoMeMetric and *About & citation* shows Version 4.9. The asset links carry a version tag (`?v=94`), so returning visitors receive the new scripts without clearing their cache.
5. The relay (Cloudflare Worker) in `proxy/dimensions-worker.js` is unchanged in this release. Redeploy it only if the copy you deployed differs from that file; only the secret `DIMENSIONS_KEY` is read.
6. **Renaming the existing repository (needed once).** The application now links to https://paulmaababa2.github.io/somemetric/. In the existing repository choose *Settings > General*, change *Repository name* from `scholarpulse` to `somemetric` and choose *Rename*. GitHub Pages then serves the site at the new address within a few minutes. The old address https://paulmaababa2.github.io/scholarpulse/ stops working (GitHub does not redirect Pages addresses), so update any links already shared. Visitors' saved settings are stored per address and must be entered again once.

If a different repository name is used, replace `somemetric` in the addresses in index.html, README.md and CITATION.cff.

**Using Git instead of the browser** (optional):
```
cd somemetric
git init -b main && git add . && git commit -m "SoMeMetric 4.9"
git remote add origin https://github.com/Paulmaababa2/somemetric.git
git push -u origin main
```

## Tests
```
node tests/run_tests.js
```
The suite needs only Node.js (version 18 or later) and checks the statistics engine against reference values computed with SciPy and statsmodels, ORCID and ISSN check digits against an independent implementation, DOI cleaning and extraction, number parsing of uploaded tables, the verification logic, the integrity of the static site, the ISSNs of the LIS core list and the wiring of the journal comparison and the Refresh and Clear data controls; the Altmetric score (rounding and mapping against live altmetric.com values for 160 DOIs) and all 23 Altmetric indicators against Altmetric's own source definitions and 89 real badge records; the Dimensions search (PMID handling, DSL query building, parsing of API answers and CSV exports, the relay script); and, new in version 4.0, the removal of every non-Dimensions, non-Altmetric indicator, the parser of Altmetric's Attention Score in Context against two saved details pages, the relay route for the details page (with a mocked upstream), and the CSV, TSV, Markdown, HTML, JSON, RIS and BibTeX writers in version 4.1, the structure of the Start page; and, in version 4.2, the Mendeley and X demographics parser against every row of two saved Altmetric pages (each recalculated percentage must round to the figure Altmetric prints), the summary indicators, set-level sums, exports and the first-retrieval settings (3,906 tests in version 4.2); and, in version 4.3, the SoMeMetric name, the two-author credit and citation, Scopus identifier parsing, the Elsevier parsers (against keyless Elsevier answers saved on 24 December 2026 and documented field names), the BibTeX, RIS and CSV readers and the title-similarity rule (4,069 tests in version 4.3, since reduced when sources were removed in 4.9.5); and, in version 4.4, the integrity of the world map file, the UN M49 region assignment, country-name aliases, the map classes, the X demographics of a saved Altmetric page and of the figures shown on altmetric.com for a published output, set-level aggregation, the column order and values of the Explorer-style file and the Scopus name variants (4,212 tests in version 4.4). To regenerate the statistical references: `python tests/build_fixtures.py` (requires numpy, pandas, scipy and statsmodels).

The pre-publication audit of version 4.9.15 (live retrieval checks, statistical cross-validation, failure handling, exports and deployment checks, with the remaining limitations) is reported in [docs/VALIDATION_REPORT.md](docs/VALIDATION_REPORT.md). The suite passes 6,590 of 6,590 tests in that release.

## Styles

`assets/style.css` holds the SoMeMetric design; `assets/tw.css` is the compiled set of Tailwind utility classes used in the page (about 8 KB), so the site does not depend on the Tailwind CDN. Only if new utility classes are added to `index.html` or `assets/*.js`, rebuild it from the repository root:

```
npx tailwindcss@3.4.17 -c tests/tailwind.config.js -i tests/tailwind.input.css -o assets/tw.css --minify
```

## Run locally
```
npx serve .
```
Then open the printed local address.

## Help and support

Found an error, a technical glitch or have a query? Please write to spaul.academic@gmail.com.
