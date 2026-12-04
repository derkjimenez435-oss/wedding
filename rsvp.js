(() => {
  // The Google Apps Script web app that reads/writes the private "Guest List" tab.
  // The guest list itself never lives in this website's code.
  const SHEET_URL = 'https://script.google.com/macros/s/AKfycbxX-AwqOxt9A5smezIRT63RSUt66FozxIn0oy_Y6ijf06HAcrvybYMT6KS_QGYrhT2OvA/exec';
  const RSVP_CLOSES = new Date('2027-06-02T05:00:00Z');   // end of June 1, 2027 (Texas time)
  const NAME_KEY = 'rsvpName';

  const $ = (id) => document.getElementById(id);
  const findStep = $('findStep'), partyStep = $('partyStep'), doneStep = $('doneStep');
  const findFirst = $('findFirst'), findLast = $('findLast');
  const guestList = $('guestList');

  let searched = null;   // { first, last } the guest searched with
  let members = [];      // party from the sheet
  let closed = new Date() >= RSVP_CLOSES;

  // ---------- fade-in ----------
  const fades = document.querySelectorAll('.fade-up');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { threshold: 0.1 });
    fades.forEach((el) => io.observe(el));
  } else {
    fades.forEach((el) => el.classList.add('is-in'));
  }

  // ---------- talking to the Google Sheet ----------
  async function ask(payload) {
    const res = await fetch(SHEET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // no preflight for Google
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('network');
    return res.json();
  }

  function say(el, text, isError) {
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
  }

  function show(step) {
    [findStep, partyStep, doneStep].forEach((s) => { s.hidden = s !== step; });
    const panel = document.querySelector('.rsvp-panel');
    const top = panel.getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  }

  const fullName = (m) => `${m.first} ${m.last}`.trim();

  // ---------- Step 1: find the party ----------
  const LOOKUP_ERRORS = {
    'not-found': "We couldn't find that name. Please check the spelling and use the name on your invitation. Still stuck? Text Sarah at (832) 372-3304.",
    'multiple': "More than one guest has that name. Please text Sarah at (832) 372-3304 and she'll get you sorted.",
    'missing-name': 'Please enter your first and last name.',
    'couple': "That's the happy couple! Derek and Sarah are already marked as attending.",
  };

  findStep.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('findMsg');
    const first = findFirst.value.trim();
    const last = findLast.value.trim();
    if (!first || !last) { say(msg, 'Please enter your first and last name.', true); return; }

    const btn = $('findBtn');
    btn.disabled = true;
    say(msg, 'Looking for your invitation…');
    try {
      const data = await ask({ type: 'rsvp-lookup', first, last });
      if (!data.ok) { say(msg, LOOKUP_ERRORS[data.error] || 'Something went wrong. Please try again.', true); return; }
      searched = { first, last };
      members = data.members || [];
      closed = closed || !!data.closed;
      try { localStorage.setItem(NAME_KEY, JSON.stringify(searched)); } catch (err) { /* storage blocked: fine */ }
      say(msg, '');
      renderParty();
      show(partyStep);
    } catch (err) {
      say(msg, "Sorry, we couldn't connect. Please check your internet and try again.", true);
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- Step 2: answers ----------
  function choiceButtons(member, labels) {
    const wrap = document.createElement('div');
    wrap.className = 'rsvp-choices';
    wrap.setAttribute('role', 'group');
    [['yes', labels[0]], ['no', labels[1]]].forEach(([value, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rsvp-choice rsvp-choice-${value}`;
      b.textContent = text;
      b.dataset.value = value;
      b.setAttribute('aria-pressed', String(member.answer === value));
      b.disabled = closed;
      b.addEventListener('click', () => {
        // Tapping the chosen answer again clears it (unless it was already saved before)
        const next = (member.answer === value && !member.attending) ? '' : value;
        member.answer = next;
        wrap.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(next !== '' && x === b)));
        const li = wrap.closest('li');
        li.classList.toggle('is-yes', next === 'yes');
        li.classList.toggle('is-no', next === 'no');
        if (member.plusOne) li.querySelector('.rsvp-plus-names').hidden = next !== 'yes';
        say($('sendMsg'), '');
      });
      wrap.appendChild(b);
    });
    return wrap;
  }

  // Same name matching as the Google Sheet script: no accents, spaces or punctuation
  const nameKey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // The guest who searched; everyone else in the party is optional
  function findMe() {
    if (!searched) return null;
    const f = nameKey(searched.first), l = nameKey(searched.last);
    return members.find((m) => !m.plusOne && nameKey(m.first) === f && nameKey(m.last) === l)
      || members.find((m) => !m.plusOne && nameKey(m.first) === f && !nameKey(m.last))
      || null;
  }

  // You first, then your own plus-one, then everyone else in the party
  function orderedMembers(me) {
    if (!me) return { mine: [], others: members.slice() };
    const myName = nameKey(fullName(me));
    const mine = [me, ...members.filter((m) => m.plusOne && nameKey(m.plusOneOf) === myName)];
    return { mine, others: members.filter((m) => !mine.includes(m)) };
  }

  function renderParty() {
    guestList.textContent = '';
    const me = findMe();
    const { mine, others } = orderedMembers(me);
    const answeredBefore = members.some((m) => m.attending);

    const addDivider = (title, note) => {
      const li = document.createElement('li');
      li.className = 'rsvp-divider';
      li.innerHTML = '<p class="rsvp-divider-title"></p><p class="rsvp-divider-note"></p>';
      li.firstChild.textContent = title;
      li.lastChild.textContent = note;
      guestList.appendChild(li);
    };

    [...mine, ...others].forEach((m, index) => {
      if (me && others.length && index === mine.length) {
        addDivider('Others in your party', closed
          ? ''
          : "Optional. You can answer for them if you know, or leave it and they can RSVP with their own name.");
      }
      m.answer = m.attending || '';
      const li = document.createElement('li');
      li.className = 'rsvp-guest';
      m.el = li;
      if (m === me) li.classList.add('is-me');
      if (m.answer) li.classList.add(m.answer === 'yes' ? 'is-yes' : 'is-no');

      const name = document.createElement('p');
      name.className = 'rsvp-guest-name';

      if (m.plusOne) {
        li.classList.add('is-plus');
        name.innerHTML = '<span class="rsvp-tag"></span>';
        name.firstChild.textContent = m.plusOneOf ? `Plus-one for ${m.plusOneOf}` : 'Plus-one';
        const hint = document.createElement('p');
        hint.className = 'rsvp-plus-hint';
        hint.textContent = m.first ? fullName(m) : "You're welcome to bring a guest.";
        li.append(name, hint, choiceButtons(m, ['Bringing a guest', 'No guest']));

        const names = document.createElement('div');
        names.className = 'rsvp-names rsvp-plus-names';
        names.hidden = m.answer !== 'yes';
        names.innerHTML = `
          <label>Guest's first name <input type="text" class="plus-first" autocomplete="off"></label>
          <label>Guest's last name <input type="text" class="plus-last" autocomplete="off"></label>`;
        names.querySelector('.plus-first').value = m.first || '';
        names.querySelector('.plus-last').value = m.last || '';
        names.querySelectorAll('input').forEach((i) => { i.disabled = closed; });
        li.appendChild(names);
      } else {
        if (m === me && others.length) {
          const tag = document.createElement('span');
          tag.className = 'rsvp-tag';
          tag.textContent = 'You';
          li.appendChild(tag);
        }
        name.textContent = fullName(m);
        li.append(name, choiceButtons(m, ['Joyfully accepts', 'Regretfully declines']));
      }
      guestList.appendChild(li);
    });

    $('alreadyNote').hidden = !answeredBefore || closed;
    $('partyHelp').textContent = closed
      ? 'RSVPs closed on June 1, 2027. Here are your answers. To make a change, please text Sarah at (832) 372-3304.'
      : 'Please choose your answer below.';
    $('noteWrap').hidden = closed;
    $('sendBtn').hidden = closed;
    say($('sendMsg'), '');
  }

  partyStep.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (closed) return;
    const msg = $('sendMsg');

    // You only have to answer for yourself; everyone else in the party is optional
    const me = findMe();
    if (me && !me.answer) {
      say(msg, 'Please choose your own answer.', true);
      me.el.querySelector('.rsvp-choice').focus();
      return;
    }
    if (!members.some((m) => m.answer)) {
      say(msg, 'Please choose an answer.', true);
      return;
    }

    const answers = [];
    for (const m of members) {
      if (!m.answer) continue;   // no answer for this person: leave it for them
      if (m !== me && !m.plusOne && m.answer === m.attending) continue;   // already saved, unchanged
      const a = { id: m.id, attending: m.answer };
      if (m.plusOne) {
        const f = m.el.querySelector('.plus-first').value.trim();
        const l = m.el.querySelector('.plus-last').value.trim();
        if (m.answer === 'yes' && (!f || !l)) {
          say(msg, "Please add your guest's first and last name.", true);
          m.el.querySelector(f ? '.plus-last' : '.plus-first').focus();
          return;
        }
        if (f && l) { a.first = f; a.last = l; m.first = f; m.last = l; }
      }
      answers.push(a);
    }

    const btn = $('sendBtn');
    btn.disabled = true;
    say(msg, 'Sending your RSVP…');
    try {
      const data = await ask({ type: 'rsvp-save', first: searched.first, last: searched.last, members: answers, message: $('rsvpNote').value });
      if (!data.ok) {
        const errors = {
          closed: 'RSVPs closed on June 1, 2027. Please text Sarah at (832) 372-3304 for any changes.',
          changed: 'Your invitation was just updated. Please search for your name again.',
          'plusone-name': "Please add your guest's first and last name.",
          'plusone-invited': "Good news: that person already has their own invitation! They can RSVP with their own name. Please leave your plus-one blank or choose someone else.",
        };
        say(msg, errors[data.error] || 'Something went wrong. Please try again.', true);
        return;
      }
      members.forEach((m) => { if (m.answer) m.attending = m.answer; });
      $('rsvpNote').value = '';
      say(msg, '');
      renderDone();
      show(doneStep);
      doneStep.focus({ preventScroll: true });
    } catch (err) {
      say(msg, "Sorry, that didn't go through. Please check your internet and try again.", true);
    } finally {
      btn.disabled = false;
    }
  });

  $('notMeBtn').addEventListener('click', () => {
    findFirst.value = '';
    findLast.value = '';
    try { localStorage.removeItem(NAME_KEY); } catch (err) { /* fine */ }
    show(findStep);
    findFirst.focus();
  });

  // ---------- Step 3: thank you ----------
  function renderDone() {
    const me = findMe();
    const { mine, others } = orderedMembers(me);
    const list = $('doneList');
    list.textContent = '';
    const waiting = [];
    [...mine, ...others].forEach((m) => {
      if (!m.attending) {
        if (!m.plusOne) waiting.push(fullName(m));
        return;
      }
      if (m.plusOne && !m.first) return;
      const li = document.createElement('li');
      li.className = m.attending === 'yes' ? 'is-yes' : 'is-no';
      li.innerHTML = '<span></span><b></b>';
      li.querySelector('span').textContent = fullName(m);
      li.querySelector('b').textContent = m.attending === 'yes' ? 'Attending' : 'Not attending';
      list.appendChild(li);
    });
    if (waiting.length) {
      const li = document.createElement('li');
      li.className = 'is-waiting';
      li.textContent = `Not answered yet: ${waiting.join(', ')}. They can RSVP anytime with their own name.`;
      list.appendChild(li);
    }

    // The thank-you is about the person who replied
    const coming = me ? me.attending === 'yes' : members.some((m) => m.attending === 'yes');
    if (coming) {
      $('doneTitle').textContent = "We can't wait to see you!";
      $('doneText').textContent = "Your RSVP is saved. Take a look at the wedding details for the timeline, dress code, and the free shuttle from the hotel.";
      $('doneDetails').hidden = false;
    } else {
      $('doneTitle').textContent = "We'll miss you!";
      $('doneText').textContent = "Thank you for letting us know. You'll be with us in spirit.";
      $('doneDetails').hidden = true;
    }
  }

  $('changeBtn').addEventListener('click', () => {
    renderParty();
    show(partyStep);
  });

  // ---------- returning guests: fill in the name they used last time ----------
  try {
    const saved = JSON.parse(localStorage.getItem(NAME_KEY) || 'null');
    if (saved && saved.first && saved.last) {
      findFirst.value = saved.first;
      findLast.value = saved.last;
    }
  } catch (err) { /* storage blocked or old format: fine */ }
})();
