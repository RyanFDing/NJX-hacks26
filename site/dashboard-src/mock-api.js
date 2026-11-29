// Sample-mode fake of the GuardLine server API (docs/API.md), running in this tab only.
// Replaces window.fetch for any path containing /api/..., whatever prefix the site is served under.
// All people, numbers and calls are fictional (555 numbers). Nothing is sent anywhere.
(function () {
  'use strict';
  var realFetch = window.fetch.bind(window);
  var iso = function (minAgo) { return new Date(Date.now() - minAgo * 60000).toISOString(); };
  var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
  var e164 = function (s) { return '+1' + digits(s).slice(-10); };
  var rec = function (o) {
    return Object.assign({ id: 'r1', name: 'Margaret', label: 'Mom', family_name: 'Dana', real_number: '+15555550101', guardline_number: '+15555550142', route: 'A', carrier: 'verizon',
      visibility: 'concerns', alert_forwarded: false, retention_days: 30, ntfy_server: 'https://ntfy.sh', ntfy_topic: 'gl-sample7k2m', has_ntfy_token: false,
      consent_at: null, declined_at: null, live_at: null, weekly_summary: true, preset: 'clear', fallback_set: false, has_family_code: false, created_at: iso(9000) }, o);
  };
  var call = function (id, outcome, min, o) {
    return Object.assign({ id: id, recipient_id: 'r1', caller_number: '+15555550' + (200 + Number(id.slice(1))), caller_name: null, stated_purpose: null, outcome: outcome,
      decision_source: 'screener', sure: true, risk_reasoning: null, red_flags: [], questions_asked: 2, screening_ms: 21000, transcript: null, has_voicemail: false,
      voicemail_seconds: null, voicemail_text: null, details_kept: true, created_at: iso(min) }, o || {});
  };
  // c1 and c2 are the same fictional calls as the public site's sample calls (src/core/scenarios.ts
  // 'grandchild-bail' and 'medicare-advisor'), so Margaret has one call history across the demo.
  var transcript = [
    { role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(60) },
    { role: 'caller', text: 'Grandma? Is that you?', timestamp: iso(60) },
    { role: 'receptionist', text: 'Thank you. And what is your name?', timestamp: iso(60) },
    { role: 'caller', text: "It's me, your grandson.", timestamp: iso(60) },
    { role: 'receptionist', text: 'What is it about, in a few words?', timestamp: iso(60) },
    { role: 'caller', text: "I got arrested and I need bail money right now. Please don't tell Mom.", timestamp: iso(59) }];
  var S = {
    people: [
      // Margaret: set up and live, with the defaults (the family sees stopped and cautioned calls only).
      rec({ consent_at: iso(20000), live_at: iso(20000), fallback_set: true, has_family_code: true }),
      // Walter: still in setup, so the setup flow can be tried.
      rec({ id: 'r2', name: 'Walter', label: 'Dad', guardline_number: '+15555550143', real_number: '+15555550102', family_name: 'Dana' })],
    calls: [
      call('c1', 'blocked', 60, { caller_number: '+15550100101', caller_name: 'her grandson (no name given)', stated_purpose: 'bail money', risk_reasoning: 'Caller claimed to be a grandson needing bail money and asked for secrecy, a common grandparent scam.', red_flags: ['bail money for a relative', 'secrecy request', 'no name given'], questions_asked: 3, transcript: transcript, has_voicemail: true, voicemail_seconds: 12, voicemail_text: "Grandma it's me, call me back at this number, and don't tell Mom." }),
      call('c10', 'missed', 200, { caller_number: 'unknown', decision_source: 'loop', sure: null, has_voicemail: true, voicemail_seconds: 5, voicemail_text: 'Hi, it is Lou from next door, please call me back when you can.' }),
      call('c2', 'held', 300, { caller_number: '+15550100109', sure: false, caller_name: 'Steve', stated_purpose: 'new Medicare benefits', risk_reasoning: 'Could not name a real company and kept the offer vague.', red_flags: ['unsolicited Medicare offer', 'vague organization'], questions_asked: 4, transcript: [{ role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(300) }, { role: 'caller', text: 'Is this the homeowner?', timestamp: iso(300) }, { role: 'receptionist', text: 'Thank you. And what is your name?', timestamp: iso(300) }, { role: 'caller', text: 'Steve, with the benefits center.', timestamp: iso(300) }, { role: 'receptionist', text: 'What is it about, in a few words?', timestamp: iso(300) }, { role: 'caller', text: 'There are new Medicare benefits she qualifies for, it only takes a few minutes.', timestamp: iso(300) }, { role: 'receptionist', text: 'Thanks, Steve. Which company are you calling from?', timestamp: iso(299) }, { role: 'caller', text: "It's the national benefits office. It's free.", timestamp: iso(299) }] }),
      // The AI check did not answer in time, so the call rang through with a caution (fail open).
      call('c11', 'held', 2500, { sure: false, risk_reasoning: 'The AI check did not answer in time, so the call was put through with a caution.', decision_source: 'timeout', questions_asked: 3 }),
      call('c3', 'forwarded', 900, { caller_name: 'Pat from the clinic', stated_purpose: 'appointment' }),
      call('c4', 'whitelisted', 1200, { decision_source: 'trusted', sure: null }),
      call('c5', 'hung_up', 1500, { sure: null, decision_source: 'caller' }),
      call('c6', 'blocked', 2000, { has_voicemail: true, voicemail_seconds: 8, voicemail_text: '' }),
      call('c7', 'held', 3000, { decision_source: 'emergency_claim', sure: false, questions_asked: 1, transcript: [{ role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(3000) }, { role: 'caller', text: 'Margaret. It is an emergency, I need to talk to her now.', timestamp: iso(3000) }] }),
      call('c8', 'forwarded', 4000, { sure: true })],
    contacts: { r1: [{ id: 'k1', phone_number: '+15555550311', name: 'Corner Pharmacy', kind: 'trusted', relationship: 'pharmacy' }, { id: 'k2', phone_number: '+15555550312', name: 'St. Mary Hospital', kind: 'emergency', relationship: null }] },
    facts: { r1: [{ id: 'f1', fact: 'The first dog was called Biscuit', created_at: iso(900) }] },
    seq: 10, role: 'admin', testSeen: {}
  };
  var PRESETS = [
    // Same words as src/core/decision.ts PRESETS (GET /api/presets).
    { id: 'clear', name: 'Stop only clear scams (recommended)', meaning: 'Stops a call only when it is near-certain and there is a named reason. Doubtful calls ring through with a caution.' },
    { id: 'warn_more', name: 'Warn on more calls', meaning: 'Same stops, but any warning sign, or any doubt, means a caution before the call rings.' },
    { id: 'never_stop', name: "Never stop a call, only ask who's calling", meaning: 'Every call rings through. Doubtful calls come with a caution.' }];
  // Same codes as src/forwarding-codes.ts (GET /api/forwarding-codes).
  var CODES = { verizon: { on: '*71{n}', off: '*73', note: 'If *71 does not work, Verizon says to call customer service. Verizon home phone uses different codes.', source: 'https://www.verizon.com/support/how-to-use-call-forwarding', verified: false },
    att: { on: '*61*{n}#  and  *67*{n}#  and  *62*{n}#', off: '#61#  and  #67#  and  #62#', note: 'The no-answer, busy and unreachable codes are the standard GSM codes and were not found on an AT&T page: test them.', source: 'https://www.att.com/device-support/article/wireless/KM1504443/ATT/sms:', verified: false },
    tmobile: { on: '**61*1{n}#  and  **67*1{n}#  and  **62*1{n}#', off: '##61#  and  ##67#  and  ##62#', note: 'Check that each code took effect with *#61#, *#67# and *#62#.', source: 'https://www.t-mobile.com/support/plans-features/self-service-short-codes/', verified: false } };

  // With visibility 'concerns' the server lists clean calls without details (docs/API.md).
  function view(r, c) {
    if (r.visibility === 'all' || (c.outcome !== 'forwarded' && c.outcome !== 'whitelisted' && c.outcome !== 'missed') || (c.has_voicemail && c.outcome !== 'missed')) return c;
    return Object.assign({}, c, { caller_number: null, caller_name: null, stated_purpose: null, risk_reasoning: null, red_flags: [], transcript: null, sure: null, voicemail_text: null, details_kept: false });
  }
  function reply(status, body) { return new Response(JSON.stringify(body), { status: status, headers: { 'Content-Type': 'application/json' } }); }
  function status(r) {
    return { twilio_account: 'full', number_found: true, voice_url_ok: true, fallback_set: !!r.fallback_set,
      fallback_twiml: '<Response><Dial>' + r.real_number + '</Dial></Response>', voice_url: 'https://sample.invalid/voice/incoming',
      contacts: (S.contacts[r.id] || []).length, consent_at: r.consent_at, last_call_at: null };
  }

  S.loggedIn = true; // the sample opens already signed in
  function handle(path, m, u, body) {
    if (path === '/login') { S.loggedIn = true; return reply(200, { role: 'admin' }); }
    if (path === '/logout') { S.loggedIn = false; return reply(200, { ok: true }); }
    if (!S.loggedIn) return reply(401, { error: 'Sign in first.' });
    if (path === '/me' || path === '/session') return reply(200, { role: 'admin' });
    if (path === '/presets') return reply(200, PRESETS);
    if (path === '/forwarding-codes') return reply(200, CODES);
    if (path === '/service-status') return reply(200, { ok: true, consecutive_failures: 0, last_failure_at: null, last_success_at: iso(1) });
    if (path === '/backup') return reply(404, { error: 'Sample: there is no real database to download.' });
    if (path === '/doctor') return reply(200, { checks: [
      { name: 'Sample: server is up', level: 'ok', detail: 'Sample check. Nothing was tested.' },
      { name: 'Sample: Twilio keys', level: 'ok', detail: 'Sample check. Nothing was tested.' },
      { name: 'Sample: model key', level: 'ok', detail: 'Sample check. Nothing was tested.' },
      { name: 'Sample: alerts', level: 'ok', detail: 'Sample check. Nothing was tested.' },
      { name: 'Sample: database backup', level: 'warn', detail: 'Sample warning: no backup has been downloaded yet.', fix: 'Sample: in a real install, download a backup from Settings.' }] });
    if (path === '/recipients' && m === 'GET') return reply(200, S.people);
    if (path === '/recipients' && m === 'POST') {
      var last4 = digits(body.guardline_number).slice(-4);
      if (S.people.some(function (x) { return x.guardline_number.slice(-4) === last4; })) return reply(409, { error: 'That GuardLine number is already protecting someone.' });
      var r = rec({ name: body.name, label: body.label, family_name: body.family_name, real_number: e164(body.real_number), guardline_number: e164(body.guardline_number),
        id: 'r' + (++S.seq), carrier: body.carrier || null, route: body.route || 'A', consent_at: null, fallback_set: false, created_at: iso(0) });
      S.people.push(r); return reply(201, r);
    }
    var mm = /^\/recipients\/([^/]+)(?:\/(.*))?$/.exec(path);
    if (!mm) return reply(404, { error: 'Not found.' });
    var rid = decodeURIComponent(mm[1]), rest = mm[2];
    var r2 = S.people.filter(function (x) { return x.id === rid; })[0];
    if (!r2) return reply(404, { error: 'Not found.' });
    var mine = function () { return S.calls.filter(function (c) { return c.recipient_id === rid; }); };
    if (!rest) {
      if (m === 'PATCH') {
        if (body.visibility === 'all') return reply(403, { error: 'Only they can choose that, by pressing 1 on a phone call from GuardLine.' });
        if (body.live === false) { r2.live_at = null; delete body.live; }
        if (body.declined_at === null) r2.declined_at = null;
        Object.keys(body).forEach(function (k) { if (k === 'ntfy_token') r2.has_ntfy_token = !!body[k]; else if (k === 'real_number' || k === 'guardline_number') r2[k] = e164(body[k]); else r2[k] = body[k]; });
        return reply(200, r2);
      }
      if (m === 'DELETE') { S.people = S.people.filter(function (x) { return x !== r2; }); return reply(200, { ok: true, recordings: 0, recordings_pending: 0, fallback_removed: true }); }
      return reply(200, r2);
    }
    if (rest === 'summary') {
      // Same rule as the server's getSummary: no saved numbers, missed calls or the family's test call.
      var all = mine();
      var cs = all.filter(function (c) { return !c.is_test && c.outcome !== 'whitelisted' && c.outcome !== 'missed'; });
      var cnt = function (f) { return cs.filter(f).length; };
      return reply(200, { week: { checked: cs.length, stopped: cnt(function (c) { return c.outcome === 'blocked'; }), caution: cnt(function (c) { return c.outcome === 'held'; }),
        put_through: cnt(function (c) { return c.outcome === 'forwarded'; }), hung_up: cnt(function (c) { return c.outcome === 'hung_up'; }), messages: cnt(function (c) { return c.has_voicemail; }) },
        last_call_at: all.length ? all[0].created_at : null });
    }
    if (rest === 'calls' && m === 'GET') {
      var since = u.searchParams.get('since');
      if (since) {
        // Step 8 test call: a fake call appears about 4 seconds after the step opened.
        var key = rid + '|' + since, t0 = S.testSeen[key];
        if (!r2.live_at) return reply(200, []);
        if (!t0) { S.testSeen[key] = Date.now(); return reply(200, []); }
        if (Date.now() - t0 < 4000) return reply(200, []);
        var id = 'ct' + rid;
        var existing = S.calls.filter(function (c) { return c.id === id; })[0];
        if (!existing) { existing = call('c9', 'held', 0, { id: id, recipient_id: rid, caller_number: '+15555550999', caller_name: 'Dana (test call)', stated_purpose: 'a test call', sure: false, transcript: [{ role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(0) }, { role: 'caller', text: 'Walter, please.', timestamp: iso(0) }, { role: 'receptionist', text: 'And what is your name?', timestamp: iso(0) }, { role: 'caller', text: 'Dana. This is a test call.', timestamp: iso(0) }] }); existing.id = id; S.calls.unshift(existing); }
        return reply(200, [existing]);
      }
      return reply(200, mine().map(function (c) { return view(r2, c); }));
    }
    var cm = /^calls\/([^/]+)(\/voicemail|\/trust|\/test)?$/.exec(rest);
    if (cm) {
      if (cm[2] === '/voicemail') { var vc = S.calls.filter(function (x) { return x.id === cm[1]; })[0]; if (vc && view(r2, vc).details_kept === false) return reply(403, { error: 'It stays private unless they share it.' }); return reply(404, { error: 'Sample: there is no real recording.' }); }
      if (cm[2] === '/test') { S.calls.forEach(function (x) { if (x.id === cm[1]) x.is_test = true; }); return reply(200, { ok: true }); }
      if (cm[2] === '/trust') {
        var src = S.calls.filter(function (x) { return x.id === cm[1]; })[0];
        var c0 = { id: 'k' + (++S.seq), phone_number: src ? src.caller_number : '+15555550200', name: (body && body.name) || (src && src.caller_name) || 'Saved caller', kind: 'trusted', relationship: null };
        (S.contacts[rid] = S.contacts[rid] || []).push(c0); return reply(201, c0);
      }
      var c = mine().filter(function (x) { return x.id === cm[1]; })[0];
      return c ? reply(200, view(r2, c)) : reply(404, { error: 'No such call.' });
    }
    var list = function (store) { return (store[rid] = store[rid] || []); };
    if (rest === 'contacts') {
      if (m === 'POST') {
        var ph = e164(body.phone_number);
        if (list(S.contacts).some(function (x) { return x.phone_number === ph; })) return reply(409, { error: 'That number is already saved.' });
        var k = { id: 'k' + (++S.seq), phone_number: ph, name: body.name, kind: body.kind || 'trusted', relationship: body.relationship || null };
        list(S.contacts).push(k); return reply(201, k);
      }
      return reply(200, list(S.contacts));
    }
    if ((cm = /^contacts\/([^/]+)$/.exec(rest))) { S.contacts[rid] = list(S.contacts).filter(function (x) { return x.id !== cm[1]; }); return reply(200, { ok: true }); }
    if (rest === 'facts') {
      if (m === 'POST') { var f = { id: 'f' + (++S.seq), fact: body.fact, created_at: iso(0) }; list(S.facts).push(f); return reply(201, f); }
      return reply(200, list(S.facts));
    }
    if ((cm = /^facts\/([^/]+)$/.exec(rest))) { S.facts[rid] = list(S.facts).filter(function (x) { return x.id !== cm[1]; }); return reply(200, { ok: true }); }
    if (rest === 'alerts/test') return reply(200, { ok: true });
    if (rest === 'delete-data') { var n = mine().length; S.calls = S.calls.filter(function (c) { return c.recipient_id !== rid; }); S.contacts[rid] = []; S.facts[rid] = []; return reply(200, { deleted: { calls: n, contacts: 0, facts: 0, recordings: 0 }, recordings_pending: 0 }); }
    if (rest === 'family-code') { if (m === 'DELETE') { r2.has_family_code = false; return reply(200, { ok: true }); } r2.has_family_code = true; return reply(200, { code: 'SAMPLE-7KQ2-9XTR' }); }
    if (rest === 'setup/call-her') {
      // Sample: pretend she picks up and presses 1 about 3 seconds later.
      var purpose = body.purpose;
      setTimeout(function () {
        if (purpose === 'visibility') r2.visibility = 'all';
        else { r2.consent_at = iso(0); r2.live_at = iso(0); r2.declined_at = null; }
      }, 3000);
      return reply(200, { ok: true, purpose: purpose, sample: true });
    }
    if (rest === 'go-live') {
      if (r2.declined_at) return reply(409, { error: 'They said no on the phone. Ask them again before turning GuardLine on.' });
      if (!r2.consent_at && !body.without_consent) return reply(409, { error: 'GuardLine needs their yes first. Ask them on the phone (setup step 8).' });
      r2.live_at = iso(0); return reply(200, r2);
    }
    if (rest === 'setup/auto-fallback') { r2.fallback_set = true; return reply(200, status(r2)); }
    if (rest === 'setup/status' || rest === 'setup/connect-number') return reply(200, status(r2));
    return reply(404, { error: 'Not found.' });
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var u;
    try { u = new URL(url, location.href); } catch (e) { return realFetch(input, init); }
    var am = /\/api(\/.*)$/.exec(u.pathname);
    if (!am) return realFetch(input, init);
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var body = {};
    try { if (init && typeof init.body === 'string') body = JSON.parse(init.body); } catch (e) { body = {}; }
    return Promise.resolve().then(function () { return handle(am[1], method, u, body); });
  };

  // <audio src="/api/.../voicemail"> would hit the static host and log a 404. Point it at a tiny
  // undecodable data URL instead: the player still raises its error event, and the page then asks
  // the (mocked) fetch for the plain-words reason.
  var NOAUDIO = 'data:audio/mpeg;base64,AAAA';
  var swap = function (v) { return /\/api\//.test(String(v)) ? NOAUDIO : v; };
  var setAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) { return setAttr.call(this, n, this instanceof HTMLMediaElement && n === 'src' ? swap(v) : v); };
  var desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  if (desc && desc.set) Object.defineProperty(HTMLMediaElement.prototype, 'src', { get: desc.get, set: function (v) { desc.set.call(this, swap(v)); }, configurable: true });

  // "Sample: any password works" note above the sign-in field, and room under the fixed banner.
  // The banner sits in the page flow (not fixed), so it never covers a focused control (A11Y-REVIEW-2 M1).
  window.addEventListener('DOMContentLoaded', function () {
    new MutationObserver(function () {
      var input = document.getElementById('secret');
      if (input && !document.getElementById('sample-login-note')) {
        var p = document.createElement('p'); p.id = 'sample-login-note'; p.className = 'sample-note';
        p.textContent = 'Sample: any password works. Type anything and press Sign in.';
        var form = input.form; if (form) form.insertBefore(p, form.firstChild);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
