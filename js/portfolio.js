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
