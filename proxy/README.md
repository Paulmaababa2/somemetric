# Relay for Dimensions keyword, ORCID and journal search, and Altmetric journal context

The DOI and PMID modes of **Dimensions search** use the free Dimensions Metrics API and need nothing else.
Keyword and ORCID searches use the Dimensions Analytics API (DSL v2). That API needs a personal Dimensions API key, and
`app.dimensions.ai` does not send the CORS headers that a browser requires, so a web page cannot call it directly.
`dimensions-worker.js` is a small relay that forwards only the two Dimensions endpoints and adds those headers.
Since version 4.0 the same relay also fetches public Altmetric details pages (`GET /altmetric/details?doi=…`), which hold Altmetric's
*Attention Score in Context* (rank and percentile in the journal, the journal's mean Attention Score, and comparisons with outputs of
similar age). altmetric.com sends no CORS headers either, so the page cannot read them directly. This route needs no key.
From version 4.2 the portal also reads Altmetric's Mendeley and X demographics from the same page.
From version 4.9.5 the Journal metrics page (single journal and journal comparison) also lists journal records and articles through
the Analytics API. Redeploy the Worker with the current `dimensions-worker.js`.

## 1. Obtain a Dimensions API key
Dimensions API keys come with an institutional subscription. Dimensions also offers free access, including the Dimensions API, for non-commercial
scientometric research projects on application (https://www.dimensions.ai/scientometric-research/).
Once access is granted, create the key in the Dimensions web app (account menu, API key). Use of the data is subject to the Dimensions terms.

## 2. Deploy the relay (Cloudflare Workers, free plan)
1. Sign in at https://dash.cloudflare.com and open **Workers & Pages › Create › Create Worker**.
2. Name it, for example `dimensions-relay`, select **Deploy**, then **Edit code**.
3. Replace the code with the contents of `dimensions-worker.js` and select **Deploy**.
4. Under **Settings › Variables and secrets** add:
   - `ALLOWED_ORIGINS` = `https://paulmaababa2.github.io` (add further origins separated by commas, for example a local test server);
   - optionally `DIMENSIONS_KEY` as an encrypted secret, so that the key never has to be typed into the browser;
5. Copy the Worker address, for example `https://dimensions-relay.your-name.workers.dev`.

With the Wrangler command-line tool the same steps are `npx wrangler deploy dimensions-worker.js --name dimensions-relay`
and `npx wrangler secret put DIMENSIONS_KEY`.

## 3. Connect SoMeMetric
Open **Methods & settings**, enter the relay URL (and the key, unless the relay holds it), select **Test connection**, then
**Save settings**. The Dimensions search page then shows *Analytics API · relay …* and keyword, ORCID and journal searches run live.

## What the relay does and does not do
- It accepts only `POST /api/auth.json`, `POST /api/dsl/v2`, and `GET /altmetric/details?doi=…`, from the origins listed in `ALLOWED_ORIGINS`.
- The Altmetric route accepts a DOI only (anything else is refused with 400), fetches `https://www.altmetric.com/details/doi/{doi}`, passes a 404 through unchanged and lets browsers cache the page for one hour. Altmetric's pages state that commercial use is prohibited; the route is meant for non-commercial research use.
- It forwards the request unchanged to `https://app.dimensions.ai` and returns the Dimensions answer unchanged.
- It stores and logs nothing. Dimensions limits the Analytics API to about 30 requests per minute; SoMeMetric paces its calls accordingly.
