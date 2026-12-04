(() => {
  // ---------- Fade sections in as guests scroll ----------
  const animated = document.querySelectorAll('.fade-up, .timeline');
  document.querySelectorAll('.t-item').forEach((item, i) => item.style.setProperty('--n', i));

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    animated.forEach((el) => io.observe(el));
  } else {
    animated.forEach((el) => el.classList.add('is-in'));
  }

  // ---------- Highlight the section you're looking at in the top menu ----------
  // only the menu links that point to sections on this page (Registry is its own page)
  const links = [...document.querySelectorAll('.section-nav a[href^="#"]')];
  const sections = links.map((a) => document.querySelector(a.getAttribute('href')));
  function updateActive() {
    let current = null;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top < window.innerHeight * 0.4) current = i;
    });
    links.forEach((a, i) => a.classList.toggle('is-active', i === current));
  }
  window.addEventListener('scroll', updateActive, { passive: true });
  updateActive();

  // ---------- "Will you be taking the wedding shuttle?" ----------
  // Paste the Google Apps Script web app URL here (see google-apps-script/README.md).
  // Each answer is saved to your private Google Sheet as: date, name, Yes/No.
  const SHUTTLE_SHEET_URL = 'https://script.google.com/macros/s/AKfycbxX-AwqOxt9A5smezIRT63RSUt66FozxIn0oy_Y6ijf06HAcrvybYMT6KS_QGYrhT2OvA/exec';

  const SHUTTLE_KEY = 'shuttleAnswer';
  const form = document.getElementById('shuttleForm');
  const choices = [...document.querySelectorAll('.shuttle-choice')];
  const nameRow = document.getElementById('shuttleNameRow');
  const nameInput = document.getElementById('shuttleName');
  const sendBtn = document.getElementById('shuttleSend');
  const thanks = document.getElementById('shuttleThanks');
  const THANK_YOU = {
    yes: "Great! See you in the hotel lobby at 4:45 PM.",
    no: "No problem! We'll see you at the ranch at 6:00 PM.",
  };
  let chosen = null;

  const say = (text, isError = false) => {
    thanks.textContent = text;
    thanks.classList.toggle('is-error', isError);
  };
  const pick = (answer) => {
    chosen = answer;
    choices.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.answer === answer)));
  };

  async function sendShuttleAnswer(name, answer) {
    if (!SHUTTLE_SHEET_URL) return true;   // not connected yet: answers stay on this device only
    const res = await fetch(SHUTTLE_SHEET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // keeps Google happy (no preflight)
      body: JSON.stringify({ type: 'shuttle', name, answer }),
    });
    const data = await res.json();
    return data && data.ok;
  }

  if (form) {
    choices.forEach((button) => {
      button.addEventListener('click', () => {
        pick(button.dataset.answer);
        nameRow.hidden = false;
        say('');
        nameInput.focus();
      });
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = nameInput.value.trim().replace(/\s+/g, ' ');
      if (!chosen) { say('Please choose Yes or No first.', true); return; }
      if (name.split(' ').length < 2) { say('Please enter your first and last name.', true); nameInput.focus(); return; }

      sendBtn.disabled = true;
      say('Sending…');
      try {
        const ok = await sendShuttleAnswer(name, chosen);
        if (!ok) throw new Error('not saved');
        const first = name.split(' ')[0];
        say(`Thanks, ${first}! ${THANK_YOU[chosen]}`);
        nameRow.hidden = true;
        try { localStorage.setItem(SHUTTLE_KEY, JSON.stringify({ name, answer: chosen })); } catch (e) { /* storage blocked: fine */ }
      } catch (err) {
        say("Sorry, that didn't go through. Please try again.", true);
      } finally {
        sendBtn.disabled = false;
      }
    });

    // Show a returning guest what they answered (they can tap a button to change it)
    try {
      const saved = JSON.parse(localStorage.getItem(SHUTTLE_KEY) || 'null');
      if (saved && (saved.answer === 'yes' || saved.answer === 'no')) {
        pick(saved.answer);
        nameInput.value = saved.name || '';
        say(`Thanks, ${(saved.name || '').split(' ')[0] || 'friend'}! ${THANK_YOU[saved.answer]}`);
      }
    } catch (e) { /* storage blocked or old format: fine */ }
  }

  // ---------- Map + directions from the venue address ----------
  const map = document.querySelector('.map');
  const directions = document.getElementById('directionsBtn');
  const address = (map.dataset.address || '').trim();
  if (address) {
    const q = encodeURIComponent(address);
    map.innerHTML = `<iframe title="Map to the venue" loading="lazy" src="https://www.google.com/maps?q=${q}&output=embed"></iframe>`;
    directions.href = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  } else {
    directions.addEventListener('click', (e) => e.preventDefault());
    directions.setAttribute('aria-disabled', 'true');
    directions.style.opacity = '.55';
  }
})();
