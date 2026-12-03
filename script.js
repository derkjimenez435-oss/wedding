(() => {
  const envelope = document.getElementById('envelope');
  const scene = document.getElementById('envelopeScene');
  const invitation = document.getElementById('invitation');
  const heading = document.getElementById('inviteHeading');
  const petalLayer = document.querySelector('.petals');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PETAL_COLORS = ['#E8B5AB', '#F1DC8F', '#94B9DC', '#C6AAE2', '#A6B791', '#F4C7BE'];
  const WEDDING_DAY = new Date(2027, 6, 24, 0, 0, 0); // July 24, 2027 (months start at 0)

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // ---------- Inside of the flap (floral liner + lace + pearl) ----------
  // Cut the open flap out of images/envelope-open-source.webp (x 815-1484, y 77-452)
  // and make the blue background between the lace scallops see-through.
  function prepareFlapLiner() {
    const back = document.querySelector('.flap-back');
    const src = new Image();
    src.onload = () => {
      try {
        const CW = 669, CH = 375;
        const canvas = document.createElement('canvas');
        canvas.width = CW;
        canvas.height = CH;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(src, 815, 77, CW, CH, 0, 0, CW, CH);
        const img = ctx.getImageData(0, 0, CW, CH);
        const p = img.data;
        // the floral part of the flap: always kept exactly as is
        const A = [30, CH], B = [639, CH], C = [335, 74];
        const side = (P, Q, R) => (R[0] - Q[0]) * (P[1] - Q[1]) - (R[1] - Q[1]) * (P[0] - Q[0]);
        const inside = (x, y) => {
          const s1 = side([x, y], A, B), s2 = side([x, y], B, C), s3 = side([x, y], C, A);
          return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
        };
        for (let y = 0; y < CH; y++) {
          for (let x = 0; x < CW; x++) {
            if (inside(x, y)) continue;
            const i = (y * CW + x) * 4;
            const blueness = p[i + 2] - p[i];            // background blue is ~45, lace is below 0
            const alpha = Math.min(1, Math.max(0, 1 - (blueness - 4) / 30));
            p[i + 3] = Math.round(alpha * 255);
          }
        }
        ctx.putImageData(img, 0, 0);
        back.style.backgroundImage = `url(${canvas.toDataURL('image/png')})`;
        back.classList.add('has-liner');
      } catch (err) {
        // if the browser blocks this, the plain paper flap stays
      }
    };
    src.src = 'images/envelope-open-source.webp';
  }
  prepareFlapLiner();


  let opened = false;

  // ---------- Envelope opening sequence ----------
  async function openEnvelope() {
    if (opened) return;
    opened = true;

    if (reduceMotion) {
      showInvitation();
      return;
    }

    scene.classList.add('is-opening');
    envelope.classList.add('is-open');      // seal pops, flap swings open
    await wait(850);
    envelope.classList.add('letter-out');   // letter slides up
    await wait(2000);                        // a moment to enjoy the open envelope
    startPetals();
    scene.classList.add('is-leaving');      // envelope fades away
    await wait(900);
    showInvitation();
  }

  function showInvitation() {
    scene.hidden = true;
    invitation.hidden = false;
    setStripSpeed();
    window.scrollTo(0, 0);
    // Two frames so the browser paints the hidden state before animating in
    requestAnimationFrame(() => requestAnimationFrame(() => invitation.classList.add('is-visible')));
    heading.focus({ preventScroll: true });
  }

  envelope.addEventListener('click', openEnvelope);

  // ---------- Falling petals ----------
  function startPetals() {
    const count = window.innerWidth < 600 ? 14 : 22;
    const rand = (min, max) => min + Math.random() * (max - min);

    for (let i = 0; i < count; i++) {
      const petal = document.createElement('span');
      petal.className = 'petal';
      petal.style.cssText = [
        `--x:${rand(0, 100)}vw`,
        `--s:${rand(8, 18)}px`,
        `--c:${PETAL_COLORS[i % PETAL_COLORS.length]}`,
        `--d:${rand(9, 17)}s`,
        `--delay:${rand(0, 5)}s`,
        `--drift:${rand(-20, 20)}vw`,
        `--spin:${rand(-360, 360)}deg`,
      ].join(';');
      petalLayer.appendChild(petal);
    }
  }

  // ---------- Photo strip ----------
  // Duplicate the photos so the row can loop with no gap, and fill wide screens.
  const strip = document.querySelector('.strip');
  const track = strip.querySelector('.strip-track');
  const set = track.querySelector('.strip-set');
  const originals = [...set.children];
  const photoWidth = 260; // smallest photo size, so we never add too few
  // On very wide screens, repeat the photos until one row is wider than the screen
  let rowWidth = originals.length * (photoWidth + 18);
  while (rowWidth < screen.width + photoWidth) {
    originals.forEach((fig) => {
      const extra = fig.cloneNode(true);
      extra.setAttribute('aria-hidden', 'true');
      set.appendChild(extra);
    });
    rowWidth += originals.length * (photoWidth + 18);
  }
  const copy = set.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('img').forEach((img) => (img.alt = ''));
  track.appendChild(copy);
  // Keep the same gentle pace no matter how long the row is
  const PIXELS_PER_SECOND = 40; // raise to go faster, lower to go slower
  function setStripSpeed() {
    const width = set.getBoundingClientRect().width;
    if (width) track.style.setProperty('--speed', `${width / PIXELS_PER_SECOND}s`);
  }
  window.addEventListener('resize', setStripSpeed);
  strip.addEventListener('click', () => strip.classList.toggle('is-paused')); // tap to pause on phones

  // Coming back from another page (index.html#invite) skips the envelope
  if (location.hash === '#invite') {
    opened = true;
    showInvitation();
  }

  // ---------- Countdown ----------
  const countdown = document.getElementById('countdown');
  const units = {
    days: countdown.querySelector('[data-unit="days"]'),
    hours: countdown.querySelector('[data-unit="hours"]'),
    minutes: countdown.querySelector('[data-unit="minutes"]'),
  };

  function tick() {
    const diff = WEDDING_DAY - new Date();
    if (diff <= 0) {
      countdown.innerHTML = '<p class="today">Today is the day!</p>';
      clearInterval(timer);
      return;
    }
    units.days.textContent = Math.floor(diff / 86400000);
    units.hours.textContent = Math.floor(diff / 3600000) % 24;
    units.minutes.textContent = Math.floor(diff / 60000) % 60;
  }

  const timer = setInterval(tick, 30000);
  tick();
})();
