/*
 * Looma: увесь JavaScript сайту в одному файлі (Electron + window.api).
 */
(function () {
  'use strict';

  /* ================= 1. ДОПОМІЖНЕ ================= */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const params = new URLSearchParams(location.search);

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const money = (n) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n) + ' ₴';
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem('looma-' + key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('looma-' + key, JSON.stringify(value));
      } catch (e) {
        /* сховище недоступне */
      }
    },
    del(key) {
      try {
        localStorage.removeItem('looma-' + key);
      } catch (e) {
        /* сховище недоступне */
      }
    },
  };

  /* ================= 2. ДАНІ (ЗАВАНТАЖЕННЯ З window.api) ================= */

  const PHOTOS = ['linen-dress', 'basic-tee', 'silk-shirt', 'wide-trousers'];
  const SIZES = ['XS', 'S', 'M', 'L'];
  const CATEGORIES = { dresses: 'Сукні', tops: 'Верх', bottoms: 'Низ', outerwear: 'Верхній одяг' };
  const CARE = ['Прання при 30 °C', 'Не відбілювати', 'Прасувати на низькій температурі'];

  let PRODUCTS = [];
  let LOOKS = [];

  async function loadProducts() {
    const res = await window.api.productsList();
    if (!res.ok) throw new Error(res.error || 'Не вдалося завантажити товари');
    PRODUCTS = Array.isArray(res.data) ? res.data : [];
    return PRODUCTS;
  }

  async function loadLooks() {
    const res = await window.api.looksList();
    if (!res.ok) throw new Error(res.error || 'Не вдалося завантажити образи');
    LOOKS = Array.isArray(res.data) ? res.data : [];
    return LOOKS;
  }

  const SIZE_CHART = [
    { size: 'XS', bust: 84, waist: 64, hips: 90 },
    { size: 'S', bust: 88, waist: 68, hips: 94 },
    { size: 'M', bust: 94, waist: 74, hips: 100 },
    { size: 'L', bust: 100, waist: 80, hips: 106 },
  ];

  const DELIVERY = { 'nova-poshta': { label: 'Нова пошта', rate: 90 }, ukrposhta: { label: 'Укрпошта', rate: 60 } };
  const FREE_SHIPPING_FROM = 3000;
  const PAYMENTS = { card: 'Картка', 'apple-pay': 'Apple Pay', 'google-pay': 'Google Pay', cod: 'Оплата при отриманні' };
  const PROMOS = { LOOMA10: 0.1 };

  const INFO_PAGES = {
    delivery: 'Доставка та оплата',
    returns: 'Обмін і повернення',
    offer: 'Публічна оферта',
    privacy: 'Політика конфіденційності',
    contacts: 'Контакти',
  };

  const getProduct = (slug) => PRODUCTS.find((p) => p.slug === slug);
  const inStock = (p, size) => SIZES.indexOf(size) !== -1 && (!Array.isArray(p.out) || p.out.indexOf(size) === -1);

  /* ================= 3. РОЗРАХУНКИ ================= */

  function recommendSize(m) {
    if (!m || (!m.bust && !m.waist && !m.hips)) return null;
    const row = SIZE_CHART.find((r) => (m.bust || 0) <= r.bust && (m.waist || 0) <= r.waist && (m.hips || 0) <= r.hips);
    return row ? row.size : null;
  }

  function pairingsFor(p, limit) {
    const manual = (p.pairsWith || []).map(getProduct).filter(Boolean);
    const list = manual.length ? manual : PRODUCTS.filter((x) => x.category !== p.category);
    return list.slice(0, limit || 4);
  }

  const promoRate = (code) => {
    const key = String(code || '').trim().toUpperCase();
    return has(PROMOS, key) ? PROMOS[key] : 0;
  };

  function calc(items, method, code) {
    const subtotal = sumPrices(items.map((i) => {
      const p = getProduct(i.slug);
      return { price: p ? p.price : 0, qty: i.qty };
    }));
    const qty = {};
    items.forEach((i) => {
      qty[i.slug] = (qty[i.slug] || 0) + i.qty;
    });

    let bundle = 0;
    LOOKS.forEach((look) => {
      const sets = Math.min.apply(null, (look.items || []).map((s) => qty[s] || 0));
      if (sets < 1 || !isFinite(sets)) return;
      const setPrice = look.items.reduce((sum, s) => sum + ((getProduct(s) || {}).price || 0), 0);
      const disc = look.discount > 1 ? look.discount / 100 : look.discount;
      bundle += Math.round(setPrice * disc) * sets;
      look.items.forEach((s) => { qty[s] -= sets; });
    });

    const promo = Math.round((subtotal - bundle) * promoRate(code));
    const discount = bundle + promo;
    const after = subtotal - discount;
    const shipping = items.length === 0 ? 0 : after >= FREE_SHIPPING_FROM ? 0 : DELIVERY[method].rate;
    return { subtotal, discount, shipping, total: after + shipping };
  }

  /* ================= 4. КОШИК, ОБРАНЕ, ПРОФІЛЬ, ЗАМОВЛЕННЯ ================= */

  const cart = {
    get() {
      return store.get('cart', []).filter((i) => {
        const p = i && getProduct(i.slug);
        return p && inStock(p, i.size) && Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 20;
      });
    },
    count() {
      return this.get().reduce((n, i) => n + i.qty, 0);
    },
    add(slug, size) {
      const items = this.get();
      const line = items.find((i) => i.slug === slug && i.size === size);
      if (line) line.qty = Math.min(line.qty + 1, 20);
      else items.push({ slug: slug, size: size, qty: 1 });
      store.set('cart', items);
    },
    setQty(slug, size, qty) {
      const items = this.get();
      const line = items.find((i) => i.slug === slug && i.size === size);
      if (line) line.qty = Math.max(1, Math.min(qty, 20));
      store.set('cart', items);
    },
    remove(slug, size) {
      store.set('cart', this.get().filter((i) => !(i.slug === slug && i.size === size)));
    },
    clear() {
      store.del('cart');
    },
  };

  const favorites = {
    get: () => store.get('favorites', []),
    has(slug) {
      return this.get().indexOf(slug) !== -1;
    },
    toggle(slug) {
      const list = this.get();
      store.set('favorites', list.indexOf(slug) === -1 ? list.concat(slug) : list.filter((s) => s !== slug));
    },
  };

  const profile = {
    get(email) {
      return store.get('profile:' + (email || 'guest'), { name: '', phone: '', measurements: {} });
    },
    set(email, data) {
      store.set('profile:' + (email || 'guest'), data);
    },
  };

  const orders = {
    all: () => store.get('orders', []),
    add(order) {
      store.set('orders', [order].concat(this.all()));
    },
    byId(id) {
      return this.all().find((o) => o.id === id);
    },
  };

  /* ================= 5. АВТОРИЗАЦІЯ (ДЕМО) ================= */

  const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

  async function hashPassword(password, saltHex) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Браузер не підтримує безпечне збереження пароля.');
    }
    const salt = saltHex
      ? Uint8Array.from(saltHex.match(/../g), (h) => parseInt(h, 16))
      : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 150000, hash: 'SHA-256' }, key, 256);
    return { salt: hex(salt), hash: hex(bits) };
  }

  const validPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128;

  const auth = {
    users: () => store.get('users', []),
    current() {
      const s = store.get('session', null);
      return s ? this.users().find((u) => u.email === s.email) || null : null;
    },
    async register(name, email, password) {
      email = email.trim().toLowerCase();
      if (!isEmail(email)) throw new Error('Вкажіть коректний email');
      if (!validPassword(password)) throw new Error('Пароль має містити від 8 до 128 символів');
      if (this.users().some((u) => u.email === email)) throw new Error('Цей email уже зареєстровано');
      const h = await hashPassword(password);
      const user = { email: email, name: name.trim().slice(0, 100) || email.split('@')[0], salt: h.salt, hash: h.hash };
      store.set('users', this.users().concat(user));
      store.set('session', { email: email });
    },
    async login(email, password) {
      email = email.trim().toLowerCase();
      const user = this.users().find((u) => u.email === email);
      const h = await hashPassword(password, user && user.salt);
      if (!user || h.hash !== user.hash) throw new Error('Невірний email або пароль');
      store.set('session', { email: email });
    },
    async resetPassword(email, password) {
      email = email.trim().toLowerCase();
      if (!validPassword(password)) throw new Error('Пароль має містити від 8 до 128 символів');
      const users = this.users();
      const user = users.find((u) => u.email === email);
      if (!user) throw new Error('Акаунт із таким email не знайдено');
      const h = await hashPassword(password);
      user.salt = h.salt;
      user.hash = h.hash;
      store.set('users', users);
    },
    logout() {
      store.del('session');
    },
  };

  const safeNext = (v) => (v && /^[a-z]+\.html(\?[A-Za-z0-9=&%_.-]*)?$/i.test(v) ? v : 'account.html');

  /* ================= 6. КАРКАС СТОРІНКИ ================= */

  const setTitle = (t) => { document.title = t + ' | Looma'; };
  const main = (html) => { $('#main').innerHTML = html; };

  function headerHtml() {
    const user = auth.current();
    return (
      '<a class="logo" href="index.html">LOOMA</a>' +
      '<nav class="nav" aria-label="Головне меню">' +
      '<a href="catalog.html">Каталог</a><a href="looks.html">Образи</a>' +
      (user ? '<a href="account.html">Кабінет</a>' : '<a href="auth.html">Вхід</a>') +
      '<a href="checkout.html">Кошик (' + cart.count() + ')</a></nav>'
    );
  }

  const updateHeader = () => { $('#site-header').innerHTML = headerHtml(); };

  function buildShell() {
    const links = Object.keys(INFO_PAGES)
      .map((k) => '<a href="info.html?page=' + k + '">' + INFO_PAGES[k] + '</a>')
      .join('');
    $('#app').innerHTML =
      '<header class="site-header" id="site-header"></header>' +
      '<main class="container" id="main"></main>' +
      '<footer class="site-footer"><nav class="nav" aria-label="Інформація">' + links + '</nav>' +
      '<p>© ' + new Date().getFullYear() + ' Looma</p></footer>';
    updateHeader();
  }

  const priceHtml = (value, old) =>
    '<span class="price"><span class="' + (old > value ? 'sale' : '') + '">' + money(value) + '</span>' +
    (old > value ? '<s class="old">' + money(old) + '</s>' : '') + '</span>';

  function pic(p, n, alt) {
    const svg = 'images/products/' + p.slug + '-' + n + '.svg';
    const src = n === 1 && PHOTOS.indexOf(p.slug) !== -1 ? 'images/products/' + p.slug + '-1.jpg' : svg;
    return '<img src="' + src + '" alt="' + esc(alt == null ? p.title : alt) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + svg + '\'">';
  }

  const card = (p) =>
    '<a class="card" href="product.html?slug=' + encodeURIComponent(p.slug) + '"><div class="frame">' + pic(p, 1) + '</div>' +
    '<h3 class="card-title">' + esc(p.title) + '</h3>' + priceHtml(p.price, p.oldPrice) + '</a>';

  const carousel = (title, list) =>
    '<section><h2>' + title + '</h2><ul class="carousel">' + list.map((p) => '<li>' + card(p) + '</li>').join('') + '</ul></section>';

  const field = (label, name, type, extra) =>
    '<div class="field"><label for="f-' + name + '">' + label + '</label><input class="input" id="f-' + name + '" name="' + name + '" type="' + type + '" ' + (extra || '') + '></div>';

  const options = (map, selected) =>
    Object.keys(map).map((k) => '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + esc(map[k].label || map[k]) + '</option>').join('');

  /* ================= 7. СТОРІНКИ ================= */

  /* ---- Головна (з формою додавання/редагування/видалення товарів у БД) ---- */
  function pageHome() {
    setTitle('Головна');
    main(
      '<div class="stack">' +
      '<img class="hero" src="images/banner.svg" alt="Нова колекція Looma">' +
      '<section class="panel stack" id="admin-panel">' +
      '<div class="row" style="justify-content:space-between;align-items:center;">' +
      '<h2>Керування товарами (MongoDB)</h2>' +
      '<button type="button" class="btn primary" id="open-product-form">+ Додати товар (Ctrl+N)</button>' +
      '</div>' +
      '<form id="product-form" class="st  ack" style="display:none;">' +
      '<input type="hidden" name="id" id="p-id">' +
      '<div class="row">' +
      field('Назва товару', 'title', 'text', 'required maxlength="50" placeholder="Наприклад: Сукня міді"') +
      field('Slug (латиницею)', 'slug', 'text', 'required maxlength="60" placeholder="suknya-midi"') +
      field('Колір', 'color', 'text', 'required maxlength="30" placeholder="бежевий"') +
      '</div>' +
      '<div class="row">' +
      '<div class="field"><label for="f-category">Категорія</label>' +
      '<select class="input" id="f-category" name="category">' + options(CATEGORIES, 'dresses') + '</select></div>' +
      field('Ціна, ₴', 'price', 'number', 'required min="1" step="1"') +
      field('Стара ціна, ₴ (необовʼязково)', 'oldPrice', 'number', 'min="1" step="1"') +
      '<label class="row" style="align-self:flex-end;padding-bottom:8px;"><input type="checkbox" name="isHit" id="f-isHit"> Хіт продажів</label>' +
      '</div>' +
      '<div class="row">' +
      '<button type="submit" class="btn primary" id="p-submit">Додати товар</button>' +
      '<button type="button" class="btn secondary" id="p-cancel" style="display:none;">Скасувати редагування</button>' +
      '</div>' +
      '<p role="alert" id="product-error" class="error"></p>' +
      '<p role="status" id="product-status"></p>' +
      '</form>' +
      '<div class="field"><label for="search-input">Пошук за назвою</label>' +
      '<input class="input" id="search-input" type="search" placeholder="Введіть слово для пошуку…"></div>' +
      '<div class="row" id="color-filter-buttons" aria-label="Фільтр за кольором"></div>' +
      '<div id="product-list"></div>' +
      '</section>' +
      '<div id="home-sections" class="stack"></div>' +
      '<h2>Категорії</h2><ul class="grid">' +
      Object.keys(CATEGORIES).map((id) => '<li class="panel"><a href="catalog.html?category=' + id + '">' + CATEGORIES[id] + '</a></li>').join('') +
      '</ul></div>'
      
    );

  
    const form = $('#product-form');
    const errEl = $('#product-error');
    const statusEl = $('#product-status');
    const listEl = $('#product-list');
    const searchEl = $('#search-input');
    const submitBtn = $('#p-submit');
    const cancelBtn = $('#p-cancel');
    const openFormBtn = $('#open-product-form');
    openFormBtn.addEventListener('click', () => {
      closeForm();
      openForm();
    });

    // Гарячі клавіші: Ctrl+N (відкрити форму), Esc (закрити), Enter (зберегти)
    document.addEventListener('keydown', (event) => {
      const active = document.activeElement;
      const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
      const isFormOpen = form.style.display !== 'none';

      // Ctrl+N: відкрити форму додавання (лише якщо форма ще не відкрита і користувач не друкує)
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        if (isFormOpen || isTyping) return;
        event.preventDefault();
        closeForm();
        openForm();
        return;
      }

      // Esc: закрити форму без збереження
      if (event.key === 'Escape' && isFormOpen) {
        event.preventDefault();
        closeForm();
        return;
      }

      // Enter: зберегти форму, якщо фокус усередині неї
      if (event.key === 'Enter' && isFormOpen && form.contains(active)) {
        if (active.tagName === 'BUTTON' || active.type === 'checkbox') return;
        event.preventDefault();
        form.requestSubmit();
      }
    });

    function openForm() {
      form.style.display = 'flex';
      openFormBtn.style.display = 'none';
      const firstInput = form.elements.title;
      if (firstInput) firstInput.focus();
    }

    function closeForm() {
      form.reset();
      $('#p-id').value = '';
      submitBtn.textContent = 'Додати товар';
      cancelBtn.style.display = 'none';
      form.style.display = 'none';
      openFormBtn.style.display = 'inline-block';
      showError('');
    }
    const colorBtnsEl = $('#color-filter-buttons');
    let selectedColor = '';
    let allColors = getUniqueColors(PRODUCTS);

    // Малює кнопки фільтра за кольором над списком товарів
    function renderColorButtons() {
      const buttons = ['']
        .concat(allColors)
        .map((c) => {
          const isActive = c === selectedColor;
          const label = c === '' ? 'Усі кольори' : esc(c);
          const cls = isActive ? 'btn primary' : 'btn secondary';
          return '<button type="button" class="' + cls + '" data-filter-color="' + esc(c) + '">' + label + '</button>';
        })
        .join('');
      colorBtnsEl.innerHTML = buttons;
    }

    // Завантажує з MongoDB товари обраного кольору та оновлює список
    async function applyColorFilter(color) {
      selectedColor = color;
      renderColorButtons();
      showError('');
      listEl.innerHTML = '<p>Завантаження…</p>';
      const res = await window.api.productsByColor(color);
      if (!res.ok) {
        listEl.innerHTML = '';
        showError(res.error || 'Не вдалося відфільтрувати товари за кольором');
        return;
      }
      PRODUCTS = Array.isArray(res.data) ? res.data : [];
      renderList();
      renderHomeSections();
    }

    const showError = (msg) => {
      errEl.textContent = msg || '';
    };

    function resetForm() {
      form.reset();
      $('#p-id').value = '';
      submitBtn.textContent = 'Додати товар';
      cancelBtn.style.display = 'none';
      showError('');
    }

    function renderHomeSections() {
      $('#home-sections').innerHTML =
        carousel('Хіти', PRODUCTS.filter((p) => p.isHit)) +
        carousel('Знижки', PRODUCTS.filter((p) => p.oldPrice));
    }

    function renderList() {
      const filtered = searchRecords(PRODUCTS, searchEl.value);
      if (filtered.length === 0) {
        listEl.innerHTML = '<p class="muted">Товарів не знайдено.</p>';
        return;
      }
      listEl.innerHTML =
        '<ul class="stack">' +
        filtered.map((p) =>
          '<li class="row" style="justify-content:space-between;border-bottom:1px solid #CFCCC4;padding:8px 0;">' +
          '<div><strong>' + esc(p.title) + '</strong> (' + esc(CATEGORIES[p.category] || p.category) + ', ' + esc(p.color) + ') — ' + priceHtml(p.price, p.oldPrice) + '</div>' +
          '<div class="row">' +
          '<button type="button" class="btn secondary" data-edit-id="' + esc(p.id) + '">Редагувати</button>' +
          '<button type="button" class="btn secondary" data-del-id="' + esc(p.id) + '">Видалити</button>' +
          '</div></li>'
        ).join('') +
        '</ul>';
    }

    async function refreshProducts() {
      listEl.innerHTML = '<p>Завантаження…</p>';
      try {
        await loadProducts();
        allColors = getUniqueColors(PRODUCTS);
        if (selectedColor && !allColors.includes(selectedColor)) {
          selectedColor = '';
        }
        renderColorButtons();
        if (selectedColor) {
          await applyColorFilter(selectedColor);
          return;
        }
        renderList();
        renderHomeSections();
      } catch (err) {
        listEl.innerHTML = '';
        showError(err.message);
      }
    }

    searchEl.addEventListener('input', renderList);
    colorBtnsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter-color]');
      if (!btn) return;
      applyColorFilter(btn.dataset.filterColor);
    });
    cancelBtn.addEventListener('click', closeForm());

    listEl.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-id]');
      if (editBtn) {
        openForm();
        const p = PRODUCTS.find((item) => item.id === editBtn.dataset.editId);
        if (!p) return;
        $('#p-id').value = p.id;
        form.elements.title.value = p.title;
        form.elements.slug.value = p.slug;
        form.elements.color.value = p.color;
        form.elements.category.value = p.category;
        form.elements.price.value = p.price;
        form.elements.oldPrice.value = p.oldPrice != null ? p.oldPrice : '';
        form.elements.isHit.checked = Boolean(p.isHit);
        submitBtn.textContent = 'Зберегти зміни';
        cancelBtn.style.display = 'inline-block';
        showError('');
        statusEl.textContent = '';
        return;
      }

      const delBtn = e.target.closest('[data-del-id]');
      if (delBtn) {
        const id = delBtn.dataset.delId;
        if (!confirm('Видалити запис?')) return;
        showError('');
        statusEl.textContent = 'Завантаження…';
        const res = await window.api.productsDelete(id);
        statusEl.textContent = '';
        if (!res.ok) {
          showError(res.error || 'Не вдалося видалити товар');
          return;
        }
        if ($('#p-id').value === id) closeForm();
        await refreshProducts();
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError('');
      statusEl.textContent = '';

      const id = $('#p-id').value.trim();
      const rawOldPrice = form.elements.oldPrice.value.trim();
      const payload = {
        title: form.elements.title.value.trim(),
        slug: form.elements.slug.value.trim(),
        category: form.elements.category.value,
        color: form.elements.color.value.trim(),
        price: Number(form.elements.price.value),
        oldPrice: rawOldPrice === '' ? null : Number(rawOldPrice),
        out: [],
        pairsWith: [],
        isHit: form.elements.isHit.checked
      };

      const validationErrors = validateRecord(payload);
      if (validationErrors.length > 0) {
        showError(validationErrors.join('; '));
        return;
      }

      submitBtn.disabled = true;
      statusEl.textContent = 'Завантаження…';
      try {
        const res = id
          ? await window.api.productsUpdate(id, payload)
          : await window.api.productsCreate(payload);

        if (!res.ok) {
          showError(res.error || 'Помилка збереження');
          return;
        }
        resetForm();
        statusEl.textContent = id ? 'Товар оновлено.' : 'Товар додано.';
        await refreshProducts();
      } finally {
        submitBtn.disabled = false;
        if (statusEl.textContent === 'Завантаження…') statusEl.textContent = '';
      }
    });

    openFormBtn.addEventListener('click', () => {
      closeForm();
      openForm();
    });

    // Гарячі клавіші: Ctrl+N (відкрити форму), Esc (закрити), Enter (зберегти)
    document.addEventListener('keydown', (event) => {
      const active = document.activeElement;
      const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
      const isFormOpen = form.style.display !== 'none';

      // Ctrl+N: відкрити форму додавання (лише якщо форма закрита і користувач не друкує)
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        if (isFormOpen || isTyping) return;
        event.preventDefault();
        closeForm();
        openForm();
        return;
      }

      // Esc: закрити форму без збереження
      if (event.key === 'Escape' && isFormOpen) {
        event.preventDefault();
        closeForm();
        return;
      }

      // Enter: зберегти форму, якщо фокус усередині неї
      if (event.key === 'Enter' && isFormOpen && form.contains(active)) {
        if (active.tagName === 'BUTTON' || active.type === 'checkbox') return;
        event.preventDefault();
        form.requestSubmit();
      }
    });

    renderColorButtons();
    renderList();
    renderHomeSections();

  }

  /* ---- Каталог ---- */
  function pageCatalog() {
    setTitle('Каталог');
    const PER_PAGE = 8;
    const cat = params.get('category') || '';
    const st = { category: has(CATEGORIES, cat) ? cat : '', size: '', color: '', sort: 'popular', page: 1 };
    const colors = PRODUCTS.map((p) => p.color).filter((c, i, a) => a.indexOf(c) === i);
    const sel = (name, label, all, items, value) =>
      '<select name="' + name + '" aria-label="' + label + '"><option value="">' + all + '</option>' +
      items.map((it) => '<option value="' + it[0] + '"' + (it[0] === value ? ' selected' : '') + '>' + esc(it[1]) + '</option>').join('') + '</select>';

    main(
      '<div class="stack"><h1>Каталог</h1><div class="row" id="filters">' +
      sel('category', 'Категорія', 'Усі категорії', Object.keys(CATEGORIES).map((k) => [k, CATEGORIES[k]]), st.category) +
      sel('size', 'Розмір', 'Усі розміри', SIZES.map((s) => [s, s]), '') +
      sel('color', 'Колір', 'Усі кольори', colors.map((c) => [c, c]), '') +
      '<label>Сортування <select name="sort">' +
      '<option value="popular">Популярні</option><option value="new">Новинки</option>' +
      '<option value="price-asc">Спочатку дешевші</option><option value="price-desc">Спочатку дорожчі</option></select></label>' +
      '</div><div id="results"></div></div>'
    );

    function renderResults() {
      const list = PRODUCTS.filter((p) =>
        (!st.category || p.category === st.category) && (!st.color || p.color === st.color) && (!st.size || inStock(p, st.size)));
      if (st.sort === 'popular') list.sort((a, b) => Number(b.isHit) - Number(a.isHit));
      if (st.sort === 'new') list.reverse();
      if (st.sort === 'price-asc') list.sort((a, b) => a.price - b.price);
      if (st.sort === 'price-desc') list.sort((a, b) => b.price - a.price);

      const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
      st.page = Math.min(st.page, pages);
      const slice = list.slice((st.page - 1) * PER_PAGE, st.page * PER_PAGE);
      $('#results').innerHTML =
        (list.length === 0 ? '<p>За цими фільтрами нічого не знайдено.</p>' : '') +
        '<ul class="grid">' + slice.map((p) => '<li>' + card(p) + '</li>').join('') + '</ul>' +
        (pages > 1
          ? '<nav aria-label="Сторінки каталогу"><button class="btn secondary" data-page="' + (st.page - 1) + '"' + (st.page <= 1 ? ' disabled' : '') + '>Назад</button> ' +
            st.page + ' з ' + pages + ' <button class="btn secondary" data-page="' + (st.page + 1) + '"' + (st.page >= pages ? ' disabled' : '') + '>Далі</button></nav>'
          : '');
    }

    $('#filters').addEventListener('change', (e) => {
      st[e.target.name] = e.target.value;
      st.page = 1;
      renderResults();
    });
    $('#results').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page]');
      if (btn && !btn.disabled) {
        st.page = Number(btn.dataset.page);
        renderResults();
      }
    });
    renderResults();
  }

  /* ---- Сторінка товару ---- */
  function pageProduct() {
    const p = getProduct(params.get('slug') || '');
    if (!p) {
      setTitle('Товар не знайдено');
      main('<p>Товар не знайдено. <a href="catalog.html">До каталогу</a></p>');
      return;
    }
    setTitle(p.title);
    const user = auth.current();
    const rec = recommendSize(profile.get(user && user.email).measurements);
    const photo = PHOTOS.indexOf(p.slug) !== -1;
    const gallery = photo
      ? [{ src: 'images/products/' + p.slug + '-1.jpg', fb: 'images/products/' + p.slug + '-1.svg' }]
      : [1, 2].map((n) => ({ src: 'images/products/' + p.slug + '-' + n + '.svg', fb: 'images/products/' + p.slug + '-' + n + '.svg' }));

    main(
      '<div class="stack"><div class="columns"><div>' +
      '<div class="frame"><img id="main-img" src="' + gallery[0].src + '" alt="' + esc(p.title) + '" onerror="this.onerror=null;this.src=\'' + gallery[0].fb + '\'"></div>' +
      '<div class="thumbs">' + gallery.map((g, i) =>
        '<button type="button" data-src="' + g.src + '" data-fb="' + g.fb + '" aria-label="Фото ' + (i + 1) + '" aria-pressed="' + (i === 0) + '">' +
        '<img src="' + g.src + '" alt="" onerror="this.onerror=null;this.src=\'' + g.fb + '\'"></button>').join('') + '</div></div>' +
      '<div class="stack"><h1>' + esc(p.title) + '</h1><p>Демонстраційний опис товару.</p>' + priceHtml(p.price, p.oldPrice) +
      '<fieldset class="sizes"><legend>Розмір</legend>' + SIZES.map((s) =>
        '<label class="size"><input type="radio" name="size" value="' + s + '"' + (inStock(p, s) ? '' : ' disabled') + '><span>' + s + '</span></label>').join('') + '</fieldset>' +
      (rec ? '<p>Ваш рекомендований розмір: <strong>' + rec + '</strong></p>' : '') +
      '<button type="button" class="linkbtn" id="open-chart">Таблиця розмірів</button>' +
      '<div class="row"><button type="button" class="btn primary" id="add" disabled>Оберіть розмір</button>' +
      '<button type="button" class="btn secondary" id="fav"></button></div>' +
      '<p role="status" id="status"></p>' +
      '<details><summary>Догляд</summary><ul>' + CARE.map((c) => '<li>' + c + '</li>').join('') + '</ul></details></div></div>' +
      carousel('З чим поєднувати', pairingsFor(p)) +
      '<section><h2>Відгуки</h2><p class="muted">Відгуків ще немає.</p></section>' +
      '<dialog id="chart"><div class="modal-head"><h2>Таблиця розмірів</h2><button type="button" id="close-chart" aria-label="Закрити">✕</button></div>' +
      '<img src="images/size-chart.svg" alt="XS: 84-64-90, S: 88-68-94, M: 94-74-100, L: 100-80-106 см"></dialog></div>'
    );

    let size = null;
    const addBtn = $('#add');
    const favBtn = $('#fav');
    const drawFav = () => {
      const on = favorites.has(p.slug);
      favBtn.textContent = on ? '♥ В обраному' : '♡ В обране';
      favBtn.setAttribute('aria-pressed', String(on));
    };
    drawFav();

    $$('input[name=size]').forEach((r) =>
      r.addEventListener('change', () => {
        size = r.value;
        addBtn.disabled = false;
        addBtn.textContent = 'У кошик';
        $('#status').textContent = '';
      }));
    addBtn.addEventListener('click', () => {
      if (!size) return;
      cart.add(p.slug, size);
      updateHeader();
      $('#status').textContent = 'Додано в кошик.';
    });
    favBtn.addEventListener('click', () => { favorites.toggle(p.slug); drawFav(); });
    $$('.thumbs button').forEach((b) =>
      b.addEventListener('click', () => {
        const img = $('#main-img');
        img.onerror = () => { img.onerror = null; img.src = b.dataset.fb; };
        img.src = b.dataset.src;
        $$('.thumbs button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      }));
    $('#open-chart').addEventListener('click', () => $('#chart').showModal());
    $('#close-chart').addEventListener('click', () => $('#chart').close());
  }

  /* ---- Образи ---- */
  function pageLooks() {
    setTitle('Образи');
    const lookHtml = (look) => {
      const items = (look.items || []).map(getProduct).filter(Boolean);
      const full = items.reduce((s, p) => s + p.price, 0);
      const disc = look.discount > 1 ? look.discount / 100 : look.discount;
      const bundle = full - Math.round(full * disc);
      return (
        '<section class="panel stack look" data-look="' + look.slug + '"><h2>' + esc(look.title) + '</h2>' +
        items.map((p) =>
          '<div class="row" data-slug="' + p.slug + '"><a href="product.html?slug=' + p.slug + '">' + esc(p.title) + '</a>' + priceHtml(p.price) +
          '<select aria-label="Розмір: ' + esc(p.title) + '"><option value="" selected disabled>Розмір</option>' +
          SIZES.map((s) => '<option value="' + s + '"' + (inStock(p, s) ? '' : ' disabled') + '>' + s + '</option>').join('') + '</select>' +
          '<button type="button" class="btn secondary" data-act="one" disabled>Купити окремо</button></div>').join('') +
        '<div class="row"><strong>Комплектом:</strong>' + priceHtml(bundle, full) +
        '<button type="button" class="btn primary" data-act="all" disabled>Додати комплект</button></div><p role="status" class="status"></p></section>'
      );
    };
    main('<div class="stack"><h1>Образи та капсули</h1>' + (LOOKS.length ? LOOKS.map(lookHtml).join('') : '<p class="muted">Образів ще немає.</p>') + '</div>');

    $$('.look').forEach((sec) => {
      const rows = $$('[data-slug]', sec);
      const allBtn = $('[data-act=all]', sec);
      const note = $('.status', sec);
      const chosen = (row) => $('select', row).value;

      sec.addEventListener('change', (e) => {
        const row = e.target.closest('[data-slug]');
        if (row) $('[data-act=one]', row).disabled = !chosen(row);
        allBtn.disabled = !rows.every(chosen);
        note.textContent = '';
      });
      sec.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn || btn.disabled) return;
        if (btn.dataset.act === 'one') {
          const row = btn.closest('[data-slug]');
          cart.add(row.dataset.slug, chosen(row));
          note.textContent = 'Додано в кошик.';
        } else {
          rows.forEach((row) => cart.add(row.dataset.slug, chosen(row)));
          note.textContent = 'Комплект додано в кошик.';
        }
        updateHeader();
      });
    });
  }

  /* ---- Кошик та оформлення ---- */
  function pageCheckout() {
    setTitle('Кошик');
    if (cart.get().length === 0) {
      main('<p>Кошик порожній. <a href="catalog.html">Перейти в каталог</a></p>');
      return;
    }
    const user = auth.current();
    const prof = profile.get(user && user.email);

    main(
      '<div class="columns"><section class="stack"><h1>Кошик</h1><div id="lines" class="stack"></div>' +
      '<form id="promo-form" class="stack">' + field('Промокод', 'promo', 'text', 'autocomplete="off"') +
      '<button type="submit" class="btn secondary">Застосувати</button><p role="status" id="promo-msg"></p></form></section>' +
      '<form id="order-form" class="panel stack"><h2>Оформлення</h2>' +
      field("Ім'я та прізвище", 'name', 'text', 'autocomplete="name" required maxlength="100" value="' + esc(prof.name) + '"') +
      field('Телефон', 'phone', 'tel', 'autocomplete="tel" required placeholder="+380XXXXXXXXX" pattern="\\+380[0-9]{9}" value="' + esc(prof.phone) + '"') +
      '<label>Доставка <select name="method" id="method">' + options(DELIVERY, 'nova-poshta') + '</select></label>' +
      field('Місто', 'city', 'text', 'required maxlength="100"') +
      '<div class="field"><label for="f-branch" id="branch-label">Відділення або поштомат</label><input class="input" id="f-branch" name="branch" required maxlength="100"></div>' +
      '<label>Оплата <select name="payment" id="payment">' + options(PAYMENTS, 'card') + '</select></label>' +
      '<div id="totals"></div><p role="alert" id="order-error" class="error"></p>' +
      '<button type="submit" class="btn primary">Підтвердити замовлення</button><p class="muted">Демо-режим: гроші не списуються.</p></form></div>'
    );

    const method = () => $('#method').value;
    const promoCode = () => store.get('promo', '');

    function renderLines() {
      $('#lines').innerHTML = cart.get().map((i) => {
        const p = getProduct(i.slug);
        if (!p) return '';
        const attrs = 'data-slug="' + i.slug + '" data-size="' + i.size + '"';
        return (
          '<article class="cart-line">' + pic(p, 1) + '<div><h3>' + esc(p.title) + '</h3><p>Розмір: ' + i.size + '</p>' + priceHtml(p.price * i.qty) +
          '<div><button type="button" ' + attrs + ' data-act="dec" aria-label="Менше"' + (i.qty <= 1 ? ' disabled' : '') + '>−</button> ' + i.qty +
          ' <button type="button" ' + attrs + ' data-act="inc" aria-label="Більше">+</button> ' +
          '<button type="button" ' + attrs + ' data-act="del">Видалити</button></div></div></article>'
        );
      }).join('');
    }

    function renderTotals() {
      const t = calc(cart.get(), method(), promoCode());
      $('#totals').innerHTML =
        '<div>Товари: ' + money(t.subtotal) + '</div><div>Знижка: ' + money(t.discount) + '</div>' +
        '<div>Доставка: ' + money(t.shipping) + '</div><strong>Разом: ' + money(t.total) + '</strong>';
    }

    const refresh = () => { renderLines(); renderTotals(); updateHeader(); };

    $('#lines').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const slug = btn.dataset.slug;
      const size = btn.dataset.size;
      const line = cart.get().find((i) => i.slug === slug && i.size === size);
      if (btn.dataset.act === 'del') cart.remove(slug, size);
      if (line && btn.dataset.act === 'inc') cart.setQty(slug, size, line.qty + 1);
      if (line && btn.dataset.act === 'dec') cart.setQty(slug, size, line.qty - 1);
      if (cart.get().length === 0) return pageCheckout();
      refresh();
    });

    $('#promo-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('#f-promo').value.trim();
      if (promoRate(code) > 0) {
        store.set('promo', code);
        $('#promo-msg').textContent = 'Промокод застосовано.';
      } else {
        $('#promo-msg').textContent = 'Такого коду немає.';
      }
      renderTotals();
    });

    $('#method').addEventListener('change', () => {
      $('#branch-label').textContent = method() === 'nova-poshta' ? 'Відділення або поштомат' : 'Поштовий індекс';
      renderTotals();
    });

    $('#order-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const items = cart.get();
      if (items.length === 0) return;
      const f = e.target;
      const val = (n) => f.elements[n].value.trim();
      const t = calc(items, method(), promoCode());
      const idBytes = crypto.getRandomValues(new Uint8Array(4));
      const order = {
        id: hex(idBytes).toUpperCase(),
        createdAt: new Date().toISOString(),
        email: user ? user.email : null,
        items: items,
        subtotal: t.subtotal, discount: t.discount, shipping: t.shipping, total: t.total,
        status: $('#payment').value === 'cod' ? 'new' : 'awaiting-payment',
        delivery: { method: method(), city: val('city'), branch: val('branch') },
        customer: { name: val('name'), phone: val('phone') },
        payment: $('#payment').value,
      };
      orders.add(order);
      cart.clear();
      store.del('promo');
      location.href = 'success.html?id=' + encodeURIComponent(order.id);
    });

    refresh();
  }

  /* ---- Дякуємо за замовлення ---- */
  function pageSuccess() {
    setTitle('Дякуємо за замовлення');
    const order = orders.byId(params.get('id') || '');
    main(
      '<div class="stack"><h1>Дякуємо за замовлення</h1>' +
      (order
        ? '<p>Номер: ' + esc(order.id) + '</p><p>' + (order.status === 'awaiting-payment' ? 'Замовлення очікує на оплату.' : 'Замовлення прийнято.') + '</p>'
        : '<p>Замовлення не знайдено в цьому браузері.</p>') +
      '<a href="catalog.html">Повернутися в каталог</a></div>'
    );
  }

  /* ---- Кабінет ---- */
  function pageAccount() {
    const user = auth.current();
    if (!user) {
      location.replace('auth.html?next=account.html');
      return;
    }
    setTitle('Кабінет');
    const prof = profile.get(user.email);
    const myOrders = orders.all().filter((o) => o.email === user.email);
    const favs = favorites.get().map(getProduct).filter(Boolean);
    const num = (key, label) => field(label, key, 'number', 'min="0" value="' + (prof.measurements[key] || '') + '"');

    main(
      '<div class="stack"><div class="row" style="justify-content:space-between"><h1>Кабінет</h1><button type="button" class="btn secondary" id="logout">Вийти</button></div>' +
      '<p>Ви увійшли як <strong>' + esc(user.name) + '</strong> (' + esc(user.email) + ')</p>' +
      '<div class="columns"><section class="panel stack"><h2>Профіль</h2>' +
      field("Ім'я", 'name', 'text', 'maxlength="100" value="' + esc(prof.name) + '"') +
      field('Телефон', 'phone', 'tel', 'value="' + esc(prof.phone) + '"') + '</section>' +
      '<section class="panel stack"><h2>Параметри фігури</h2>' +
      num('bust', 'Обхват грудей, см') + num('waist', 'Обхват талії, см') + num('hips', 'Обхват стегон, см') + '<p id="rec"></p></section></div>' +
      '<h2>Замовлення</h2>' +
      (myOrders.length ? '<ul>' + myOrders.map((o) => '<li>№' + esc(o.id) + ': ' + money(o.total) + '</li>').join('') + '</ul>' : '<p>Замовлень ще немає.</p>') +
      '<h2>Обране</h2>' +
      (favs.length ? '<ul>' + favs.map((p) => '<li><a href="product.html?slug=' + p.slug + '">' + esc(p.title) + '</a></li>').join('') + '</ul>' : '<p>Тут поки порожньо.</p>') +
      '</div>'
    );

    const drawRec = () => {
      const s = recommendSize(prof.measurements);
      $('#rec').textContent = s ? 'Рекомендований розмір: ' + s : 'Вкажіть мірки в межах таблиці розмірів.';
    };
    drawRec();

    $('#f-name').addEventListener('input', (e) => { prof.name = e.target.value; profile.set(user.email, prof); });
    $('#f-phone').addEventListener('input', (e) => { prof.phone = e.target.value; profile.set(user.email, prof); });
    ['bust', 'waist', 'hips'].forEach((k) =>
      $('#f-' + k).addEventListener('input', (e) => {
        const n = Number(e.target.value);
        if (n > 0) prof.measurements[k] = n;
        else delete prof.measurements[k];
        profile.set(user.email, prof);
        drawRec();
      }));
    $('#logout').addEventListener('click', () => { auth.logout(); location.href = 'index.html'; });
  }

  /* ---- Вхід, реєстрація, відновлення пароля ---- */
  function pageAuth() {
    setTitle('Вхід');
    const next = safeNext(params.get('next'));
    const titles = { login: 'Вхід', register: 'Реєстрація', forgot: 'Відновлення пароля' };
    let mode = 'login';

    function render() {
      const fields =
        (mode === 'register' ? field("Ім'я", 'name', 'text', 'autocomplete="name" maxlength="100"') : '') +
        field('Email', 'email', 'email', 'autocomplete="email" required') +
        (mode === 'forgot'
          ? field('Новий пароль', 'password', 'password', 'autocomplete="new-password" required minlength="8" maxlength="128"')
          : field('Пароль', 'password', 'password', 'autocomplete="' + (mode === 'register' ? 'new-password' : 'current-password') + '" required maxlength="128"' + (mode === 'register' ? ' minlength="8"' : '')));
      main(
        '<div class="stack narrow"><h1>' + titles[mode] + '</h1><form id="auth-form" class="stack">' + fields +
        '<p role="alert" id="auth-error" class="error"></p><p role="status" id="auth-notice"></p>' +
        '<button type="submit" class="btn primary">' + titles[mode] + '</button></form>' +
        '<div class="row">' + Object.keys(titles).filter((m) => m !== mode)
          .map((m) => '<button type="button" class="linkbtn" data-mode="' + m + '">' + titles[m] + '</button>').join('') + '</div></div>'
      );

      $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; render(); }));

      $('#auth-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        const btn = $('button[type=submit]', e.target);
        btn.disabled = true;
        $('#auth-error').textContent = '';
        try {
          if (mode === 'register') await auth.register(f.name.value, f.email.value, f.password.value);
          else if (mode === 'login') await auth.login(f.email.value, f.password.value);
          else await auth.resetPassword(f.email.value, f.password.value);

          if (mode === 'forgot') {
            $('#auth-notice').textContent = 'Пароль змінено. Тепер можна увійти.';
            btn.disabled = false;
          } else {
            location.href = next;
          }
        } catch (err) {
          $('#auth-error').textContent = err.message || 'Помилка';
          btn.disabled = false;
        }
      });
    }
    render();
  }

  /* ---- Інформаційні сторінки ---- */
  function pageInfo() {
    const key = params.get('page') || '';
    if (!has(INFO_PAGES, key)) {
      setTitle('Сторінку не знайдено');
      main('<p>Сторінку не знайдено. <a href="index.html">На головну</a></p>');
      return;
    }
    setTitle(INFO_PAGES[key]);
    main('<article><h1>' + INFO_PAGES[key] + '</h1><p>Текст сторінки ще не додано.</p></article>');
  }

  /* ================= 8. ЗАПУСК ================= */

  const PAGES = {
    home: pageHome, catalog: pageCatalog, product: pageProduct, looks: pageLooks, checkout: pageCheckout,
    success: pageSuccess, account: pageAccount, auth: pageAuth, info: pageInfo,
  };

  async function start() {
    buildShell();
    const render = PAGES[document.body.dataset.page];
    if (!render) return main('<p>Сторінку не знайдено. <a href="index.html">На головну</a></p>');

    main('<p>Завантаження…</p>');
    try {
      await Promise.all([loadProducts(), loadLooks()]);
      render();
    } catch (err) {
      console.error(err);
      main('<p class="error">' + esc(err.message || 'Щось пішло не так.') + '</p>');
    }
  }

  window.addEventListener('storage', updateHeaderSafe);
  function updateHeaderSafe() {
    if ($('#site-header')) updateHeader();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();