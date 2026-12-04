/**
 * Page behaviour. The content works without JavaScript; this only adds the mobile menu,
 * the current-section highlight and the accordion. No scroll-triggered or hover effects.
 */

export function initUI() {
  initYear();
  initMobileMenu();
  initSectionTracking();
  initAccordion();
}

function initYear() {
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
}

function initMobileMenu() {
  const btn = document.querySelector('.nav-menu');
  const menu = document.getElementById('mobile-menu');
  if (!btn || !menu) return;
  const label = btn.querySelector('.sr-only');
  const set = (open) => {
    btn.setAttribute('aria-expanded', String(open));
    if (label) label.textContent = open ? 'Close menu' : 'Open menu';
    menu.hidden = !open;
    document.body.style.overflow = open ? 'hidden' : '';
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { set(false); btn.focus(); }
  });
  matchMedia('(min-width: 861px)').addEventListener?.('change', (e) => { if (e.matches) set(false); });
}

// Marks the section in view: drives the nav highlight and the tonal band behind "How I work".
function initSectionTracking() {
  const sections = [...document.querySelectorAll('main section[id]')];
  const navLinks = [...document.querySelectorAll('.nav-links a')];
  document.body.dataset.section = 'hero';

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.id;
        document.body.dataset.section = entry.target.dataset.scene || id;
        navLinks.forEach((a) => {
          if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      }
    },
    { rootMargin: '-45% 0px -50% 0px' },
  );
  sections.forEach((s) => io.observe(s));
}

// One item open at a time; opens on click or tap.
function initAccordion() {
  document.querySelectorAll('[data-accordion]').forEach((acc) => {
    const items = [...acc.querySelectorAll('.acc-item')];
    items.forEach((item) => {
      item.querySelector('.acc-btn').addEventListener('click', () => {
        items.forEach((it) => {
          const on = it === item;
          it.classList.toggle('is-open', on);
          it.querySelector('.acc-btn').setAttribute('aria-expanded', String(on));
        });
      });
    });
  });
}
