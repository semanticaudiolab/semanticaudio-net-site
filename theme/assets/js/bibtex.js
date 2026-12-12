// bibtex.js — publication list renderer from the original semanticaudio.net (unchanged logic).
// Adapted for the new site: reads the .bib location and links from data attributes on #bibtex_display,
// maps old semanticaudio.net/files/... and relative files/... links to this site's /files/ folder,
// uses https://doi.org, and wires the sort / abstract controls without javascript: links.


// Add title caseing to the string prototype
String.prototype.toTitleCase = function() {
  var i, j, str, lowers, uppers;
  str = this.replace(/([^\W_]+[^\s-]*) */g, function(txt) {
    // words written with capitals after the first letter or with digits (AI, LLM, FME-24, MIDI-VALLE, iPhone) stay as written
    if (/[A-Z]/.test(txt.substr(1)) || /[0-9]/.test(txt)) return txt;
    return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
  });

// Add endsWith function to the strig prototype
String.prototype.endsWith = function(suffix) {
    return this.indexOf(suffix, this.length - suffix.length) !== -1;
};

// Add endsAnyCase function to the strig prototype
String.prototype.endsAnyCase = function(suffix) {
    return this.toUpperCase().indexOf(suffix.toUpperCase(), this.length - suffix.length) !== -1;
};


  // Certain minor words should be left lowercase unless
  // they are the first or last words in the string
  lowers = ['A', 'An', 'The', 'And', 'But', 'Or', 'For', 'Nor', 'As', 'At',
  'By', 'For', 'From', 'In', 'Into', 'Near', 'Of', 'On', 'Onto', 'To', 'With'];
  for (i = 0, j = lowers.length; i < j; i++)
    str = str.replace(new RegExp('\\s' + lowers[i] + '\\s', 'g'),
      function(txt) {
        return txt.toLowerCase();
      });
  // ...but a minor word straight after a colon, question or exclamation mark starts a subtitle: capitalise it
  str = str.replace(/([:?!]\s+)([a-z])/g, function(m, p, c) { return p + c.toUpperCase(); });

  // Certain words such as initialisms or acronyms should be left uppercase
  uppers = ['Id', 'Tv', 'Bbc', 'AI', 'Omras2', 'Omr', 'Mir', 'Ieee', 'Iee', 'Acm', 'Aes', 'Ismir', 'Iswc', 'Eswc', 'Lpc', 'Golf', 'Gan', 'Dcgan', 'Progan', 'Safe', 'Mst'];
  for (i = 0, j = uppers.length; i < j; i++)
     str = str.replace(new RegExp('\\b' + uppers[i] + '\\b', 'g'),
       uppers[i].toUpperCase());

  return str;
}

// Issues:
//  no comment handling within strings
//  no string concatenation
//  no variable values yet

// Grammar implemented here:
//  bibtex -> (string | preamble | comment | entry)*;
//  string -> '@STRING' '{' key_equals_value '}';
//  preamble -> '@PREAMBLE' '{' value '}';
//  comment -> '@COMMENT' '{' value '}';
//  entry -> '@' key '{' key ',' key_value_list '}';
//  key_value_list -> key_equals_value (',' key_equals_value)*;
//  key_equals_value -> key '=' value;
//  value -> value_quotes | value_braces | key;
//  value_quotes -> '"' .*? '"'; // not quite
//  value_braces -> '{' .*? '"'; // not quite
function BibtexParser() {
  this.pos = 0;
  this.input = "";

  this.entries = {};
  this.strings = {
      JAN: "January",
      FEB: "February",
      MAR: "March",
      APR: "April",
      MAY: "May",
      JUN: "June",
      JUL: "July",
      AUG: "August",
      SEP: "September",
      OCT: "October",
      NOV: "November",
      DEC: "December"
  };
  this.currentKey = "";
  this.currentEntry = "";


  this.setInput = function(t) {
    this.input = t;
  }

  this.getEntries = function() {
      return this.entries;
  }

  this.isWhitespace = function(s) {
    return (s == ' ' || s == '\r' || s == '\t' || s == '\n');
  }

  this.match = function(s) {
    this.skipWhitespace();
    if (this.input.substring(this.pos, this.pos+s.length) == s) {
      this.pos += s.length;
    } else {
      throw "Token mismatch, expected " + s + ", found " + this.input.substring(this.pos);
    }
    this.skipWhitespace();
  }

  this.tryMatch = function(s) {
    this.skipWhitespace();
    if (this.input.substring(this.pos, this.pos+s.length) == s) {
      return true;
    } else {
      return false;
    }
    this.skipWhitespace();
  }

  this.skipWhitespace = function() {
    while (this.isWhitespace(this.input[this.pos])) {
      this.pos++;
    }
    if (this.input[this.pos] == "%") {
      while(this.input[this.pos] != "\n") {
        this.pos++;
      }
      this.skipWhitespace();
    }
  }

  this.value_braces = function() {
    var bracecount = 0;
    this.match("{");
    var start = this.pos;
    while(true) {
      if (this.input[this.pos] == '}' && this.input[this.pos-1] != '\\') {
        if (bracecount > 0) {
          bracecount--;
        } else {
          var end = this.pos;
          this.match("}");
          return this.input.substring(start, end);
        }
      } else if (this.input[this.pos] == '{') {
        bracecount++;
      } else if (this.pos == this.input.length-1) {
        throw "Unterminated value";
      }
      this.pos++;
    }
  }

  this.value_quotes = function() {
    this.match('"');
    var start = this.pos;
    while(true) {
      if (this.input[this.pos] == '"' && this.input[this.pos-1] != '\\') {
          var end = this.pos;
          this.match('"');
          return this.input.substring(start, end);
      } else if (this.pos == this.input.length-1) {
        throw "Unterminated value:" + this.input.substring(start);
      }
      this.pos++;
    }
  }

  this.single_value = function() {
    var start = this.pos;
    if (this.tryMatch("{")) {
      return this.value_braces();
    } else if (this.tryMatch('"')) {
      return this.value_quotes();
    } else {
      var k = this.key();
      if (this.strings[k.toUpperCase()]) {
        return this.strings[k];
      } else if (k.match("^[0-9]+$")) {
        return k;
      } else {
        throw "Value expected:" + this.input.substring(start);
      }
    }
  }

  this.value = function() {
    var values = [];
    values.push(this.single_value());
    while (this.tryMatch("#")) {
      this.match("#");
      values.push(this.single_value());
    }
    return values.join("");
  }

  this.key = function() {
    var start = this.pos;
    while(true) {
      if (this.pos == this.input.length) {
        throw "Runaway key";
      }

      if (this.input[this.pos].match("[a-zA-Z0-9_:\\./-]")) {
        this.pos++
      } else {
        return this.input.substring(start, this.pos).toUpperCase();
      }
    }
  }

  this.key_equals_value = function() {
    var key = this.key();
    if (this.tryMatch("=")) {
      this.match("=");
      var val = this.value();
      return [ key, val ];
    } else {
      throw "... = value expected, equals sign missing:" + this.input.substring(this.pos);
    }
  }

  this.key_value_list = function() {
    var kv = this.key_equals_value();
    this.entries[this.currentEntry][kv[0]] = kv[1];
    while (this.tryMatch(",")) {
      this.match(",");
      // fixes problems with commas at the end of a list
      if (this.tryMatch("}")) {
        break;
      }
      kv = this.key_equals_value();
      this.entries[this.currentEntry][kv[0]] = kv[1];
    }
  }

  this.make_custom_entry = function() {
      // cite.js (if loaded) writes a clean entry: real type and key, no abstract or bookkeeping fields
      if (window.BibCite && BibCite.toBibtex) {
          this.entries[this.currentEntry]['BIBENTRY'] = "data:application/x-bibtex;charset=utf-8," +
              encodeURIComponent(BibCite.toBibtex(this.entries[this.currentEntry]));
          return;
      }
      // this.entries[this.currentEntry]['BIBENTRY'] = "@article{abcd1234,\nTitle={Abcd},\nAuthor={Fazekas, G.},\nYear = 2014\n"
      bibentry = "@article{"+this.currentEntry.toTitleCase()+",\n"
      var entry = this.entries[this.currentEntry];
      for (var key in entry) {
          if (key == "ABSTRACT") continue;
          if (key == "DATE-ADDED") continue;
          if (key == "DATE-MODIFIED") continue;
          if (key == "BIBKEY" || key == "TYPE" || key == "BIBENTRY") continue;
          if (key == "YEAR") {
               bibentry = bibentry + "\t" + key.toTitleCase() + " = " + entry[key] + ",\n";
           } else {
               bibentry = bibentry + "\t" + key.toTitleCase() + " = {" + entry[key] + "},\n";
           }
      }
      bibentry = bibentry.substring(0,bibentry.length - 2) + "}";
      this.entries[this.currentEntry]['BIBENTRY'] = "data:application/octet-stream," + encodeURIComponent(bibentry);
      // this.entries[this.currentEntry]['BIBENTRY'] = "data:application/x-bibtex," + encodeURIComponent(bibentry);
      // this.entries[this.currentEntry]['BIBENTRY'] = "data:text/plain," + encodeURIComponent(bibentry);
  }

  this.entry_body = function() {
    this.skipWhitespace();
    var keyStart = this.pos;
    this.currentEntry = this.key();
    var rawKey = this.input.substring(keyStart, this.pos);   // citation key as written (case kept)
    this.entries[this.currentEntry] = new Object();
    this.match(",");
    this.key_value_list();
    this.entries[this.currentEntry]['BIBKEY'] = rawKey;
  }

  this.directive = function () {
    this.match("@");
    return "@"+this.key();
  }

  this.string = function () {
    var kv = this.key_equals_value();
    this.strings[kv[0].toUpperCase()] = kv[1];
  }

  this.preamble = function() {
    this.value();
  }

  this.comment = function() {
    this.value(); // this is wrong
  }

  this.entry = function() {
    this.entry_body();
  }

  this.bibtex = function() {
    while(this.tryMatch("@")) {
      var d = this.directive().toUpperCase();
      this.match("{");
      if (d == "@STRING") {
        this.string();
      } else if (d == "@PREAMBLE") {
        this.preamble();
      } else if (d == "@COMMENT") {
        this.comment();
      } else {
        this.entry();
        this.entries[this.currentEntry]['TYPE'] = d.substring(1,d.length).toTitleCase();
        // make an individual bib entry (without abstract) for the [BIB] download
        this.make_custom_entry();
        // alert(d.substring(1,d.length).toTitleCase());
      }
      this.match("}");
    }
  }
}

function BibtexDisplay() {
  this.fixValue = function (value) {
    value = value.replace(/\\glqq\s?/g, "&bdquo;");
    value = value.replace(/\\grqq\s?/g, '&rdquo;');
    value = value.replace(/\\ /g, '&nbsp;');
    value = value.replace(/\\url/g, '');
    value = value.replace(/---/g, '&mdash;');
    value = value.replace(/{\\"a}/g, '&auml;');
    value = value.replace(/{\\'a}/g, '&aacute;');
    value = value.replace(/\{\\"o\}/g, '&ouml;');
    value = value.replace(/{\\"u}/g, '&uuml;');
    value = value.replace(/{\\"A}/g, '&Auml;');
    value = value.replace(/{\\"O}/g, '&Ouml;');
    value = value.replace(/{\\"U}/g, '&Uuml;');
    value = value.replace(/\\ss/g, '&szlig;');
    value = value.replace(/\{(.*?)\}/g, '$1');
    value = value.replace(/--/g, '&ndash;');
    value = value.replace(/\\&/g, '&amp;');
    return value;
  }

  this.displayBibtex2 = function(i, o) {
    var b = new BibtexParser();
    b.setInput(i);
    b.bibtex();

    var e = b.getEntries();
    var old = o.find("*");

    for (var item in e) {
      var tpl = $(".bibtex_template").clone().removeClass('bibtex_template');
      tpl.addClass("unused");

      for (var key in e[item]) {

        var fields = tpl.find("." + key.toLowerCase());
        for (var i = 0; i < fields.size(); i++) {
          var f = $(fields[i]);
          f.removeClass("unused");
          var value = this.fixValue(e[item][key]);
          if (f.is("a")) {
            f.attr("href", String(e[item][key]).replace(/\\([_%&#])/g, '$1').replace(/[{}]/g, ''));
          } else {
            var currentHTML = f.html() || "";
            if (currentHTML.match("%")) {
              // "complex" template field
              f.html(currentHTML.replace("%", value));
            } else {
              // simple field
              f.html(value);
            }
          }
        }
      }

      var emptyFields = tpl.find("span .unused");
      emptyFields.each(function (key,f) {
        if (f.innerHTML.match("%")) {
          f.innerHTML = "";
        }
      });

      o.append(tpl);
      tpl.show();
    }

    old.remove();
  }

  this.findMaxYear = function(sortable) {
      var maxy = 0;
      for (var i in sortable) {
          var year = parseInt(sortable[i][1]["YEAR"]);
          if (year > maxy) maxy=year;
      }
      return maxy;
  }

  this.findDirection = function(sortable) {
      var prevYear = parseInt(sortable[0][1]["YEAR"]);
      var d = 0;
      for (var i in sortable) {
          var year = parseInt(sortable[i][1]["YEAR"]);
          d = d + (year - prevYear);
          prevYear = year;
      }
      return d;
  }

  this.sortByField = function(sortable,field) {
      // first sort by year to ensure sort consistency across browsers.
      sortable.sort(function(a, b) {return a[1]["YEAR"] - b[1]["YEAR"]});

      var key = field.toUpperCase();
      sortable.sort(function(a, b) {return sortText(a[1][key]).localeCompare(sortText(b[1][key]), undefined, {sensitivity: 'base'})});

      var maxyear = this.findMaxYear(sortable);
      if (sortable[0][1]["YEAR"] < maxyear-1) {
      // if (this.findDirection(sortable) < 0) {
          // alert('re-sorting');
          sortable.sort(function(a, b) {return b[1]["YEAR"] - a[1]["YEAR"]});
          sortable.sort(function(a, b) {return sortText(a[1][key]).localeCompare(sortText(b[1][key]), undefined, {sensitivity: 'base'})});
      }
      return sortable;
  }

  this.sortEntries = function(entries,sortby) {
      var sortable = [];
      for (var entryKey in entries) {
        sortable.push([entryKey, entries[entryKey]]);
      }
      sortby = typeof sortby !== 'undefined' ? sortby : "none";
      if (sortby == "" || sortby == "bib" || sortby == "none") return sortable;
      if (sortby == "year") { sortable.sort(function(a, b) {return b[1]["YEAR"] - a[1]["YEAR"]}); return sortable; }
      if (sortby == "citations") {
        var n = function (e) { return parseInt(e["CITATIONS"], 10) || 0; };
        sortable.sort(function(a, b) { return (n(b[1]) - n(a[1])) || (b[1]["YEAR"] - a[1]["YEAR"]); });
        return sortable;
      }
      return this.sortByField(sortable,sortby);
  }


  this.displayBibtex = function(input, output, sortby) {
    // parse bibtex input
    var b = new BibtexParser();
    b.setInput(input);
    b.bibtex();

    // save old entries to remove them later
    var old = output.find("*");

    // iterate over bibTeX entries
    var entries = b.getEntries();
    // alert(Object.keys(entries["FAZEKAS2014NOVEL"]));
    // alert(entries["FAZEKAS2014NOVEL"]["YEAR"]);

    sortby = typeof sortby !== 'undefined' ? sortby : "year";
    applyCitations(entries, input);

    window.BIB_ENTRIES = entries;                     // read by cite.js ([CITE] button)

    //sort entries according to sortby criterion
    var sortable = this.sortEntries(entries,sortby);

    for (var i in sortable) {
        var entryKey = sortable[i][0];
        var entry = sortable[i][1];
        // if (i == 0) alert(Object.keys(entry));

    // for (var entryKey in entries) {
    //   var entry = entries[entryKey];

      // find template
      var tpl = $(".bibtex_template").clone().removeClass('bibtex_template');
      tpl.find(".pub").attr("data-bibkey", entryKey);

      // find all keys in the entry
      var keys = [];
      // [PDF] comes from the "pdf" field (arXiv PDF or the local copy; "local-pdf" stays in the .bib only).
      // An old-style url ending in .pdf still becomes [PDF] when there is no pdf field; a url that is just the
      // same PDF again is not repeated as [URL].
      var pdfv = entry["PDF"] || "";
      for (var key in entry) {
          var value = entry[key] || "";
          var K = key.toUpperCase();
          if (K == "URL" && value.endsAnyCase(".pdf")) {
              if (!pdfv) { entry["PDF"] = value; pdfv = value; keys.push("PDF"); }
              else if (localiseUrl(value) != localiseUrl(pdfv) && value.replace(/\.pdf$/i, "") != pdfv.replace(/\.pdf$/i, "")) keys.push(K);
          } else if (K == "URL" && pdfv && value.replace(/\.pdf$/i, "") == pdfv.replace(/\.pdf$/i, "")) {
              // the url is the same PDF: show it once, as [PDF]
          } else if (K == "PDF" && keys.indexOf("PDF") >= 0) {
              // already added
          } else {
              keys.push(K);
          }
      }

      // find all ifs and check them
      var removed = false;
      do {
        // find next if
        var conds = tpl.find(".if");
        if (conds.size() == 0) {
          break;
        }

        // check if
        var cond = conds.first();
        cond.removeClass("if");
        var ifTrue = true;
        var classList = cond.attr('class').split(' ');
        $.each( classList, function(index, cls){
          if(keys.indexOf(cls.toUpperCase()) < 0) {
            ifTrue = false;
          }
          cond.removeClass(cls);
        });

        // remove false ifs
        if (!ifTrue) {
          cond.remove();
        }
      } while (true);

      // fill in remaining fields
      for (var index in keys) {
        var key = keys[index];
        var value = entry[key] || "";
        if (key == "AUTHOR") value = value.replace(/ and /g,", ");
        if (key == "EDITOR") value = value.replace(/ and /g,", ");
        if (key == "DOI") value = "https:\/\/doi.org\/"+value;
        if (key == "SCHOLARCITES") value = "https://scholar.google.com/scholar?cites=" + value;
        if (key == "URL" || key == "PDF" || key == "PRESENTATION-URL") value = localiseUrl(value);
        if (key == "TITLE") {
          // {braced} parts of a title are kept exactly as written (no title-casing): mark them before the braces are removed
          var t = this.fixValue(value.replace(/\{([^{}\\]*)\}/g, '\uE000$1\uE001'));
          tpl.find("span:not(a).title").html(t.replace(/\uE000/g, '<span class="nocase">').replace(/\uE001/g, '</span>'));
          continue;
        }
        tpl.find("span:not(a)." + key.toLowerCase()).html(this.fixValue(value));
        // links keep their characters as written ("--" stays "--"); only TeX escapes and braces are removed
        tpl.find("a." + key.toLowerCase()).attr('href', String(value).replace(/\\([_%&#])/g, '$1').replace(/[{}]/g, ''));
        // [PDF] on another site gets the external-link icon inside the bracket; a local copy (/files/...) does not
        if (key == "PDF") tpl.find("a.pdf").toggleClass("is-ext", isExternalUrl(value));
      }

      output.append(tpl);
      tpl.show();
    }

    $("#bibcount").html(sortable.length);

    // remove old entries
    old.remove();
  }

}

var State = { abstracts: false };

function bibtex_js_draw() {
  $(".bibtex_template").hide();
  (new BibtexDisplay()).displayBibtex($("#bibtex_input").val(), $("#bibtex_display"));
}

// Citation counts. The baseline is the "citations" field in the .bib (its date is in the header line
// "%% Citation counts … YYYY-MM-DD"). files/citations.json ({date, counts: {scholarid: n}}, written by
// tools/scholar_sync.py) overrides it only when it is newer, so the page never depends on that file.
var CITES = { url: null, overlay: null, loaded: false };
function applyCitations(entries, bibText) {
  if (!CITES.url) {                                   // display switched off (show_citations: false)
    for (var k in entries) { delete entries[k]["CITATIONS"]; }
    return;
  }
  var m = String(bibText).match(/%% Citation counts[^\n]*?(\d{4}-\d{2}-\d{2})/);
  var bibDate = m ? m[1] : "", date = bibDate, total = 0;
  var ov = CITES.overlay, useOv = ov && ov.counts && ov.date && ov.date > bibDate;
  if (useOv) date = ov.date;
  for (var key in entries) {
    var e = entries[key], id = e["SCHOLARID"];
    if (useOv && id && ov.counts.hasOwnProperty(id)) e["CITATIONS"] = String(ov.counts[id]);
    if (e["CITATIONS"] !== undefined && !(parseInt(e["CITATIONS"], 10) > 0)) delete e["CITATIONS"];   // hide "Cited by 0"
    if (e["CITATIONS"]) total += parseInt(e["CITATIONS"], 10);
  }
  if (date) $("#bibcites").html('Citations: <a href="https://scholar.google.com/citations?user=ucCX0ecAAAAJ" target="_blank" rel="noopener">Google Scholar</a>, ' + date);
}

function load_and_display_bibtex(bibURL,sortby) {
    if (CITES.url && !CITES.loaded) {                 // fetch the optional overlay once, then draw
        CITES.loaded = true;
        $.ajax({url: CITES.url, cache: false, dataType: "json",
                success: function (d) { CITES.overlay = d; },
                complete: function () { load_and_display_bibtex(bibURL, sortby); }});
        return;
    }
    // load bib file using an ajax request
    $.ajax({url:bibURL, cache:false, success:function(data){
        try {
          (new BibtexDisplay()).displayBibtex(data, $("#bibtex_display"), sortby);
        } catch (err) {                                  // show the build-time list instead
          $("#bibtex_display").empty(); $("#bib-static").addClass("is-fallback");
          if (window.console) console.error("bibtex.js:", err);
        }
      }, dataType:"text", error:function(xhr,status,error){
        // the dynamic list could not be loaded: fall back to the static list rendered at build time
        $("#bibtex_display").empty(); $("#bib-static").addClass("is-fallback");
      }, complete:function(){
          // [Abstract]: hovering shows the abstract while the pointer is on the link;
          // clicking pins it open (click again to close). "Show Abstracts" overrides both.
          $( ".abstref" ).each(function () {
              var link = $( this ), box = link.closest(".pub").find(".abstr");
              link.on('click', function (e) {
                  e.preventDefault();
                  var pinned = !link.data("pinned");
                  link.data("pinned", pinned).toggleClass("pinned", pinned);
                  if (State.abstracts) return;
                  if (pinned) box.stop(true, true).slideDown(150); else box.stop(true, true).slideUp(150);
              });
              link.on('mouseenter', function () {
                  if (State.abstracts || link.data("pinned")) return;
                  box.stop(true, true).slideDown(150);
              });
              link.on('mouseleave', function () {
                  if (State.abstracts || link.data("pinned")) return;
                  box.stop(true, true).slideUp(150);
              });
          });
          $( ".title" ).each(
              function(){
                  // title-case the text only (not markup or entities), skipping {braced} parts
                  (function walk(node) {
                      $(node).contents().each(function () {
                          if (this.nodeType === 3) this.nodeValue = this.nodeValue.toTitleCase();
                          else if (this.nodeType === 1 && !$(this).hasClass('nocase')) walk(this);
                      });
                  })(this);
              });
          compactAuthors();
        }// on load completion
    });
}

// Long author lists: when the authors and year don't fit on one line, show as many authors as fit, then
// "… +N"; hovering (or focusing) the author line pops up the full list. Re-measured when the window is resized.
var AUTHORS_MIN_TO_SHORTEN = 7;   // lists with fewer authors are never shortened
function compactAuthors() {
  $("#bibtex_display .pub-author").each(function () {
    var line = this, span = line.querySelector(".author");
    if (!span) return;
    if (span.getAttribute("data-full") === null) span.setAttribute("data-full", span.textContent);
    var full = span.getAttribute("data-full");
    var old = line.querySelector(".author-pop"); if (old) old.remove();
    line.classList.remove("is-truncated"); line.removeAttribute("tabindex");
    span.textContent = full;
    var names = full.match(/[^,]+,\s*[^,]+/g) || [];             // "Surname, I." pairs
    names = names.map(function (n) { return n.trim(); });
    var oneLine = function () { return line.getBoundingClientRect().height < LINE.height(line) * 1.5; };
    if (names.length < AUTHORS_MIN_TO_SHORTEN || oneLine()) return;   // short lists may wrap (e.g. on phones)
    var show = function (k) {
      span.innerHTML = $("<div>").text(names.slice(0, k).join(", ") + ", ").html() +
        '<span class="author-more" aria-hidden="true">\u2026 +' + (names.length - k) + "</span>";
    };
    var lo = 1, hi = names.length - 1;                           // largest k that still fits on one line
    while (lo < hi) { var mid = Math.ceil((lo + hi) / 2); show(mid); if (oneLine()) lo = mid; else hi = mid - 1; }
    show(lo);
    var pop = document.createElement("span");
    pop.className = "author-pop"; pop.setAttribute("role", "tooltip");
    pop.textContent = names.join(", ");
    line.appendChild(pop);
    line.classList.add("is-truncated");
    line.setAttribute("tabindex", "0");
    line.setAttribute("aria-label", "Authors: " + names.join(", "));
  });
}
var LINE = { h: 0, height: function (el) {
  if (!this.h) { var lh = parseFloat(getComputedStyle(el).lineHeight); this.h = lh > 0 ? lh : parseFloat(getComputedStyle(el).fontSize) * 1.65; }
  return this.h;
}};
(function () {
  var t = null, w = window.innerWidth;
  window.addEventListener("resize", function () {
    if (window.innerWidth === w) return;               // ignore height-only changes (mobile toolbars)
    w = window.innerWidth; clearTimeout(t); t = setTimeout(compactAuthors, 200);
  });
})();

function show_abstracts() {
    if (State.abstracts == false) {
        $( ".abstr" ).each( function(){ $(this).slideDown() });
        $( ".abstrlink" ).html("Hide Abstracts");
        State.abstracts = true;
    } else {
        $( ".abstr" ).each( function(){ $(this).slideUp() });
        $( ".abstrlink" ).html("Show Abstracts");
        State.abstracts = false;
    }
}

function download() {
    content  = "whatever to download";
    uric = "data:application/octet-stream," + encodeURIComponent(content);
    location.href = uric;
}

// Map links to papers on the old site (absolute or relative) to this site's files folder.
var BIB = { url: null, files: "/files/" };
// sort key: ignore LaTeX braces and commands ({timbre.fun}, \"{o}) so they don't sort before the letters
function sortText(v) {
  return String(v || "").replace(/\\[a-zA-Z]+\s*|\\.|[{}]/g, "").trim();
}

function isExternalUrl(v) {
  var m = String(v).match(/^(?:https?:)?\/\/([^\/?#]+)/i);
  return !!m && m[1].toLowerCase() != location.host.toLowerCase();
}

function localiseUrl(v) {
  v = String(v);
  var m = v.match(/^(?:https?:\/\/(?:www\.)?semanticaudio\.net\/)?files\/(.*)$/i);
  return m ? BIB.files + m[1] : v;
}

// check whether or not jquery is present
if (typeof jQuery == 'undefined') {
  alert("Please include jquery in all pages using bibtex_js!");
} else {
  $(document).ready(function () {
    var display = $("#bibtex_display");
    if (!display.length) return;
    BIB.url = display.data("bib");
    BIB.files = display.data("files") || BIB.files;
    CITES.url = display.data("citations") || null;
    load_and_display_bibtex(BIB.url, display.data("sort") || "year");
    $(".bib-sort a").on("click", function (e) {
      e.preventDefault();
      $(".bib-sort a").removeClass("active"); $(this).addClass("active");
      load_and_display_bibtex(BIB.url, $(this).data("sort"));
    });
    $(".abstrlink").on("click", function (e) { e.preventDefault(); show_abstracts(); });
  });
}
