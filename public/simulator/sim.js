// "Be the caller" practice line (src/simulator.ts). Server text is only ever set with textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var log = $('log'), form = $('say-form'), input = $('say'), btn = $('say-btn'), startBtn = $('start'), err = $('error');
  var callId = null;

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
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function end() {
    callId = null;
    form.hidden = true;
    startBtn.hidden = false;
    startBtn.textContent = 'Call again';
    startBtn.focus();
  }

  startBtn.addEventListener('click', function () {
    err.textContent = '';
    startBtn.disabled = true;
    log.textContent = '';
    $('result').hidden = true;
    post('calls').then(function (j) {
      callId = j.id;
      $('judge').textContent = JUDGE[j.judge] || '';
      say(j.lines);
      startBtn.hidden = true;
      form.hidden = false;
      input.focus();
    }).catch(function (e) { err.textContent = e.message; })
      .then(function () { startBtn.disabled = false; });
  });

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
      input.value = '';
      say(j.lines);
      if (j.done) {
        showResult(j.result, j.lines[j.lines.length - 1] || '');
        end();
      }
    }).catch(function (e) {
      // The line was not taken: remove it and keep it in the box to send again.
      wait.remove();
      mine.remove();
      err.textContent = e.message;
      if (e.status === 404 || e.status === 500) end();
    }).then(function () {
      btn.disabled = false;
      input.disabled = false;
      if (callId) input.focus();
    });
  });
})();
