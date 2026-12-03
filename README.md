# Site Money

**Payment certificates for small contractors.**

A contractor with eight workers finishes a phase of work, asks to be paid, and gets told:
*"Bring documentation."* Weeks pass. The money was earned months ago.

Large contractors have quantity surveyors and ERP systems that produce interim payment
certificates. A small contractor has a notebook, a WhatsApp thread, and a client who knows
they can wait. That is not a filing problem — it is the difference between being paid and not.

Site Money gives a small contractor the same document a big firm produces.

## What it does

- **Jobs** — contract sum, client, site, retention percentage.
- **Certificates (valuations)** — record the work done each period. Retention is deducted
  automatically, and the net certified amount is calculated for you.
- **Variations** — extra work recorded separately and marked approved or not approved.
  Unapproved variations are surfaced as money you may never be paid for.
- **Payments** — M-Pesa, cash, bank or cheque, with reference.
- **Printed certificate** — one page, client-ready, with contract sum, approved variations,
  revised contract, total certified, retention held, payments received and the balance due,
  plus signature blocks. Print or save as PDF from the browser.

## The arithmetic

For each certificate: `net = gross - (gross × retention%)`

For the job:

```
revised contract   = contract sum + approved variations
total certified    = Σ net of every certificate
retention held     = Σ retention on every certificate
balance due        = total certified - payments received
still to certify   = revised contract - Σ gross
```

Unapproved variations are shown separately and are **never** added to the balance due,
so the certificate you hand a client is always one they can defend.

## Who it is for

Small and medium contractors in Kenya: building, electrical, plumbing, painting,
civil works — anyone who bills a client in phases and holds retention.

## Running it

No build step, no dependencies, no server.

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Or open `index.html` directly in a browser.

## Deploying

Static files only — GitHub Pages, Netlify, Cloudflare Pages, or any bucket.
Push to `main`, enable Pages on the repository, done.

## Data and privacy

All records live in the browser's local storage on the device. Nothing is uploaded and there
is no account. **Settings → Backup** downloads a JSON file; restoring it replaces what is on
the device. This is deliberate: it works on a site with no network and costs nothing to run.

## Status

v1, working, self-funded. No backend, no users yet.

## Roadmap (in order of what a paying contractor will ask for)

1. Share the certificate as a WhatsApp-ready PDF instead of printing it.
2. Site photos attached to a certificate, so the claim is evidenced.
3. A client approval link: send the certificate, client taps approve.
4. Retention release tracking when the defect period ends.
5. Optional cloud sync for contractors running several sites.

## Pricing (to be tested, not assumed)

One annual certificate is worth far more than the software. Start at KES 1,000/month per
contractor, or KES 500 per certificate, and raise it once the printed certificate is what
gets them paid.
