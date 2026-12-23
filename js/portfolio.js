// Portfolio page: load the live hero cubes once the text and the portrait are in.
// Phones and reduced motion keep the still cubes (portfolio.css), so they never download Three.js.
const live = matchMedia('(min-width: 761px) and (prefers-reduced-motion: no-preference)');
const showStills = () => document.documentElement.classList.add('stills');

function load() {
  import('./portfolio-cubes.js?v=1').catch(showStills);
}
if (live.matches) {
  if (document.readyState === 'complete') load(); else addEventListener('load', load, { once: true });
}

// Wide screens: the bar stays on top. It is see-through at the very top, where the hero cubes fly behind it.
const atTop = () => document.documentElement.classList.toggle('at-top', scrollY < 4);
addEventListener('scroll', atTop, { passive: true });
atTop();

// The address stays clean, so a copied link always opens the top of the page:
// "Tools" scrolls without adding #tools, and links already sent with a section tail lose it on arrival.
if (['#tools', '#prep', '#contact'].includes(location.hash)) {
  history.replaceState(null, '', location.pathname + location.search);
  scrollTo({ top: 0, behavior: 'instant' });
}
for (const link of document.querySelectorAll('a[href="#tools"], a[href="#prep"]')) {
  const target = document.querySelector(link.hash);
  target.tabIndex = -1;
  link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    target.scrollIntoView();
    target.focus({ preventScroll: true }); // Tab goes on from the section, as after a plain link.
  });
}

// Phones: a card shows the question, the rest opens on "Details". Wide screens show everything.
// Without this script the cards stay fully open.
document.documentElement.classList.add('folds');
for (const button of document.querySelectorAll('.more')) {
  button.addEventListener('click', () => {
    const open = button.closest('.card').classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  });
}
