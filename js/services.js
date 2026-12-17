// Services: a vertical tab list on the left, the chosen situation opens in the card on the right.
// Below 1024px the list works as an accordion: the card moves right under the chosen row.
// The header dropdown and the hero link open a given situation and scroll to it.
(function () {
  var section = document.getElementById('services');
  if (!section) return;
  var tabs = Array.prototype.slice.call(section.querySelectorAll('.svc-it[role="tab"]'));
  var panes = Array.prototype.slice.call(section.querySelectorAll('.svc-pane[role="tabpanel"]'));
  var card = section.querySelector('.svc-card');
  var home = card && card.parentNode;
  if (!tabs.length || tabs.length !== panes.length || !card) return;

  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var narrow = window.matchMedia('(max-width: 1023px)');
  var current = tabs.findIndex(function (t) { return t.getAttribute('aria-selected') === 'true'; });
  if (current < 0) current = 0;

  // Put the card under the chosen row on narrow screens, back in its column on wide ones.
  function place() {
    if (narrow.matches) tabs[current].after(card);
    else {
      if (card.parentNode !== home) home.appendChild(card);
      setOpen(true);
    }
  }

  // Accordion state on narrow screens: a second tap on the open row folds its card.
  function setOpen(open) {
    card.classList.toggle('is-shut', !open);
    tabs.forEach(function (t, k) {
      if (narrow.matches) t.setAttribute('aria-expanded', k === current && open ? 'true' : 'false');
      else t.removeAttribute('aria-expanded');
    });
  }

  function show(i) {
    panes.forEach(function (p, k) {
      p.hidden = k !== i;
      p.classList.remove('is-in');
    });
    if (still) return;
    void panes[i].offsetWidth;
    panes[i].classList.add('is-in');
  }

  function pick(i, focus) {
    if (i < 0 || i >= tabs.length) return;
    tabs.forEach(function (t, k) {
      t.setAttribute('aria-selected', k === i ? 'true' : 'false');
      t.tabIndex = k === i ? 0 : -1;
    });
    if (focus) tabs[i].focus();
    if (i === current) { setOpen(true); return; }
    current = i;
    place();
    setOpen(true);
    show(i);
  }

  function goTo(i) {
    pick(i, false);
    var target = narrow.matches ? tabs[i] : section;
    target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () {
      if (narrow.matches && i === current) {
        setOpen(card.classList.contains('is-shut'));
        return;
      }
      var moved = narrow.matches && i !== current;
      pick(i, false);
      // The card above may have collapsed: bring the chosen row back to the top.
      if (moved) tab.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowDown') next = (i + 1) % tabs.length;
      else if (e.key === 'ArrowUp') next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next === null) return;
      e.preventDefault();
      pick(next, true);
    });
  });

  // Narrow screens start with every row folded (owner, 17.12); the section is stretched to the
  // screen height in CSS so the dark block below does not show under the short list.
  // A tap, the menu or the #budget-2027 link opens one.
  function relayout() { place(); setOpen(!narrow.matches); }
  if (narrow.addEventListener) narrow.addEventListener('change', relayout);
  relayout();

  var menu = document.querySelector('.dd');
  document.querySelectorAll('.dd-in a[data-svc]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      goTo(Number(link.getAttribute('data-svc')));
      link.blur();
      if (menu) {
        menu.classList.add('is-closed');
        menu.addEventListener('mouseleave', function reopen() {
          menu.classList.remove('is-closed');
          menu.removeEventListener('mouseleave', reopen);
        });
      }
    });
  });

  // The hero's secondary link points at the 2027 payroll budget check (third situation).
  document.querySelectorAll('a[href="#budget-2027"]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      goTo(2);
    });
  });
  if (location.hash === '#budget-2027') pick(2, false);
})();
