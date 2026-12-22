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

// A card shows the question (on wide screens also the main figure); the rest opens on "Details".
// Without this script the cards stay fully open.
document.documentElement.classList.add('folds');
for (const button of document.querySelectorAll('.more')) {
  button.addEventListener('click', () => {
    const open = button.closest('.card').classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  });
}
