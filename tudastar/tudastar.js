// Tudástár: a leckéket a Blogger-blogból tölti be (config.js: blogUrl), kezeli a keresést és az oldalakat.
(function () {
  'use strict';
  var CFG = window.TUDASTAR_CONFIG || {};
  var page = document.body.getAttribute('data-page');
  var GRADE = /^\d+\s*[–-]?\s*\d*\.?\s*(évf|oszt)/i;   // pl. "9. osztály" vagy "9. évfolyam" = évfolyam-címke, minden más címke = tantárgy
  var P = null;

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function lessonHref(id) { return CFG.preview ? '#' + id : 'lecke.html?id=' + encodeURIComponent(id); }
  function listHref(c) { return 'lista.html?c=' + encodeURIComponent(c); }
  function fmtDate(d) { var x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' }); }
  function meta(p) { return p.subjects.concat(p.grades).join(' · '); }
  function countBy(posts, key) { var m = {}; posts.forEach(function (p) { p[key].forEach(function (c) { m[c] = (m[c] || 0) + 1; }); }); return m; }
  function sortedKeys(m) { return Object.keys(m).sort(function (a, b) { return a.localeCompare(b, 'hu', { numeric: true }); }); }

  // ---- Blogger-feed betöltése (JSONP: minden oldalról működik, nincs CORS-gond) ----
  function jsonp(url) {
    return new Promise(function (res, rej) {
      var cb = '__tb' + Date.now(), s = document.createElement('script');
      var t = setTimeout(function () { fail(new Error('timeout')); }, 15000);
      function clean() { clearTimeout(t); delete window[cb]; s.remove(); }
      function fail(e) { clean(); rej(e); }
      window[cb] = function (j) { clean(); res(j); };
      s.onerror = function () { fail(new Error('load')); };
      s.src = url + (url.indexOf('?') > -1 ? '&' : '?') + 'alt=json-in-script&callback=' + cb;
      document.head.appendChild(s);
    });
  }
  function fromEntry(e) {
    var m = String(e.id.$t).match(/post-(\d+)/);
    return { id: m ? m[1] : e.id.$t, title: e.title.$t, date: e.published.$t,
             labels: (e.category || []).map(function (c) { return c.term; }),
             html: e.content ? e.content.$t : '' };
  }
  function build(o) {
    var text = (new DOMParser().parseFromString(o.html || '', 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
    return { id: o.id, title: o.title, date: o.date, html: o.html, text: text,
             grades: o.labels.filter(function (c) { return GRADE.test(c); }),
             subjects: o.labels.filter(function (c) { return !GRADE.test(c); }),
             n: norm(o.title), m: norm(o.labels.join(' ')), b: norm(text) };
  }
  function loadAll() {
    if (P) return P;
    var raw;
    if (!CFG.blogUrl) {
      raw = Promise.resolve(window.TUDASTAR_DEMO || []);
    } else {
      var key = 'tb:' + CFG.blogUrl, hit = null;
      try { hit = JSON.parse(sessionStorage.getItem(key)); } catch (e) {}
      if (hit && Date.now() - hit.t < 300000) raw = Promise.resolve(hit.d);   // 5 percig gyorsítótár
      else raw = jsonp(CFG.blogUrl.replace(/\/+$/, '') + '/feeds/posts/default?max-results=500').then(function (j) {
        var d = ((j.feed && j.feed.entry) || []).map(fromEntry);
        try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
        return d;
      });
    }
    P = raw.then(function (l) { return l.map(build).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); });
    return P;
  }

  // ---- A bejegyzés HTML-jének megtisztítása ----
  function clean(html) {
    var d = new DOMParser().parseFromString(html || '', 'text/html');
    d.querySelectorAll('script,style,link,meta,object,embed,form,base').forEach(function (n) { n.remove(); });
    d.querySelectorAll('iframe').forEach(function (n) {
      if (!/^https:\/\/(www\.)?(youtube(-nocookie)?\.com|player\.vimeo\.com)\//.test(n.getAttribute('src') || '')) n.remove();
    });
    d.querySelectorAll('*').forEach(function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var k = a.name.toLowerCase();
        if (k.indexOf('on') === 0 || /^(style|class|color|face|size|bgcolor)$/.test(k)) n.removeAttribute(a.name);
        else if ((k === 'href' || k === 'src') && /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      });
      if (n.tagName === 'A' && n.getAttribute('href') && n.hostname && n.hostname !== location.hostname) { n.target = '_blank'; n.rel = 'noopener'; }
    });
    d.querySelectorAll('img').forEach(function (i) { i.loading = 'lazy'; i.removeAttribute('width'); i.removeAttribute('height'); });
    d.querySelectorAll('table').forEach(function (t) { var w = el('div', 'wide'); t.parentNode.insertBefore(w, t); w.appendChild(t); });
    return d.body.innerHTML;
  }

  // ---- Oldalak ----
  function listItems(ul, posts, newDays) {
    ul.textContent = '';
    if (!posts.length) ul.appendChild(el('li', 'e', 'Még nincs lecke.'));
    posts.forEach(function (p) {
      var li = el('li'), a = el('a');
      a.href = lessonHref(p.id);
      a.appendChild(el('span', 't', p.title)); a.appendChild(el('span', 'm', meta(p)));
      if (newDays && Date.now() - new Date(p.date) < newDays * 864e5) a.appendChild(el('span', 'badge', 'Új'));
      li.appendChild(a); ul.appendChild(li);
    });
  }

  function home(posts) {
    var sc = countBy(posts, 'subjects'), g = $('#subjects'), gr = $('#grades');
    g.textContent = ''; gr.textContent = '';
    sortedKeys(sc).forEach(function (s) {
      var a = el('a', 'sub'), ic = el('span', 'ic', (CFG.icons && CFG.icons[s]) || '📘'), d = el('div');
      a.href = listHref(s); ic.setAttribute('aria-hidden', 'true');
      d.appendChild(el('b', null, s)); d.appendChild(el('span', null, sc[s] + ' lecke'));
      a.appendChild(ic); a.appendChild(d); g.appendChild(a);
    });
    listItems($('#latest'), posts.slice(0, 6), 14);
    sortedKeys(countBy(posts, 'grades')).forEach(function (c) { var a = el('a', 'pill', c); a.href = listHref(c); gr.appendChild(a); });
  }

  function list(posts) {
    var c = new URLSearchParams(location.search).get('c');
    var sel = c ? posts.filter(function (p) { return p.subjects.concat(p.grades).indexOf(c) > -1; }) : posts;
    $('#ltitle').textContent = $('#crumb').textContent = c || 'Összes lecke';
    $('#lcount').textContent = sel.length + ' lecke';
    document.title = (c || 'Összes lecke') + ' – Horváth Barnabás Oldala';
    listItems($('#llist'), sel, 0);
  }

  function lesson(posts, scroll) {
    var art = $('#lesson'), side = $('#side');
    var id = new URLSearchParams(location.search).get('id') || (CFG.preview ? location.hash.slice(1) : '');
    var p = posts.filter(function (x) { return x.id === id; })[0] || (id ? null : posts[0]);
    var cur = p && p.subjects[0], sc = countBy(posts, 'subjects');

    side.textContent = ''; side.appendChild(el('h3', null, 'Tantárgyak'));
    sortedKeys(sc).forEach(function (s) { var a = el('a', s === cur ? 'on' : null, s + ' (' + sc[s] + ')'); a.href = listHref(s); side.appendChild(a); });

    art.textContent = '';
    if (!p) {
      art.appendChild(el('h2', null, 'A lecke nem található'));
      art.appendChild(el('p', null, 'Lehet, hogy törölték, vagy még nincs kiadva.'));
      return;
    }
    document.title = p.title + ' – Horváth Barnabás Oldala';
    var cr = el('div', 'crumb'), a1 = el('a', null, 'Tananyagok'); a1.href = 'index.html'; cr.appendChild(a1);
    if (cur) { var a2 = el('a', null, cur); a2.href = listHref(cur); cr.appendChild(document.createTextNode(' › ')); cr.appendChild(a2); }
    art.appendChild(cr);
    var tags = el('div', 'tags'), dt = fmtDate(p.date);
    p.subjects.concat(p.grades).forEach(function (t) { tags.appendChild(el('span', 'tag', t)); });
    if (dt) tags.appendChild(el('span', 'tag', dt));
    art.appendChild(tags);
    art.appendChild(el('h2', null, p.title));
    var body = el('div', 'prose'); body.innerHTML = clean(p.html); art.appendChild(body);

    var rel = posts.filter(function (x) { return x.id !== p.id && cur && x.subjects.indexOf(cur) > -1; }).slice(0, 3);
    if (rel.length) {
      var cs = el('div', 'cards');
      art.appendChild(el('h3', 's', 'Kapcsolódó leckék'));
      rel.forEach(function (x) { var a = el('a', 'c'); a.href = lessonHref(x.id); a.appendChild(el('b', null, x.title)); a.appendChild(el('span', null, meta(x))); cs.appendChild(a); });
      art.appendChild(cs);
    }
    if (scroll) window.scrollTo(0, 0);
  }

  // ---- Kereső: címben, címkékben és a bejegyzések teljes szövegében keres ----
  function initSearch() {
    var form = $('.search'); if (!form) return;
    var inp = $('input', form), box = $('#res'), cur = -1, items = [], posts = null, failed = false;
    function close() { box.hidden = true; cur = -1; }
    function setActive(i) { items.forEach(function (a, k) { a.classList.toggle('act', k === i); }); cur = i; }
    function note(t) { box.appendChild(el('li', 'none', t)); }
    function run() {
      var terms = norm(inp.value).split(/\s+/).filter(Boolean);
      box.textContent = ''; items = []; cur = -1;
      if (!terms.length) { close(); return; }
      box.hidden = false;
      if (failed) { note('A leckék nem tölthetők be (ellenőrizd a blog címét).'); return; }
      if (!posts) { note('Betöltés…'); return; }
      var res = [];
      posts.forEach(function (p) {
        var s = 0, ok = terms.every(function (w) {
          if (p.n.indexOf(w) > -1) { s += 5; return true; }
          if (p.m.indexOf(w) > -1) { s += 3; return true; }
          if (p.b.indexOf(w) > -1) { s += 1; return true; }
          return false;
        });
        if (ok) res.push([s, p]);
      });
      res.sort(function (a, b) { return b[0] - a[0]; });
      if (!res.length) note('Nincs találat erre: „' + inp.value.trim() + '”');
      res.slice(0, 6).forEach(function (r) {
        var p = r[1], li = el('li'), a = el('a'), sn = '';
        a.href = lessonHref(p.id);
        a.appendChild(el('b', null, p.title));
        if (p.n.indexOf(terms[0]) < 0 && p.m.indexOf(terms[0]) < 0) {   // csak a szövegben találta: mutassuk a részletet
          var i = p.b.indexOf(terms[0]);
          if (i > -1) sn = ' — …' + p.text.substr(Math.max(0, i - 25), 80).trim() + '…';
        }
        a.appendChild(el('span', null, meta(p) + sn));
        li.appendChild(a); box.appendChild(li); items.push(a);
      });
    }
    loadAll().then(function (l) { posts = l; if (inp.value.trim()) run(); }, function () { failed = true; if (inp.value.trim()) run(); });
    inp.addEventListener('input', run);
    inp.addEventListener('focus', function () { if (inp.value.trim()) run(); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setActive((cur + 1) % items.length); }
      else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setActive((cur - 1 + items.length) % items.length); }
      else if (e.key === 'Escape') close();
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = items[cur > -1 ? cur : 0];
      if (t) { location.href = t.getAttribute('href'); close(); }
    });
    box.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    document.addEventListener('click', function (e) { if (!form.contains(e.target)) close(); });
  }

  initSearch();
  loadAll().then(function (posts) {
    if (page === 'home') home(posts);
    else if (page === 'list') list(posts);
    else if (page === 'lesson') {
      lesson(posts, false);
      if (CFG.preview) window.addEventListener('hashchange', function () { lesson(posts, true); });
    }
  }, function () {
    var b = $('#lesson') || $('main');
    if (b) { b.textContent = ''; b.appendChild(el('p', 'sub-h', 'Nem sikerült betölteni a leckéket. Ellenőrizd a blog címét a config.js fájlban, és hogy a blog nyilvános-e.')); }
  });
})();
