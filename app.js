/* Site Money — payment records for small contractors.
   A job's money lives on this device. Back it up from Settings. */
(function () {
  'use strict';

  var KEY = 'sitemoney.v1';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var state = load();
  var route = { name: 'home', id: null };
  var showNewJob = false;
  var toastTimer = null;

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */

  function uid() {
    return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function niceDate(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return String(iso || '');
    var m = MONTHS[parseInt(p[1], 10) - 1] || '';
    return parseInt(p[2], 10) + ' ' + m + ' ' + p[0];
  }

  function num(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function money(n) { return 'KES ' + num(n); }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function findJob(id) {
    for (var i = 0; i < state.jobs.length; i++) if (state.jobs[i].id === id) return state.jobs[i];
    return null;
  }

  /* ------------------------------------------------------------------ *
   * storage
   * ------------------------------------------------------------------ */

  function blank() {
    return { contractor: { name: '', business: '', phone: '' }, jobs: [] };
  }

  function load() {
    var s = blank();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return s;
      var d = JSON.parse(raw);
      if (d && d.contractor) {
        s.contractor.name = String(d.contractor.name || '');
        s.contractor.business = String(d.contractor.business || '');
        s.contractor.phone = String(d.contractor.phone || '');
      }
      if (d && Array.isArray(d.jobs)) {
        s.jobs = d.jobs.map(function (j) {
          return {
            id: String(j.id || uid()),
            name: String(j.name || 'Untitled job'),
            client: String(j.client || ''),
            clientPhone: String(j.clientPhone || ''),
            location: String(j.location || ''),
            contractSum: Number(j.contractSum) || 0,
            retentionPct: j.retentionPct === '' || j.retentionPct == null ? 10 : Number(j.retentionPct) || 0,
            startDate: String(j.startDate || todayISO()),
            quoteRef: String(j.quoteRef || ''),
            certificates: (Array.isArray(j.certificates) ? j.certificates : []).map(function (c) {
              return {
                id: String(c.id || uid()),
                date: String(c.date || todayISO()),
                description: String(c.description || ''),
                gross: Number(c.gross) || 0,
                retentionPct: c.retentionPct === '' || c.retentionPct == null ? null : Number(c.retentionPct)
              };
            }),
            variations: (Array.isArray(j.variations) ? j.variations : []).map(function (v) {
              return {
                id: String(v.id || uid()),
                date: String(v.date || todayISO()),
                description: String(v.description || ''),
                amount: Number(v.amount) || 0,
                approved: !!v.approved
              };
            }),
            payments: (Array.isArray(j.payments) ? j.payments : []).map(function (p) {
              return {
                id: String(p.id || uid()),
                date: String(p.date || todayISO()),
                amount: Number(p.amount) || 0,
                method: String(p.method || 'mpesa'),
                ref: String(p.ref || '')
              };
            })
          };
        });
      }
    } catch (e) {
      return blank();
    }
    return s;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      toast('Could not save on this device');
    }
  }

  /* ------------------------------------------------------------------ *
   * money maths — the heart of the product
   * ------------------------------------------------------------------ */

  function jobTotals(job) {
    var approvedVar = 0;
    var unapprovedVar = 0;
    job.variations.forEach(function (v) {
      if (v.approved) approvedVar += v.amount;
      else unapprovedVar += v.amount;
    });

    var gross = 0;
    var retention = 0;
    var certified = 0;

    job.certificates.forEach(function (c) {
      var g = Number(c.gross) || 0;
      var pct = (c.retentionPct == null ? job.retentionPct : c.retentionPct) || 0;
      var held = g * pct / 100;
      gross += g;
      retention += held;
      certified += g - held;
    });

    var received = 0;
    job.payments.forEach(function (p) { received += Number(p.amount) || 0; });

    var contract = Number(job.contractSum) || 0;
    var revised = contract + approvedVar;
    var outstanding = certified - received;
    var toCertify = revised - gross;

    return {
      contract: contract,
      approvedVar: approvedVar,
      unapprovedVar: unapprovedVar,
      revised: revised,
      gross: gross,
      retention: retention,
      certified: certified,
      received: received,
      outstanding: outstanding,
      toCertify: toCertify,
      progress: revised > 0 ? Math.min(1, certified / revised) : 0
    };
  }

  function allTotals() {
    var sum = { outstanding: 0, retention: 0, unapprovedVar: 0, received: 0, certified: 0 };
    state.jobs.forEach(function (j) {
      var t = jobTotals(j);
      sum.outstanding += t.outstanding;
      sum.retention += t.retention;
      sum.unapprovedVar += t.unapprovedVar;
      sum.received += t.received;
      sum.certified += t.certified;
    });
    return sum;
  }

  /* ------------------------------------------------------------------ *
   * views
   * ------------------------------------------------------------------ */

  function newJobCard() {
    if (!showNewJob) {
      return '<div class="actions"><button class="btn amber" type="button" data-act="toggleNew">+ New job</button></div>';
    }
    return '' +
      '<div class="card">' +
      '<h2>New job</h2>' +
      '<form id="jobForm">' +
      '<label for="jname">Job / project name</label>' +
      '<input id="jname" name="name" type="text" placeholder="Rongai 4-bedroom house" required>' +
      '<div class="row">' +
      '<div><label for="jclient">Client name</label>' +
      '<input id="jclient" name="client" type="text" placeholder="Mr. Kimani" required></div>' +
      '<div><label for="jphone">Client phone</label>' +
      '<input id="jphone" name="clientPhone" type="tel" inputmode="tel" placeholder="0712 345 678"></div>' +
      '</div>' +
      '<div class="row">' +
      '<div><label for="jsum">Contract sum (KES)</label>' +
      '<input id="jsum" name="contractSum" type="number" min="0" step="1000" inputmode="numeric" placeholder="2500000" required></div>' +
      '<div><label for="jret">Retention (%)</label>' +
      '<input id="jret" name="retentionPct" type="number" min="0" max="30" step="0.5" inputmode="decimal" value="10"></div>' +
      '</div>' +
      '<div class="row">' +
      '<div><label for="jloc">Site / location</label>' +
      '<input id="jloc" name="location" type="text" placeholder="Rongai, Nakuru"></div>' +
      '<div><label for="jdate">Start date</label>' +
      '<input id="jdate" name="startDate" type="date" value="' + todayISO() + '"></div>' +
      '</div>' +
      '<label for="jref">Contract / quote reference (optional)</label>' +
      '<input id="jref" name="quoteRef" type="text" placeholder="QT-014">' +
      '<div class="actions">' +
      '<button class="btn" type="submit">Create job</button>' +
      '<button class="btn ghost" type="button" data-act="toggleNew">Cancel</button>' +
      '</div>' +
      '</form></div>';
  }

  function viewHome() {
    var t = allTotals();

    var html = '' +
      '<div class="stats">' +
      '<div class="stat ' + (t.outstanding > 0 ? 'warn' : 'good') + '"><div class="label">Owed to you</div>' +
      '<div class="value">' + num(t.outstanding) + '</div><div class="sub">certified but unpaid</div></div>' +
      '<div class="stat"><div class="label">Retention held</div><div class="value">' + num(t.retention) + '</div>' +
      '<div class="sub">your money, paid later</div></div>' +
      '<div class="stat ' + (t.unapprovedVar > 0 ? 'bad' : '') + '"><div class="label">Variations unapproved</div>' +
      '<div class="value">' + num(t.unapprovedVar) + '</div><div class="sub">work you may not be paid for</div></div>' +
      '<div class="stat good"><div class="label">Received</div><div class="value">' + num(t.received) + '</div>' +
      '<div class="sub">' + state.jobs.length + ' job' + (state.jobs.length === 1 ? '' : 's') + '</div></div>' +
      '</div>';

    html += '<div class="card"><h2>Jobs</h2>';
    if (!state.jobs.length) {
      html += '<div class="empty">No jobs yet. Add the one you are working on now — it takes a minute.</div>';
    } else {
      state.jobs.forEach(function (j) {
        var jt = jobTotals(j);
        html += '<button class="job" type="button" data-act="openJob" data-id="' + esc(j.id) + '">' +
          '<div class="head"><div><div class="name">' + esc(j.name) + '</div>' +
          '<div class="client">' + esc(j.client || 'No client name') + (j.location ? ' · ' + esc(j.location) : '') + '</div></div>' +
          '<div class="amount">' + money(jt.outstanding) + '</div></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(jt.progress * 100) + '%"></div></div>' +
          '<div class="foot"><span>' + Math.round(jt.progress * 100) + '% certified · ' +
          money(jt.revised) + ' contract</span>' +
          (jt.unapprovedVar > 0 ? '<span class="pill wait">' + money(jt.unapprovedVar) + ' unapproved</span>' :
            '<span class="pill ok">no open variations</span>') +
          '</div></button>';
      });
    }
    html += newJobCard();
    html += '</div>';

    if (!state.jobs.length) {
      html += '<div class="card"><h2>Not sure where to start?</h2>' +
        '<p class="lead">Load a sample job to see how a certificate, a variation and a payment look together.</p>' +
        '<div class="actions"><button class="btn ghost" type="button" data-act="demo">Load sample job</button></div></div>';
    }

    return html;
  }

  function viewJob(id) {
    var job = findJob(id);
    if (!job) { route = { name: 'home', id: null }; return viewHome(); }
    var t = jobTotals(job);

    var html = '<button class="back" type="button" data-act="go" data-view="home">← All jobs</button>';

    html += '<div class="card">' +
      '<h2>Job</h2>' +
      '<h3 style="font-size:19px;margin-bottom:2px">' + esc(job.name) + '</h3>' +
      '<p class="lead">' + esc(job.client || 'No client name') +
      (job.clientPhone ? ' · ' + esc(job.clientPhone) : '') +
      (job.location ? ' · ' + esc(job.location) : '') + '</p>' +

      '<div class="stats" style="margin-top:14px">' +
      '<div class="stat"><div class="label">Revised contract</div><div class="value">' + num(t.revised) + '</div>' +
      '<div class="sub">' + num(t.contract) + ' + ' + num(t.approvedVar) + ' varia.</div></div>' +
      '<div class="stat good"><div class="label">Certified</div><div class="value">' + num(t.certified) + '</div>' +
      '<div class="sub">after retention</div></div>' +
      '<div class="stat"><div class="label">Received</div><div class="value">' + num(t.received) + '</div>' +
      '<div class="sub">' + job.payments.length + ' payment' + (job.payments.length === 1 ? '' : 's') + '</div></div>' +
      '<div class="stat ' + (t.outstanding > 0 ? 'warn' : 'good') + '"><div class="label">Balance due</div>' +
      '<div class="value">' + num(t.outstanding) + '</div><div class="sub">this is your claim</div></div>' +
      '</div>' +

      '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(t.progress * 100) + '%"></div></div>' +
      '<p class="note">' + Math.round(t.progress * 100) + '% of the revised contract certified · ' +
      money(t.retention) + ' retention held · ' + money(t.toCertify) + ' still to certify</p>' +
      (t.unapprovedVar > 0 ? '<p class="note" style="color:#a63a30"><strong>' + money(t.unapprovedVar) +
        '</strong> of variations are not yet approved. Get them signed before the next certificate.</p>' : '') +
      '</div>';

    /* certificates */
    html += '<div class="card">' +
      '<div class="section-title"><h2>Payment certificates</h2>' +
      '<button class="btn small ghost" type="button" data-act="printJob">Print certificate</button></div>';

    if (!job.certificates.length) {
      html += '<div class="empty">No certificates yet. A certificate claims the work you have finished this period.</div>';
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Work done</th>' +
        '<th class="num">Gross</th><th class="num">Retention</th><th class="num">Net</th><th></th></tr></thead><tbody>';
      job.certificates.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (c) {
        var pct = (c.retentionPct == null ? job.retentionPct : c.retentionPct) || 0;
        var held = c.gross * pct / 100;
        html += '<tr><td>' + esc(niceDate(c.date)) + '</td><td>' + esc(c.description || '—') + '</td>' +
          '<td class="num">' + num(c.gross) + '</td><td class="num">' + num(held) + '</td>' +
          '<td class="num">' + num(c.gross - held) + '</td>' +
          '<td><button class="btn small danger" type="button" data-act="delCert" data-id="' + esc(c.id) + '">✕</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '<form id="certForm" style="margin-top:6px">' +
      '<div class="row">' +
      '<div><label for="cdate">Certificate date</label><input id="cdate" name="date" type="date" value="' + todayISO() + '"></div>' +
      '<div><label for="cgross">Work done this period (KES, before retention)</label>' +
      '<input id="cgross" name="gross" type="number" min="0" step="1000" inputmode="numeric" required></div>' +
      '</div>' +
      '<label for="cdesc">Description</label>' +
      '<input id="cdesc" name="description" type="text" placeholder="Cert 3 — roofing and plastering">' +
      '<div class="actions"><button class="btn" type="submit">Add certificate</button></div>' +
      '</form></div>';

    /* variations */
    html += '<div class="card"><h2>Variations</h2>';
    if (!job.variations.length) {
      html += '<div class="empty">No variations. Extra work you did that was not in the contract belongs here.</div>';
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Description</th>' +
        '<th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>';
      job.variations.forEach(function (v) {
        html += '<tr><td>' + esc(niceDate(v.date)) + '</td><td>' + esc(v.description || '—') + '</td>' +
          '<td class="num">' + num(v.amount) + '</td>' +
          '<td><button class="pill ' + (v.approved ? 'ok' : 'wait') + '" style="border:0;cursor:pointer" ' +
          'type="button" data-act="toggleVar" data-id="' + esc(v.id) + '">' +
          (v.approved ? 'approved' : 'not approved') + '</button></td>' +
          '<td><button class="btn small danger" type="button" data-act="delVar" data-id="' + esc(v.id) + '">✕</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '<form id="varForm" style="margin-top:6px">' +
      '<div class="row">' +
      '<div><label for="vdate">Date</label><input id="vdate" name="date" type="date" value="' + todayISO() + '"></div>' +
      '<div><label for="vamount">Amount (KES)</label>' +
      '<input id="vamount" name="amount" type="number" min="0" step="500" inputmode="numeric" required></div>' +
      '</div>' +
      '<label for="vdesc">What was the extra work?</label>' +
      '<input id="vdesc" name="description" type="text" placeholder="Extra soak pit requested by client">' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:12px">' +
      '<input type="checkbox" name="approved" style="width:auto;margin:0"> Approved by client (signed)</label>' +
      '<div class="actions"><button class="btn" type="submit">Add variation</button></div>' +
      '</form></div>';

    /* payments */
    html += '<div class="card"><h2>Payments received</h2>';
    if (!job.payments.length) {
      html += '<div class="empty">Nothing received yet.</div>';
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Method</th><th>Reference</th>' +
        '<th class="num">Amount</th><th></th></tr></thead><tbody>';
      job.payments.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (p) {
        html += '<tr><td>' + esc(niceDate(p.date)) + '</td><td>' + esc(p.method.toUpperCase()) + '</td>' +
          '<td>' + esc(p.ref || '—') + '</td><td class="num">' + num(p.amount) + '</td>' +
          '<td><button class="btn small danger" type="button" data-act="delPay" data-id="' + esc(p.id) + '">✕</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '<form id="payForm" style="margin-top:6px">' +
      '<div class="row">' +
      '<div><label for="pdate">Date</label><input id="pdate" name="date" type="date" value="' + todayISO() + '"></div>' +
      '<div><label for="pamount">Amount (KES)</label>' +
      '<input id="pamount" name="amount" type="number" min="0" step="100" inputmode="numeric" required></div>' +
      '</div>' +
      '<div class="row">' +
      '<div><label for="pmethod">Method</label><select id="pmethod" name="method">' +
      '<option value="mpesa">M-Pesa</option><option value="cash">Cash</option>' +
      '<option value="bank">Bank</option><option value="cheque">Cheque</option></select></div>' +
      '<div><label for="pref">Reference</label>' +
      '<input id="pref" name="ref" type="text" placeholder="QGH4XYZ12A"></div>' +
      '</div>' +
      '<div class="actions"><button class="btn" type="submit">Record payment</button></div>' +
      '</form></div>';

    html += '<div class="card"><h2>Danger</h2>' +
      '<div class="actions"><button class="btn danger" type="button" data-act="delJob">Delete this job</button></div></div>';

    return html;
  }

  function viewSettings() {
    var html = '<div class="card"><h2>Your details</h2>' +
      '<p class="lead">These appear at the top of every certificate you print.</p>' +
      '<form id="contractorForm">' +
      '<label for="cname">Your name</label>' +
      '<input id="cname" name="name" type="text" value="' + esc(state.contractor.name) + '" placeholder="Anthony Mburu">' +
      '<label for="cbusiness">Business name</label>' +
      '<input id="cbusiness" name="business" type="text" value="' + esc(state.contractor.business) + '" placeholder="Mburu Contractors">' +
      '<label for="cphone">Phone</label>' +
      '<input id="cphone" name="phone" type="tel" inputmode="tel" value="' + esc(state.contractor.phone) + '" placeholder="0712 345 678">' +
      '<div class="actions"><button class="btn" type="submit">Save details</button></div>' +
      '</form></div>';

    html += '<div class="card"><h2>Backup</h2>' +
      '<p class="lead">Everything is stored on this device only. Download a copy and keep it in your email.</p>' +
      '<div class="actions"><button class="btn ghost" type="button" data-act="export">Download backup</button></div>' +
      '<label for="importFile">Restore from a backup</label>' +
      '<input id="importFile" type="file" accept="application/json,.json">' +
      '<p class="note">Restoring replaces everything on this device.</p></div>';

    html += '<div class="card"><h2>Erase</h2>' +
      '<p class="lead">Removes every job, certificate and payment on this device.</p>' +
      '<div class="actions"><button class="btn danger" type="button" data-act="reset">Erase all data</button></div></div>';

    return html;
  }

  /* ------------------------------------------------------------------ *
   * printed certificate
   * ------------------------------------------------------------------ */

  function buildPrint(job) {
    var t = jobTotals(job);
    var c = state.contractor;
    var d = document.getElementById('print');

    var rows = '';
    job.certificates.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (c2) {
      var pct = (c2.retentionPct == null ? job.retentionPct : c2.retentionPct) || 0;
      var held = c2.gross * pct / 100;
      rows += '<tr><td>' + esc(niceDate(c2.date)) + '</td><td>' + esc(c2.description || '—') + '</td>' +
        '<td class="num">' + num(c2.gross) + '</td><td class="num">' + num(held) + '</td>' +
        '<td class="num">' + num(c2.gross - held) + '</td></tr>';
    });
    if (!rows) rows = '<tr><td colspan="5">No certificates raised</td></tr>';

    var varRows = '';
    job.variations.forEach(function (v) {
      varRows += '<tr><td>' + esc(niceDate(v.date)) + '</td><td>' + esc(v.description || '—') + '</td>' +
        '<td>' + (v.approved ? 'Approved' : 'Not approved') + '</td>' +
        '<td class="num">' + num(v.amount) + '</td></tr>';
    });

    var payRows = '';
    job.payments.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (p) {
      payRows += '<tr><td>' + esc(niceDate(p.date)) + '</td><td>' + esc(p.method.toUpperCase()) + '</td>' +
        '<td>' + esc(p.ref || '—') + '</td><td class="num">' + num(p.amount) + '</td></tr>';
    });

    d.innerHTML = '' +
      '<div class="ps-head">' +
      '<div><h2>' + esc(c.business || c.name || 'Contractor') + '</h2>' +
      '<div class="ps-sub">' + esc(c.name || '') + (c.phone ? ' · ' + esc(c.phone) : '') + '</div></div>' +
      '<div class="doc"><h2>Payment Certificate</h2>' +
      '<div class="ps-sub">Date: ' + esc(niceDate(todayISO())) + '</div>' +
      (job.quoteRef ? '<div class="ps-sub">Ref: ' + esc(job.quoteRef) + '</div>' : '') + '</div>' +
      '</div>' +

      '<table style="margin-bottom:12px"><tbody>' +
      '<tr><th style="width:28%">Project</th><td>' + esc(job.name) + '</td></tr>' +
      '<tr><th>Client</th><td>' + esc(job.client || '—') + (job.clientPhone ? ' · ' + esc(job.clientPhone) : '') + '</td></tr>' +
      '<tr><th>Site</th><td>' + esc(job.location || '—') + '</td></tr>' +
      '<tr><th>Contract sum</th><td>' + money(t.contract) + ' (retention ' + job.retentionPct + '%)</td></tr>' +
      '</tbody></table>' +

      '<h3>Certificates</h3>' +
      '<table><thead><tr><th>Date</th><th>Work</th><th class="num">Gross</th>' +
      '<th class="num">Retention</th><th class="num">Net</th></tr></thead><tbody>' + rows + '</tbody></table>' +

      (varRows ? '<h3>Variations</h3><table><thead><tr><th>Date</th><th>Description</th>' +
        '<th>Status</th><th class="num">Amount</th></tr></thead><tbody>' + varRows + '</tbody></table>' : '') +

      (payRows ? '<h3>Payments received</h3><table><thead><tr><th>Date</th><th>Method</th>' +
        '<th>Reference</th><th class="num">Amount</th></tr></thead><tbody>' + payRows + '</tbody></table>' : '') +

      '<div class="ps-total">' +
      '<div><span>Contract sum</span><span>' + money(t.contract) + '</span></div>' +
      '<div><span>Approved variations</span><span>' + money(t.approvedVar) + '</span></div>' +
      '<div><span>Revised contract</span><span>' + money(t.revised) + '</span></div>' +
      '<div><span>Total certified (after retention)</span><span>' + money(t.certified) + '</span></div>' +
      '<div><span>Retention held to date</span><span>' + money(t.retention) + '</span></div>' +
      '<div><span>Payments received</span><span>' + money(t.received) + '</span></div>' +
      '<div class="big"><span>Balance due</span><span>' + money(t.outstanding) + '</span></div>' +
      (t.unapprovedVar > 0 ? '<div><span>Variations awaiting approval</span><span>' + money(t.unapprovedVar) +
        ' (not included)</span></div>' : '') +
      '</div>' +

      '<div class="ps-sign"><div>Contractor signature</div><div>Client signature &amp; date</div></div>' +
      '<p class="ps-foot">Prepared from the site records for ' + esc(job.name) + '. ' +
      'Retention is released as agreed in the contract.</p>';
  }

  /* ------------------------------------------------------------------ *
   * render
   * ------------------------------------------------------------------ */

  function render() {
    var app = document.getElementById('app');
    if (route.name === 'job') app.innerHTML = viewJob(route.id);
    else if (route.name === 'settings') app.innerHTML = viewSettings();
    else app.innerHTML = viewHome();

    document.getElementById('tabHome').classList.toggle('active', route.name !== 'settings');
    document.getElementById('tabSettings').classList.toggle('active', route.name === 'settings');

    var sub = document.getElementById('subtitle');
    sub.textContent = state.contractor.business || state.contractor.name ||
      'Payment certificates for small contractors';
  }

  function currentJob() {
    return route.name === 'job' ? findJob(route.id) : null;
  }

  /* ------------------------------------------------------------------ *
   * events
   * ------------------------------------------------------------------ */

  document.addEventListener('click', function (event) {
    var el = event.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');

    if (act === 'go') {
      route = { name: el.getAttribute('data-view'), id: null };
      showNewJob = false;
      render();
      window.scrollTo(0, 0);
      return;
    }

    if (act === 'openJob') {
      route = { name: 'job', id: el.getAttribute('data-id') };
      render();
      window.scrollTo(0, 0);
      return;
    }

    if (act === 'toggleNew') {
      showNewJob = !showNewJob;
      render();
      return;
    }

    var job = currentJob();

    if (act === 'delCert' && job) {
      job.certificates = job.certificates.filter(function (c) { return c.id !== el.getAttribute('data-id'); });
      save(); render(); toast('Certificate removed');
      return;
    }

    if (act === 'delVar' && job) {
      job.variations = job.variations.filter(function (v) { return v.id !== el.getAttribute('data-id'); });
      save(); render(); toast('Variation removed');
      return;
    }

    if (act === 'toggleVar' && job) {
      job.variations.forEach(function (v) {
        if (v.id === el.getAttribute('data-id')) v.approved = !v.approved;
      });
      save(); render();
      return;
    }

    if (act === 'delPay' && job) {
      job.payments = job.payments.filter(function (p) { return p.id !== el.getAttribute('data-id'); });
      save(); render(); toast('Payment removed');
      return;
    }

    if (act === 'delJob' && job) {
      if (!confirm('Delete "' + job.name + '" and all its records?')) return;
      state.jobs = state.jobs.filter(function (j) { return j.id !== job.id; });
      save();
      route = { name: 'home', id: null };
      render();
      toast('Job deleted');
      return;
    }

    if (act === 'printJob' && job) {
      buildPrint(job);
      window.print();
      return;
    }

    if (act === 'demo') {
      state.jobs.push(sampleJob());
      save(); render(); toast('Sample job added');
      return;
    }

    if (act === 'export') {
      var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'site-money-' + todayISO() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('Backup downloaded');
      return;
    }

    if (act === 'reset') {
      if (!confirm('Erase every job and record on this device?')) return;
      if (!confirm('This cannot be undone.')) return;
      state = blank();
      save();
      route = { name: 'home', id: null };
      render();
      toast('All data erased');
      return;
    }
  });

  document.addEventListener('change', function (event) {
    var el = event.target;
    if (el.id === 'importFile' && el.files && el.files[0]) {
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var incoming = JSON.parse(String(reader.result));
          if (!incoming || !Array.isArray(incoming.jobs)) throw new Error('bad');
          localStorage.setItem(KEY, JSON.stringify(incoming));
          state = load();
          route = { name: 'home', id: null };
          render();
          toast('Backup restored');
        } catch (err) {
          alert('That does not look like a Site Money backup.');
        }
      };
      reader.readAsText(el.files[0]);
    }
  });

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form.id) return;
    var job = currentJob();

    if (form.id === 'jobForm') {
      event.preventDefault();
      state.jobs.push({
        id: uid(),
        name: form.name.value.trim() || 'Untitled job',
        client: form.client.value.trim(),
        clientPhone: form.clientPhone.value.trim(),
        location: form.location.value.trim(),
        contractSum: Number(form.contractSum.value) || 0,
        retentionPct: form.retentionPct.value === '' ? 10 : Number(form.retentionPct.value) || 0,
        startDate: form.startDate.value || todayISO(),
        quoteRef: form.quoteRef.value.trim(),
        certificates: [],
        variations: [],
        payments: []
      });
      save();
      showNewJob = false;
      route = { name: 'job', id: state.jobs[state.jobs.length - 1].id };
      render();
      toast('Job created');
      return;
    }

    if (form.id === 'certForm' && job) {
      event.preventDefault();
      var gross = Number(form.gross.value) || 0;
      if (!gross) { toast('Enter the work done'); return; }
      job.certificates.push({
        id: uid(),
        date: form.date.value || todayISO(),
        description: form.description.value.trim(),
        gross: gross,
        retentionPct: null
      });
      save(); render(); toast('Certificate added');
      return;
    }

    if (form.id === 'varForm' && job) {
      event.preventDefault();
      var amount = Number(form.amount.value) || 0;
      if (!amount) { toast('Enter the amount'); return; }
      job.variations.push({
        id: uid(),
        date: form.date.value || todayISO(),
        description: form.description.value.trim(),
        amount: amount,
        approved: !!form.approved.checked
      });
      save(); render(); toast('Variation added');
      return;
    }

    if (form.id === 'payForm' && job) {
      event.preventDefault();
      var paid = Number(form.amount.value) || 0;
      if (!paid) { toast('Enter the amount'); return; }
      job.payments.push({
        id: uid(),
        date: form.date.value || todayISO(),
        amount: paid,
        method: form.method.value,
        ref: form.ref.value.trim()
      });
      save(); render(); toast('Payment recorded');
      return;
    }

    if (form.id === 'contractorForm') {
      event.preventDefault();
      state.contractor.name = form.name.value.trim();
      state.contractor.business = form.business.value.trim();
      state.contractor.phone = form.phone.value.trim();
      save(); render(); toast('Details saved');
      return;
    }
  });

  function sampleJob() {
    var d = new Date();
    function ago(days) {
      var x = new Date(d.getTime() - days * 86400000);
      return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
    }
    return {
      id: uid(),
      name: 'Rongai 4-bedroom house',
      client: 'Mr. Kimani',
      clientPhone: '0712 345 678',
      location: 'Rongai, Nakuru',
      contractSum: 2500000,
      retentionPct: 10,
      startDate: ago(75),
      quoteRef: 'QT-014',
      certificates: [
        { id: uid(), date: ago(60), description: 'Cert 1 — foundation and ground slab', gross: 620000, retentionPct: null },
        { id: uid(), date: ago(30), description: 'Cert 2 — walls to ring beam', gross: 480000, retentionPct: null }
      ],
      variations: [
        { id: uid(), date: ago(40), description: 'Extra soak pit requested by client', amount: 85000, approved: true },
        { id: uid(), date: ago(12), description: 'Upgrade to porcelain tiles, ground floor', amount: 140000, approved: false }
      ],
      payments: [
        { id: uid(), date: ago(52), amount: 500000, method: 'mpesa', ref: 'QGH4XYZ12A' },
        { id: uid(), date: ago(20), amount: 400000, method: 'bank', ref: 'KCB/8891' }
      ]
    };
  }

  render();
})();
