(function () {
  var LABELS = { shirts: "Shirts", longSleeves: "Long sleeves", shoes: "Shoes", pants: "Pants" };
  var ICONS = { shirts: "👕", longSleeves: "🧥", shoes: "👟", pants: "👖" };
  var CFG = window.CLAIMS_CONFIG || { bins: {} };
  var OWNER_FLAG = "wl_owner_v1";      // set on Nedrick's devices only
  var SECRET_KEY = "wl_claim_secret";  // per-browser secret proving "I claimed this"

  // ---------- owner mode: never fetch or show claims ----------
  // The config holds only a SHA-256 of the owner code, so page source doesn't reveal the link.
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function ownerLink() {
    var q = new URLSearchParams(location.search);
    var code = q.get("owner");
    if (code === null) return Promise.resolve();
    q.delete("owner");                      // strip the code from the address bar right away
    var rest = q.toString();
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    if (code === "off") { try { localStorage.removeItem(OWNER_FLAG); } catch (e) {} return Promise.resolve(); }
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)).then(function (buf) {
      if (CFG.ownerHash && hex(buf) === CFG.ownerHash) { try { localStorage.setItem(OWNER_FLAG, "1"); } catch (e) {} }
    }).catch(function () {});
  }
  function isOwner() { try { return localStorage.getItem(OWNER_FLAG) === "1"; } catch (e) { return false; } }
  var OWNER = false, CLAIMS_ON = false;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function fmtDate(iso) {
    var d = new Date(iso + "T12:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  // ---------- claim storage ----------
  function mySecret() {
    var s = localStorage.getItem(SECRET_KEY);
    if (!s) {
      var b = new Uint8Array(16); crypto.getRandomValues(b);
      s = Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
      localStorage.setItem(SECRET_KEY, s);
    }
    return s;
  }
  function sha256(text) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  // Only the hash of (secret + item id) is stored, so reading the bin
  // doesn't reveal what un-claiming needs (client-side check; see README).
  function myTag(itemId) { return sha256(mySecret() + ":" + itemId); }

  function binUrl(itemId) { var b = CFG.bins[itemId]; return b ? CFG.base + b.id : null; }
  function readClaim(itemId) {
    var u = binUrl(itemId);
    if (!u) return Promise.resolve(null);
    return fetch(u, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("read " + r.status);
      return r.json();
    }).then(function (v) {
      // Anything not shaped like a claim counts as unclaimed (vandal-tolerant).
      if (v && v.claimed === true && typeof v.tag === "string" && v.tag.length === 64) return v;
      return { claimed: false };
    });
  }
  function writeClaim(itemId, value) {
    var b = CFG.bins[itemId];
    return fetch(CFG.base + b.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Bin-Key": b.key },
      body: JSON.stringify(value)
    }).then(function (r) { if (!r.ok) throw new Error("write " + r.status); });
  }

  function claim(itemId) {
    return Promise.all([readClaim(itemId), myTag(itemId)]).then(function (res) {
      var cur = res[0], tag = res[1];
      if (cur && cur.claimed) return { ok: false, reason: cur.tag === tag ? "mine" : "taken" };
      return writeClaim(itemId, { claimed: true, tag: tag, at: new Date().toISOString() })
        .then(function () { return readClaim(itemId); })   // confirm we won any race
        .then(function (after) { return { ok: !!(after && after.tag === tag), reason: "raced" }; });
    });
  }
  function unclaim(itemId) {
    return Promise.all([readClaim(itemId), myTag(itemId)]).then(function (res) {
      if (!res[0] || !res[0].claimed || res[0].tag !== res[1]) return { ok: false };
      return writeClaim(itemId, { claimed: false, at: new Date().toISOString() }).then(function () { return { ok: true }; });
    });
  }

  // ---------- claim UI ----------
  var cards = {}; // itemId -> {card, box}
  function paintClaim(itemId, state, mine) {
    var c = cards[itemId]; if (!c) return;
    var box = c.box; box.innerHTML = "";
    c.card.classList.toggle("is-claimed", !!state.claimed);
    if (state.claimed && mine) {
      box.appendChild(el("p", "claim-note mine", "✓ You claimed this. Others see it as taken."));
      var u = el("button", "claim-btn ghost", "Un-claim");
      u.type = "button";
      u.onclick = function () {
        if (!confirm("Un-claim this? Others will be able to pick it again.")) return;
        u.disabled = true;
        unclaim(itemId).then(function () { refresh(itemId); }, function () { u.disabled = false; alert("Couldn't reach the claim service. Try again."); });
      };
      box.appendChild(u);
    } else if (state.claimed) {
      box.appendChild(el("p", "claim-note", "🎁 Someone already claimed this"));
    } else {
      var b = el("button", "claim-btn", "I'll get this");
      b.type = "button";
      b.onclick = function () {
        if (!confirm("Claim this gift? Everyone else will see it as taken. Nedrick won't see who claimed what.")) return;
        b.disabled = true;
        claim(itemId).then(function (r) {
          if (!r.ok && r.reason !== "mine") alert("Someone just claimed this one. Pick another?");
          refresh(itemId);
        }, function () { b.disabled = false; alert("Couldn't reach the claim service. Try again."); });
      };
      box.appendChild(b);
    }
  }
  function refresh(itemId) {
    return Promise.all([readClaim(itemId), myTag(itemId)]).then(function (res) {
      if (res[0]) paintClaim(itemId, res[0], res[0].claimed && res[0].tag === res[1]);
    }).catch(function () {
      // service down: show the item as unclaimed (only if nothing is painted yet); the button still tries
      if (cards[itemId] && !cards[itemId].box.firstChild) paintClaim(itemId, { claimed: false }, false);
    });
  }
  function refreshAll() { Object.keys(cards).forEach(refresh); }

  // ---------- page render ----------
  function render(data) {
    var sg = document.getElementById("size-grid");
    sg.innerHTML = "";
    Object.keys(data.sizes).forEach(function (k) {
      var c = el("div", "size");
      c.appendChild(el("span", "size-icon", ICONS[k] || "•"));
      c.appendChild(el("span", "size-label", LABELS[k] || k));
      c.appendChild(el("strong", "size-value", data.sizes[k]));
      sg.appendChild(c);
    });

    var grid = document.getElementById("grid");
    grid.innerHTML = "";
    data.items.forEach(function (it) {
      var card = el("article", "card");
      var a = el("a", "photo");
      a.href = it.url; a.target = "_blank"; a.rel = "noopener";
      var img = el("img");
      img.src = it.image; img.alt = it.name; img.loading = "lazy";
      if (it.fit === "contain") { img.style.objectFit = "contain"; a.style.background = "#fff"; }
      a.appendChild(img);
      if (it.size) a.appendChild(el("span", "size-tag", "Size " + it.size));
      a.appendChild(el("span", "claimed-tag", "Claimed"));
      card.appendChild(a);

      var body = el("div", "body");
      body.appendChild(el("p", "store", it.store));
      body.appendChild(el("h3", "name", it.name));
      if (it.color) body.appendChild(el("p", "color", it.color));
      var meta = el("div", "meta");
      if (it.price) meta.appendChild(el("span", "price", it.price));
      if (it.size) meta.appendChild(el("span", "need", "My size: " + it.size));
      body.appendChild(meta);
      if (it.priceNote) body.appendChild(el("p", "fine", it.priceNote));
      if (it.sizeNote) body.appendChild(el("p", "fine", it.sizeNote));
      var btn = el("a", "btn", "View at " + it.store);
      btn.href = it.url; btn.target = "_blank"; btn.rel = "noopener";
      body.appendChild(btn);
      if (CLAIMS_ON && CFG.bins[it.id]) {
        var box = el("div", "claim");
        body.appendChild(box);
        cards[it.id] = { card: card, box: box };
      }
      card.appendChild(body);
      grid.appendChild(card);
    });

    document.getElementById("count").textContent = data.items.length + " items";
    document.getElementById("updated").textContent = fmtDate(data.updated);
    if (OWNER) {
      var n = el("p", "owner-note", "Owner view: claims are hidden on this device so gifts stay a surprise.");
      grid.parentNode.insertBefore(n, grid);
    } else if (CLAIMS_ON) {
      var h = el("p", "claim-help", "Getting something? Tap “I'll get this” so nobody doubles up. Nedrick can't see claims.");
      grid.parentNode.insertBefore(h, grid);
      refreshAll();
      setInterval(function () { if (!document.hidden) refreshAll(); }, 60000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshAll(); });
    }
  }

  ownerLink().then(function () {
    OWNER = isOwner();
    CLAIMS_ON = !OWNER && !!CFG.bins && Object.keys(CFG.bins).length > 0;
    return fetch("items.json", { cache: "no-cache" });
  })
    .then(function (r) { return r.json(); })
    .then(render)
    .catch(function () {
      document.getElementById("grid").innerHTML = '<p class="loading">The list could not load. Try refreshing.</p>';
    });
})();
