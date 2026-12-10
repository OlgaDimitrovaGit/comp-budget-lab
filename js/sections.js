// Motion below the hero: blocks appear on scroll, chart bars grow, case figures count down.
// Independent of hero.js, so the sections still show if the 3D intro fails.

// Phones: the hero fills the first screen, so on a tall screen there is spare height
// between the copy and the cube band. Half of it goes above the cubes, half between the
// cubes and the button: --cube-lift raises the band (the still in site.css, the live
// scene through window.heroCubeLift in hero.js). Other screens: no lift.
(() => {
  const hero = document.querySelector('.hero');
  const canvas = document.getElementById('hero-canvas');
  const sub = document.querySelector('.hero-sub');
  if (!hero || !canvas || !sub) return;
  const phone = window.matchMedia('(max-width: 760px)');
  window.heroCubeLift = () => {
    let lift = 0;
    if (phone.matches) {
      const top = canvas.getBoundingClientRect().top;
      const copyEnd = sub.getBoundingClientRect().bottom - top + 28;
      const band = 0.594 * canvas.clientWidth;
      lift = Math.max(0, Math.round((canvas.clientHeight - copyEnd - band) / 2));
    }
    hero.style.setProperty('--cube-lift', lift + 'px');
    return lift;
  };
  window.heroCubeLift();
  new ResizeObserver(() => window.heroCubeLift()).observe(canvas);
})();

// The fixed top bar gets its backing strip once the page is scrolled.
(() => {
  const bar = document.querySelector('.bar');
  if (!bar) return;
  const update = () => bar.classList.toggle('is-stuck', window.scrollY > 24);
  update();
  window.addEventListener('scroll', update, { passive: true });
})();

// Phone menu: the toggle opens the section list as a sheet under the bar; picking a
// section, Escape or the toggle closes it. Wider screens never show the toggle.
(() => {
  const toggle = document.querySelector('.menu-toggle');
  const menu = document.getElementById('menu');
  if (!toggle || !menu) return;
  const set = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('menu-open', open);
  };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { set(false); toggle.focus(); }
  });
  window.matchMedia('(max-width: 1023px)').addEventListener('change', () => set(false));
})();

// Below 1024px the bar button waits until the hero button leaves the screen, so the
// first screen carries one call to action.
(() => {
  const bar = document.querySelector('.bar .btn-small');
  const cta = document.querySelector('.hero-cta');
  if (!bar || !cta || !('IntersectionObserver' in window)) return;
  const narrow = window.matchMedia('(max-width: 1023px)');
  // Assume the hero button is in view at the top, so the bar button does not flash in
  // before the observer's first report.
  let ctaOnScreen = window.scrollY < 100;
  const sync = () => {
    const away = narrow.matches && ctaOnScreen;
    bar.classList.toggle('is-away', away);
  };
  new IntersectionObserver(([entry]) => { ctaOnScreen = entry.isIntersecting; sync(); }).observe(cta);
  narrow.addEventListener('change', sync);
  sync();
})();

(() => {
  const items = document.querySelectorAll('.reveal, .bars, .drop-head');
  const show = (el) => el.setAttribute('data-visible', 'true');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !('IntersectionObserver' in window)) {
    items.forEach(show);
    return;
  }

  const io = new IntersectionObserver((entries) => {
    let i = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      const delay = Math.min(i++, 4) * 80;
      el.style.setProperty('--delay', `${delay}ms`);
      show(el);
      io.unobserve(el);
    }
  }, { rootMargin: '0px 0px -8% 0px' });

  items.forEach((el) => io.observe(el));
})();

// Tools gallery on phones and portrait tablets (CSS turns the list into a sideways
// scroll-snap row). Dots under it show which card is in view and jump to a card.
// The cards appear together when the row comes into view: a card waiting off to the
// side would otherwise stay hidden, because the reveal observer never sees it on screen.
document.querySelectorAll('.tools').forEach((list) => {
  const cards = [...list.children];
  const gallery = window.matchMedia('(max-width: 760px), (max-width: 1023px) and (orientation: portrait)');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const dots = document.createElement('div');
  dots.className = 'tools-dots';
  const buttons = cards.map((card, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Card ${i + 1} of ${cards.length}: ${card.querySelector('h3')?.textContent.trim() ?? ''}`);
    b.addEventListener('click', () => {
      list.scrollTo({ left: card.offsetLeft - cards[0].offsetLeft, behavior: still ? 'auto' : 'smooth' });
    });
    dots.appendChild(b);
    return b;
  });
  list.after(dots);

  let current = -1;
  const mark = () => {
    const max = list.scrollWidth - list.clientWidth;
    let i = 0;
    if (max > 0 && list.scrollLeft >= max - 2) i = cards.length - 1;
    else {
      const x = list.scrollLeft + cards[0].offsetLeft;
      let best = Infinity;
      cards.forEach((c, k) => { const d = Math.abs(c.offsetLeft - x); if (d < best) { best = d; i = k; } });
    }
    if (i === current) return;
    current = i;
    buttons.forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
  };
  let queued = false;
  list.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mark(); });
  }, { passive: true });
  gallery.addEventListener('change', mark);
  mark();

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (!gallery.matches || !entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      cards.forEach((c, k) => {
        c.style.setProperty('--delay', `${Math.min(k, 2) * 80}ms`);
        c.setAttribute('data-visible', 'true');
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(list);
  }
});
