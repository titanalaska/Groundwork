#!/usr/bin/env node
// Do these tests actually catch anything?
//
// A suite that passes is only evidence if it would have failed on broken code.
// This breaks the counting logic on purpose, one bug at a time, into a
// throwaway copy of index.html, and checks that the test claiming to guard
// that bug really does go red.
//
// The first mutation is the real bug this suite was written for -- it puts the
// hardcoded "h2s:" prefix back, so the suite has to keep proving it catches it.
//
// Run with: npm run verify-tests
// index.html is never modified -- every mutation goes to a temp copy.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const SOURCE = path.join(REPO, 'index.html');
const MUTANT = path.join(REPO, '_mutant.html'); // gitignored, deleted below

const MUTATIONS = [
  {
    name: 'put the hardcoded "h2s:" count prefix back (the real bug)',
    find: 'if((state[jk + ":" + slug(row[0])] || 0) === 0){',
    replace: 'if((state["h2s:" + slug(row[0])] || 0) === 0){',
    caughtBy: 'OTHER job',
  },
  {
    name: 'resolve every code against the open tab, ignoring the job passed in',
    find: '  var jk = job || currentJob;',
    replace: '  var jk = currentJob;',
    caughtBy: 'asked about by job',
  },
  {
    name: 'treat a zero count as received, so nothing ever reads as owed',
    find: 'if((state[jk + ":" + slug(row[0])] || 0) === 0){',
    replace: 'if(false){',
    caughtBy: 'received NOTHING still reports',
  },
  {
    name: 'ignore the per-bed owed map that records a partial shortfall',
    find: '    var q = owedIn(b.bed, c, job);',
    replace: '    var q = 0;',
    caughtBy: 'owed map records',
  },
  {
    name: 'stop the map showing a planted-but-short bed as short',
    find: 'if(planted[bedKey(b.bed)]) return bedOutstanding(b).length ? "short" : "done";',
    replace: 'if(planted[bedKey(b.bed)]) return "done";',
    caughtBy: 'map colours a planted-but-unreceived',
  },
  {
    name: 'let an unticked line in a planted bed owe nothing (pine lands, bed goes green)',
    find: '    if(planted[k] && !lineIn(b, c, job)){',
    replace: '    if(false){',
    caughtBy: 'pine arriving does NOT turn the bed green',
    tag: 'line-ticks',
  },
  {
    name: 'call a bed planted while lines with material are still not in',
    find: '  if(anyIn && rest) planted[k] = true; else delete planted[k];',
    replace: '  if(anyIn) planted[k] = true; else delete planted[k];',
    caughtBy: 'one line in, the rest have material',
    tag: 'line-ticks',
  },
  {
    name: 'Mark planted ticks the pine too, though none is on site',
    find: '    Object.keys(b.items).forEach(function(c){ plantedLine[k][c] = !noMaterial(b, c); });',
    replace: '    Object.keys(b.items).forEach(function(c){ plantedLine[k][c] = true; });',
    caughtBy: 'Mark planted ticks what has material',
    tag: 'line-ticks',
  },
  {
    name: 'drop the line ticks from the sync payload',
    find: 'owed: owed, plantedLine: plantedLine, lastLogged',
    replace: 'owed: owed, lastLogged',
    caughtBy: 'line ticks ride the sync payload',
    tag: 'line-ticks',
  },
  {
    name: 'put bed 10 back on the unscheduled PT',
    find: '"items":{"CA":2,"CL":3,"PTE":1}',
    replace: '"items":{"CA":2,"CL":3,"PT":1}',
    caughtBy: 'carry all 19 aspen',
    tag: 'aspen',
  },
  {
    name: 'use the Home2Suites zoom figure on WSRCC',
    // 10/7: the hint moved into each job's config; this reads Home2's for all.
    find: '  var z = (JOB_DATA[currentJob] || H2S).zoom;',
    replace: '  var z = H2S.zoom;',
    caughtBy: 'WSRCC bed picture: 0.8 in a pixel',
    tag: 'zoom',
  },
  {
    name: 'put bed 5 back on the west side',
    find: '{"bed":"B05","where":"North side","units":37,',
    replace: '{"bed":"B05","where":"West side","units":37,',
    caughtBy: 'bed 5 is on the north side',
    tag: 'labels',
  },
  {
    name: 'drop the note that bed 3 is two planters',
    find: 'var WSRCC_BED_LINKS = {\n  B03:',
    replace: 'var WSRCC_BED_LINKS = {\n  B03_:',
    caughtBy: 'across the driveway',
    tag: 'labels',
  },
  {
    name: 'convert feet to inches wrong on the tape table',
    find: '  var inch = Math.round(ft * 12);',
    replace: '  var inch = Math.round(ft * 10);',
    caughtBy: "25' 4\" east of the SW corner post",
    tag: 'stakes',
  },
  {
    name: 'swap inside and outside the fence on the card',
    // 9/30: the line now starts "(r.sideText ||" -- Home2 carries its own words.
    find: '(r.sideText || {site: "inside the fence", street: "outside the fence",',
    replace: '(r.sideText || {site: "outside the fence", street: "inside the fence",',
    caughtBy: 'the table is on the card',
    tag: 'stakes',
  },
  {
    name: 'never hand the WSRCC job its tape table',
    find: 'stakes: WSRCC_STAKES,',
    replace: 'stakes: null,',
    caughtBy: 'exactly one tape row',
    tag: 'stakes',
  },
  {
    name: 'build the tape table but never put it on the card',
    find: '    card.insertAdjacentHTML("beforeend", stakeTableHTML(b));',
    replace: '',
    caughtBy: 'the table is on the card',
    tag: 'stakes',
  },
  {
    name: 'leave the whole-run strips out of Save for offline',
    find: '    return BED_IMG + id + "-run.jpg";',
    replace: '    return BED_IMG + "site-map.jpg";',
    caughtBy: 'Save for offline takes the strips too',
    tag: 'runs',
  },
  {
    name: 'put a whole-run strip on every bed',
    find: 'if(BED_RUNS.indexOf(b.bed) !== -1){',
    replace: 'if(true){',
    caughtBy: 'on the four long beds and no others',
    tag: 'runs',
  },
  {
    name: 'point WSRCC back at the pictures that still say PT',
    find: 'bedImg: "./beds-wsrcc/v3/"',
    replace: 'bedImg: "./beds-wsrcc/v2/"',
    caughtBy: 'the current set',
    tag: 'runs',
  },
  {
    name: 'ask for a strip that was never built',
    find: 'runs: ["B01", "B03", "B05", "B06"],',
    replace: 'runs: ["B01", "B03", "B05", "B06", "B02"],',
    caughtBy: 'is on disk',
    tag: 'runs',
  },
  {
    name: 'resolve codes against the open tab, ignoring the job asked for',
    find: '  var forJob = job || currentJob;',
    replace: '  var forJob = currentJob;',
    caughtBy: 'resolves while the WSRCC tab is open',
  },
  {
    // The original shape of the bug: one shared cache for every job, so
    // whichever job asked first answered for all of them. Takes three edits
    // because the cache is keyed in three places.
    name: 'share one code-to-row cache across every job (the original bug)',
    edits: [
      { find: '  if(!CODE_ROW_BY_JOB[forJob]){', replace: '  if(!CODE_ROW_BY_JOB.only){' },
      { find: '    CODE_ROW_BY_JOB[forJob] = map;', replace: '    CODE_ROW_BY_JOB.only = map;' },
      { find: '  return CODE_ROW_BY_JOB[forJob][code] || null;',
        replace: '  return CODE_ROW_BY_JOB.only[code] || null;' },
    ],
    // NOT caught by 'same thing whichever tab' -- that test seeds the cache
    // from Home2Suites, so with one shared cache BOTH reads hit the same stale
    // map and agree with each other. It checks consistency; the WSRCC tests
    // are what check correctness.
    caughtBy: 'everything received owes nothing',
  },
  {
    name: 'resolve WSRCC codes against the Home2Suites species list',
    // 10/7: the ternary became the JOB_DATA table lookup.
    find: '    var d = JOB_DATA[forJob] || H2S;        // species-only jobs: see applyJobData',
    replace: '    var d = H2S;',
    caughtBy: 'switching jobs rebuilds',
  },
  {
    name: 'put the species list back in plan order, shortages scattered through it',
    find: '    ordered.forEach(function(row){',
    replace: '    g.items.forEach(function(row){',
    caughtBy: 'biggest number outstanding',
  },
  {
    name: 'leave nothing-received with no class again, so it cannot be coloured',
    find: '  return "item" + (v > target ? " over" : v === target ? " complete" : v > 0 ? " partial" : " none");',
    replace: '  return "item" + (v > target ? " over" : v === target ? " complete" : v > 0 ? " partial" : "");',
    caughtBy: 'every state carries a class',
  },
  {
    // The ordering Matt rejected: state ahead of size, which floats a species
    // with none yet above one that is short by more.
    name: 'sort by state before size, floating none-yet above a bigger shortfall',
    edits: [
      {
        find: '      var ashort = Math.max(0, a[1] - av), bshort = Math.max(0, b[1] - bv);\n' +
              '      if(ashort !== bshort) return bshort - ashort;\n' +
              '      var ar = itemRank(av, a[1]), br = itemRank(bv, b[1]);\n' +
              '      if(ar !== br) return ar - br;',
        replace: '      var ashort = Math.max(0, a[1] - av), bshort = Math.max(0, b[1] - bv);\n' +
                 '      var ar = itemRank(av, a[1]), br = itemRank(bv, b[1]);\n' +
                 '      if(ar !== br) return ar - br;\n' +
                 '      if(ashort !== bshort) return bshort - ashort;',
      },
    ],
    caughtBy: 'biggest number outstanding',
  },
  {
    name: 'rank nothing-received as least urgent instead of most',
    find: '  if(v === 0) return 0;        // nothing has arrived',
    replace: '  if(v === 0) return 9;',
    caughtBy: 'urgency ranks',
  },
  {
    name: 'send the language toggle back to the bed view only',
    find: '  wireLangButtons();',
    replace: '  ;',
    caughtBy: 'active language is shown',
  },
  {
    // NOT "skip the render when the species view is open" -- that is an
    // equivalent mutant. Pressing ES there sets the language, and opening the
    // bed view renders it translated anyway, so the app behaves identically.
    // The real regression is setLang not repainting the view that IS open.
    name: 'stop setLang repainting, so pressing ES changes nothing on screen',
    find: '  // renderAll, not renderBeds: the buttons are in the header and reachable\n' +
          '  // from either view, so whichever one is open has to be the one rebuilt.\n' +
          '  renderAll();',
    replace: '  ;',
    caughtBy: 'from the species view still translates',
  },
  {
    // The bug that actually happened when two branches met: the flag and the
    // Pull button each fitted alone, and together pushed Pull off the edge.
    name: 'stop the plant row wrapping, so Pull hangs off the edge on a phone',
    find: '    flex-wrap:wrap;\n    row-gap:8px;',
    replace: '    row-gap:8px;',
    caughtBy: 'hangs off the edge on a phone',
  },
  {
    name: 'let the pull note read across every job again',
    find: '  var already = pulledTotal(pulledForJob(pulls[slug(name)], JOBS[jobKey] ? JOBS[jobKey].label : jobKey));',
    replace: '  var already = pulledTotal(pulls[slug(name)]);',
    caughtBy: 'this job only',
  },
  {
    name: 'stop the flag updating as somebody counts',
    find: '    flag.textContent = flagText(newVal);',
    replace: '    ;',
    caughtBy: 'without re-sorting under you',
  },
  {
    // The bug itself: the count stays under the old name and the new row reads
    // zero, so a planted job reports 27 short.
    name: 'never carry the split lilac count across',
    find: '  migrateLilacSplit();',
    replace: '  ;',
    caughtBy: 'move to the new one',
  },
  {
    // Guard on truthiness instead of presence. A deliberate zero on the new row
    // then looks like "no value here" and gets overwritten with 27 -- the app
    // inventing plants that somebody explicitly said had not arrived.
    name: 'treat a deliberate zero as an empty slot',
    find: '  if(state[sub] !== undefined && state[sub] !== null) return;',
    replace: '  if(state[sub]) return;',
    caughtBy: 'zero on the new row is a real answer',
  },
  {
    // Drop the cap. A wild number under the old row then fills the new one far
    // past what the job asks for.
    name: 'let the carried count overflow the new row',
    find: '  state[sub] = Math.min(had - 46, 27);',
    replace: '  state[sub] = had - 46;',
    caughtBy: 'never fills past what the job asks for',
  },

  // --- Substitution options (tests/subs.spec.js) ---
  {
    // The tempting "clean" design: subs as their own top-level field. The old
    // Wolf app writes the whole document without it, so one tap on an old
    // install wipes every sub. This is why they live inside notes.
    name: 'store subs as a top-level field the old app does not carry',
    edits: [
      { find: 'var SUBS_PREFIX = "subs-";', replace: 'var SUBS_PREFIX = "subs-"; var subsTop = {};' },
      { find: '  var raw = notes[subsKey(jobKey, name)];', replace: '  var raw = subsTop[subsKey(jobKey, name)];' },
      { find: '  if(list.length) notes[key] = JSON.stringify(list);\n  else delete notes[key];',
        replace: '  if(list.length) subsTop[key] = JSON.stringify(list);\n  else delete subsTop[key];' },
      { find: 'itemMap: itemMap, pulls: pulls,', replace: 'itemMap: itemMap, pulls: pulls, subs: subsTop,' },
      { find: '  migrateLilacSplit();\n', replace: '  migrateLilacSplit();\n  subsTop = Object.assign({}, p.subs || {});\n' },
    ],
    caughtBy: 'old Wolf install does not wipe',
  },
  {
    name: 'pre-fill a substitute nobody chose',
    find: '  if(!raw) return [];',
    replace: '  if(!raw) return jobKey === "ntmb" ? [{sp: "Vanhoutte Spirea", qty: null, note: ""}] : [];',
    caughtBy: 'nothing is pre-filled',
  },
  {
    name: 'start a new option line at quantity 0',
    find: '      list.push({sp: "", qty: null, note: ""});',
    replace: '      list.push({sp: "", qty: 0, note: ""});',
    caughtBy: 'new option line is blank',
  },
  {
    name: 'save a cleared quantity as 0 instead of undecided',
    find: 'update(i, {qty: v === "" || isNaN(n) ? null : Math.max(0, n)});',
    replace: 'update(i, {qty: v === "" || isNaN(n) ? 0 : Math.max(0, n)});',
    caughtBy: 'blank quantity stays blank',
  },
  {
    name: 'offer a species as a substitute for itself',
    find: '        if(s !== skip && !seen[s]) seen[s] = decode(r[0]);',
    replace: '        if(!seen[s]) seen[s] = decode(r[0]);',
    caughtBy: 'except the row itself',
  },
  {
    name: 'ignore what is typed into the Other box',
    find: 'otherBox.addEventListener("input", function(){ update(i, {sp: otherBox.value.trim()}); });',
    replace: 'otherBox.addEventListener("input", function(){});',
    caughtBy: '"Other" takes',
  },
  {
    name: 'leave an empty [] behind when the last option is removed',
    find: '  else delete notes[key];',
    replace: '  else notes[key] = "[]";',
    caughtBy: 'clears the entry',
  },
  {
    name: 'let a sub quantity count as received',
    find: '  if(list.length) notes[key] = JSON.stringify(list);',
    replace: '  if(list.length){ notes[key] = JSON.stringify(list); var sk = key.slice(SUBS_PREFIX.length); state[sk] = (state[sk] || 0) + (list[0].qty || 0); }',
    caughtBy: 'never move a count',
  },
  {
    name: 'blank the one-line summary on the collapsed row',
    find: '    summary.textContent = named.length ? "sub: " + named.map(subLabel).join("; ") : "";',
    replace: '    summary.textContent = "";',
    caughtBy: 'comes back after a reload',
  },
  {
    name: 'let a sync repaint steal the field being typed in',
    find: '  if(refocus){\n    var back',
    replace: '  if(false){\n    var back',
    caughtBy: 'sync repaint keeps',
  },
  {
    name: 'close every open sub panel on a sync repaint',
    find: 'ae.selectionEnd} : null;\n  container.innerHTML = "";',
    replace: 'ae.selectionEnd} : null;\n  subsOpen = {};\n  container.innerHTML = "";',
    caughtBy: 'sync repaint keeps',
  },
  {
    name: 'leave the sub options out of the status report',
    find: '          if(!o.sp) return;',
    replace: '          return;',
    caughtBy: 'status report lists',
  },

  // --- Sub options in the daily-log draft (tests/log-subs.spec.js) ---
  {
    name: 'leave subs out of the Posted-it baseline, so every draft repeats them',
    find: '    subs: subsSnapshot(),',
    replace: '',
    tag: 'log-subs',
    caughtBy: 'nothing changed since the snapshot',
  },
  {
    // The tempting "safe" default: treat a missing baseline as today's subs.
    // It silently swallows everything entered before the first new baseline.
    name: "treat a baseline with no subs as already having today's",
    find: '  var subLines = [], prevSubs = prev.subs || {};',
    replace: '  var subLines = [], prevSubs = prev.subs || subsSnapshot();',
    tag: 'log-subs',
    caughtBy: 'before subs existed',
  },
  {
    name: 'stop matching options by species, so a new quantity reads as drop + add',
    find: '      if(used.indexOf(j) < 0 && before[j].sp === o.sp){ i = j; break; }',
    replace: '      if(false){ i = j; break; }',
    tag: 'log-subs',
    caughtBy: 'change, not a drop',
  },
  {
    name: 'ignore a changed note',
    find: '    if((p.note || "") !== (o.note || "")) bits.push(o.note ? "note: " + o.note : "note cleared");',
    replace: '    ;',
    tag: 'log-subs',
    caughtBy: 'changed note',
  },
  {
    name: 'never log a dropped option',
    find: '    if(used.indexOf(j) < 0) out.push("dropped " + full(p));',
    replace: '    ;',
    tag: 'log-subs',
    caughtBy: 'drafted as dropped',
  },
  {
    name: 'log an option with no species picked',
    find: '  function named(l){ return (l || []).filter(function(o){ return o && o.sp; }); }',
    replace: '  function named(l){ return (l || []).filter(function(o){ return o; }); }',
    tag: 'log-subs',
    caughtBy: 'no species picked',
  },
  {
    name: 'file sub options under Received on site',
    find: '  block("Sub options (record only, counts unchanged):", subLines);',
    replace: '  block("Received on site:", subLines);',
    tag: 'log-subs',
    caughtBy: 'never show up as received',
  },
  {
    name: 'leave the sub section out of the draft',
    find: '  block("Sub options (record only, counts unchanged):", subLines);',
    replace: '',
    tag: 'log-subs',
    caughtBy: 'added since the last log',
  },

  // --- Who carries it, in the Subs panel (tests/vendors-app.spec.js) ---
  {
    name: 'leave the vendor block out of the Subs panel',
    find: '    panel.appendChild(vend);',
    replace: '',
    tag: 'vendors',
    caughtBy: 'names who carries the plant',
  },
  {
    name: 'let a missing vendors.js break the panel instead of saying so',
    find: '    (vl || ["Vendor lists not loaded."]).forEach(function(t){',
    replace: '    vl.forEach(function(t){',
    tag: 'vendors',
    caughtBy: 'says the lists are not loaded',
  },
  {
    // Passing the raw plan name (with its HTML entity) instead of the slug
    // would look up nothing and call every species unmapped.
    name: 'look vendors up by plan name instead of the slug',
    find: '    var vl = (typeof vendorLines === "function") ? vendorLines(slug(name), decode(name)) : null;',
    replace: '    var vl = (typeof vendorLines === "function") ? vendorLines(name, decode(name)) : null;',
    tag: 'vendors',
    caughtBy: 'names who carries the plant',
  },

  // --- Spanish ---
  {
    name: 'read the language only inside applyPayload, which a fresh phone skips',
    find: '  try{\n    var savedLang = localStorage.getItem("wolf-lang");\n' +
          '    if(savedLang === "es" || savedLang === "en") lang = savedLang;\n' +
          '  }catch(e){}\n  // 1. Paint',
    replace: '  // 1. Paint',
    tag: 'spanish',
    caughtBy: 'fresh install set to Spanish',
  },
  {
    name: 'store a count under the Spanish name on the Spanish screen',
    find: '  var k = jobKey + ":" + slug(name);\n  var received = state[k] || 0;',
    replace: '  var k = jobKey + ":" + slug(lang === "es" ? translateString(name) : name);\n  var received = state[k] || 0;',
    tag: 'spanish',
    caughtBy: 'stored under the English name',
  },
  {
    name: 'leave the static header in Spanish after switching back',
    find: '  if(lang !== "es") restoreEnglish();',
    replace: '',
    tag: 'spanish',
    caughtBy: 'switching back to English restores',
  },
  {
    name: 'stop watching the screen, so late messages stay English',
    find: '  watchForSpanish();\n',
    replace: '',
    tag: 'spanish',
    caughtBy: 'message set after the screen is drawn',
  },
  {
    name: 'let the phrase pass into the vendor lines',
    find: '    vend.setAttribute("data-no-es", "");\n',
    replace: '',
    tag: 'spanish',
    caughtBy: 'vendor product name stays',
  },
  {
    name: 'show the Spanish notes even when one is missing',
    find: '  var shown = (lang === "es" && job.flagsEs && job.flagsEs.length === job.flags.length)',
    replace: '  var shown = (lang === "es" && job.flagsEs)',
    tag: 'spanish',
    caughtBy: 'line up one-to-one',
  },
  {
    name: 'put the English draft in the Spanish log box',
    find: '    textarea.value = lang === "es" ? logToSpanish(d.text) : d.text;',
    replace: '    textarea.value = d.text;',
    tag: 'spanish',
    caughtBy: 'daily log box is Spanish',
  },
  {
    name: 'try short phrases first, so "Both crews" eats "Both crews, last"',
    find: 'var ES_KEYS = Object.keys(ES).sort(function(a, b){ return b.length - a.length; });',
    replace: 'var ES_KEYS = Object.keys(ES).sort(function(a, b){ return a.length - b.length; });',
    tag: 'spanish',
    caughtBy: 'longest phrase wins',
  },
  {
    // Both anchors: dropping one alone still leaves "Go" pinned at its other end.
    name: 'drop the word anchors, so "Go" turns "Goodbye" into "Irodbye"',
    edits: [
      { find: '    var pre  = /^[A-Za-z0-9]/.test(k) ? "\\\\b" : "";', replace: '    var pre  = "";' },
      { find: '    var post = /[A-Za-z0-9]$/.test(k) ? "\\\\b" : "";', replace: '    var post = "";' },
    ],
    tag: 'spanish',
    caughtBy: 'longest phrase wins',
  },
  // ---- Home2 tape-out + boulders, 9/30 ---------------------------------------
  {
    name: 'never hand Home2 its tape table',
    find: 'stakes: H2S_STAKES,',
    replace: 'stakes: null,',
    caughtBy: 'every staked plant on a Home2 card has exactly one tape row',
    tag: 'stakes',
  },
  {
    name: 'never hand Home2 its boulders',
    // 10/7: the config gained a `zoom` line after this one, so no closing brace.
    find: 'boulders: H2S_BOULDERS,',
    replace: 'boulders: null,',
    caughtBy: 'all 45 drawn are on a card',
    tag: 'stakes',
  },
  {
    name: 'label boulder rows as plants (A is Goatsbeard on Home2)',
    find: '    var rock = !!ROCK[r.code];',
    replace: '    var rock = false;',
    caughtBy: 'boulders show on the card',
    tag: 'stakes',
  },
  {
    name: 'drop the Miss Kim hold note',
    find: '  var held = BED_STAKES.held && BED_STAKES.held.SPA && b.items && b.items.SPA',
    replace: '  var held = false && BED_STAKES.held && BED_STAKES.held.SPA && b.items && b.items.SPA',
    caughtBy: 'Miss Kim gets no distances',
    tag: 'stakes',
  },
  {
    name: "show another architect's L501 size table on Baxter",
    find: 'var sched = ("schedule" in b) ? b.schedule : BOULDER_SCHEDULE;',
    replace: 'var sched = BOULDER_SCHEDULE;',
    caughtBy: 'Baxter shows its own plan and size',
    tag: 'boulders',
  },
  // Baxter's bed view (10/7/26).
  {
    name: 'never hand the Baxter job its tape table',
    find: 'stakes: BAXTER_STAKES,',
    replace: 'stakes: null,',
    caughtBy: 'exactly one tape row',
    tag: 'baxter',
  },
  {
    name: 'swap two Baxter counts in one bed (Area B: 1 PF, 8 SB -> 2 PF, 7 SB)',
    find: '"PF":1,"SB":8',
    replace: '"PF":2,"SB":7',
    caughtBy: "sum to the sheet's callouts",
    tag: 'baxter',
  },
  {
    name: "point the Baxter tab at WSRCC's data",
    find: 'baxter: BAXTER}',
    replace: 'baxter: WSRCC}',
    caughtBy: "each job's own beds",
    tag: 'baxter',
  },
  // The signed-off revision (10/7/26): B01/B02 deducted, four fence runs added.
  {
    name: 'renumber the first kept Baxter bed (B03 becomes B01): a mark would land on the wrong bed',
    find: 'var BAXTER_BEDS = [{"bed":"B03"',
    replace: 'var BAXTER_BEDS = [{"bed":"B01"',
    caughtBy: 'nine beds, B03 to B11',
    tag: 'baxter-rev',
  },
  {
    name: 'say nothing about the deducted beds',
    find: '  BED_DEDUCTED = d.deducted || null;',
    replace: '  BED_DEDUCTED = null;',
    caughtBy: 'the deducted note names both beds',
    tag: 'baxter-rev',
  },
  {
    name: 'drop the fences list',
    find: 'deducted: BAXTER_DEDUCTED, fences: BAXTER_FENCES,',
    replace: 'deducted: BAXTER_DEDUCTED, fences: null,',
    caughtBy: 'the fences list shows the four added runs',
    tag: 'baxter-rev',
  },
  {
    name: '"Go to bed" takes its max from the card count, not the highest bed number',
    find: "topBedNo + '\" placeholder=\"' + Math.min(39, topBedNo)",
    replace: "BEDS.length + '\" placeholder=\"' + Math.min(39, BEDS.length)",
    caughtBy: 'its max is the highest bed',
    tag: 'baxter-rev',
  },
  // The Enhanced Landscape Plan's nine trees (10/8/26), cards B08-B11.
  {
    name: 'a new deciduous tree loses its moose-fence note',
    find: '"note":"Moose fence on this tree: 3 posts (L2 detail 4)"',
    replace: '"note":""',
    caughtBy: 'every new deciduous tree says moose fence',
    tag: 'baxter-rev',
  },
  {
    name: 'the south spruce stop warning that they are drawn over the property line',
    find: '"note":"Drawn about 7 ft south of the property line on the sheet. Check the line before you dig."',
    replace: '"note":""',
    caughtBy: 'the two south spruce say they are over the line',
    tag: 'baxter-rev',
  },
  {
    name: 'the app forgets that Spring Snow is a tree (a card counts it as nothing to stake)',
    find: 'PG: "trees", MP: "trees", MS: "trees",',
    replace: 'PG: "trees", MP: "trees",',
    caughtBy: 'every new card counts all of its trees to stake',
    tag: 'baxter-rev',
  },
  {
    name: "Spring Snow shares Prairiefire's checklist row",
    find: '"MS":"Spring Snow Crabapple"',
    replace: '"MS":"Prairiefire Crabapple"',
    caughtBy: 'all eleven Baxter codes resolve',
    tag: 'baxter-rev',
  },
  // The Share button (10/7/26): the link it hands out is the install address,
  // never the page's own -- a laptop preview would share localhost.
  {
    name: "share this page's own address instead of the install link",
    // The page carries a real em dash in this string; — in the JS source
    // below becomes that character, so the anchor matches.
    find: 'var data = {title: "Groundwork", text: "Groundwork — Titan Alaska job checklists", url: INSTALL_URL};',
    replace: 'var data = {title: "Groundwork", text: "Groundwork — Titan Alaska job checklists", url: location.href};',
    caughtBy: 'opens the share sheet with the install link',
    tag: 'share',
  },
  // The compass on the plan pictures (10/18/26). Every sheet in the app is
  // north-up, so an arrow that ignored the job's figure would pass every
  // real job -- only the turned-sheet and no-figure tests can see that.
  {
    name: 'take the compass off the site map',
    find: '"</span>" +\n      northBadgeHTML() + "</div>" +',
    replace: '"</span></div>" +',
    caughtBy: 'site map carries an N arrow',
    tag: 'compass',
  },
  {
    name: 'leave the bed pictures without the arrow',
    find: '"</a>" + northBadgeHTML();\n    card.appendChild(pic);',
    replace: '"</a>";\n    card.appendChild(pic);',
    caughtBy: 'every bed picture carries the arrow',
    tag: 'compass',
  },
  {
    name: "draw the arrow straight up whatever the sheet's north",
    find: "rotate(' + d.north + 'deg)",
    replace: "rotate(0deg)",
    caughtBy: 'turns the arrow with it',
    tag: 'compass',
  },
  {
    name: 'default a missing north to 0, so a sheet nobody read claims north is up',
    edits: [
      { find: 'if(!d || typeof d.north !== "number") return "";', replace: 'if(!d) return "";' },
      { find: "rotate(' + d.north + 'deg)", replace: "rotate(' + (d.north || 0) + 'deg)" },
    ],
    caughtBy: 'never a guessed one',
    tag: 'compass',
  },
  {
    name: "record WSRCC's north as the plan does not read",
    // Anchored on WSRCC's own comment: Baxter's deeper-indented line also
    // contains this one's text.
    find: '(read 10/18/26)\n             north: 0,\n',
    replace: '(read 10/18/26)\n             north: 180,\n',
    caughtBy: 'on record as read off its own plan',
    tag: 'compass',
  },
  {
    name: 'drop the arrow from the full-size view',
    find: '    if(north) north.innerHTML = src.indexOf(BED_IMG) === 0 ? northBadgeHTML() : "";\n',
    replace: '',
    caughtBy: 'full-size view keeps the arrow',
    tag: 'compass',
  },
  {
    name: 'put a north arrow on a plant symbol in the full-size view',
    find: 'src.indexOf(BED_IMG) === 0 ? northBadgeHTML() : ""',
    replace: 'northBadgeHTML()',
    caughtBy: 'not a plant symbol',
    tag: 'compass',
  },
  {
    name: "put the site map's arrow back on the plan's corner, over WSRCC's bed 4",
    edits: [
      { find: '"</span>" +\n      northBadgeHTML() + "</div>" +', replace: '"</span></div>" +' },
      { find: '\'<span class="map-dots-wrap">\' + mapOverlaySVG() + "</span>" +\n    "</span>" +',
        replace: '\'<span class="map-dots-wrap">\' + mapOverlaySVG() + "</span>" +\n      northBadgeHTML() +\n    "</span>" +' },
    ],
    caughtBy: 'never covers a bed number',
    tag: 'compass',
  },
  {
    // Guarded twice: L() picks Norte, and the page's Spanish pass also rewrites the
    // badge's title and aria-label from ES's "North": "Norte" (translateAttrs does not
    // honour data-no-es). Breaking one alone changes nothing on screen -- it MISSED,
    // 10/19 -- so this breaks both.
    name: 'leave the arrow saying North on a Spanish screen',
    edits: [
      { find: 'var label = L("North", "Norte");', replace: 'var label = "North";' },
      { find: '  "North": "Norte", "Middle": "Centro",', replace: '  "Middle": "Centro",' },
    ],
    caughtBy: 'Norte in Spanish',
    tag: 'compass',
  },
  // The zero picture (10/19/26): a window of the site map at each bed's tape zero.
  {
    name: 'leave the zero picture out of Tape it out',
    find: 'zeroPicHTML(b.bed) + st.rows.map(row).join("");',
    replace: 'st.rows.map(row).join("");',
    caughtBy: 'with Tape it out has a zero picture',
    tag: 'zero',
  },
  {
    name: 'ring the far end of the tape instead of the zero',
    find: '\'<circle class="zero-ring" cx="\' + m.z[0] + \'" cy="\' + m.z[1]',
    replace: '\'<circle class="zero-ring" cx="\' + m.b[0] + \'" cy="\' + m.b[1]',
    caughtBy: 'ring sits on the zero worked out on paper',
    tag: 'zero',
  },
  {
    name: 'draw the tape line mirrored through the zero',
    find: '\'" x2="\' + m.b[0] +\n      \'" y2="\' + m.b[1] + \'" stroke="\'',
    replace: '\'" x2="\' + (2 * m.z[0] - m.b[0]) +\n      \'" y2="\' + (2 * m.z[1] - m.b[1]) + \'" stroke="\'',
    caughtBy: 'runs the way the rows say',
    tag: 'zero',
  },
  {
    name: "shift WSRCC bed 7's zero 20 px off its corner post",
    find: '"B07":{"z":[238.7,531.2]',
    replace: '"B07":{"z":[258.7,531.2]',
    caughtBy: 'ring sits on the zero worked out on paper',
    tag: 'zero',
  },
  {
    name: 'open the whole map from a zero picture without the mark',
    find: '  if(zm) out.push(zeroMarkSVG(zm, 60));\n',
    replace: '',
    caughtBy: 'opens the whole site map with the same mark',
    tag: 'zero',
  },
  {
    name: 'keep a zero mark on a map opened from the site map itself',
    find: 'lightboxZero = src ? (zero || null) : null;',
    replace: 'lightboxZero = src ? (zero || lightboxZero) : lightboxZero;',
    caughtBy: 'opens the whole site map with the same mark',
    tag: 'zero',
  },
  {
    name: 'show the zero caption in Spanish on an English screen',
    find: 'L("Where the tape starts. Tap for the whole site map.",',
    replace: '("Where the tape starts. Tap for the whole site map.",',
    caughtBy: 'says what it is in Spanish',
    tag: 'zero',
  },
];

// MUTATE_ONLY=<text> runs just the mutations whose name contains it -- the
// whole list is ~40 runs of the full suite, over half an hour. Use it while
// working; run the whole thing before calling a change done.
// Several at once with "|": MUTATE_ONLY="compass|zero|stakes".
if (process.env.MUTATE_ONLY) {
  const wants = process.env.MUTATE_ONLY.split('|').filter(Boolean);
  const keep = MUTATIONS.filter((m) => wants.some((w) => m.name.includes(w) ||
    (m.tag && m.tag.includes(w))));
  MUTATIONS.length = 0;
  keep.forEach((m) => MUTATIONS.push(m));
}

// Normalised to LF. Git checks this repo out with CRLF on Windows, so any
// find string containing \n silently matched nothing and the mutation was
// reported as SKIPPED -- which counts as a hole, but for the wrong reason.
// The mutant is a throwaway copy, so rewriting its line endings costs nothing.
const original = fs.readFileSync(SOURCE, 'utf8').replace(/\r\n/g, '\n');
let holes = 0;

console.log(`Checking ${MUTATIONS.length} deliberate bugs against the suite.\n`);

for (const m of MUTATIONS) {
  // A mutation is either one find/replace, or several that must all land --
  // some behaviour is guarded twice over and breaking one guard proves nothing.
  const edits = m.edits || [{ find: m.find, replace: m.replace }];
  if (edits.some((e) => !original.includes(e.find))) {
    console.log(`  ?  ${m.name}`);
    console.log(`     SKIPPED -- the code it patches has moved. Update this mutation.\n`);
    holes++;
    continue;
  }

  let mutated = original;
  edits.forEach((e) => { mutated = mutated.replace(e.find, e.replace); });
  fs.writeFileSync(MUTANT, mutated);

  // Run Playwright's CLI through node directly. Going via `npx` fails here:
  // Node on Windows refuses to spawn a .cmd without a shell (EINVAL), and the
  // failure is silent enough to look like every test passing.
  const run = spawnSync(
    process.execPath,
    [require.resolve('@playwright/test/cli'), 'test', '--reporter=json'],
    {
      cwd: REPO,
      env: { ...process.env, WOLF_APP: '_mutant.html' },
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    }
  );

  const failedTitles = [];
  try {
    const raw = run.stdout || '';
    const report = JSON.parse(raw.slice(raw.indexOf('{')));
    const walk = (suites) => (suites || []).forEach((s) => {
      (s.specs || []).forEach((spec) => { if (!spec.ok) failedTitles.push(spec.title); });
      walk(s.suites);
    });
    walk(report.suites);
  } catch {
    console.log(`  ?  ${m.name}`);
    console.log(`     could not read the test report -- treating as a hole.\n`);
    holes++;
    continue;
  }

  const caught = failedTitles.some((t) => t.includes(m.caughtBy));
  if (caught) {
    console.log(`  CAUGHT  ${m.name}`);
    console.log(`          by "${failedTitles.find((t) => t.includes(m.caughtBy))}"`);
    if (failedTitles.length > 1) {
      console.log(`          (${failedTitles.length} tests went red in total)`);
    }
  } else {
    holes++;
    console.log(`  MISSED  ${m.name}`);
    console.log(`          nothing matching "${m.caughtBy}" failed.`);
    console.log(`          ${failedTitles.length} other test(s) failed: ${failedTitles.slice(0, 3).join(', ') || 'none'}`);
  }
  console.log('');
}

fs.rmSync(MUTANT, { force: true });

if (holes === 0) {
  console.log(`All ${MUTATIONS.length} bugs were caught. The suite has teeth.`);
  process.exit(0);
}
console.log(`${holes} of ${MUTATIONS.length} bugs slipped through. That is a hole in the suite.`);
process.exit(1);
