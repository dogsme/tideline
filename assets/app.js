// Tideline game client. Prices are real, from the CoinGecko public API.
// The deal is a local preview deal (see dealHand) until the MagicBlock VRF
// program is deployed; the page labels it as such and never fakes a tx.
(function () {
  var POOL = [
    ["solana", "SOL", "Solana"], ["bitcoin", "BTC", "Bitcoin"],
    ["ethereum", "ETH", "Ethereum"], ["chainlink", "LINK", "Chainlink"],
    ["near", "NEAR", "Near Protocol"], ["avalanche-2", "AVAX", "Avalanche"],
    ["sui", "SUI", "Sui"], ["arbitrum", "ARB", "Arbitrum"],
    ["jupiter-exchange-solana", "JUP", "Jupiter"], ["render-token", "RENDER", "Render"],
    ["injective-protocol", "INJ", "Injective"], ["aptos", "APT", "Aptos"],
    ["optimism", "OP", "Optimism"], ["ondo-finance", "ONDO", "Ondo"]
  ];
  var EVENTS = [
    { id: "flood", name: "Flood tide", text: "Every long card scores double. Ebb calls score as normal." },
    { id: "ebb", name: "Ebb tide", text: "Every short card scores double. Flood calls score as normal." },
    { id: "cross", name: "Crosscurrent", text: "Your best card scores double. Your worst card is wiped to zero." },
    { id: "slack", name: "Slack water", text: "Conviction is ignored. Every card counts the same." },
    { id: "spring", name: "Spring tide", text: "The whole hand scores half again as much, win or lose." }
  ];
  var state = {
    prices: {}, fetchedAt: null, hand: [], seedHex: null, seedHash: null,
    event: null, phase: "chart", roundSecs: 90, startedAt: null,
    entry: {}, timer: null, poller: null, lastScore: null
  };
  var $ = function (id) { return document.getElementById(id); };
  function fmtPx(p) {
    if (p == null) return "-";
    if (p >= 100) return "$" + p.toLocaleString("en-US", { maximumFractionDigits: 2 });
    if (p >= 1) return "$" + p.toFixed(3);
    return "$" + p.toFixed(5);
  }
  function fmtPct(v) {
    if (v == null || isNaN(v)) return "-";
    return (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
  }
  function cls(v) { return v >= 0 ? "up" : "down"; }

  async function fetchPrices() {
    var ids = POOL.map(function (t) { return t[0]; }).join(",");
    var url = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=" +
      ids + "&price_change_percentage=1h,24h";
    var res = await fetch(url);
    if (!res.ok) throw new Error("CoinGecko HTTP " + res.status);
    var rows = await res.json();
    rows.forEach(function (r) {
      state.prices[r.id] = {
        px: r.current_price,
        h1: r.price_change_percentage_1h_in_currency,
        h24: r.price_change_percentage_24h_in_currency,
        updated: r.last_updated
      };
    });
    state.fetchedAt = new Date();
    renderChart(); renderTicker(); renderHandPrices();
    var el = $("fetch-note");
    if (el) el.textContent = "Prices from CoinGecko, fetched " +
      state.fetchedAt.toLocaleTimeString() + ". Refreshes every 60 seconds on this page, every 20 seconds during a round.";
  }

  function renderTicker() {
    var el = $("ticker-row"); if (!el) return;
    el.innerHTML = POOL.map(function (t) {
      var p = state.prices[t[0]]; if (!p) return "";
      return "<span><b>" + t[1] + "</b> " + fmtPx(p.px) +
        " <span class=\"" + cls(p.h24) + "\">" + fmtPct(p.h24) + " 24h</span></span>";
    }).join("");
  }
  function renderChart() {
    var tb = $("chart-body"); if (!tb) return;
    tb.innerHTML = POOL.map(function (t) {
      var p = state.prices[t[0]]; if (!p) return "";
      return "<tr><td>" + t[2] + "<span class=\"sym\">" + t[1] + "</span></td>" +
        "<td class=\"mono\">" + fmtPx(p.px) + "</td>" +
        "<td class=\"" + cls(p.h1) + "\">" + fmtPct(p.h1) + "</td>" +
        "<td class=\"" + cls(p.h24) + "\">" + fmtPct(p.h24) + "</td></tr>";
    }).join("");
  }

  // Deterministic stream from the seed, so a hand can be re-derived and
  // checked against the hash shown at deal time. Local preview only: the
  // production deal comes from the MagicBlock VRF callback on Solana devnet
  // (programs/tideline), which removes the need to trust this browser.
  function rngFromSeed(seedBytes) {
    var a = (seedBytes[0] << 24) ^ (seedBytes[1] << 16) ^ (seedBytes[2] << 8) ^ seedBytes[3];
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  async function dealHand() {
    var seed = new Uint8Array(16);
    crypto.getRandomValues(seed);
    var digest = await crypto.subtle.digest("SHA-256", seed);
    state.seedHex = Array.from(seed).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    state.seedHash = Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    var rnd = rngFromSeed(seed);
    var idx = POOL.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    state.hand = idx.slice(0, 5).map(function (i) {
      return { id: POOL[i][0], sym: POOL[i][1], name: POOL[i][2], dir: 1, conv: 2 };
    });
    state.event = EVENTS[Math.floor(rnd() * EVENTS.length)];
    state.phase = "picks"; state.lastScore = null;
    renderHand(); updateBudget();
    $("deal-note").innerHTML =
      "<span class=\"badge warn\">Local preview deal</span> Seed hash committed before picks: <code>" +
      state.seedHash.slice(0, 24) + "...</code> The tide event for this round is already fixed by that seed and revealed halfway through. " +
      "Once the VRF program is deployed, this deal comes from a MagicBlock VRF callback instead of your browser. See the docs page.";
    $("picks-panel").classList.remove("hidden");
    $("result-panel").classList.add("hidden");
    $("event-panel").classList.add("hidden");
  }

  function updatePicksHint() {
    var el = $("picks-hint"); if (!el) return;
    if (!state.hand.length) { el.classList.add("hidden"); return; }
    el.classList.remove("hidden");
    if (state.phase === "picks") {
      el.textContent = "Your call, no wallet needed: tap Flood or Ebb on each card, set conviction with - and +, then start the round. Picks lock when the round starts.";
    } else if (state.phase === "round") {
      el.textContent = "Picks are locked for this round, so Flood and Ebb are disabled until it ends. Deal another hand after the whistle to change your calls.";
    } else {
      el.textContent = "This round is finished and its picks are locked. Deal another hand to make new Flood and Ebb calls.";
    }
  }
  function renderHand() {
    var el = $("hand"); if (!el) return;
    var locked = state.phase !== "picks";
    el.innerHTML = state.hand.map(function (c, i) {
      var p = state.prices[c.id] || {};
      return "<div class=\"tcard" + (locked ? " locked" : "") + "\" data-i=\"" + i + "\">" +
        "<div class=\"sym\">" + c.sym + "</div><div class=\"name\">" + c.name + "</div>" +
        "<div class=\"px\" id=\"px-" + i + "\">" + fmtPx(p.px) + "</div>" +
        "<div class=\"chg " + cls(p.h1 || 0) + "\" id=\"chg-" + i + "\">" + fmtPct(p.h1) + " past hour</div>" +
        "<div class=\"dir\" role=\"group\" aria-label=\"Direction for " + c.sym + "\">" +
        "<button type=\"button\" data-dir=\"1\" aria-pressed=\"" + (c.dir === 1) + "\"" +
        (locked ? " disabled" : "") + " class=\"" + (c.dir === 1 ? "sel-up" : "") + "\">" +
        (c.dir === 1 ? "&#10003; " : "") + "Flood (long)</button>" +
        "<button type=\"button\" data-dir=\"-1\" aria-pressed=\"" + (c.dir === -1) + "\"" +
        (locked ? " disabled" : "") + " class=\"" + (c.dir === -1 ? "sel-down" : "") + "\">" +
        (c.dir === -1 ? "&#10003; " : "") + "Ebb (short)</button></div>" +
        "<div class=\"conv\">Conviction " +
        "<button type=\"button\" data-conv=\"-1\" aria-label=\"Lower conviction for " + c.sym + "\"" +
        (locked || c.conv <= 1 ? " disabled" : "") + ">-</button><b>" + c.conv + "</b>" +
        "<button type=\"button\" data-conv=\"1\" aria-label=\"Raise conviction for " + c.sym + "\"" +
        (locked || c.conv >= 4 ? " disabled" : "") + ">+</button></div>" +
        "<div class=\"score hidden\" id=\"score-" + i + "\"></div></div>";
    }).join("");
    updatePicksHint();
    el.querySelectorAll(".tcard").forEach(function (card) {
      var i = Number(card.getAttribute("data-i"));
      card.querySelectorAll("[data-dir]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (state.phase !== "picks") return;
          state.hand[i].dir = Number(b.getAttribute("data-dir")); renderHand();
        });
      });
      card.querySelectorAll("[data-conv]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (state.phase !== "picks") return;
          var next = state.hand[i].conv + Number(b.getAttribute("data-conv"));
          if (next < 1 || next > 4) return;
          state.hand[i].conv = next; renderHand(); updateBudget();
        });
      });
    });
  }
  function renderHandPrices() {
    state.hand.forEach(function (c, i) {
      var p = state.prices[c.id]; if (!p) return;
      var px = $("px-" + i), chg = $("chg-" + i);
      if (px) px.textContent = fmtPx(p.px);
      if (chg) { chg.textContent = fmtPct(p.h1) + " past hour"; chg.className = "chg " + cls(p.h1 || 0); }
    });
    if (state.phase === "round") renderLiveScore();
  }
  function budgetUsed() { return state.hand.reduce(function (s, c) { return s + c.conv; }, 0); }
  function updateBudget() {
    var el = $("budget-note"); if (!el) return;
    var used = budgetUsed();
    el.textContent = "Conviction spent: " + used + " of 10. Each card takes 1 to 4.";
    $("start-btn").disabled = used > 10 || used < 5;
    if (used > 10) el.textContent += " Over budget, pull some back before you sail.";
  }

  function cardScores(withEvent) {
    var raw = state.hand.map(function (c) {
      var entry = state.entry[c.id], now = (state.prices[c.id] || {}).px;
      if (!entry || !now) return 0;
      var ret = (now - entry) / entry;           // real price move since entry
      var conv = (withEvent && state.event.id === "slack") ? 1 : c.conv;
      return ret * c.dir * conv * 10000;          // basis points, weighted
    });
    if (!withEvent) return raw;
    var ev = state.event.id;
    if (ev === "flood") return raw.map(function (s, i) { return state.hand[i].dir === 1 ? s * 2 : s; });
    if (ev === "ebb") return raw.map(function (s, i) { return state.hand[i].dir === -1 ? s * 2 : s; });
    if (ev === "spring") return raw.map(function (s) { return s * 1.5; });
    if (ev === "cross") {
      var best = raw.indexOf(Math.max.apply(null, raw));
      var worst = raw.indexOf(Math.min.apply(null, raw));
      return raw.map(function (s, i) { return i === best ? s * 2 : (i === worst ? 0 : s); });
    }
    return raw; // slack handled in conv above
  }
  function renderLiveScore() {
    var scores = cardScores(state.phase === "done");
    var total = scores.reduce(function (a, b) { return a + b; }, 0);
    state.hand.forEach(function (c, i) {
      var el = $("score-" + i); if (!el) return;
      el.classList.remove("hidden");
      var entry = state.entry[c.id], now = (state.prices[c.id] || {}).px;
      var move = entry && now ? (now - entry) / entry * 100 : 0;
      el.innerHTML = "<span class=\"" + cls(scores[i]) + "\">" +
        (scores[i] >= 0 ? "+" : "") + scores[i].toFixed(1) + " pts</span>" +
        "<div class=\"small\">entry " + fmtPx(entry) + ", now " + fmtPx(now) +
        " (" + fmtPct(move) + ")</div>";
    });
    var t = $("live-total");
    if (t) t.innerHTML = "<span class=\"" + cls(total) + "\">" +
      (total >= 0 ? "+" : "") + total.toFixed(1) + "</span>";
    return total;
  }

  async function startRound() {
    state.roundSecs = Number($("round-len").value);
    await fetchPrices(); // entry snapshot is a fresh fetch, not a stale table
    state.entry = {};
    state.hand.forEach(function (c) { state.entry[c.id] = state.prices[c.id].px; });
    state.phase = "round"; state.startedAt = Date.now();
    $("picks-panel").classList.add("hidden");
    $("round-panel").classList.remove("hidden");
    renderHand(); // visibly lock Flood/Ebb and conviction for the round
    renderLiveScore();
    var eventShown = false;
    state.timer = setInterval(function () {
      var left = state.roundSecs - (Date.now() - state.startedAt) / 1000;
      $("clock").textContent = Math.max(0, Math.ceil(left)) + "s";
      $("bar").style.width = Math.min(100, (1 - left / state.roundSecs) * 100) + "%";
      if (!eventShown && left <= state.roundSecs / 2) {
        eventShown = true;
        $("event-panel").classList.remove("hidden");
        $("event-name").textContent = state.event.name;
        $("event-text").textContent = state.event.text +
          " It was fixed by the seed hash shown at deal time, before you made your picks.";
      }
      if (left <= 0) finishRound();
    }, 250);
    state.poller = setInterval(function () {
      fetchPrices().catch(function () { /* keep last real prices, note stays honest */ });
    }, 20000);
  }

  async function finishRound() {
    clearInterval(state.timer); clearInterval(state.poller);
    state.phase = "done";
    try { await fetchPrices(); } catch (e) { /* settle on last fetched prices */ }
    renderHand(); // keep finished picks visibly locked
    var total = renderLiveScore();
    state.lastScore = total;
    var grade = total >= 150 ? "Harbourmaster" : total >= 60 ? "Pilot" :
      total >= 0 ? "Deckhand, still afloat" : total >= -60 ? "Took on water" : "On the rocks";
    $("result-panel").classList.remove("hidden");
    $("final-score").innerHTML = "<span class=\"" + cls(total) + "\">" +
      (total >= 0 ? "+" : "") + total.toFixed(1) + " pts</span>";
    $("final-grade").textContent = grade + ". " + state.event.name + " shaped this round.";
    $("share-text").value = "I scored " + (total >= 0 ? "+" : "") + total.toFixed(1) +
      " pts on Tideline, a market draft game for Solana Blitz v11. Hand: " +
      state.hand.map(function (c) { return c.sym + (c.dir === 1 ? " long" : " short") + " x" + c.conv; }).join(", ") +
      ". Tide event: " + state.event.name + ".";
    saveHistory(total, grade);
    renderHistory();
  }
  function saveHistory(total, grade) {
    try {
      var h = JSON.parse(localStorage.getItem("tideline-history") || "[]");
      h.unshift({ at: new Date().toISOString(), score: Math.round(total * 10) / 10, grade: grade,
        hand: state.hand.map(function (c) { return c.sym; }).join(" ") });
      localStorage.setItem("tideline-history", JSON.stringify(h.slice(0, 12)));
    } catch (e) { /* private mode */ }
  }
  function renderHistory() {
    var el = $("history"); if (!el) return;
    var h = [];
    try { h = JSON.parse(localStorage.getItem("tideline-history") || "[]"); } catch (e) {}
    if (!h.length) { el.innerHTML = "<p class=\"small\">No rounds logged on this browser yet. Your finished rounds will sit here, only yours, only local.</p>"; return; }
    el.innerHTML = "<table class=\"chart\"><tr><th>When</th><th>Hand</th><th>Score</th><th>Grade</th></tr>" +
      h.map(function (r) {
        return "<tr><td>" + new Date(r.at).toLocaleString() + "</td><td>" + r.hand +
          "</td><td class=\"" + cls(r.score) + "\">" + (r.score >= 0 ? "+" : "") + r.score +
          "</td><td>" + r.grade + "</td></tr>";
      }).join("") + "</table>";
  }

  async function probeMb() {
    var el = $("mb-status"); if (!el || !window.TIDELINE_MB) return;
    el.innerHTML = "<span class=\"dot\"></span> Checking Solana devnet and the MagicBlock ER endpoint...";
    var r = await window.TIDELINE_MB.probe();
    function line(name, v) {
      if (!v || v.error) return "<div><span class=\"dot bad\"></span> " + name + ": no answer (" + (v ? v.error : "?") + ")</div>";
      return "<div><span class=\"dot ok\"></span> " + name + ": health " + v.health +
        ", slot <span class=\"mono\">" + Number(v.slot).toLocaleString() + "</span></div>";
    }
    el.innerHTML = line("Solana devnet", r.solana) + line("MagicBlock Ephemeral Rollup (devnet)", r.er) +
      "<div class=\"small\">Read-only checks from your browser at " + r.checkedAt.toLocaleTimeString() +
      ". The Tideline program is not deployed yet, so no transaction is sent. Status and deploy steps are on the docs page.</div>";
  }

  document.addEventListener("DOMContentLoaded", function () {
    fetchPrices().catch(function (e) {
      var el = $("fetch-note");
      if (el) el.textContent = "CoinGecko did not answer just now (" + e.message + "). Prices will retry in a minute. Nothing on this page is filled in with made-up numbers.";
    });
    setInterval(function () {
      if (state.phase !== "round") fetchPrices().catch(function () {});
    }, 60000);
    probeMb(); renderHistory();
    var deal = $("deal-btn"); if (deal) deal.addEventListener("click", dealHand);
    var start = $("start-btn"); if (start) start.addEventListener("click", startRound);
    var again = $("again-btn");
    if (again) again.addEventListener("click", function () {
      $("round-panel").classList.add("hidden"); dealHand();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    var copy = $("copy-btn");
    if (copy) copy.addEventListener("click", function () {
      $("share-text").select(); document.execCommand("copy");
      copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy result"; }, 1600);
    });
    var conn = $("connect-btn");
    if (conn) conn.addEventListener("click", async function () {
      try {
        var pk = await window.TIDELINE_MB.connectWallet();
        conn.textContent = "Wallet " + pk.slice(0, 4) + "..." + pk.slice(-4);
        $("wallet-note").textContent = "Connected for identity only. No signature is requested and nothing is sent onchain while the program is undeployed.";
      } catch (e) { $("wallet-note").textContent = e.message; }
    });
  });
})();
