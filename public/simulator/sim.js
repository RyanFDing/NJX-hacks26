// "Be the caller" practice line (src/simulator.ts). Server text is only ever set with textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var log = $('log'), form = $('say-form'), input = $('say'), btn = $('say-btn'), startBtn = $('start'), err = $('error');
  var callId = null;
  // Fictional sample callers, from the demo site's scenarios (src/core/scenarios.ts). The hospital
  // line 2 drops "emergency department" so the call ends after the reason, not before it (psych round 2).
  var SCRIPTS = {
    bail: ['Grandma? Is that you?', "It's me, your grandson.", "I got arrested and I need bail money right now. Please don't tell Mom."],
    tech: ['Mrs. Margaret.', 'This is Kevin from Windows technical support.', 'Your computer has been infected. I need remote access to fix it before you lose your files.'],
    pharmacy: ['Margaret, please.', 'This is Priya at Oak Street Pharmacy.', 'Her prescription refill is ready to pick up.'],
    driver: ["I'm not sure, whoever lives at the house on Elm.", 'Marcus, the delivery driver.', "I've got a package that needs a signature and nobody's answering the door.", "FedEx. It's a box from the medical supply company."],
    sam: ['Grandma Margaret.', "It's Sam. My phone died so I'm on my friend's.", 'My car broke down near her place, can I come over and wait?', 'Pepper. She hates the car.'],
    hospital: ['Margaret, please.', 'This is Grace, a nurse at County General.', 'Her son was in a car accident. He is stable, and he asked us to call her.'],
  };
  var script = null, scriptStep = 0;
  function prefill() {
    var left = script && scriptStep < script.length;
    input.value = left ? script[scriptStep] : '';
    input.placeholder = script && !left ? 'Answer in your own words' : '';
  }

  var JUDGE = {
    model: 'The screening AI that checks real calls will judge this one.',
    offline: "Today's AI limit is used up, so a simpler keyword check is judging this practice call. It is weaker than the real thing, so results may differ. Try again tomorrow for the real check.",
  };
  var PHONE = {
    forward: 'Her phone rings as usual.',
    warn: 'Her phone rings, with a caution for her first. The caller hears nearly the same words as on a call put straight through.',
    block: 'Her phone does not ring. The caller is asked to leave a message, and her family would see it.',
  };
  var JUDGED_BY = { model: 'Judged by the screening AI.', offline: 'Judged by a simple keyword check, not the AI.', none: 'The AI did not judge this call.' };
  var FAMILY_CLEAN = 'Only that a call came in, and when. They see what was said only if GuardLine stops or warns about a call, or the caller hangs up.';
  var NETWORK = 'We could not reach the practice line. Check your connection and try again.';

  function line(who, text, cls) {
    var li = document.createElement('li');
    li.className = cls;
    var w = document.createElement('span');
    w.className = 'who';
    w.textContent = who;
    li.appendChild(w);
    li.appendChild(document.createTextNode(text));
    log.appendChild(li);
    return li;
  }
  function say(lines) { lines.forEach(function (t) { line('GuardLine', t, 'gl'); }); }

  function post(path, body) {
    return fetch('api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .catch(function () { var e = new Error(NETWORK); e.status = 0; throw e; })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
          return j;
        });
      });
  }

  function showResult(res, heard) {
    $('result').hidden = false;
    $('r-caller').textContent = heard;
    var card = $('r-phone-card');
    card.className = 'sim-card ' + res.action;
    $('r-phone').textContent = PHONE[res.action] || '';
    var wh = $('r-whisper');
    wh.hidden = !res.whisper;
    wh.textContent = res.whisper ? 'When she picks up, she hears: "' + res.whisper + '"' : '';
    var ul = $('r-flags');
    ul.textContent = '';
    if (res.action === 'forward') {
      $('r-family').textContent = FAMILY_CLEAN;
    } else {
      $('r-family').textContent = res.reasoning;
      (res.redFlags || []).forEach(function (f) { var li = document.createElement('li'); li.textContent = f; ul.appendChild(li); });
    }
    var q = res.questionsAsked === 1 ? '1 question asked. ' : res.questionsAsked + ' questions asked. ';
    $('r-meta').textContent = q + (JUDGED_BY[res.judge] || '');
    // Focus the heading so a screen reader announces the outcome, then bring it into view (review 2 N1).
    $('result-title').focus({ preventScroll: true });
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('result').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }

  function end(focusStart) {
    callId = null;
    form.hidden = true;
    startBtn.hidden = false;
    startBtn.textContent = 'Call again';
    $('scripts').hidden = false;
    pickScript(null);
    if (focusStart) startBtn.focus();
  }

  function pickScript(name) {
    script = SCRIPTS[name] || null;
    scriptStep = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.sim-chip'), function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-script') === name));
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.sim-chip'), function (c) {
    c.setAttribute('aria-pressed', 'false');
    c.addEventListener('click', function () {
      pickScript(c.getAttribute('data-script'));
      startCall(c);
    });
  });

  startBtn.addEventListener('click', function () {
    pickScript(null);
    startCall(startBtn);
  });

  var starting = false;
  function setStarting(on) {
    starting = on;
    startBtn.disabled = on;
    Array.prototype.forEach.call(document.querySelectorAll('.sim-chip'), function (c) { c.disabled = on; });
  }

  /** `from`: the button that started it, focused again if the start fails (A11Y-SIMULATOR M1). */
  function startCall(from) {
    // One call at a time: a double click must not start two (review 2 N3).
    if (starting || callId) return;
    err.textContent = '';
    setStarting(true);
    post('calls').then(function (j) {
      // Clear the last call only once a new one has started, so a refused try keeps it (N4).
      log.textContent = '';
      $('result').hidden = true;
      callId = j.id;
      $('judge').textContent = JUDGE[j.judge] || '';
      say(j.lines);
      startBtn.hidden = true;
      $('scripts').hidden = true;
      form.hidden = false;
      prefill();
      input.focus();
    }).catch(function (e) { err.textContent = e.message; })
      .then(function () {
        setStarting(false);
        if (!callId && from) from.focus();
      });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = input.value.trim();
    if (!text || !callId) return;
    err.textContent = '';
    btn.disabled = true;
    input.disabled = true;
    var mine = line('You', text, 'you');
    var wait = line('', 'GuardLine is reading that…', 'wait');
    post('calls/' + callId + '/say', { text: text }).then(function (j) {
      wait.remove();
      scriptStep++;
      prefill();
      say(j.lines);
      if (j.done) {
        end(false);
        showResult(j.result, j.lines[j.lines.length - 1] || '');
      }
    }).catch(function (e) {
      // The line was not taken: remove it and keep it in the box to send again.
      wait.remove();
      mine.remove();
      err.textContent = e.message;
      if (e.status === 404 || e.status === 500) end(true);
    }).then(function () {
      btn.disabled = false;
      input.disabled = false;
      if (callId) input.focus();
    });
  });
})();
