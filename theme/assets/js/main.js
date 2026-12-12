// Theme behaviour: mobile menu, scroll-spy (home rail + "On this page"), and in-place loading of
// sidebar pages (the modern version of the old site's research.html#topic loader). Everything
// degrades to ordinary links without JavaScript.
(function () {
  const toggle = document.querySelector('.nav-toggle'), nav = document.getElementById('site-nav');
  if (toggle) toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open'); toggle.setAttribute('aria-expanded', open);
  });

  // Scroll-spy: the active link is the last section whose heading has reached the top of the
  // window (just under the sticky header); at the very bottom of the page the last section wins,
  // since short final sections can never scroll up to the top.
  function spy(links) {
    const items = links.map(a => [document.getElementById(decodeURIComponent(a.hash.slice(1))), a]).filter(([t]) => t);
    if (!items.length) return { disconnect() {} };
    let queued = false;
    const update = () => {
      queued = false;
      const line = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 90) + 10;
      const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      let current = items[0];
      if (atBottom) current = items[items.length - 1];
      else items.forEach(it => { if (it[0].getBoundingClientRect().top <= line) current = it; });
      items.forEach(([, a]) => a.classList.toggle('active', a === current[1]));
    };
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
    update();
    return { disconnect() { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); } };
  }
  const rail = document.querySelectorAll('.rail a');
  if (rail.length) spy([...rail]);
  // Sidebar links that point at sections of the current page (Teaching, People) follow the scroll.
  const here = a => a.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, '');
  const sideAnchors = [...document.querySelectorAll('.sidenav a.anchor')].filter(here);
  if (sideAnchors.length) spy(sideAnchors);

  let tocSpy;
  function buildToc() {
    const toc = document.querySelector('.toc'); if (!toc) return;
    const box = toc.querySelector('.toc-links'); box.innerHTML = '';
    const hs = document.querySelectorAll('#content h2[id]');
    hs.forEach(h => { const a = document.createElement('a'); a.href = '#' + h.id; a.textContent = h.textContent; box.appendChild(a); });
    toc.classList.toggle('has-links', hs.length > 1);
    if (tocSpy) tocSpy.disconnect();
    if (hs.length) tocSpy = spy([...box.querySelectorAll('a')]);
  }
  buildToc();

  // In-place loading: sidebar links swap only the main column and update the address bar
  // to the real page URL, so every page stays shareable and indexable.
  const content = document.getElementById('content');
  async function load(url, push) {
    content.classList.add('loading');
    try {
      const html = await (await fetch(url)).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const fresh = doc.getElementById('content');
      if (!fresh) { location.href = url; return; }
      content.innerHTML = fresh.innerHTML; document.title = doc.title;
      document.body.className = doc.body.className;  // page-specific styles key off the body class
      if (push) history.pushState({}, '', url);
      shownPath = location.pathname;  // also right after back/forward, when location is already the new URL
      const here = new URL(url, location.href).href;
      document.querySelectorAll('.sidenav a').forEach(a => a.classList.toggle('active', a.href === here));
      buildToc();
      const top = content.getBoundingClientRect().top + scrollY - 90;
      if (scrollY > top) scrollTo({ top, behavior: 'smooth' });
    } catch (e) { location.href = url; }
    content.classList.remove('loading');
  }
  // In-place loading only within the same section (e.g. /research/...); other links load normally.
  const base = document.body.dataset.base || '';
  const sectionOf = path => path.slice(base.length).split('/').filter(Boolean)[0] || '';
  document.querySelectorAll('.sidenav a[data-inplace]').forEach(a => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !content) return;
    if (sectionOf(new URL(a.href).pathname) !== sectionOf(location.pathname)) return;
    e.preventDefault(); load(a.href, true);
  }));
  // Back/forward between pages reloads the main column; a change of #fragment only (e.g. an
  // "On this page" link) also fires popstate and must be left to the browser's own scrolling.
  let shownPath = location.pathname;
  window.addEventListener('popstate', () => {
    if (location.pathname === shownPath) return;
    if (content && document.querySelector('.sidenav')) load(location.href, false);
  });
})();

// Click-to-load embeds: a cover image stands in for the SlideShare player (whose privacy banner would otherwise
// hide the slide); clicking it swaps in the player in place. Delegated, so it also works after in-place page loads.
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.embed-poster');
  if (!b) return;
  const f = document.createElement('iframe');
  f.src = b.dataset.src; f.title = b.dataset.title || 'Slides'; f.allowFullscreen = true;
  f.setAttribute('allow', 'accelerometer; encrypted-media; picture-in-picture');
  b.replaceWith(f); f.focus();
});
