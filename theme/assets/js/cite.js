/*!
 * cite.js — "[CITE]" helper for the publication list (companion to bibtex.js).
 *
 * What it does
 *   Every publication rendered by bibtex.js gets a [CITE] button (it is part of the item template in
 *   theme/_layouts/publications.html). Clicking it opens a small dialog that shows the formatted
 *   reference in a choice of styles (APA, IEEE, Harvard, Chicago, BibTeX), with buttons to copy it to
 *   the clipboard and to download the BibTeX entry (without the abstract or the site's bookkeeping
 *   fields). The chosen style is remembered in the browser (localStorage, if available).
 *
 * How it connects to the renderer
 *   - bibtex.js stores the parsed entries in window.BIB_ENTRIES (keyed by the upper-cased key) and puts
 *     data-bibkey="<KEY>" on each rendered .pub element. Field names are upper-case (AUTHOR, TITLE, …);
 *     TYPE is the entry type ("Article", "Inproceedings", …) and BIBKEY the key as written in the .bib.
 *   - Clicks are handled by one delegated listener on document, so buttons on entries rendered later
 *     (re-sorting, re-loading) work without re-binding.
 *   - bibtex.js also uses BibCite.toBibtex() for its own [BIB] download when this file is loaded first.
 *   Load order in the layout: jQuery, cite.js, bibtex.js. cite.js itself does not need jQuery.
 *
 * Adding a citation style
 *   BibCite.addStyle("mla", {
 *     label: "MLA",
 *     format: function (ref) { return { html: "...", text: "..." }; }   // ref: see normalise() below
 *   });
 *   The style appears in the dialog automatically. Use BibCite.util (authors, escape, pages, …) for the
 *   common pieces.
 *
 * Errors
 *   Formatting, copying and downloading are each wrapped: a failure shows a message in the dialog (or a
 *   toast) instead of breaking the page, and the BibTeX tab stays available as a fallback.
 */
(function (window, document) {
  "use strict";

  /* ------------------------------------------------------------------ LaTeX → text */
  var ACCENTS = { '"': "̈", "'": "́", "`": "̀", "^": "̂", "~": "̃", "=": "̄",
                  ".": "̇", "c": "̧", "v": "̌", "u": "̆", "H": "̋", "k": "̨" };
  var SYMBOLS = { "ss": "ß", "o": "ø", "O": "Ø", "ae": "æ", "AE": "Æ", "aa": "å", "AA": "Å", "l": "ł", "L": "Ł", "i": "ı" };

  function cleanTex(s) {
    s = String(s == null ? "" : s);
    // {\"o}, \"{o}, \"o, {\c c} …
    s = s.replace(/\{?\\([\"'`^~=.]|[cvuHk](?=[\s{]))\s*\{?([A-Za-z])\}?\}?/g, function (m, acc, ch) {
      return (ch + ACCENTS[acc]).normalize ? (ch + ACCENTS[acc]).normalize("NFC") : ch;
    });
    s = s.replace(/\{?\\(ss|ae|AE|aa|AA|o|O|l|L|i)\b\}?/g, function (m, k) { return SYMBOLS[k]; });
    s = s.replace(/\\&/g, "&").replace(/\\%/g, "%").replace(/\\_/g, "_").replace(/\\\$/g, "$");
    s = s.replace(/---/g, "—").replace(/--/g, "–");
    s = s.replace(/``|''/g, '"');
    s = s.replace(/\\(emph|textit|textbf|textsc|url)\s*/g, "");
    s = s.replace(/[{}]/g, "");
    return s.replace(/\s+/g, " ").trim();
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ------------------------------------------------------------------ entry → normalised reference */
  function splitAuthors(s) {
    if (!s) return [];
    return cleanTex(s).split(/\s+and\s+/).map(function (a) {
      a = a.trim();
      var last, given;
      if (a.indexOf(",") >= 0) { last = a.slice(0, a.indexOf(",")).trim(); given = a.slice(a.indexOf(",") + 1).trim(); }
      else { var p = a.split(/\s+/); last = p.pop(); given = p.join(" "); }
      return { last: last, given: given, initials: initials(given) };
    }).filter(function (a) { return a.last; });
  }

  // "C-Y." -> ["C.-Y."], "J. D." -> "J. D.", "Marco" -> "M."
  function initials(given) {
    if (!given) return "";
    return given.split(/\s+/).map(function (w) {
      return w.split("-").map(function (part) {
        part = part.replace(/\./g, "");
        return part ? part.charAt(0).toUpperCase() + "." : "";
      }).join("-");
    }).join(" ").trim();
  }

  function normalise(e) {
    var g = function (k) { return e[k] ? cleanTex(e[k]) : ""; };
    var title = g("TITLE").replace(/\s*\[[^\]]*\]\s*$/, "");   // drop site notes such as "[Best Paper Award]"
    var doi = g("DOI").replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
    return {
      key: e.BIBKEY || "", type: String(e.TYPE || "misc").toLowerCase(),
      authors: splitAuthors(e.AUTHOR), editors: splitAuthors(e.EDITOR),
      title: title, year: g("YEAR"), journal: g("JOURNAL"), booktitle: g("BOOKTITLE"), series: g("SERIES"),
      volume: g("VOLUME"), number: g("NUMBER"), pages: g("PAGES").replace(/\s*-+\s*/g, "–"),
      publisher: g("PUBLISHER"), howpublished: g("HOWPUBLISHED"), school: g("SCHOOL"),
      institution: g("INSTITUTION"), note: g("NOTE"), doi: doi, url: g("URL")
    };
  }

  /* ------------------------------------------------------------------ helpers shared by styles */
  function joinList(items, sep, lastSep) {
    if (items.length <= 1) return items.join("");
    return items.slice(0, -1).join(sep) + lastSep + items[items.length - 1];
  }
  function link(r) {
    if (r.doi) return "https://doi.org/" + r.doi;
    return r.url || "";
  }
  function end(s) { s = s.trim(); return /[.?!]$/.test(s) ? s : s + "."; }
  function it(html, text) { return { html: "<i>" + escapeHtml(html) + "</i>", text: text == null ? html : text }; }
  function plain(s) { return { html: escapeHtml(s), text: s }; }
  // Build {html, text} from a list of parts (strings are plain; objects from it()/plain())
  function build(parts) {
    var html = "", text = "";
    parts.forEach(function (p) {
      if (p == null || p === "") return;
      if (typeof p === "string") { html += escapeHtml(p); text += p; }
      else { html += p.html; text += p.text; }
    });
    return { html: html.replace(/\s+/g, " ").trim(), text: text.replace(/\s+/g, " ").trim() };
  }

  var util = { cleanTex: cleanTex, escape: escapeHtml, joinList: joinList, link: link, end: end,
               italic: it, plain: plain, build: build, initials: initials };

  /* ------------------------------------------------------------------ styles */
  var STYLES = {}, ORDER = [];
  function addStyle(id, def) {
    if (!def || typeof def.format !== "function") throw new Error("BibCite.addStyle: format() missing");
    if (!STYLES[id]) ORDER.push(id);
    STYLES[id] = { label: def.label || id, format: def.format };
  }

  // APA 7th edition
  addStyle("apa", { label: "APA", format: function (r) {
    var names = r.authors.map(function (a) { return a.last + (a.initials ? ", " + a.initials : ""); });
    if (names.length > 20) names = names.slice(0, 19).concat(["… " + names[names.length - 1]]);
    var au = names.length > 1 ? joinList(names, ", ", ", & ") : (names[0] || "");
    var parts = [au + " (" + (r.year || "n.d.") + "). "];
    var t = r.title, url = link(r);
    if (r.type === "article") {
      parts.push(end(t) + " ", it(r.journal));
      if (r.volume) parts.push(", ", it(r.volume));
      if (r.number) parts.push("(" + r.number + ")");
      if (r.pages) parts.push(", " + r.pages);
      parts.push(". ");
    } else if (r.type === "inproceedings" || r.type === "incollection") {
      parts.push(end(t) + " In ");
      if (r.editors.length) parts.push(joinList(r.editors.map(function (a) { return (a.initials + " " + a.last).trim(); }), ", ", ", & ") + (r.editors.length > 1 ? " (Eds.), " : " (Ed.), "));
      parts.push(it(r.booktitle));
      var inner = [];
      if (r.series && r.volume) inner.push(r.series + ", Vol. " + r.volume);
      if (r.pages) inner.push("pp. " + r.pages);
      if (inner.length) parts.push(" (" + inner.join(", ") + ")");
      parts.push(". ");
      if (r.publisher) parts.push(end(r.publisher) + " ");
    } else if (r.type === "phdthesis") {
      parts.push(it(t), " [Doctoral dissertation, " + (r.school || r.publisher) + "]. ");
    } else if (r.type === "techreport") {
      parts.push(it(t), ". " + (r.institution ? end(r.institution) + " " : ""));
    } else if (r.type === "proceedings") {
      parts.push(it(t), " (Eds.). " + (r.publisher ? end(r.publisher) + " " : ""));
    } else {
      parts.push(it(t), ". " + (r.howpublished ? end(r.howpublished) + " " : ""));
    }
    if (url) parts.push(url);
    return build(parts);
  }});

  // IEEE
  addStyle("ieee", { label: "IEEE", format: function (r) {
    var names = r.authors.map(function (a) { return (a.initials + " " + a.last).trim(); });
    var au = names.length > 6 ? names[0] + " et al." : joinList(names, ", ", names.length > 2 ? ", and " : " and ");
    var q = "“" + r.title + ",” ";
    var parts = [au + ", " + q], url = link(r);
    if (r.type === "article") {
      parts.push(it(r.journal), ", ");
      if (r.volume) parts.push("vol. " + r.volume + ", ");
      if (r.number) parts.push("no. " + r.number + ", ");
      if (r.pages) parts.push((/–/.test(r.pages) ? "pp. " : "p. ") + r.pages + ", ");
      parts.push(r.year);
    } else if (r.type === "inproceedings" || r.type === "incollection") {
      parts.push("in ", it(r.booktitle));
      if (r.series && r.volume) parts.push(", " + r.series + ", vol. " + r.volume);
      if (r.publisher) parts.push(", " + r.publisher);
      parts.push(", " + r.year);
      if (r.pages) parts.push(", pp. " + r.pages);
    } else if (r.type === "phdthesis") {
      parts.push("Ph.D. dissertation, " + (r.school || r.publisher) + ", " + r.year);
    } else if (r.type === "techreport") {
      parts.push((r.institution ? r.institution + ", " : "") + "Tech. Rep., " + r.year);
    } else {
      parts.push((r.howpublished || r.publisher ? (r.howpublished || r.publisher) + ", " : "") + r.year);
    }
    if (r.doi) parts.push(", doi: " + r.doi + ".");
    else if (url) parts.push(". [Online]. Available: " + url);
    else parts.push(".");
    return build(parts);
  }});

  // Harvard (author-date, Cite Them Right flavour)
  addStyle("harvard", { label: "Harvard", format: function (r) {
    var names = r.authors.map(function (a) { return a.last + (a.initials ? ", " + a.initials : ""); });
    var au = names.length > 3 ? names[0] + " et al." : joinList(names, ", ", " and ");
    var parts = [au + " (" + r.year + ") "], url = link(r);
    if (r.type === "article") {
      parts.push("‘" + r.title + "’, ", it(r.journal));
      if (r.volume) parts.push(", " + r.volume + (r.number ? "(" + r.number + ")" : ""));
      if (r.pages) parts.push(", pp. " + r.pages);
      parts.push(". ");
    } else if (r.type === "inproceedings" || r.type === "incollection") {
      parts.push("‘" + r.title + "’, in ", it(r.booktitle));
      if (r.pages) parts.push(", pp. " + r.pages);
      if (r.publisher) parts.push(". " + r.publisher);
      parts.push(". ");
    } else if (r.type === "phdthesis") {
      parts.push(it(r.title), ". PhD thesis. " + end(r.school || r.publisher) + " ");
    } else {
      parts.push(it(r.title), ". " + (r.howpublished || r.institution || r.publisher ? end(r.howpublished || r.institution || r.publisher) + " " : ""));
    }
    if (r.doi) parts.push("doi:" + r.doi + ".");
    else if (url) parts.push("Available at: " + url + ".");
    return build(parts);
  }});

  // Chicago (author-date)
  addStyle("chicago", { label: "Chicago", format: function (r) {
    var names = r.authors.map(function (a, i) {
      return i === 0 ? a.last + (a.given ? ", " + a.given : "") : ((a.given ? a.given + " " : "") + a.last);
    });
    if (names.length > 10) names = names.slice(0, 7).concat(["et al."]);
    var au = names.length > 1 && names[names.length - 1] !== "et al." ? joinList(names, ", ", ", and ") : names.join(", ");
    var parts = [end(au) + " " + r.year + ". "], url = link(r);
    if (r.type === "article") {
      parts.push("“" + end(r.title) + "” ", it(r.journal));
      if (r.volume) parts.push(" " + r.volume);
      if (r.number) parts.push(" (" + r.number + ")");
      if (r.pages) parts.push(": " + r.pages);
      parts.push(". ");
    } else if (r.type === "inproceedings" || r.type === "incollection") {
      parts.push("“" + end(r.title) + "” In ", it(r.booktitle));
      if (r.pages) parts.push(", " + r.pages);
      parts.push(". " + (r.publisher ? end(r.publisher) + " " : ""));
    } else if (r.type === "phdthesis") {
      parts.push("“" + end(r.title) + "” PhD diss., " + end(r.school || r.publisher) + " ");
    } else {
      parts.push(it(end(r.title)), " " + (r.howpublished || r.institution || r.publisher ? end(r.howpublished || r.institution || r.publisher) + " " : ""));
    }
    if (url) parts.push(url + ".");
    return build(parts);
  }});

  // BibTeX (the entry without abstract and site-only fields)
  var SKIP = { ABSTRACT: 1, BIBENTRY: 1, BIBKEY: 1, TYPE: 1, PDF: 1, "LOCAL-PDF": 1, CITATIONS: 1, SCHOLARID: 1, SCHOLARCITES: 1,
               KEYWORDS: 1, "DATE-ADDED": 1, "DATE-MODIFIED": 1, "LOCAL-URL": 1 };
  var FIELD_ORDER = ["AUTHOR", "EDITOR", "TITLE", "BOOKTITLE", "JOURNAL", "SERIES", "VOLUME", "NUMBER", "PAGES",
                     "PUBLISHER", "SCHOOL", "INSTITUTION", "HOWPUBLISHED", "NOTE", "YEAR", "DOI", "URL"];
  function toBibtex(e) {
    var type = String(e.TYPE || "misc").toLowerCase(), key = e.BIBKEY || "entry";
    var keys = Object.keys(e).filter(function (k) { return !SKIP[k] && !/^BDSK-/.test(k) && e[k] !== "" && e[k] != null; });
    keys.sort(function (a, b) {
      var ia = FIELD_ORDER.indexOf(a), ib = FIELD_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
    var lines = keys.map(function (k) { return "  " + k.toLowerCase() + " = {" + e[k] + "}"; });
    return "@" + type + "{" + key + ",\n" + lines.join(",\n") + "\n}\n";
  }
  addStyle("bibtex", { label: "BibTeX", format: function (r, e) {
    var b = toBibtex(e);
    return { html: "<pre>" + escapeHtml(b) + "</pre>", text: b };
  }});

  function format(styleId, entry) {
    var st = STYLES[styleId] || STYLES[ORDER[0]];
    return st.format(normalise(entry), entry);
  }

  /* ------------------------------------------------------------------ clipboard / download */
  function copyText(text, html) {
    if (navigator.clipboard && window.ClipboardItem && html && window.isSecureContext) {
      var item = new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }),
                                     "text/html": new Blob([html], { type: "text/html" }) });
      return navigator.clipboard.write([item]).catch(function () { return copyFallback(text); });
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return copyFallback(text); });
    }
    return copyFallback(text);
  }
  function copyFallback(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error("copy failed"));
    });
  }
  function downloadText(filename, text) {
    var blob = new Blob([text], { type: "application/x-bibtex;charset=utf-8" });
    var a = document.createElement("a");
    var url = (window.URL && URL.createObjectURL) ? URL.createObjectURL(blob)
            : "data:application/x-bibtex;charset=utf-8," + encodeURIComponent(text);
    a.href = url; a.download = filename; a.style.display = "none";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    if (url.indexOf("blob:") === 0) setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ------------------------------------------------------------------ UI */
  var store = {
    get: function () { try { return window.localStorage.getItem("bibcite.style"); } catch (e) { return null; } },
    set: function (v) { try { window.localStorage.setItem("bibcite.style", v); } catch (e) { /* ignore */ } }
  };
  var dlg = null, current = { entry: null, style: store.get() || "apa", out: null }, lastFocus = null;

  function toast(msg, isError) {
    var t = document.createElement("div");
    t.className = "bibcite-toast" + (isError ? " is-error" : "");
    t.setAttribute("role", "status"); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("is-shown"); }, 10);
    setTimeout(function () { t.classList.remove("is-shown"); setTimeout(function () { t.remove(); }, 300); }, 1800);
  }

  function buildDialog() {
    dlg = document.createElement("div");
    dlg.className = "bibcite-backdrop"; dlg.hidden = true;
    dlg.innerHTML =
      '<div class="bibcite" role="dialog" aria-modal="true" aria-labelledby="bibcite-h">' +
        '<div class="bibcite-head"><h3 id="bibcite-h">Cite this publication</h3>' +
        '<button type="button" class="bibcite-x" aria-label="Close">×</button></div>' +
        '<div class="bibcite-tabs" role="tablist"></div>' +
        '<div class="bibcite-out" aria-live="polite"></div>' +
        '<div class="bibcite-actions">' +
          '<button type="button" class="bibcite-copy">Copy</button>' +
          '<button type="button" class="bibcite-dl">Download .bib</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dlg);
    dlg.addEventListener("click", function (ev) {
      if (ev.target === dlg || ev.target.closest(".bibcite-x")) return close();
      var tab = ev.target.closest(".bibcite-tab");
      if (tab) { current.style = tab.getAttribute("data-style"); store.set(current.style); return render(); }
      if (ev.target.closest(".bibcite-copy")) return doCopy();
      if (ev.target.closest(".bibcite-dl")) return doDownload();
    });
    document.addEventListener("keydown", function (ev) { if (!dlg.hidden && ev.key === "Escape") close(); });
  }

  function render() {
    var tabs = dlg.querySelector(".bibcite-tabs");
    tabs.innerHTML = ORDER.map(function (id) {
      return '<button type="button" role="tab" class="bibcite-tab' + (id === current.style ? " is-active" : "") +
             '" aria-selected="' + (id === current.style) + '" data-style="' + id + '">' + escapeHtml(STYLES[id].label) + "</button>";
    }).join("");
    var out = dlg.querySelector(".bibcite-out");
    try {
      current.out = format(current.style, current.entry);
      out.innerHTML = current.out.html;
      out.classList.remove("is-error");
    } catch (err) {
      current.out = null;
      out.textContent = "Sorry, this citation could not be formatted in this style. The BibTeX tab still works.";
      out.classList.add("is-error");
      if (window.console) console.error("cite.js:", err);
    }
  }

  function open(entry) {
    if (!dlg) buildDialog();
    if (!STYLES[current.style]) current.style = ORDER[0];
    current.entry = entry;
    lastFocus = document.activeElement;
    render();
    dlg.hidden = false;
    var b = dlg.querySelector(".bibcite-tab.is-active") || dlg.querySelector(".bibcite-x");
    if (b) b.focus();
  }
  function close() {
    if (!dlg) return;
    dlg.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function doCopy() {
    if (!current.out) return toast("Nothing to copy", true);
    var html = current.style === "bibtex" ? null : current.out.html;
    copyText(current.out.text, html).then(function () { toast("Citation copied"); },
                                          function () { toast("Copy failed: select the text and copy it", true); });
  }
  function doDownload() {
    try {
      downloadText((current.entry.BIBKEY || "citation") + ".bib", toBibtex(current.entry));
      toast("BibTeX downloaded");
    } catch (err) {
      toast("Download failed", true);
      if (window.console) console.error("cite.js:", err);
    }
  }

  // One delegated listener: works for entries rendered at any time.
  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest && ev.target.closest(".tag-cite");
    if (!btn) return;
    ev.preventDefault();
    var pub = btn.closest("[data-bibkey]");
    var entry = pub && window.BIB_ENTRIES && window.BIB_ENTRIES[pub.getAttribute("data-bibkey")];
    if (!entry) return toast("Citation data not available for this item", true);
    open(entry);
  });

  window.BibCite = { addStyle: addStyle, format: format, toBibtex: toBibtex, normalise: normalise,
                     styles: function () { return ORDER.slice(); }, open: open, util: util };
})(window, document);
