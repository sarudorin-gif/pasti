(function () {
  const M = window.MENU;
  const ALL = [...M.food.map((f) => ({ ...f, type: "food" })), ...M.drinks.map((d) => ({ ...d, type: "drink" }))];
  const byId = Object.fromEntries(ALL.map((i) => [i.id, i]));

  const state = {
    backend: null,
    user: undefined,      // undefined = still checking, null = logged out
    menu: {},             // { itemId: { soldOut } }
    myOrders: null,
    allOrders: null,
    cart: [],
    authTab: "login"
  };

  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const peso = (n) => "₱" + Number(n).toLocaleString("en-PH");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const img = (id) => `images/${id}.jpg`;
  const soldOut = (id) => !!(state.menu[id] && state.menu[id].soldOut);

  // ---------- icons ----------
  const ICON = {
    check: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    spicy: '<span class="spicy-ic" aria-hidden="true">♨</span>',
    arrow: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 4l16 16"/></svg>',
    box: '<svg class="empty-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.5"/></svg>',
    clock: '<svg class="empty-ic muted-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5V12h7.5"/></svg>',
    pin: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>',
    send: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 5l-7 16-2-7z"/></svg>'
  };

  // ---------- toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // ---------- cart (saved per person in this browser) ----------
  const cartKey = () => "pt-cart-" + (state.user ? state.user.uid : "guest");
  function loadCart() {
    try { state.cart = JSON.parse(localStorage.getItem(cartKey())) || []; } catch (e) { state.cart = []; }
  }
  function saveCart() {
    try { localStorage.setItem(cartKey(), JSON.stringify(state.cart)); } catch (e) { /* ignore */ }
    updateCartCount();
  }
  const cartQty = () => state.cart.reduce((n, l) => n + l.qty, 0);
  const cartTotal = () => state.cart.reduce((n, l) => n + l.unitPrice * l.qty, 0);
  function updateCartCount() { $("#cartCount").textContent = cartQty(); }

  function makeLine(item, opts) {
    // opts: { spicy, egg, size, qty }
    const line = { itemId: item.id, name: item.name, code: item.code || "", qty: opts.qty || 1 };
    if (item.type === "food") {
      line.spicy = !!opts.spicy; line.egg = !!opts.egg;
      line.unitPrice = item.price + (line.egg ? M.eggPrice : 0);
      const bits = [];
      if (line.spicy) bits.push("Spicy");
      if (line.egg) bits.push("Fried egg +" + peso(M.eggPrice));
      line.detail = bits.join(" · ");
      line.short = item.name;
    } else {
      const s = opts.size || 0;
      line.size = s; line.unitPrice = item.sizes[s];
      line.detail = M.sizeLabels[s];
      line.short = item.name + " " + M.sizeShort[s];
    }
    line.key = [line.itemId, line.spicy ? "s" : "", line.egg ? "e" : "", line.size ?? ""].join("|");
    return line;
  }
  function addToCart(line) {
    const existing = state.cart.find((l) => l.key === line.key);
    if (existing) existing.qty += line.qty; else state.cart.push(line);
    saveCart();
  }

  // ---------- routing ----------
  function parseRoute() {
    const h = location.hash.replace(/^#/, "") || "home";
    const [name, arg] = h.split("/");
    return { name, arg: arg ? decodeURIComponent(arg) : "" };
  }
  const go = (hash) => { if (location.hash === "#" + hash) render(); else location.hash = hash; };

  function setChrome(route) {
    const authed = !!state.user;
    const isAuth = route === "login" || route === "signup";
    $("#topbar").hidden = !authed || isAuth;
    $("#footer").hidden = !authed || isAuth;
    $("#tabbar").hidden = !authed || isAuth;
    document.body.classList.toggle("auth-page", isAuth || !authed);
    const navKey = route === "item" ? "menu" : route === "placed" ? "orders" : route;
    document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === navKey));
    if (authed) $("#greeting").textContent = `Kumusta, ${state.user.name}!`;
  }

  function render() {
    const r = parseRoute();
    if (state.user === undefined) { app.innerHTML = '<div class="loading">Loading…</div>'; return; }
    if (!state.user) {
      if (r.name !== "signup") state.authTab = "login"; else state.authTab = "signup";
      setChrome("login");
      return viewAuth();
    }
    if (r.name === "login" || r.name === "signup") { location.replace("#home"); return; }
    setChrome(r.name);
    const views = { home: viewHome, menu: viewMenu, item: viewItem, cart: viewCart, placed: viewPlaced,
      orders: viewOrders, location: viewLocation, admin: viewAdmin };
    (views[r.name] || viewHome)(r.arg);
  }

  // Re-render live pages when data changes (not the cart, to keep typed address)
  function refreshIf(...routes) {
    if (routes.includes(parseRoute().name)) render();
  }

  // =================================================================
  //  VIEWS
  // =================================================================

  // ---------- Log in / Sign up ----------
  function viewAuth() {
    const isLogin = state.authTab === "login";
    app.innerHTML = `
      <section class="auth-wrap">
        <div class="auth-card">
          <div class="logo logo-auth">Past Till</div>
          <span class="tag tag-green">Made fresh, made sulit</span>
          <div class="seg" role="tablist">
            <button type="button" role="tab" aria-selected="${isLogin}" class="${isLogin ? "on" : ""}" data-tab="login">Log in</button>
            <button type="button" role="tab" aria-selected="${!isLogin}" class="${!isLogin ? "on" : ""}" data-tab="signup">Sign up</button>
          </div>
          <h1 class="display auth-title">Premium taste.<br>Budget price.</h1>
          <p class="muted auth-sub">${isLogin ? "Welcome back, log in to continue." : "We’ll greet you by name, that’s all we need."}</p>

          <form id="authForm" novalidate>
            <label class="field">
              <span class="label">Your name</span>
              <input name="name" autocomplete="username" placeholder="e.g. Maria" maxlength="40" required />
            </label>
            <label class="field">
              <span class="label">Password</span>
              <span class="pw">
                <input name="password" type="password" autocomplete="${isLogin ? "current-password" : "new-password"}"
                  placeholder="${isLogin ? "Enter your password" : "Create a password"}" required />
                <button type="button" class="eye" aria-label="Show password">${ICON.eye}</button>
              </span>
              ${isLogin ? "" : '<span class="hint">At least 8 characters</span>'}
            </label>
            ${isLogin ? '<button type="button" class="link forgot" id="forgot">Forgot password?</button>' : `
            <label class="field">
              <span class="label">Confirm password</span>
              <span class="pw">
                <input name="confirm" type="password" autocomplete="new-password" placeholder="Re-enter your password" required />
                <button type="button" class="eye" aria-label="Show password">${ICON.eye}</button>
              </span>
            </label>`}
            <p class="form-error" id="authError" role="alert"></p>
            <button class="btn btn-primary btn-block" type="submit" id="authSubmit">${isLogin ? "Log in" : "Create account"}</button>
          </form>

          <p class="switch">${isLogin
            ? 'Don’t have an account? <a href="#signup">Sign up</a>'
            : 'Already have an account? <a href="#login">Log in</a>'}</p>
          <p class="muted small auth-foot">Fresh pastil, made for everyday.</p>
        </div>
      </section>`;

    app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => go(b.dataset.tab)));
    app.querySelectorAll(".eye").forEach((b) => b.addEventListener("click", () => {
      const input = b.previousElementSibling;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      b.innerHTML = show ? ICON.eyeOff : ICON.eye;
      b.setAttribute("aria-label", show ? "Hide password" : "Show password");
    }));
    const forgot = $("#forgot");
    if (forgot) forgot.addEventListener("click", () => {
      $("#authError").textContent = "Message Past Till and we’ll reset your password for you.";
      $("#authError").classList.add("info");
    });

    $("#authForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, err = $("#authError"), btn = $("#authSubmit");
      err.classList.remove("info");
      const name = f.name.value.trim().replace(/\s+/g, " ");
      const pw = f.password.value;
      if (state.backend.nameKey(name).length < 2) { err.textContent = "Enter your name (at least 2 letters)."; f.name.focus(); return; }
      if (!pw) { err.textContent = "Enter your password."; f.password.focus(); return; }
      if (!isLogin) {
        if (pw.length < 8) { err.textContent = "Use at least 8 characters for your password."; f.password.focus(); return; }
        if (pw !== f.confirm.value) { err.textContent = "The passwords don’t match."; f.confirm.focus(); return; }
      }
      err.textContent = "";
      btn.disabled = true; btn.textContent = isLogin ? "Logging in…" : "Creating account…";
      try {
        if (isLogin) await state.backend.logIn(name, pw);
        else await state.backend.signUp(name, pw);
        location.hash = "home";
      } catch (ex) {
        err.textContent = ex.code === "short-name" ? "Enter your name (at least 2 letters)." : state.backend.friendlyError(ex.code || "unknown");
        btn.disabled = false; btn.textContent = isLogin ? "Log in" : "Create account";
      }
    });
  }

  // ---------- product card ----------
  function card(item) {
    const out = soldOut(item.id);
    const isFood = item.type === "food";
    return `
      <article class="pcard ${out ? "is-out" : ""}">
        <a href="#item/${item.id}" class="pcard-link" aria-label="${esc(item.name)}">
          <div class="pcard-img"><img src="${img(item.id)}" alt="" loading="lazy" /></div>
        </a>
        <div class="pcard-body">
          ${out ? '<span class="sold-label">Sold out</span>' : ""}
          ${isFood ? `<span class="code">${item.code}</span>` : ""}
          <h3 class="pcard-name"><a href="#item/${item.id}">${esc(item.name)}</a></h3>
          <p class="pcard-desc">${isFood ? esc(item.desc) : "Small, medium or large"}</p>
          ${isFood && item.spicy ? `<p class="spicy">${ICON.spicy} Spicy available</p>` : ""}
          <div class="pcard-foot">
            <span class="price">${isFood ? peso(item.price) : "from " + peso(item.sizes[0])}</span>
            <button class="btn btn-primary btn-add" data-add="${item.id}" ${out ? "disabled" : ""}>Add</button>
          </div>
        </div>
      </article>`;
  }
  function bindAdd(root) {
    root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const item = byId[b.dataset.add];
      if (soldOut(item.id)) return;
      addToCart(makeLine(item, { qty: 1, size: 0 }));
      b.textContent = "Added"; b.classList.add("added");
      setTimeout(() => { b.textContent = "Add"; b.classList.remove("added"); }, 1200);
      toast(`${item.name} added to your cart`);
    }));
  }

  // ---------- Home ----------
  function viewHome() {
    const favs = ALL.filter((i) => i.type === "food").slice(0, 4);
    app.innerHTML = `
      <section class="container hero">
        <div class="hero-text">
          <span class="tag tag-green tag-white">Kumusta, ${esc(state.user.name)}!</span>
          <h1 class="display hero-title">Premium taste.<br>Budget price.</h1>
          <p class="muted hero-sub">Fresh pastil, big flavor, and a price that feels just right. Sulit sa lasa, sakto sa bulsa.</p>
          <a href="#menu" class="btn btn-primary">Order Now ${ICON.arrow}</a>
        </div>
        <div class="hero-img"><img src="images/hero.jpg" alt="Chicken pastil on rice, served on banana leaf" /></div>
      </section>
      <section class="container">
        <ul class="perks">
          <li>${ICON.check} Fresh rice daily</li>
          <li>${ICON.check} Cash on delivery</li>
          <li class="perk-spicy">${ICON.spicy} Spicy available</li>
        </ul>
        <p class="eyebrow">Local favorites</p>
        <h2 class="h2">Made for your cravings</h2>
        <p class="muted section-sub">Comfort food that hits the spot, every time.</p>
        <div class="grid">${favs.map(card).join("")}</div>
        <a href="#menu" class="btn btn-outline explore">Explore the menu ${ICON.arrow}</a>
      </section>`;
    bindAdd(app);
  }

  // ---------- Order Now (menu) ----------
  function viewMenu() {
    app.innerHTML = `
      <section class="container page">
        <p class="eyebrow">Freshly made</p>
        <h1 class="h1">Order Now</h1>
        <p class="muted page-sub">A little something delicious for every appetite.</p>

        <p class="eyebrow">01 / The good stuff</p>
        <h2 class="h2">Pastil Meals</h2>
        <p class="muted section-sub tight">Served with rice, made with care.</p>
        <div class="grid">${ALL.filter((i) => i.type === "food").map(card).join("")}</div>

        <p class="eyebrow mt">02 / Something refreshing</p>
        <h2 class="h2">Drinks</h2>
        <p class="muted section-sub tight">Choose from three refreshing sizes.</p>
        <div class="grid">${ALL.filter((i) => i.type === "drink").map(card).join("")}</div>
      </section>`;
    bindAdd(app);
  }

  // ---------- Item detail ----------
  function viewItem(id) {
    const item = byId[id];
    if (!item) return go("menu");
    const isFood = item.type === "food";
    const out = soldOut(id);
    const sel = { spicy: false, egg: false, size: 0, qty: 1 };

    app.innerHTML = `
      <section class="container page-detail">
        <div class="detail-card">
          <div class="detail-img"><img src="${img(id)}" alt="${esc(item.name)}" /></div>
          <div class="detail-info">
            ${isFood ? `<span class="code">${item.code}</span>` : ""}
            <p class="eyebrow">${isFood ? "Pastil meals" : "Refreshing drink"}</p>
            <h1 class="display detail-title">${esc(item.name)}</h1>
            <p class="muted detail-desc">${esc(isFood ? item.desc + "." : item.desc)}</p>
            <p class="detail-price" id="dPrice"></p>
            <hr />
            ${out ? '<p class="sold-note">Sold out for today. Check back tomorrow!</p>' : ""}
            ${isFood ? `
              ${item.spicy ? `<button type="button" class="opt" data-opt="spicy" aria-pressed="false">
                <span class="opt-text"><span class="opt-title">${ICON.spicy} Make it Spicy</span></span><span class="radio"></span></button>` : ""}
              ${item.egg ? `<button type="button" class="opt" data-opt="egg" aria-pressed="false">
                <span class="opt-text"><span class="opt-title">Add fried egg (+${peso(M.eggPrice)})</span>
                <span class="opt-sub">Fried egg, sunny-side up</span></span><span class="radio"></span></button>` : ""}
            ` : `
              <p class="label size-label">Choose your size</p>
              <div class="sizes">${item.sizes.map((p, i) =>
                `<button type="button" class="size ${i === 0 ? "on" : ""}" data-size="${i}" aria-pressed="${i === 0}">${M.sizeLabels[i]} · ${peso(p)}</button>`).join("")}
              </div>`}
            <div class="qty-row">
              <span class="label">Quantity</span>
              <div class="stepper">
                <button type="button" data-q="-1" aria-label="Less">–</button>
                <span id="dQty">1</span>
                <button type="button" data-q="1" aria-label="More">+</button>
              </div>
            </div>
            <button class="btn btn-primary btn-block btn-lg" id="dAdd" ${out ? "disabled" : ""}>Add to Cart</button>
          </div>
        </div>
      </section>`;

    const price = () => (isFood ? item.price + (sel.egg ? M.eggPrice : 0) : item.sizes[sel.size]);
    const paint = () => {
      $("#dPrice").textContent = peso(price() * sel.qty);
      $("#dQty").textContent = sel.qty;
    };
    paint();

    app.querySelectorAll("[data-opt]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.opt; sel[k] = !sel[k];
      b.classList.toggle("on", sel[k]); b.setAttribute("aria-pressed", sel[k]); paint();
    }));
    app.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => {
      sel.size = +b.dataset.size;
      app.querySelectorAll("[data-size]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      paint();
    }));
    app.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => {
      sel.qty = Math.max(1, Math.min(50, sel.qty + +b.dataset.q)); paint();
    }));
    $("#dAdd").addEventListener("click", () => {
      if (soldOut(id)) return;
      addToCart(makeLine(item, sel));
      toast(`${sel.qty}× ${item.name} added to your cart`);
      go("cart");
    });
  }

  // ---------- Cart ----------
  function viewCart() {
    if (!state.cart.length) {
      app.innerHTML = `
        <section class="container center-page">
          <div class="empty-card">
            ${ICON.box}
            <h1 class="h3">Your cart is empty</h1>
            <p class="muted small">Your next comforting meal is just a tap away.</p>
            <a href="#menu" class="btn btn-primary btn-sm">Order Now</a>
          </div>
        </section>`;
      return;
    }
    app.innerHTML = `
      <section class="container page">
        <p class="eyebrow">Your order</p>
        <h1 class="h1">Your Cart</h1>
        <p class="muted page-sub">Kumusta, ${esc(state.user.name)}! You’re one step closer to a good meal.</p>
        <div class="cart-layout">
          <div class="cart-lines">
            ${state.cart.map((l, i) => `
              <div class="cline">
                <img src="${img(l.itemId)}" alt="" />
                <div class="cline-info">
                  <p class="cline-name">${l.code ? `${l.code}&nbsp; ` : ""}${esc(l.name)}</p>
                  ${l.detail ? `<p class="cline-detail">${esc(l.detail)}</p>` : ""}
                  <p class="cline-price">${peso(l.unitPrice)} each</p>
                  <div class="stepper">
                    <button type="button" data-cq="${i}" data-d="-1" aria-label="Less">–</button>
                    <span>${l.qty}</span>
                    <button type="button" data-cq="${i}" data-d="1" aria-label="More">+</button>
                  </div>
                  <button type="button" class="remove" data-rm="${i}">Remove</button>
                </div>
              </div>`).join("")}
          </div>
          <aside class="summary">
            <h2 class="h3">Order summary</h2>
            <div class="sum-row"><span class="muted">Subtotal</span><strong>${peso(cartTotal())}</strong></div>
            <hr />
            <span class="tag tag-green tag-greenbg">Cash on delivery only</span>
            <p class="muted small">Delivery around Bagong Silangan, Batasan and Litex only.</p>
            <label class="field">
              <span class="label">Delivery address / note</span>
              <input id="addr" placeholder="Street and landmark" maxlength="200" autocomplete="street-address" />
            </label>
            <label class="field">
              <span class="label">Phone number</span>
              <input id="phone" type="tel" inputmode="tel" placeholder="e.g. 0917 123 4567" maxlength="16" autocomplete="tel" />
            </label>
            <p class="form-error" id="cartError" role="alert"></p>
            <button class="btn btn-primary btn-block btn-lg" id="placeBtn">Place Order</button>
          </aside>
        </div>
      </section>`;

    app.querySelectorAll("[data-cq]").forEach((b) => b.addEventListener("click", () => {
      const l = state.cart[+b.dataset.cq];
      l.qty = Math.max(1, Math.min(50, l.qty + +b.dataset.d));
      saveCart(); keepAddress(viewCart);
    }));
    app.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => {
      state.cart.splice(+b.dataset.rm, 1); saveCart(); keepAddress(viewCart);
    }));

    $("#placeBtn").addEventListener("click", async () => {
      const addr = $("#addr").value.trim();
      const err = $("#cartError"), btn = $("#placeBtn");
      if (!addr) { err.textContent = "Add your street and a landmark so the rider can find you."; $("#addr").focus(); return; }
      const phone = $("#phone").value.replace(/[\s-]/g, "");
      if (!/^(09\d{9}|\+639\d{9})$/.test(phone)) { err.textContent = "Enter a valid mobile number, like 09171234567, so the rider can call you."; $("#phone").focus(); return; }
      const outItems = state.cart.filter((l) => soldOut(l.itemId));
      if (outItems.length) { err.textContent = `${outItems[0].name} just sold out. Remove it to continue.`; return; }
      err.textContent = ""; btn.disabled = true; btn.textContent = "Placing order…";
      try {
        const orderNo = await state.backend.placeOrder({
          uid: state.user.uid,
          customerName: state.user.name,
          items: state.cart.map(({ key, ...rest }) => rest),
          subtotal: cartTotal(),
          address: addr,
          phone,
          payment: "Cash on Delivery"
        });
        state.cart = []; saveCart();
        go("placed/" + orderNo);
      } catch (ex) {
        console.error(ex);
        err.textContent = state.backend.friendlyError(ex.code || "unknown");
        btn.disabled = false; btn.textContent = "Place Order";
      }
    });
  }
  let savedAddr = "", savedPhone = "";
  function keepAddress(fn) {
    const a = $("#addr"); if (a) savedAddr = a.value;
    const p = $("#phone"); if (p) savedPhone = p.value;
    fn();
    const b = $("#addr"); if (b) b.value = savedAddr;
    const q = $("#phone"); if (q) q.value = savedPhone;
  }

  // ---------- Order placed ----------
  function viewPlaced(orderNo) {
    app.innerHTML = `
      <section class="container center-page">
        <div class="placed-card">
          <span class="tag tag-green tag-greenbg">${ICON.check} Order confirmed</span>
          <h1 class="display placed-title">Order placed!</h1>
          <p class="muted">Your meal is being prepared. Pay cash on delivery.</p>
          <p class="order-no">Order #${esc(orderNo)}</p>
          <a href="#orders" class="btn btn-primary btn-block">View My Orders</a>
        </div>
      </section>`;
  }

  // ---------- My Orders ----------
  const STATUS = {
    preparing: { label: "Preparing", badge: "badge-prep", step: 0, note: "Preparing — your pastil is being cooked fresh." },
    on_the_way: { label: "On the way", badge: "badge-way", step: 1, note: "On the way — rider heading to Bagong Silangan." },
    completed: { label: "Completed", badge: "badge-done", step: 2, note: "Completed — thank you for ordering!" }
  };
  function when(d) {
    const now = new Date();
    const t = d.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = (day(now) - day(d)) / 864e5;
    if (diff === 0) return "Today, " + t;
    if (diff === 1) return "Yesterday, " + t;
    return d.toLocaleDateString("en-PH", { month: "short", day: "numeric" }) + ", " + t;
  }
  const itemsText = (o) => o.items.map((l) => `${l.qty}× ${l.short || l.name}`).join(", ");

  function tracker(o) {
    const s = STATUS[o.status] || STATUS.preparing;
    const steps = ["Preparing", "On the Way", "Completed"];
    return `<ol class="track">${steps.map((lbl, i) => {
      const cls = i < s.step ? "done" : i === s.step ? "now" : "todo";
      return `<li class="${cls}"><span class="dot">${cls === "done" ? ICON.check : i + 1}</span><span class="step-lbl">${lbl}</span></li>`;
    }).join("")}</ol>`;
  }

  function orderCard(o, admin) {
    const s = STATUS[o.status] || STATUS.preparing;
    return `
      <article class="ocard">
        <div class="ocard-head">
          <div>
            <p class="ocard-no">#${esc(o.orderNo)}</p>
            <p class="muted xsmall">${when(o.createdAt)}${admin ? " · " + esc(o.customerName) : ""}</p>
          </div>
          <span class="badge ${s.badge}">${s.label}</span>
        </div>
        <p class="ocard-items">${esc(itemsText(o))}</p>
        <p class="ocard-total">${peso(o.subtotal)} &nbsp;·&nbsp; Cash on Delivery</p>
        ${admin ? `<p class="muted small ocard-addr">${ICON.pin} ${esc(o.address)}</p>
          ${o.phone ? `<p class="small ocard-addr"><a class="phone-link" href="tel:${esc(o.phone)}">📞 ${esc(o.phone)}</a></p>` : ""}` : ""}
        <hr />
        ${tracker(o)}
        ${admin ? `<div class="status-btns">
            ${Object.entries(STATUS).map(([k, v]) =>
              `<button type="button" class="chip ${o.status === k ? "on" : ""}" data-status="${k}" data-oid="${o.id}">${v.label}</button>`).join("")}
          </div>` : `<p class="muted small">${s.note}</p>`}
      </article>`;
  }

  function viewOrders() {
    const list = state.myOrders;
    if (list === null) { app.innerHTML = '<div class="loading">Loading your orders…</div>'; return; }
    if (!list.length) {
      app.innerHTML = `
        <section class="container center-page">
          <div class="empty-card">
            ${ICON.clock}
            <h1 class="h3">No orders yet</h1>
            <p class="muted small">Your order history shows here.</p>
            <a href="#menu" class="btn btn-primary btn-sm">Order Now</a>
          </div>
        </section>`;
      return;
    }
    const active = list.some((o) => o.status !== "completed");
    app.innerHTML = `
      <section class="container page">
        <p class="eyebrow">Track your food</p>
        <h1 class="h1">My Orders</h1>
        <p class="muted page-sub">${active ? "Your pastil is on its way to you." : "Thanks for ordering. Here’s your order history."}</p>
        <div class="olist">${list.map((o) => orderCard(o, false)).join("")}</div>
      </section>`;
  }

  // ---------- Location ----------
  function viewLocation() {
    app.innerHTML = `
      <section class="container page">
        <p class="eyebrow">Come say hello</p>
        <h1 class="h1">Find Us / Delivery Areas</h1>
        <p class="muted page-sub">Good food, close to home.</p>
        <div class="loc-grid">
          <div class="loc-card">
            <span class="tag tag-green tag-greenbg">${ICON.pin} Our store</span>
            <h2 class="h4">Find us in Bagong Silangan</h2>
            <p>Eagle Street, Sitio Veterans, Barangay Bagong Silangan, Quezon City 1119</p>
          </div>
          <div class="loc-card">
            <span class="tag tag-orange">${ICON.send} Delivery areas</span>
            <h2 class="h4">We deliver nearby</h2>
            <ul class="checklist">
              <li>${ICON.check} Bagong Silangan area</li>
              <li>${ICON.check} Batasan area</li>
              <li>${ICON.check} Litex area</li>
            </ul>
            <p class="muted xsmall">We currently deliver around Bagong Silangan, Batasan and Litex only. Pickup at the store anytime.</p>
          </div>
        </div>
      </section>`;
  }

  // ---------- Admin ----------
  let adminWatching = false;
  function viewAdmin() {
    if (!state.user.isAdmin) {
      app.innerHTML = `
        <section class="container center-page">
          <div class="empty-card">
            <h1 class="h3">For Past Till staff only</h1>
            <p class="muted small">Your account doesn’t have admin access. Ask the owner to give your account the admin role.</p>
            <a href="#home" class="btn btn-primary btn-sm">Back to Home</a>
          </div>
        </section>`;
      return;
    }
    if (!adminWatching) {
      adminWatching = true;
      state.backend.watchAllOrders((list) => { state.allOrders = list; refreshIf("admin"); });
    }
    const list = state.allOrders;
    app.innerHTML = `
      <section class="container page">
        <p class="eyebrow">Staff</p>
        <h1 class="h1">Admin</h1>
        <p class="muted page-sub">Update order status and mark items sold out. Customers see changes right away.</p>

        <h2 class="h2 h2-sm">Menu availability</h2>
        <div class="avail">
          ${ALL.map((i) => `
            <label class="avail-row">
              <span>${i.code ? i.code + " " : ""}${esc(i.name)}</span>
              <span class="switch-wrap">
                <span class="xsmall ${soldOut(i.id) ? "red" : "green"}">${soldOut(i.id) ? "Sold out" : "Available"}</span>
                <input type="checkbox" class="toggle" data-sold="${i.id}" ${soldOut(i.id) ? "" : "checked"} aria-label="${esc(i.name)} available" />
              </span>
            </label>`).join("")}
        </div>

        <h2 class="h2 h2-sm mt">Orders</h2>
        ${list === null ? '<p class="muted">Loading orders… If this never loads, check your Firestore rules and that your account has role "admin".</p>'
          : !list.length ? '<p class="muted">No orders yet.</p>'
          : `<div class="olist">${list.map((o) => orderCard(o, true)).join("")}</div>`}
      </section>`;

    app.querySelectorAll("[data-sold]").forEach((c) => c.addEventListener("change", async () => {
      try { await state.backend.setSoldOut(c.dataset.sold, !c.checked); }
      catch (e) { toast(state.backend.friendlyError(e.code || "unknown")); }
    }));
    app.querySelectorAll("[data-status]").forEach((b) => b.addEventListener("click", async () => {
      try { await state.backend.setStatus(b.dataset.oid, b.dataset.status); toast("Status updated"); }
      catch (e) { toast(state.backend.friendlyError(e.code || "unknown")); }
    }));
  }

  // =================================================================
  //  START
  // =================================================================
  async function logOut() {
    if (confirm("Log out of Past Till?")) { await state.backend.logOut(); location.hash = "login"; }
  }
  $("#greeting").addEventListener("click", logOut);
  $("#logoutBtn").addEventListener("click", logOut);
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

  (async function start() {
    render();
    state.backend = await window.createBackend();
    if (state.backend.mode === "demo") $("#demoBanner").hidden = false;

    state.backend.watchMenu((m) => { state.menu = m || {}; refreshIf("home", "menu", "admin"); });

    let ordersUnsub = null;
    state.backend.onAuth((user) => {
      state.user = user;
      if (typeof ordersUnsub === "function") ordersUnsub();
      state.myOrders = null; state.allOrders = null; adminWatching = false;
      loadCart(); updateCartCount();
      if (user) {
        ordersUnsub = state.backend.watchMyOrders(user.uid, (list) => { state.myOrders = list; refreshIf("orders"); });
      }
      render();
    });
  })();
})();
