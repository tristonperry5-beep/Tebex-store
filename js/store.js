(function () {
  const config = window.CHAOSWORKS || {};
  const token = String(config.publicToken || "").trim();
  const live = token && !/your_public_token|paste/i.test(token);
  const BASKET_KEY = "chaosworks.basket";
  const PREVIEW_KEY = "chaosworks.previewCart";
  const PENDING_PACKAGE_KEY = "chaosworks.pendingPackage";

  const PREVIEW = [
    packagePreview("crown", "Scripts", "Crown Commission", 75, "single", "A custom resource built around your server and delivered as a Tebex package."),
    packagePreview("monthly", "Subscriptions", "Chaosworks Monthly", 15, "subscription", "Priority fixes, small feature drops, and a direct line to the studio."),
    packagePreview("city", "Services", "Neon City Setup", 120, "single", "Framework install, store commands, and a first-week support window."),
    packagePreview("drop", "Scripts", "Royal Drop", 30, "single", "A featured one-time package. This card is standing in until the live catalog loads."),
    packagePreview("bundle", "Scripts", "Smoke & Gold Bundle", 40, "single", "Studio resources sold together. The struck price shows how a Tebex discount will look.", 55),
    packagePreview("retainer", "Subscriptions", "Studio Retainer", 40, "subscription", "Ongoing development time each month, billed through your Tebex subscription."),
  ];

  const state = {
    store: null,
    categories: [],
    packages: [],
    pages: [],
    category: "all",
    query: "",
    basket: null,
    previewLines: loadPreview(),
    authProviders: [],
    busy: false,
    page: null,
  };

  const $ = (id) => document.getElementById(id);

  function packagePreview(id, category, name, price, type, description, base) {
    return {
      id: `preview-${id}`,
      ident: `preview-${id}`,
      name,
      description: `<p>${description}</p>`,
      type,
      category: { name: category },
      categoryName: category,
      base_price: base || price,
      total_price: price,
      discount: base ? base - price : 0,
      currency: "USD",
      disable_quantity: type === "subscription",
      preview: true,
    };
  }

  function loadPreview() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREVIEW_KEY) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function savePreview() {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(state.previewLines));
  }

  function money(amount, currency) {
    const value = Number(amount || 0);
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currency || state.store?.currency || "USD",
      }).format(value);
    } catch {
      return `${currency || "USD"} ${value.toFixed(2)}`;
    }
  }

  function excerpt(html, limit = 120) {
    const text = String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (text.length <= limit) return text;
    return `${text.slice(0, limit).trim()}…`;
  }

  const ABOUT_HTML = [
    "<p>Chaosworks Development is Teedargyy and SyreX.</p>",
    "<p>We build high-quality, immersive assets for FiveM servers: scripts, vehicles, clothing, and bespoke work for communities that want to stand out.</p>",
    "<p>Browse the store, sign in with CFX, and check out on Tebex. Free and paid assets are delivered to your Cfx.re account. If you need help installing something, or you want a custom build, join the Discord and talk to us there.</p>",
    "<p>The team page has a bit more about each of us.</p>",
  ].join("");

  function isPlaceholder(html) {
    return /this is a custom page which you can add your own content/i.test(String(html || ""));
  }

  function sanitize(html) {
    const allowed = new Set(["P", "BR", "UL", "OL", "LI", "STRONG", "EM", "B", "I", "A", "H2", "H3", "H4", "BLOCKQUOTE"]);
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const clean = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType !== 1) return;
        if (!allowed.has(child.tagName)) {
          child.replaceWith(...child.childNodes);
          clean(node);
          return;
        }
        [...child.attributes].forEach((attr) => {
          if (child.tagName === "A" && attr.name === "href" && /^https?:/i.test(attr.value)) {
            child.setAttribute("rel", "noopener noreferrer");
            child.setAttribute("target", "_blank");
          } else {
            child.removeAttribute(attr.name);
          }
        });
        clean(child);
      });
    };
    clean(doc.body);
    return doc.body.innerHTML;
  }

  function h(tag, props = {}, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([key, value]) => {
      if (value == null || value === false) return;
      if (key === "class") node.className = value;
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value);
    });
    kids.flat().forEach((kid) => {
      if (kid == null || kid === false) return;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    });
    return node;
  }

  function toast(message) {
    const node = $("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove("show"), 3200);
  }

  function imagesOf(pkg) {
    const media = Array.isArray(pkg.media) ? pkg.media : [];
    const urls = media
      .filter((item) => item && typeof item.url === "string" && item.url && item.type !== "video")
      .sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)))
      .map((item) => item.url);
    const unique = [...new Set(urls)];
    if (unique.length) return unique;
    return pkg.image ? [pkg.image] : [];
  }

  function imageOf(pkg) {
    return imagesOf(pkg)[0] || "";
  }

  function sizeDetails(frame, image) {
    const width = frame.getBoundingClientRect().width || 860;
    const ratio = image && image.naturalWidth ? image.naturalHeight / image.naturalWidth : 9 / 16;
    const height = Math.min(Math.max(width * ratio, 220), window.innerHeight * 0.72);
    frame.style.height = `${height}px`;
  }

  function art(pkg, className) {
    const urls = imagesOf(pkg);
    const frame = h("div", { class: className || "card-art" });
    const details = className === "modal-hero";
    if (!urls.length) return frame;
    if (urls.length === 1) {
      const image = h("img", { class: "cover", src: urls[0], alt: "", decoding: "async" });
      if (details) image.addEventListener("load", () => sizeDetails(frame, image));
      frame.append(image);
      return frame;
    }

    frame.classList.add("gallery");
    const track = h("div", { class: "gallery-track" });
    urls.forEach((url, imageIndex) => {
      const image = h("img", {
        class: "cover",
        src: url,
        alt: "",
        decoding: "async",
        loading: imageIndex === 0 ? "eager" : "lazy",
      });
      if (details) image.addEventListener("load", () => place());
      track.append(image);
    });
    let index = 0;
    const count = h("span", { class: "gallery-count" }, `1 / ${urls.length}`);
    const place = () => {
      const width = frame.getBoundingClientRect().width;
      if (!width) return;
      const images = track.querySelectorAll("img");
      if (details) sizeDetails(frame, images[index]);
      images.forEach((image) => {
        image.style.width = `${width}px`;
        image.style.flexBasis = `${width}px`;
      });
      track.style.transform = `translate3d(${-index * width}px, 0, 0)`;
    };
    const show = (next) => {
      index = (next + urls.length) % urls.length;
      count.textContent = `${index + 1} / ${urls.length}`;
      place();
    };
    const previous = h(
      "button",
      {
        class: "gallery-arrow prev",
        type: "button",
        "aria-label": "Previous image",
        onclick: (event) => {
          event.stopPropagation();
          show(index - 1);
        },
      },
      "‹"
    );
    const next = h(
      "button",
      {
        class: "gallery-arrow next",
        type: "button",
        "aria-label": "Next image",
        onclick: (event) => {
          event.stopPropagation();
          show(index + 1);
        },
      },
      "›"
    );
    let startX = null;
    frame.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".gallery-arrow")) return;
      startX = event.clientX;
    });
    frame.addEventListener("pointerup", (event) => {
      if (startX == null) return;
      const delta = event.clientX - startX;
      startX = null;
      if (Math.abs(delta) < 36) return;
      show(index + (delta < 0 ? 1 : -1));
    });
    frame.append(track, previous, next, count);
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => place());
      observer.observe(frame);
    } else {
      requestAnimationFrame(place);
    }
    return frame;
  }

  function visiblePackages() {
    const q = state.query.trim().toLowerCase();
    return state.packages.filter((pkg) => {
      const category = pkg.categoryName || pkg.category?.name || "Packages";
      const matchesCategory = state.category === "all" || category === state.category;
      const haystack = `${pkg.name} ${excerpt(pkg.description, 400)}`.toLowerCase();
      return matchesCategory && (!q || haystack.includes(q));
    });
  }

  function renderChips() {
    const names = ["all", ...new Set(state.packages.map((pkg) => pkg.categoryName || pkg.category?.name || "Packages"))];
    const box = $("chips");
    box.replaceChildren(
      ...names.map((name) => {
        const count = name === "all"
          ? state.packages.length
          : state.packages.filter((pkg) => (pkg.categoryName || pkg.category?.name || "Packages") === name).length;
        return h(
          "button",
          {
            class: "chip",
            type: "button",
            role: "tab",
            "aria-selected": String(state.category === name),
            onclick: () => {
              state.category = name;
              renderStore();
            },
          },
          name === "all" ? "All" : name,
          h("span", {}, String(count))
        );
      })
    );
  }

  function renderStore() {
    renderChips();
    const items = visiblePackages();
    const grid = $("grid");
    const count = $("store-count");
    if (count && state.packages.length) {
      const currency = state.store?.currency || items[0]?.currency || "GBP";
      count.textContent = `${state.packages.length} works on the shelf. Prices in ${currency}.`;
    }
    if (!items.length) {
      grid.replaceChildren(h("div", { class: "empty" }, "No packages match that search."));
      return;
    }
    const featuredId = state.category === "all" && !state.query
      ? (items.find((pkg) => Number(pkg.total_price) > 0) || items[0]).id
      : null;
    const ordered = featuredId ? [items.find((pkg) => pkg.id === featuredId), ...items.filter((pkg) => pkg.id !== featuredId)] : items;
    grid.replaceChildren(
      ...ordered.map((pkg) => {
        const featured = pkg.id === featuredId;
        const price = h("div", { class: "price" });
        if (pkg.discount > 0) price.append(h("s", {}, money(pkg.base_price, pkg.currency)));
        price.append(money(pkg.total_price, pkg.currency));
        const body = h(
          "div",
          { class: "card-body" },
          h(
            "div",
            { class: "meta" },
            h("span", { class: "pill" }, pkg.categoryName || pkg.category?.name || "Package"),
            pkg.type === "subscription" ? h("span", { class: "pill purple" }, "Subscription") : null,
            pkg.discount > 0 ? h("span", { class: "pill gold" }, "Sale") : null
          ),
          h("h3", {}, pkg.name),
          h("p", { class: "excerpt" }, excerpt(pkg.description)),
          h("div", { class: "price-row" }, price),
          h(
            "div",
            { class: "card-actions" },
            h("button", { class: "btn ghost", type: "button", onclick: () => openModal(pkg) }, "Details"),
            h("button", { class: "btn green", type: "button", onclick: () => addPackage(pkg) }, "Add")
          )
        );
        const card = h("article", { class: featured ? "card featured" : "card" });
        if (featured) card.append(h("div", { class: "card-layout" }, art(pkg), body));
        else card.append(art(pkg), body);
        return card;
      })
    );
  }

  function setBanner(kind, message) {
    const banner = $("banner");
    if (!message) {
      banner.hidden = true;
      banner.textContent = "";
      return;
    }
    banner.hidden = false;
    banner.className = `banner wrap ${kind || ""}`;
    banner.textContent = message;
  }

  function lineCount() {
    if (!live) return state.previewLines.reduce((sum, line) => sum + line.quantity, 0);
    return (state.basket?.packages || []).reduce((sum, line) => sum + lineQuantity(line), 0);
  }

  function lineQuantity(line) {
    return line.in_basket?.quantity ?? line.quantity ?? line.qty ?? 1;
  }

  function linePrice(line) {
    return line.in_basket?.price ?? line.total_price ?? line.price ?? 0;
  }

  function lineKey(line) {
    return line.ident || String(line.id);
  }

  function renderCart() {
    $("cart-count").textContent = String(lineCount());
    const body = $("cart-body");
    const lines = live ? state.basket?.packages || [] : previewBasket();
    if (!lines.length) {
      body.replaceChildren(
        ...[
          h("p", { class: "muted" }, "The basket is clear."),
          state.authProviders.length ? authBlock() : null,
        ].filter(Boolean)
      );
      return;
    }

    const currency = state.basket?.currency || state.store?.currency || "USD";
    const rows = lines.map((line) => {
      const known = state.packages.find((pkg) => pkg.id === line.id || pkg.ident === line.ident || pkg.name === line.name);
      const thumb = imageOf(known || line);
      const thumbFrame = h("div", { class: "line-art" });
      if (thumb) thumbFrame.append(h("img", { src: thumb, alt: "", class: "cover", decoding: "async" }));
      return h(
        "div",
        { class: "line" },
        thumbFrame,
        h(
          "div",
          {},
          h("div", { class: "line-top" }, h("h3", {}, line.name || known?.name || "Package"), h("button", { class: "icon-button", type: "button", onclick: () => removeLine(line) }, "Remove")),
          h("p", { class: "muted" }, money(linePrice(line), line.currency || currency)),
          h(
            "div",
            { class: "qty" },
            h("button", { type: "button", "aria-label": "Decrease quantity", onclick: () => changeQty(line, lineQuantity(line) - 1) }, "−"),
            h("span", {}, String(lineQuantity(line))),
            h("button", { type: "button", "aria-label": "Increase quantity", onclick: () => changeQty(line, lineQuantity(line) + 1) }, "+")
          )
        )
      );
    });

    const totals = h("div", { class: "totals" });
    if (live && state.basket) {
      const totalRows = [
        h("div", {}, h("span", {}, "Subtotal"), h("span", {}, money(state.basket.base_price, currency))),
        Number(state.basket.sales_tax)
          ? h("div", {}, h("span", {}, "Tax"), h("span", {}, money(state.basket.sales_tax, currency)))
          : null,
        h("div", { class: "due" }, h("span", {}, "Due"), h("strong", {}, money(state.basket.total_price, currency))),
      ].filter(Boolean);
      totals.replaceChildren(...totalRows);
    } else {
      const total = lines.reduce((sum, line) => sum + Number(line.price || 0) * lineQuantity(line), 0);
      totals.append(h("div", { class: "due" }, h("span", {}, "Due"), h("strong", {}, money(total, "USD"))));
    }

    body.replaceChildren(
      ...[
        ...rows,
        live ? couponBox() : null,
        couponList(),
        totals,
        state.authProviders.length ? authBlock() : null,
        h(
          "button",
          { class: "btn solid full", type: "button", disabled: state.busy ? "" : null, onclick: checkout },
          state.busy ? "Working…" : "Checkout with Tebex"
        ),
      ].filter(Boolean)
    );
  }

  function previewBasket() {
    return state.previewLines
      .map((line) => {
        const pkg = state.packages.find((item) => item.ident === line.ident);
        if (!pkg) return null;
        return { ...pkg, quantity: line.quantity, price: pkg.total_price };
      })
      .filter(Boolean);
  }

  function couponBox() {
    const input = h("input", { type: "text", placeholder: "Coupon code", "aria-label": "Coupon code" });
    return h(
      "form",
      {
        class: "coupon",
        onsubmit: async (event) => {
          event.preventDefault();
          const code = input.value.trim();
          if (!code) return;
          try {
            await ensureBasket();
            await window.TebexStore.applyCoupon(token, state.basket.ident, code);
            await refreshBasket();
            toast("Coupon applied.");
          } catch (error) {
            toast(error.message);
          }
        },
      },
      input,
      h("button", { class: "btn ghost", type: "submit" }, "Apply")
    );
  }

  function couponList() {
    const coupons = state.basket?.coupons || [];
    if (!coupons.length) return null;
    return h(
      "div",
      { class: "auth-list" },
      ...coupons.map((coupon) => {
        const code = typeof coupon === "string" ? coupon : coupon.code || coupon.coupon_code || coupon.name;
        return h(
          "button",
          {
            class: "btn ghost",
            type: "button",
            onclick: async () => {
              try {
                await window.TebexStore.removeCoupon(token, state.basket.ident, code);
                await refreshBasket();
              } catch (error) {
                toast(error.message);
              }
            },
          },
          `Remove ${code}`
        );
      })
    );
  }

  function authBlock() {
    return h(
      "div",
      { class: "auth-list" },
      h("p", { class: "muted" }, "Sign in to attach this basket to your account."),
      ...state.authProviders.map((provider) =>
        h(
          "a",
          { class: "btn green", href: provider.url },
          provider.name ? `Continue with ${provider.name}` : "Continue"
        )
      )
    );
  }

  function openCart() {
    $("drawer").classList.add("open");
    $("drawer").setAttribute("aria-hidden", "false");
    $("backdrop").hidden = false;
    document.body.classList.add("lock");
    $("close-cart").focus();
  }

  function closeCart() {
    $("drawer").classList.remove("open");
    $("drawer").setAttribute("aria-hidden", "true");
    if ($("modal").hidden) {
      $("backdrop").hidden = true;
      document.body.classList.remove("lock");
    }
  }

  function openModal(pkg) {
    const card = document.querySelector(".modal-card");
    const copy = h("div", { class: "prose" });
    copy.innerHTML = sanitize(pkg.description);
    const fields = variableFields(pkg);
    card.replaceChildren(
      art(pkg, "modal-hero"),
      h(
        "div",
        { class: "modal-head" },
        h("h2", { id: "modal-title" }, pkg.name),
        h("button", { class: "icon-button", type: "button", onclick: closeModal }, "Close")
      ),
      h(
        "div",
        { class: "modal-body" },
        h(
          "div",
          { class: "meta" },
          h("span", { class: "pill" }, pkg.categoryName || pkg.category?.name || "Package"),
          pkg.type === "subscription" ? h("span", { class: "pill purple" }, "Subscription") : null
        ),
        copy,
        ...fields,
        h(
          "div",
          { class: "price-row" },
          h("div", { class: "price" }, money(pkg.total_price, pkg.currency)),
          h(
            "button",
            {
              class: "btn solid",
              type: "button",
              onclick: () => addPackage(pkg, readVariables(card)),
            },
            "Add to basket"
          )
        )
      )
    );
    $("modal").hidden = false;
    $("backdrop").hidden = false;
    document.body.classList.add("lock");
  }

  function variableFields(pkg) {
    return (pkg.variables || [])
      .filter((variable) => variable && (variable.identifier || variable.name))
      .map((variable) => {
        const key = variable.identifier || variable.name;
        return h(
          "label",
          { class: "field" },
          h("span", {}, variable.description || variable.name || key),
          h("input", {
            "data-variable": key,
            required: variable.required || variable.option === "required" ? "" : null,
          })
        );
      });
  }

  function readVariables(scope) {
    const data = {};
    scope.querySelectorAll("[data-variable]").forEach((input) => {
      if (input.value.trim()) data[input.getAttribute("data-variable")] = input.value.trim();
    });
    return data;
  }

  function closeModal() {
    $("modal").hidden = true;
    if (!$("drawer").classList.contains("open")) {
      $("backdrop").hidden = true;
      document.body.classList.remove("lock");
    }
  }

  function returnUrl(query) {
    const url = new URL(window.location.href);
    url.search = query;
    url.hash = "";
    return url.toString();
  }

  async function ensureBasket() {
    if (state.basket?.ident) return state.basket;
    const payload = {
      complete_url: returnUrl("checkout=complete"),
      cancel_url: returnUrl("checkout=cancel"),
      complete_auto_redirect: true,
    };
    state.basket = await window.TebexStore.createBasket(token, payload);
    localStorage.setItem(BASKET_KEY, state.basket.ident);
    return state.basket;
  }

  async function refreshBasket() {
    if (!state.basket?.ident) return null;
    state.basket = await window.TebexStore.getBasket(token, state.basket.ident);
    renderCart();
    return state.basket;
  }

  function needsCfx() {
    return live && /fivem/i.test(String(state.store?.platform_type || ""));
  }

  function isSignedIn() {
    return Boolean(state.basket?.username_id || state.basket?.username);
  }

  function renderIdentity() {
    const box = $("identity");
    if (!box || !needsCfx()) {
      if (box) box.hidden = true;
      return;
    }
    box.hidden = false;
    const signed = isSignedIn();
    $("cfx-copy").hidden = signed;
    $("cfx-signin").hidden = signed;
    const status = $("cfx-status");
    status.hidden = !signed;
    status.textContent = signed ? `Signed in as ${state.basket.username || "your Cfx.re account"}` : "";
  }

  function cfxProvider(providers) {
    return (
      providers.find((item) => /fivem|cfx/i.test(`${item.name || ""} ${item.url || ""}`)) ||
      providers[0] ||
      null
    );
  }

  async function signInWithCfx(options = {}) {
    const button = $("cfx-signin");
    state.busy = true;
    if (button) button.disabled = true;
    try {
      await ensureBasket();
      const providers = await window.TebexStore.authLinks(token, state.basket.ident, returnUrl("auth=return"));
      const provider = cfxProvider(providers);
      if (!provider?.url) {
        toast("CFX sign-in is not available for this basket yet.");
        state.busy = false;
        if (button) button.disabled = false;
        return false;
      }
      if (options.checkout) sessionStorage.setItem("chaosworks.pendingCheckout", "1");
      else sessionStorage.removeItem("chaosworks.pendingCheckout");
      window.location.href = provider.url;
      return true;
    } catch (error) {
      state.busy = false;
      if (button) button.disabled = false;
      toast(error.message);
      return false;
    }
  }

  async function addPackage(pkg, variableData) {
    if (needsCfx() && !isSignedIn()) {
      sessionStorage.setItem(
        PENDING_PACKAGE_KEY,
        JSON.stringify({
          package_id: pkg.ident || String(pkg.id),
          variableData: variableData || {},
        })
      );
      await signInWithCfx();
      return;
    }
    if (!live) {
      const existing = state.previewLines.find((line) => line.ident === pkg.ident);
      if (existing) existing.quantity += 1;
      else state.previewLines.push({ ident: pkg.ident, quantity: 1 });
      savePreview();
      renderCart();
      openCart();
      closeModal();
      toast(`${pkg.name} added to the basket.`);
      return;
    }
    state.busy = true;
    renderCart();
    try {
      await ensureBasket();
      const payload = { package_id: pkg.ident || String(pkg.id), quantity: 1 };
      if (variableData && Object.keys(variableData).length) payload.variable_data = variableData;
      state.basket = await window.TebexStore.addPackage(state.basket.ident, payload);
      renderCart();
      openCart();
      toast(`${pkg.name} added to the basket.`);
      closeModal();
    } catch (error) {
      toast(error.message);
      state.busy = false;
      renderCart();
    }
    state.busy = false;
  }

  async function removeLine(line) {
    if (!live) {
      state.previewLines = state.previewLines.filter((item) => item.ident !== line.ident);
      savePreview();
      renderCart();
      return;
    }
    try {
      state.basket = await window.TebexStore.removePackage(state.basket.ident, lineKey(line));
      renderCart();
    } catch (error) {
      toast(error.message);
    }
  }

  async function changeQty(line, quantity) {
    if (quantity < 1) return removeLine(line);
    if (!live) {
      const saved = state.previewLines.find((item) => item.ident === line.ident);
      if (saved) saved.quantity = quantity;
      savePreview();
      renderCart();
      return;
    }
    try {
      state.basket = await window.TebexStore.updateQuantity(state.basket.ident, lineKey(line), quantity);
      renderCart();
    } catch (error) {
      toast(error.message);
    }
  }

  async function checkout() {
    if (!live) {
      toast("Paste your Tebex public token into js/config.js to take payment.");
      return;
    }
    if (!lineCount()) {
      toast("Add a package before checkout.");
      return;
    }
    if (needsCfx() && !isSignedIn()) {
      await signInWithCfx({ checkout: true });
      return;
    }
    state.busy = true;
    renderCart();
    try {
      await ensureBasket();
      const basket = await refreshBasket();
      window.location.href = basket.links.checkout;
    } catch (error) {
      state.busy = false;
      toast(error.message);
      renderCart();
    }
  }

  function pageSlug(page) {
    return String(page.slug || page.id || "").toLowerCase();
  }

  function findPage(name) {
    const key = String(name || "").replace(/^page-/, "").toLowerCase();
    if (!key) return null;
    return state.pages.find((page) => !page.private && (pageSlug(page) === key || String(page.title || "").toLowerCase() === key)) || null;
  }

  function routeName() {
    const raw = decodeURIComponent(location.hash.replace(/^#/, "")).replace(/^page-/, "").toLowerCase();
    if (!raw || raw === "top") return "top";
    return raw;
  }

  function isTerms(name) {
    return String(name || "").replace(/^page-/, "").toLowerCase() === "terms";
  }

  function closeMenu() {
    $("nav-links").classList.remove("open");
    $("menu-toggle").setAttribute("aria-expanded", "false");
  }

  function paintView(name) {
    const page = isTerms(name) ? null : findPage(name);
    const current = page ? pageSlug(page) : name === "top" ? "store" : name;
    state.page = page;
    document.querySelectorAll(".nav-links a").forEach((link) => {
      if (link.target === "_blank") return;
      const href = decodeURIComponent((link.getAttribute("href") || "").replace(/^#page-/, "#")).replace(/^#/, "").toLowerCase();
      const match = current === "store" || current === "top" ? href === "store" || href === "top" : href === current;
      if (match) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    state.view = current;
  }

  function applyRoute() {
    const name = routeName();
    paintView(name);
    closeMenu();
    if (location.hash) scrollFor(name);
  }

  function go(name) {
    const key = String(name || "top").replace(/^#/, "").replace(/^page-/, "").toLowerCase();
    const view = !key || key === "top" ? "top" : key;
    const nextHash = view === "top" ? "" : `#${view}`;
    const next = `${location.pathname}${location.search}${nextHash}`;
    const current = `${location.pathname}${location.search}${location.hash}`;
    if (next !== current) history.pushState(null, "", next);
    paintView(view);
    closeMenu();
    scrollFor(view);
  }

  function scrollFor(name) {
    if (!name || name === "top") {
      window.scrollTo(0, 0);
      return;
    }
    const page = findPage(name);
    const id = page ? pageSlug(page) : name;
    const node = document.getElementById(id);
    if (node) node.scrollIntoView({ block: "start" });
    else window.scrollTo(0, 0);
  }

  function hasTeam() {
    return Array.isArray(config.team) && config.team.some((person) => person && person.name);
  }

  function renderTeam() {
    const link = $("team-link");
    const people = (config.team || []).filter((person) => person && person.name);
    if (!people.length) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    $("team-grid").replaceChildren(
      ...people.map((person) => {
        let portrait;
        if (person.logo) {
          portrait = h("img", { class: "team-photo", src: person.logo, alt: "", decoding: "async", loading: "lazy" });
        } else {
          const initials = String(person.name)
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0] || "")
            .join("")
            .toUpperCase();
          portrait = h("div", { class: "team-logo" }, initials || "CW");
        }
        const facts = [
          ["Interests", person.interests],
          ["Favourite build", person.favorite],
          ["Specialities", person.specialties],
        ].filter(([, value]) => value);
        return h(
          "article",
          { class: "team-card" },
          portrait,
          h(
            "div",
            { class: "team-body" },
            h("h3", {}, person.name),
            person.role ? h("p", { class: "team-role" }, person.role) : null,
            person.about ? h("p", { class: "team-about" }, person.about) : null,
            facts.length
              ? h(
                  "dl",
                  { class: "team-facts" },
                  ...facts.flatMap(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])
                )
              : null
          )
        );
      })
    );
  }

  function filmEntries(person) {
    if (!person) return [];
    if (Array.isArray(person.films) && person.films.length) {
      return person.films.filter((film) => film && String(film.url || "").trim());
    }
    if (String(person.url || "").trim()) {
      return [{ title: person.title || person.name || "", url: person.url }];
    }
    return [];
  }

  function hasCinematics() {
    return Array.isArray(config.cinematics) && config.cinematics.some((person) => person && (person.name || person.title || filmEntries(person).length));
  }

  function youtubeId(url) {
    try {
      const parsed = new URL(url, window.location.href);
      if (parsed.hostname === "youtu.be") return parsed.pathname.slice(1).split("/")[0];
      if (parsed.hostname.endsWith("youtube.com")) {
        if (parsed.pathname.startsWith("/embed/")) return parsed.pathname.split("/")[2];
        if (parsed.pathname.startsWith("/shorts/")) return parsed.pathname.split("/")[2];
        return parsed.searchParams.get("v") || "";
      }
    } catch {
      return "";
    }
    return "";
  }

  function cinemaStage() {
    let stage = $("cinema-stage");
    if (stage) return stage;
    stage = h(
      "div",
      { id: "cinema-stage", class: "cinema-stage", hidden: true },
      h("button", { class: "cinema-stage-close", type: "button" }, "Close"),
      h(
        "div",
        { class: "cinema-stage-card" },
        h("h2", { id: "cinema-stage-title" }),
        h("div", { class: "cinema-stage-frame" })
      )
    );
    stage.addEventListener("click", (event) => {
      if (event.target === stage || event.target.closest(".cinema-stage-close")) closeCinema();
    });
    document.body.append(stage);
    return stage;
  }

  function openCinema(film) {
    const url = String(film.url || "").trim();
    const videoId = url ? youtubeId(url) : "";
    const stage = cinemaStage();
    const frame = stage.querySelector(".cinema-stage-frame");
    stage.querySelector("#cinema-stage-title").textContent = film.title || "Cinematic";
    if (videoId) {
      frame.replaceChildren(
        h("iframe", {
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1`,
          title: film.title || "Cinematic",
          allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
          allowfullscreen: "",
        })
      );
    } else if (/\.(mp4|webm)$/i.test(url)) {
      frame.replaceChildren(h("video", { src: url, controls: "", autoplay: "", playsinline: "" }));
    } else {
      return;
    }
    stage.hidden = false;
    document.body.classList.add("lock");
    stage.querySelector(".cinema-stage-close").focus();
  }

  function closeCinema() {
    const stage = $("cinema-stage");
    if (!stage || stage.hidden) return;
    stage.hidden = true;
    stage.querySelector(".cinema-stage-frame").replaceChildren();
    if ($("modal").hidden && !$("drawer").classList.contains("open")) document.body.classList.remove("lock");
  }

  function cinemaThumb(film) {
    const url = String(film.url || "").trim();
    const videoId = youtubeId(url);
    const label = film.title || "Play cinematic";
    const picture = h("span", { class: "cinema-shot" });
    if (videoId) {
      picture.append(
        h("img", {
          src: `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`,
          alt: "",
          decoding: "async",
          loading: "lazy",
        }),
        h("span", { class: "cinema-play-mark" }, "Play")
      );
    } else {
      picture.classList.add("is-empty");
      picture.append(h("span", { class: "cinema-play-mark" }, "Play"));
    }
    const button = h(
      "button",
      { class: "cinema-thumb", type: "button", "aria-label": `Play ${label}` },
      picture
    );
    button.addEventListener("click", () => openCinema(film));
    return button;
  }

  function allFilms() {
    return (config.cinematics || []).flatMap((person) => filmEntries(person));
  }

  function renderCinematics() {
    const link = $("cinematics-link");
    const films = allFilms();
    if (!films.length) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    $("cinema-grid").replaceChildren(
      ...films.map((film) =>
        h(
          "article",
          { class: "cinema-card" },
          cinemaThumb(film),
          film.title ? h("h3", {}, film.title) : null,
          film.text ? h("p", {}, film.text) : null
        )
      )
    );
  }

  function renderPages() {
    const pages = state.pages.filter((page) => !page.private);
    const slot = $("page-links");
    slot.replaceChildren(
      ...pages.map((page) =>
        h(
          "a",
          {
            href: `#${page.slug || page.id}`,
          },
          page.title || page.name || "Page"
        )
      )
    );
    const host = $("page-sections");
    if (!host) return;
    host.replaceChildren(
      ...pages.map((page) => {
        const body = h("div", { class: "prose" });
        body.innerHTML = sanitize(page.content || page.html || "");
        return h(
          "section",
          { class: "page-block paper", id: pageSlug(page) || String(page.id || "") },
          h(
            "div",
            { class: "wrap" },
            h("h2", {}, page.title || page.name || "Page"),
            body
          )
        );
      })
    );
  }

  function bind() {
    $("open-cart").addEventListener("click", openCart);
    $("close-cart").addEventListener("click", closeCart);
    $("backdrop").addEventListener("click", () => {
      closeModal();
      closeCart();
    });
    $("search").addEventListener("input", (event) => {
      state.query = event.target.value;
      renderStore();
    });
    $("cfx-signin").addEventListener("click", () => {
      sessionStorage.removeItem(PENDING_PACKAGE_KEY);
      signInWithCfx();
    });
    $("footer-cfx")?.addEventListener("click", () => {
      sessionStorage.removeItem(PENDING_PACKAGE_KEY);
      signInWithCfx();
    });
    $("menu-toggle").addEventListener("click", () => {
      const links = $("nav-links");
      const open = links.classList.toggle("open");
      $("menu-toggle").setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (event) => {
      const link = event.target.closest("a");
      if (!link || link.target === "_blank") return;
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#") || href === "#") return;
      const id = decodeURIComponent(href.slice(1)).toLowerCase();
      const known = id === "top" || id === "store" || id === "studio" || id === "team" || id === "cinematics" || id === "terms" || id.startsWith("page-") || Boolean(findPage(id));
      if (!known) return;
      event.preventDefault();
      go(id);
    });
    window.addEventListener("popstate", () => {
      const name = routeName();
      paintView(name);
      closeMenu();
      scrollFor(name);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if ($("cinema-stage") && !$("cinema-stage").hidden) {
          closeCinema();
          return;
        }
        closeModal();
        closeCart();
      }
    });
    let navTicking = false;
    let navSolid = false;
    window.addEventListener("scroll", () => {
      if (navTicking) return;
      navTicking = true;
      requestAnimationFrame(() => {
        const solid = window.scrollY > 12;
        if (solid !== navSolid) {
          navSolid = solid;
          $("nav").classList.toggle("scrolled", solid);
        }
        navTicking = false;
      });
    }, { passive: true });
    if (config.discordUrl) {
      const link = $("discord-link");
      if (link) {
        link.href = config.discordUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      const icon = $("discord-icon");
      if (icon) icon.href = config.discordUrl;
    }
    if (config.youtubeUrl) {
      const link = $("youtube-link");
      if (link) {
        link.href = config.youtubeUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      const icon = $("youtube-icon");
      if (icon) icon.href = config.youtubeUrl;
    }
    if (config.serverUrl) {
      const link = $("server-link");
      if (link) {
        link.href = config.serverUrl;
        link.hidden = false;
      }
    }
    const docs = $("docs-link");
    if (docs && config.docsUrl) {
      docs.hidden = false;
      docs.href = config.docsUrl;
      docs.target = "_blank";
      docs.rel = "noopener noreferrer";
    }
  }

  function skeletons() {
    $("grid").replaceChildren(...Array.from({ length: 6 }, () => h("div", { class: "skeleton" })));
  }

  async function boot() {
    bind();
    renderTeam();
    renderCinematics();
    applyRoute();
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "complete") setBanner("good", "Payment received. Tebex will deliver this order.");
    if (params.get("checkout") === "cancel") setBanner("bad", "Checkout was cancelled. Your basket is still here.");

    if (!live) {
      state.packages = PREVIEW;
      $("mode-note").hidden = false;
      $("mode-note").innerHTML = "Preview catalog. Paste your Tebex public token into <code>js/config.js</code> to load the live store. Find it under Developers, API keys. Leave the private key in the Tebex panel.";
      renderStore();
      renderCart();
      applyRoute();
      return;
    }

    skeletons();
    try {
      const [store, categories, pages] = await Promise.all([
        window.TebexStore.webstore(token),
        window.TebexStore.categories(token),
        window.TebexStore.pages(token).catch(() => []),
      ]);
      state.store = store;
      state.pages = Array.isArray(pages) ? pages : [];
      const list = Array.isArray(categories) ? categories : [];
      state.categories = list.sort((a, b) => (a.order || 0) - (b.order || 0));
      state.packages = state.categories.flatMap((category) =>
        (category.packages || [])
          .slice()
          .sort((a, b) => (a.order || 0) - (b.order || 0))
          .map((pkg) => ({ ...pkg, categoryName: category.name }))
      );
      if (store?.name) document.title = `${store.name} — Chaosworks Development`;
      if (store?.platform_type) $("platform-label").textContent = `${store.platform_type} studio`;
      if (store?.description && !isPlaceholder(store.description)) {
        $("studio-copy").innerHTML = sanitize(store.description);
      }
      state.pages = state.pages
        .filter((page) => !/terms/i.test(`${page.slug || ""} ${page.title || ""}`))
        .map((page) => {
          const slug = String(page.slug || page.title || "").toLowerCase();
          if (slug === "about" && isPlaceholder(page.content)) return { ...page, content: ABOUT_HTML };
          return page;
        });
      renderPages();
      renderStore();
      applyRoute();

      const saved = localStorage.getItem(BASKET_KEY);
      if (saved) {
        try {
          state.basket = await window.TebexStore.getBasket(token, saved);
        } catch {
          localStorage.removeItem(BASKET_KEY);
        }
      }
      renderCart();
      renderIdentity();

      if (params.get("auth") === "return") {
        const pendingCheckout = sessionStorage.getItem("chaosworks.pendingCheckout");
        const pendingRaw = sessionStorage.getItem(PENDING_PACKAGE_KEY);
        sessionStorage.removeItem("chaosworks.pendingCheckout");
        sessionStorage.removeItem(PENDING_PACKAGE_KEY);
        const clean = new URL(window.location.href);
        clean.searchParams.delete("auth");
        history.replaceState({}, "", `${clean.pathname}${clean.search}${clean.hash}`);
        if (!isSignedIn()) {
          toast("CFX sign-in did not finish. Try again.");
        } else if (pendingCheckout && state.basket?.links?.checkout) {
          window.location.href = state.basket.links.checkout;
          return;
        } else if (pendingRaw) {
          try {
            const pending = JSON.parse(pendingRaw);
            const payload = { package_id: pending.package_id, quantity: 1 };
            if (pending.variableData && Object.keys(pending.variableData).length) {
              payload.variable_data = pending.variableData;
            }
            state.basket = await window.TebexStore.addPackage(state.basket.ident, payload);
            renderCart();
            openCart();
            toast("Signed in. Package added to the basket.");
          } catch (error) {
            toast(error.message);
          }
        } else {
          toast(`Signed in as ${state.basket.username || "your Cfx.re account"}.`);
        }
        renderIdentity();
      }
    } catch (error) {
      $("grid").replaceChildren(h("div", { class: "empty" }, error.message));
      toast(error.message);
    }
  }

  boot();
})();
