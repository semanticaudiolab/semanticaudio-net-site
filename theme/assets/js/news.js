/* Live news: reloads files/news.md in the browser and re-renders the News block(s) if the file has
   changed since the site was built, so uploading only that file updates the news without a rebuild.
   The build-time HTML (theme/_includes/news-list.html) stays in place when nothing changed or the
   file can't be loaded. Needs marked (theme/assets/js/vendor/marked.min.js). */
(function () {
  var blocks = document.querySelectorAll('.news[data-news-src]');
  if (!blocks.length || !window.fetch || !window.marked) return;
  var base = (document.body.getAttribute('data-base') || '').replace(/\/$/, '');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function djb2(str) {                      // same checksum as theme/_plugins/news.rb
    var bytes = new TextEncoder().encode(str), h = 5381;
    for (var i = 0; i < bytes.length; i++) h = (((h << 5) + h) + bytes[i]) >>> 0;
    return h.toString(16);
  }

  function parse(src) {                     // "## YYYY-MM-DD" headings, Markdown below each
    src = src.replace(/<!--[\s\S]*?-->/g, '')          // comments, same rules as theme/_plugins/comments.rb
             .replace(/^[ \t]*%[^\n]*(\n|$)/gm, '')
             .replace(/^([ \t]*)\\%/gm, '$1%');
    return src.split(/^## +/m).slice(1).map(function (chunk) {
      var nl = chunk.indexOf('\n'), head = nl < 0 ? chunk : chunk.slice(0, nl);
      var m = head.match(/(\d{4})-(\d{2})-(\d{2})/);
      return m && { date: m[0], y: m[1], mo: +m[2], d: +m[3], text: nl < 0 ? '' : chunk.slice(nl + 1).trim() };
    }).filter(Boolean).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  }

  function fixLinks(el) {                   // same rules as the build (theme/_plugins/content_filters.rb)
    el.querySelectorAll('a[href], img[src]').forEach(function (n) {
      var attr = n.tagName === 'A' ? 'href' : 'src', v = n.getAttribute(attr);
      if (base && /^\/(?!\/)/.test(v) && v !== base && v.indexOf(base + '/') !== 0) n.setAttribute(attr, base + v);
      if (attr === 'href' && /^https?:\/\//.test(v) && !n.hasAttribute('target')) {
        n.classList.add('ext'); n.target = '_blank'; n.rel = 'noopener';
      }
    });
  }

  function cutoffFor(block) {               // "last N years" on the home page, counted from today
    var years = +block.getAttribute('data-news-years');
    if (!years) return null;
    var c = new Date(); c.setFullYear(c.getFullYear() - years);
    return c.toISOString().slice(0, 10);
  }

  function render(block, items) {
    var cutoff = cutoffFor(block);
    if (cutoff) items = items.filter(function (n) { return n.date >= cutoff; });
    var html = '', year = null;
    items.forEach(function (n) {
      if (n.y !== year) { html += (year ? '</ul>' : '') + '<h3 class="news-year">' + n.y + '</h3><ul class="news-list">'; year = n.y; }
      var body = marked.parse(n.text).replace(/<\/?p>/g, '');
      html += '<li><time datetime="' + n.date + '">' + n.d + ' ' + MONTHS[n.mo - 1] + '</time><div>' + body + '</div></li>';
    });
    block.innerHTML = html + (year ? '</ul>' : '');
    fixLinks(block);
  }

  var src = blocks[0].getAttribute('data-news-src');
  fetch(src, { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.text();
  }).then(function (text) {
    var items = null;
    blocks.forEach(function (block) {
      var same = djb2(text) === block.getAttribute('data-news-hash'),
          cutoff = cutoffFor(block);
      if (same && (!cutoff || cutoff === block.getAttribute('data-news-cutoff'))) return;   // unchanged since the build
      items = items || parse(text);
      render(block, items);
    });
  }).catch(function () { /* keep the build-time news */ });
})();
