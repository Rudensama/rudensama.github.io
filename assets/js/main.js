const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Contact email. It is also typed as backup text in contact, privacy, terms and copyright.
const user = 'rudensama.dev';
const domain = 'gmail.com';
const email = user + '@' + domain;

$$('[data-email]').forEach((link) => {
  link.href = 'mailto:' + email;
  link.textContent = email;
});

$$('[data-copy]').forEach((button) => {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(email);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Not copied';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
});

// Copyright year
$$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

// Home: the time in Ulaanbaatar
const clock = $('.clock');
if (clock) {
  const tick = () => {
    $('time', clock).textContent = new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit',
    });
    clock.hidden = false;
  };
  tick();
  setInterval(tick, 5000);
}

// Home: a letter of the name floats up when touched. Press the name and all of them go.
const nameEl = $('.name');
if (nameEl) {
  const letters = $$('span', nameEl);
  const float = (el) => {
    if (calm.matches) return;
    el.classList.add('up');
    clearTimeout(el.timer);
    el.timer = setTimeout(() => el.classList.remove('up'), 650);
  };
  const wave = () => letters.forEach((el, i) => setTimeout(float, i * 65, el));
  letters.forEach((el) => el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') float(el);
  }));
  nameEl.addEventListener('click', wave);
  setTimeout(wave, 500);
}

// Home: a mouse over a closed project shows its picture beside the pointer.
const peek = $('.peek');
if (peek) {
  let x = 0, y = 0, px = 0, py = 0, frame = 0;
  const step = () => {
    const dx = x - px, dy = y - py;
    px += dx * 0.16;
    py += dy * 0.16;
    const tilt = Math.max(-7, Math.min(7, dx * 0.06));
    peek.style.transform = `translate(${px}px, ${py}px) rotate(${tilt}deg)`;
    frame = peek.classList.contains('on') ? requestAnimationFrame(step) : 0;
  };
  const jump = () => { px = x; py = y; };
  const aim = (e) => {
    x = Math.min(e.clientX + 28, innerWidth - peek.offsetWidth - 16);
    y = Math.max(16, Math.min(e.clientY - peek.offsetHeight / 2, innerHeight - peek.offsetHeight - 16));
  };
  const hide = () => peek.classList.remove('on');

  $$('.rows details').forEach((row) => {
    const summary = $('summary', row);
    summary.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || row.open) return;
      const fresh = !peek.classList.contains('on');
      $('img', peek).src = $('.open img', row).src;
      peek.className = 'peek on ' + row.className;
      aim(e);
      if (fresh || calm.matches) jump();
      if (!frame) step();
    });
    summary.addEventListener('pointermove', (e) => {
      aim(e);
      if (calm.matches) jump();
    });
    summary.addEventListener('pointerleave', hide);
    summary.addEventListener('click', hide);
  });
  addEventListener('scroll', hide, { passive: true });
}
