const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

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
