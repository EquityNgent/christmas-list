(function () {
  var LABELS = { shirts: "Shirts", longSleeves: "Long sleeves", shoes: "Shoes", pants: "Pants" };
  var ICONS = { shirts: "👕", longSleeves: "🧥", shoes: "👟", pants: "👖" };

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
      card.appendChild(body);
      grid.appendChild(card);
    });

    document.getElementById("count").textContent = data.items.length + " items";
    document.getElementById("updated").textContent = fmtDate(data.updated);
  }

  fetch("items.json", { cache: "no-cache" })
    .then(function (r) { return r.json(); })
    .then(render)
    .catch(function () {
      document.getElementById("grid").innerHTML = '<p class="loading">The list could not load. Try refreshing.</p>';
    });
})();
