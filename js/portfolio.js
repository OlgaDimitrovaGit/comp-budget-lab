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

// Phones: a card shows the tool and its question; the demo result and the files open on tap.
// Without this script the cards stay fully open.
document.documentElement.classList.add('folds');
for (const button of document.querySelectorAll('.more')) {
  button.addEventListener('click', () => {
    const open = button.closest('.card').classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  });
}
