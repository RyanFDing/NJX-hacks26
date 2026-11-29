// "Be the caller" practice line (src/simulator.ts). Server text is only ever set with textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var log = $('log'), form = $('say-form'), input = $('say'), btn = $('say-btn'), startBtn = $('start'), err = $('error');
  var callId = null;

  var JUDGE = {
    model: 'The screening AI that checks real calls will judge this one.',
    offline: "Today's limit for the screening AI is used up, so a simple keyword check judges instead. On a real call, the AI judges.",
  };
  var PHONE = {
    forward: 'Her phone rings as usual.',
    warn: 'Her phone rings, with a caution first.',
    block: "Her phone does not ring. You were asked to leave a message, which her family would see.",
  };
  var JUDGED_BY = { model: 'Judged by the screening AI.', offline: 'Judged by the keyword check only (the AI limit for today is used up).', none: 'No AI judgment was needed.' };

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
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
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
    $('r-family').textContent = res.reasoning;
    var ul = $('r-flags');
    ul.textContent = '';
    (res.redFlags || []).forEach(function (f) { var li = document.createElement('li'); li.textContent = f; ul.appendChild(li); });
    $('r-meta').textContent = res.questionsAsked + ' questions asked. ' + (JUDGED_BY[res.judge] || '');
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
    line('You', text, 'you');
    var wait = line('', 'GuardLine is listening…', 'wait');
    post('calls/' + callId + '/say', { text: text }).then(function (j) {
      wait.remove();
      input.value = '';
      say(j.lines);
      if (j.done) {
        showResult(j.result, j.lines[j.lines.length - 1] || '');
        end();
      }
    }).catch(function (e) {
      wait.remove();
      err.textContent = e.message;
      if (/ended/.test(e.message)) end();
    }).then(function () {
      btn.disabled = false;
      input.disabled = false;
      if (callId) input.focus();
    });
  });
})();
