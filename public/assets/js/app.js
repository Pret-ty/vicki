/**
 * Vicky's Food Express — Logique front-end connectée à l'API Node.js (/api/*).
 * Conserve un repli localStorage pour fonctionner même sans serveur démarré.
 */

const VICKY_CONFIG = {
  whatsappPhone: '2290161244973',
  whatsappDisplay: '01 61 24 49 73',
  storageKeys: {
    dishes: 'vicky_dishes_v1',
    cart: 'vicky_cart_v1',
    client: 'vicky_client_v1',
    favoriteDishes: 'vicky_favorite_dishes_v1',
    previousMenu: 'vicky_previous_menu_v1',
  },
};

const DEFAULT_DISHES = [];

const DEFAULT_CART = {};

let dishesCache = null;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function getDishes() {
  if (Array.isArray(dishesCache)) return dishesCache;
  const stored = readJson(VICKY_CONFIG.storageKeys.dishes, null);
  if (Array.isArray(stored)) return stored;
  writeJson(VICKY_CONFIG.storageKeys.dishes, DEFAULT_DISHES);
  return [...DEFAULT_DISHES];
}

function saveDishesLocal(dishes) {
  dishesCache = dishes;
  writeJson(VICKY_CONFIG.storageKeys.dishes, dishes);
}

async function fetchDishesFromApi(includeAll = false) {
  if (window.location.protocol === 'file:') return getDishes();
  try {
    const url = includeAll ? '/api/dishes?all=true' : '/api/dishes';
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) return getDishes();
    const data = await res.json();
    if (Array.isArray(data.dishes)) {
      saveDishesLocal(data.dishes);
      return data.dishes;
    }
  } catch {
    // Repli silencieux sur le cache local si le serveur n'est pas joignable
  }
  return getDishes();
}

function getCart() {
  const stored = readJson(VICKY_CONFIG.storageKeys.cart, null);
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) return stored;
  writeJson(VICKY_CONFIG.storageKeys.cart, DEFAULT_CART);
  return { ...DEFAULT_CART };
}

function saveCart(cart) {
  writeJson(VICKY_CONFIG.storageKeys.cart, cart);
  syncCartIndicators();
}

function formatPrice(amount) {
  return Number(amount || 0).toLocaleString('fr-FR') + ' FCFA';
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function getCartTotals() {
  const cart = getCart();
  const dishes = getDishes();
  const dishMap = new Map(dishes.map((d) => [d.id, d]));

  let count = 0;
  let subtotal = 0;
  const items = [];

  for (const [id, qty] of Object.entries(cart)) {
    const q = Math.max(0, Number(qty) || 0);
    if (q <= 0) continue;
    const dish = dishMap.get(id);
    if (!dish) continue;
    count += q;
    subtotal += q * dish.price;
    items.push({ dish, qty: q, lineTotal: q * dish.price });
  }

  return { count, subtotal, total: subtotal, items };
}

function syncCartIndicators() {
  const { count, subtotal } = getCartTotals();
  const badge = document.getElementById('cart-badge');
  if (badge) badge.textContent = String(count);

  const floatingLabel = document.getElementById('floating-cart-label');
  if (floatingLabel) floatingLabel.textContent = 'Voir mon panier (' + count + ')';

  const floatingTotal = document.getElementById('floating-cart-total');
  if (floatingTotal) floatingTotal.textContent = formatPrice(subtotal);
}

function toggleMenu() {
  const nav = document.getElementById('mobile-nav-menu');
  const btn = document.getElementById('menu-toggle');
  const icon = document.getElementById('menu-icon');
  if (!nav || !btn || !icon) return;

  const isHidden = nav.classList.contains('hidden');
  if (isHidden) {
    nav.classList.remove('hidden');
    btn.setAttribute('aria-expanded', 'true');
    icon.textContent = 'close';
  } else {
    nav.classList.add('hidden');
    btn.setAttribute('aria-expanded', 'false');
    icon.textContent = 'menu';
  }
}

/* =========================================================
 * Page : Carte & Menus (carte.html)
 * ========================================================= */
let currentCategory = 'tous';

function switchTab(target) {
  const tabJour = document.getElementById('tab-jour');
  const tabSem = document.getElementById('tab-semaine');
  const panelJour = document.getElementById('panel-jour');
  const panelSem = document.getElementById('panel-semaine');
  if (!tabJour || !tabSem || !panelJour || !panelSem) return;

  const activeCls = 'px-gutter-md py-gutter-sm rounded-full bg-light-primary text-light-on-primary transition-colors duration-state-change ease-state-change';
  const inactiveCls = 'px-gutter-md py-gutter-sm rounded-full text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change';

  if (target === 'jour') {
    tabJour.setAttribute('aria-selected', 'true');
    tabSem.setAttribute('aria-selected', 'false');
    tabJour.className = activeCls;
    tabSem.className = inactiveCls;
    panelJour.removeAttribute('hidden');
    panelSem.setAttribute('hidden', '');
  } else {
    tabSem.setAttribute('aria-selected', 'true');
    tabJour.setAttribute('aria-selected', 'false');
    tabSem.className = activeCls;
    tabJour.className = inactiveCls;
    panelSem.removeAttribute('hidden');
    panelJour.setAttribute('hidden', '');
  }
}

function filterCategory(cat, btn) {
  currentCategory = cat;
  document.querySelectorAll('.cat-chip').forEach((chip) => {
    chip.className = 'cat-chip px-gutter-md py-gutter-xs rounded-full bg-light-surface-container text-light-on-surface-variant font-body text-label-md';
  });
  if (btn) {
    btn.className = 'cat-chip px-gutter-md py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-md';
  }
  document.querySelectorAll('.dish-card').forEach((card) => {
    if (cat === 'tous' || card.dataset.category === cat) {
      card.classList.remove('hidden');
    } else {
      card.classList.add('hidden');
    }
  });
}

function addDish(dishId) {
  const cart = getCart();
  cart[dishId] = Math.min(20, (Number(cart[dishId]) || 0) + 1);
  saveCart(cart);

  const toast = document.getElementById('cart-toast');
  const dish = getDishes().find((d) => d.id === dishId);
  if (toast && dish) {
    toast.textContent = (dish.shortName || dish.name) + ' ajouté au panier';
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('hidden'), 2000);
  }
}

function renderCarteDishes() {
  const dailyList = document.getElementById('daily-dish-list');
  const weeklyList = document.getElementById('weekly-dish-list');
  if (!dailyList || !weeklyList) return;

  const dishes = getDishes();
  const dailyDishes = dishes.filter((d) => d.period !== 'Semaine' && d.active);
  const weeklyDishes = dishes.filter((d) => d.period === 'Semaine');

  const countChip = document.getElementById('chip-all-count');
  if (countChip) {
    countChip.textContent = 'Tous (' + dailyDishes.length + ')';
  }

  if (dailyDishes.length === 0) {
    dailyList.innerHTML =
      '<div class="bg-light-surface-container-low rounded-lg border border-light-outline-variant/40 p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">' +
      "Aucun plat n'est activé pour le moment. Revenez bientôt ou contactez Vicky sur WhatsApp." +
      '</div>';
  } else {
    dailyList.innerHTML = dailyDishes.map((dish) => buildDishCardHtml(dish, 'Ajouter')).join('');
  }

  if (weeklyDishes.length === 0) {
    weeklyList.innerHTML =
      '<div class="bg-light-surface-container-low rounded-lg border border-light-outline-variant/40 p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">' +
      'Aucun plat programmé pour la semaine pour le moment.' +
      '</div>';
  } else {
    weeklyList.innerHTML = weeklyDishes.map((dish) => buildDishCardHtml(dish, 'Réserver')).join('');
  }
  filterCategory(currentCategory, document.querySelector('.cat-chip[data-cat="' + currentCategory + '"]'));
}

function buildDishCardHtml(dish, actionLabel) {
  const dishImages = Array.isArray(dish.images) && dish.images.length
    ? dish.images
    : [dish.image || 'assets/images/logo-violet.png'];
  const imagesHtml = dishImages.length > 1
    ? '<div class="grid grid-cols-2 gap-px">' + dishImages.map((src) =>
        '<img src="' + escapeHtml(src) + '" alt="' + escapeHtml(dish.alt || dish.name) + '" class="w-full h-44 object-cover">'
      ).join('') + '</div>'
    : '<img src="' + escapeHtml(dishImages[0]) + '" alt="' + escapeHtml(dish.alt || dish.name) + '" class="w-full h-44 object-cover">';
  const badgeCls =
    dish.badge === 'Menu du jour'
      ? 'bg-light-secondary-container text-light-on-secondary-container'
      : 'bg-light-surface-variant text-light-on-surface-variant';

  return (
    '<article data-category="' + escapeHtml(dish.category || 'local') + '" data-component-id="card-action" data-component-type="card" data-component-variant="action" class="dish-card bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/40 overflow-hidden flex flex-col">' +
      imagesHtml +
      '<div class="p-gutter-lg flex flex-col gap-gutter-sm">' +
        '<header class="flex items-start justify-between gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<span class="inline-flex w-fit px-gutter-sm py-gutter-xs rounded-full ' + badgeCls + ' font-body text-label-sm" data-design-text-token="label-sm">' + escapeHtml(dish.badge || dish.period) + '</span>' +
            '<h2 class="font-headline text-title-lg text-light-on-surface" data-design-text-token="title-lg">' + escapeHtml(dish.name) + '</h2>' +
          '</div>' +
          '<span class="font-mono text-mono-sm text-light-primary tabular-nums shrink-0" data-design-text-token="mono-sm">' + formatPrice(dish.price) + '</span>' +
        '</header>' +
        '<p class="font-body text-body-md text-light-on-surface-variant" data-design-text-token="body-md">' + escapeHtml(dish.description || 'Plat cuisiné le matin même avec des produits frais.') + '</p>' +
        '<footer class="flex items-center justify-end pt-gutter-xs">' +
          '<button type="button" onclick="addDish(\'' + escapeHtml(dish.id) + '\')" class="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-full transition-colors duration-state-change ease-state-change hover:bg-light-primary-container">' +
            '<span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>' +
            '<span class="font-headline text-label-lg" data-design-text-token="label-lg">' + actionLabel + '</span>' +
          '</button>' +
        '</footer>' +
      '</div>' +
    '</article>'
  );
}

function renderEventVideos(videos) {
  const container = document.getElementById('event-video-list');
  if (!container) return;

  if (!Array.isArray(videos) || videos.length === 0) {
    container.innerHTML =
      '<article class="home-event-card min-w-[76%] snap-start overflow-hidden rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest">' +
        '<div class="aspect-video flex flex-col items-center justify-center gap-gutter-sm bg-gradient-to-br from-light-primary-container to-light-secondary-container text-light-on-surface">' +
          '<span class="home-video-icon material-symbols-outlined text-headline-lg text-light-primary" aria-hidden="true">movie</span>' +
          '<span class="font-headline text-label-md">Vidéo à ajouter</span>' +
        '</div>' +
        '<h3 class="p-gutter-md font-headline text-title-lg text-light-on-surface">Buffets &amp; réceptions</h3>' +
      '</article>' +
      '<article class="home-event-card min-w-[76%] snap-start overflow-hidden rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest">' +
        '<div class="aspect-video flex flex-col items-center justify-center gap-gutter-sm bg-gradient-to-br from-light-secondary-container to-light-surface-container text-light-on-surface">' +
          '<span class="home-video-icon material-symbols-outlined text-headline-lg text-light-secondary" aria-hidden="true">movie</span>' +
          '<span class="font-headline text-label-md">Vidéo à ajouter</span>' +
        '</div>' +
        '<h3 class="p-gutter-md font-headline text-title-lg text-light-on-surface">Anniversaires</h3>' +
      '</article>' +
      '<article class="home-event-card min-w-[76%] snap-start overflow-hidden rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest">' +
        '<div class="aspect-video flex flex-col items-center justify-center gap-gutter-sm bg-gradient-to-br from-light-tertiary-container to-light-surface-container text-light-on-surface">' +
          '<span class="home-video-icon material-symbols-outlined text-headline-lg text-light-tertiary" aria-hidden="true">movie</span>' +
          '<span class="font-headline text-label-md">Vidéo à ajouter</span>' +
        '</div>' +
        '<h3 class="p-gutter-md font-headline text-title-lg text-light-on-surface">Événements professionnels</h3>' +
      '</article>';
    return;
  }

  container.innerHTML = videos
    .map((video) =>
      '<article class="home-event-card min-w-[76%] snap-start overflow-hidden rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest">' +
        '<video src="' + escapeHtml(video.url) + '" controls playsinline preload="none" aria-label="Vidéo : ' + escapeHtml(video.title) + '" class="aspect-video w-full bg-light-surface-container object-cover"></video>' +
        '<h3 class="p-gutter-md font-headline text-title-lg text-light-on-surface">' + escapeHtml(video.title) + '</h3>' +
      '</article>'
    )
    .join('');
}

async function loadEventVideos() {
  if (!document.getElementById('event-video-list') || window.location.protocol === 'file:') return;

  try {
    const res = await fetch('/api/event-videos');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Impossible de charger les vidéos événementielles.');
    renderEventVideos(data.videos);
  } catch (error) {
    console.error('[vidéos événementielles] Chargement impossible.', error);
  }
}

/* =========================================================
 * Page : Panier & Commande WhatsApp (panier.html)
 * ========================================================= */
function restoreClientInfo() {
  const nameEl = document.getElementById('client-name');
  const phoneEl = document.getElementById('client-phone');
  const addrEl = document.getElementById('client-address');
  const noteEl = document.getElementById('client-note');
  if (!nameEl || !addrEl || !noteEl) return;

  const saved = readJson(VICKY_CONFIG.storageKeys.client, null);
  if (saved) {
    if (saved.name) nameEl.value = saved.name;
    if (saved.phone && phoneEl) phoneEl.value = saved.phone;
    if (saved.addr) addrEl.value = saved.addr;
    if (saved.note) noteEl.value = saved.note;
  }
}

function renderCartPage() {
  const container = document.getElementById('cart-items-container');
  if (!container) return;

  const { items, subtotal } = getCartTotals();

  if (items.length === 0) {
    container.innerHTML =
      '<div class="bg-light-surface-container-low rounded-lg border border-light-outline-variant/40 p-gutter-xl flex flex-col items-center gap-gutter-md text-center">' +
        '<span class="material-symbols-outlined text-headline-lg text-light-outline" aria-hidden="true">shopping_bag</span>' +
        '<p class="font-body text-body-md text-light-on-surface-variant">Votre panier est vide pour le moment.</p>' +
        '<a href="carte.html" class="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-xl py-gutter-sm rounded-full font-headline text-label-lg">Parcourir la carte</a>' +
      '</div>';
  } else {
    container.innerHTML = items
      .map(({ dish, qty, lineTotal }) => {
        const imgSrc = dish.image || 'assets/images/logo-violet.png';
        return (
          '<article class="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/40 p-gutter-md flex items-center gap-gutter-md">' +
            '<img src="' + escapeHtml(imgSrc) + '" alt="' + escapeHtml(dish.alt || dish.shortName) + '" class="w-20 h-20 rounded-md object-cover shrink-0">' +
            '<div class="flex-1 min-w-0 flex flex-col gap-gutter-sm">' +
              '<div class="flex items-start justify-between gap-gutter-xs">' +
                '<h3 class="font-headline text-title-lg text-light-on-surface leading-snug" data-design-text-token="title-lg">' + escapeHtml(dish.shortName || dish.name) + '</h3>' +
                '<span class="font-mono text-mono-sm text-light-primary tabular-nums shrink-0" data-design-text-token="mono-sm">' + formatPrice(dish.price) + '</span>' +
              '</div>' +
              '<div class="flex items-center justify-between gap-gutter-sm">' +
                '<div role="group" aria-label="Quantité ' + escapeHtml(dish.shortName || dish.name) + '" data-component-id="stepper-standard" data-component-type="stepper" data-component-variant="standard" class="inline-flex items-center gap-gutter-sm bg-light-surface-container rounded-full p-gutter-xs border border-light-outline-variant/50">' +
                  '<button type="button" onclick="updateQty(\'' + escapeHtml(dish.id) + '\', -1)" aria-label="Diminuer la quantité" class="w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface flex items-center justify-center hover:bg-light-surface-variant">' +
                    '<span class="material-symbols-outlined text-title-md" aria-hidden="true">remove</span>' +
                  '</button>' +
                  '<input id="qty-' + escapeHtml(dish.id) + '" type="number" inputmode="numeric" min="0" max="20" step="1" value="' + qty + '" aria-label="Quantité ' + escapeHtml(dish.shortName || dish.name) + '" class="w-8 text-center bg-transparent border-0 p-0 font-mono text-mono-sm text-light-on-surface tabular-nums focus:ring-0" readonly>' +
                  '<button type="button" onclick="updateQty(\'' + escapeHtml(dish.id) + '\', 1)" aria-label="Augmenter la quantité" class="w-8 h-8 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center hover:bg-light-primary-container">' +
                    '<span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>' +
                  '</button>' +
                '</div>' +
                '<span id="line-' + escapeHtml(dish.id) + '" class="font-mono text-mono-sm text-light-on-surface tabular-nums" data-design-text-token="mono-sm">' + formatPrice(lineTotal) + '</span>' +
              '</div>' +
            '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  const subEl = document.getElementById('subtotal-val');
  const delEl = document.getElementById('delivery-val');
  const totEl = document.getElementById('total-val');
  if (subEl) subEl.textContent = formatPrice(subtotal);
  if (delEl) delEl.textContent = 'À convenir sur WhatsApp';
  if (totEl) totEl.textContent = formatPrice(subtotal);
}

function updateQty(itemId, delta) {
  const cart = getCart();
  const next = Math.max(0, Math.min(20, (Number(cart[itemId]) || 0) + delta));
  if (next === 0) {
    delete cart[itemId];
  } else {
    cart[itemId] = next;
  }
  saveCart(cart);
  renderCartPage();
}

async function sendWhatsApp() {
  const { items, total } = getCartTotals();
  const preview = document.getElementById('wa-preview');
  const fallbackLink = document.getElementById('wa-fallback-link');
  const btn = document.getElementById('btn-order-whatsapp');
  const btnLabel = document.getElementById('btn-order-label');

  if (items.length === 0) {
    if (preview) preview.textContent = 'Ajoutez au moins un plat avant de commander.';
    return;
  }

  const name = (document.getElementById('client-name')?.value || '').trim() || 'Client';
  const phone = (document.getElementById('client-phone')?.value || '').trim();
  const addr = (document.getElementById('client-address')?.value || '').trim() || 'Cotonou';
  const note = (document.getElementById('client-note')?.value || '').trim();

  writeJson(VICKY_CONFIG.storageKeys.client, { name, phone, addr, note });

  if (btn) btn.disabled = true;
  if (btnLabel) btnLabel.textContent = 'Enregistrement...';

  let orderCode = '';
  let finalTotal = total;

  if (window.location.protocol !== 'file:') {
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: name,
          clientPhone: phone,
          clientAddress: addr,
          clientNote: note,
          items: items.map(({ dish, qty }) => ({ dishId: dish.id, qty })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        orderCode = data.order?.orderCode || '';
        if (data.order?.total) finalTotal = data.order.total;
      }
    } catch {
      // Si l'API n'est pas joignable, la redirection WhatsApp reste fonctionnelle
    }
  }

  if (btn) btn.disabled = false;
  if (btnLabel) btnLabel.textContent = 'Commander via WhatsApp';

  let msg = "Bonjour Vicky's Food Express ! Voici ma commande";
  msg += orderCode ? ' (' + orderCode + ') :\n' : ' :\n';
  for (const { dish, qty } of items) {
    msg += '- ' + qty + 'x ' + (dish.shortName || dish.name) + '\n';
  }
  msg += 'Sous-total des plats : ' + formatPrice(finalTotal) + '\n';
  msg += 'Frais de livraison à convenir selon la distance sur WhatsApp.\n';
  msg += 'Client : ' + name;
  if (phone) msg += ' (' + phone + ')';
  msg += '\nAdresse : ' + addr;
  if (note) msg += '\nNote : ' + note;

  const url = 'https://wa.me/' + VICKY_CONFIG.whatsappPhone + '?text=' + encodeURIComponent(msg);
  if (preview) {
    preview.textContent = orderCode
      ? 'Commande ' + orderCode + ' enregistrée. Sous-total des plats : ' + formatPrice(finalTotal) + '.'
      : 'Message prêt pour WhatsApp. Sous-total des plats : ' + formatPrice(finalTotal) + '.';
  }
  if (fallbackLink) {
    fallbackLink.href = url;
    fallbackLink.classList.remove('hidden');
  }
  window.open(url, '_blank');
}

/* =========================================================
 * Page : Espace Vicky / Gestion (gestion.html)
 * ========================================================= */
let selectedCompressedBlobs = [];
let dishPreviewUrls = [];
let isPublishingDish = false;
let dishImagePreviewRequest = 0;
let adminEventVideos = [];
let adminEventVideoLimit = 5;
let deleteDishConfirmationResolver = null;

async function initGestionPage() {
  const loginSec = document.getElementById('admin-login-section');
  const dashSec = document.getElementById('admin-dashboard-section');
  if (!loginSec || !dashSec) return;
  initializeDeleteDishDialog();

  if (window.location.protocol === 'file:') {
    showAdminDashboard();
    return;
  }

  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    const data = await res.json();
    if (data.authenticated) {
      await showAdminDashboard();
    } else {
      loginSec.classList.remove('hidden');
      dashSec.classList.add('hidden');
    }
  } catch {
    loginSec.classList.remove('hidden');
    dashSec.classList.add('hidden');
  }
}

async function showAdminDashboard() {
  document.getElementById('admin-login-section')?.classList.add('hidden');
  document.getElementById('admin-dashboard-section')?.classList.remove('hidden');
  await fetchDishesFromApi(true);
  renderGestionDishes();
  await Promise.all([loadAdminOrders(), loadAdminEventVideos()]);
}

async function loginAdmin(event) {
  event.preventDefault();
  const pwdInput = document.getElementById('admin-password');
  const errEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn');
  if (!pwdInput) return;

  if (errEl) errEl.classList.add('hidden');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ password: pwdInput.value }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = data.error || 'Connexion impossible.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    pwdInput.value = '';
    await showAdminDashboard();
  } catch {
    if (errEl) {
      errEl.textContent = 'Serveur inaccessible.';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function logoutAdmin() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    // Ignore
  }
  document.getElementById('admin-dashboard-section')?.classList.add('hidden');
  document.getElementById('admin-login-section')?.classList.remove('hidden');
}

function switchAdminTab(target) {
  const activeCls = 'px-gutter-md py-gutter-sm rounded-full bg-light-primary text-light-on-primary transition-colors duration-state-change ease-state-change';
  const inactiveCls = 'px-gutter-md py-gutter-sm rounded-full text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change';
  const tabs = {
    menu: ['admin-tab-menu', 'admin-panel-menu'],
    videos: ['admin-tab-videos', 'admin-panel-videos'],
    orders: ['admin-tab-orders', 'admin-panel-orders'],
  };
  if (!tabs[target]) return;

  Object.entries(tabs).forEach(([name, [tabId, panelId]]) => {
    const tab = document.getElementById(tabId);
    const panel = document.getElementById(panelId);
    if (!tab || !panel) return;
    const selected = name === target;
    tab.setAttribute('aria-selected', String(selected));
    tab.className = selected ? activeCls : inactiveCls;
    panel.toggleAttribute('hidden', !selected);
  });

  if (target === 'orders') loadAdminOrders();
  if (target === 'videos') loadAdminEventVideos();
}

function renderGestionDishes() {
  const list = document.getElementById('dish-list');
  if (!list) return;

  const dishes = getDishes();
  if (dishes.length === 0) {
    list.innerHTML =
      '<div class="bg-light-surface-container-low rounded-lg border border-light-outline-variant/40 p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">' +
      'Aucun plat enregistré. Ajoutez votre premier plat ci-dessous.' +
      '</div>';
    updateActiveCount();
    renderFavoriteDishes();
    updatePreviousMenuControls();
    return;
  }

  const favoriteIds = new Set(getFavoriteDishIds());
  list.innerHTML = dishes
    .map((dish) => {
      const checkedAttr = dish.active ? 'checked' : '';
      const isFavorite = favoriteIds.has(dish.id);
      const badgeCls =
        dish.period === 'Semaine'
          ? 'bg-light-surface-variant text-light-on-surface-variant'
          : 'bg-light-surface-container text-light-on-surface-variant';
      return (
        '<div class="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/40 p-gutter-md flex items-center justify-between gap-gutter-md">' +
          '<div class="flex items-center gap-gutter-md min-w-0">' +
            '<img src="' + escapeHtml(dish.image || 'assets/images/logo-violet.png') + '" alt="" class="w-12 h-12 rounded-md object-cover shrink-0 bg-light-surface-container">' +
            '<div class="flex flex-col gap-gutter-xs min-w-0">' +
              '<span class="font-headline text-title-lg text-light-on-surface truncate" data-design-text-token="title-lg">' + escapeHtml(dish.shortName || dish.name) + '</span>' +
              '<div class="flex items-center gap-gutter-sm">' +
                '<span class="font-mono text-mono-sm text-light-primary tabular-nums" data-design-text-token="mono-sm">' + formatPrice(dish.price) + '</span>' +
                '<span class="px-gutter-sm py-gutter-xs rounded-full ' + badgeCls + ' font-body text-label-sm" data-design-text-token="label-sm">' + escapeHtml(dish.period) + '</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center gap-gutter-sm shrink-0">' +
            '<button type="button" onclick="toggleDishFavorite(\'' + escapeHtml(dish.id) + '\')" aria-pressed="' + isFavorite + '" aria-label="' + (isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris') + '" class="w-9 h-9 rounded-full ' + (isFavorite ? 'text-light-primary' : 'text-light-outline') + ' hover:bg-light-surface-container flex items-center justify-center transition-colors">' +
              '<span class="material-symbols-outlined text-title-md" aria-hidden="true">' + (isFavorite ? 'star' : 'star_outline') + '</span>' +
            '</button>' +
            '<label class="relative inline-flex items-center cursor-pointer">' +
              '<input type="checkbox" ' + checkedAttr + ' onchange="toggleDishActive(\'' + escapeHtml(dish.id) + '\', this.checked)" class="dish-toggle sr-only peer" aria-label="Activer ' + escapeHtml(dish.shortName || dish.name) + '">' +
              '<div class="w-12 h-7 bg-light-surface-container-highest rounded-full peer peer-checked:bg-light-primary transition-colors duration-state-change"></div>' +
              '<div class="absolute left-1 top-1 w-5 h-5 bg-light-surface-container-lowest rounded-full transition-transform duration-state-change peer-checked:translate-x-5"></div>' +
            '</label>' +
            '<button type="button" onclick="deleteDish(\'' + escapeHtml(dish.id) + '\')" aria-label="Supprimer ' + escapeHtml(dish.shortName || dish.name) + '" class="w-9 h-9 rounded-full text-light-outline hover:text-light-error hover:bg-light-error-container/40 flex items-center justify-center transition-colors">' +
              '<span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    })
    .join('');

  updateActiveCount();
  renderFavoriteDishes();
  updatePreviousMenuControls();
}

function getFavoriteDishIds() {
  const favoriteIds = readJson(VICKY_CONFIG.storageKeys.favoriteDishes, []);
  return Array.isArray(favoriteIds)
    ? favoriteIds.filter((id) => typeof id === 'string')
    : [];
}

function renderFavoriteDishes() {
  const container = document.getElementById('favorite-dish-list');
  if (!container) return;

  const favoriteIds = new Set(getFavoriteDishIds());
  const favorites = getDishes().filter((dish) => favoriteIds.has(dish.id));
  if (favorites.length === 0) {
    container.innerHTML =
      '<p class="col-span-2 rounded-lg bg-light-surface-container-low p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">Touchez l’étoile d’un plat pour le garder ici.</p>';
    return;
  }

  container.innerHTML = favorites
    .map((dish) =>
      '<button type="button" onclick="reuseFavoriteDish(\'' + escapeHtml(dish.id) + '\')" class="min-w-0 rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest p-gutter-md text-left transition-colors hover:bg-light-surface-container">' +
        '<span class="block truncate font-headline text-label-md text-light-on-surface">' + escapeHtml(dish.shortName || dish.name) + '</span>' +
        '<span class="mt-gutter-xs block font-mono text-mono-sm text-light-primary">' + formatPrice(dish.price) + '</span>' +
      '</button>'
    )
    .join('');
}

function toggleDishFavorite(dishId) {
  const favoriteIds = getFavoriteDishIds();
  const nextFavorites = favoriteIds.includes(dishId)
    ? favoriteIds.filter((id) => id !== dishId)
    : favoriteIds.concat(dishId);
  writeJson(VICKY_CONFIG.storageKeys.favoriteDishes, nextFavorites);
  renderGestionDishes();
}

function reuseFavoriteDish(dishId) {
  const dish = getDishes().find((item) => item.id === dishId);
  if (!dish) return;

  const nameInput = document.getElementById('new-dish-name');
  const periodInput = document.getElementById('new-dish-period');
  const categoryInput = document.getElementById('new-dish-category');
  const descriptionInput = document.getElementById('new-dish-description');
  const imageInput = document.getElementById('new-dish-image');
  if (nameInput) nameInput.value = dish.name || dish.shortName || '';
  if (periodInput) periodInput.value = dish.period || 'Menu du jour';
  if (categoryInput) categoryInput.value = dish.category || 'local';
  if (descriptionInput) descriptionInput.value = dish.description || '';

  const preset = Array.from(document.querySelectorAll('[data-dish-price]'))
    .find((button) => Number(button.dataset.dishPrice) === Number(dish.price));
  if (preset) {
    selectDishPrice(Number(dish.price));
  } else {
    selectCustomDishPrice(Number(dish.price));
  }

  selectedCompressedBlobs = [];
  if (imageInput) imageInput.value = '';
  clearDishImagePreviews();

  document.getElementById('add-dish-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  nameInput?.focus({ preventScroll: true });
  showPublishFeedback(
    document.getElementById('publish-feedback'),
    'Favori chargé. Vérifiez le nom et ajoutez les photos si besoin.',
    false
  );
}

function selectDishPrice(price) {
  const input = document.getElementById('new-dish-price');
  if (input) {
    input.value = String(price);
    input.classList.add('hidden');
  }
  updateDishPriceSelection(Number(price), false);
}

function selectCustomDishPrice(price) {
  const input = document.getElementById('new-dish-price');
  if (!input) return;
  input.value = price === undefined ? '' : String(price);
  input.classList.remove('hidden');
  updateDishPriceSelection(null, true);
  if (price === undefined) input.focus();
}

function markCustomDishPrice() {
  updateDishPriceSelection(null, true);
}

function updateDishPriceSelection(selectedPrice, customSelected) {
  const selectedClass = 'rounded-full bg-light-primary px-gutter-xs py-gutter-sm font-headline text-label-md text-light-on-primary';
  const idleClass = 'rounded-full bg-light-surface-container px-gutter-xs py-gutter-sm font-headline text-label-md text-light-on-surface hover:bg-light-surface-container-high';
  document.querySelectorAll('[data-dish-price]').forEach((button) => {
    const selected = Number(button.dataset.dishPrice) === selectedPrice && !customSelected;
    button.setAttribute('aria-pressed', String(selected));
    button.className = selected ? selectedClass : idleClass;
  });

  const customButton = document.getElementById('custom-dish-price');
  if (customButton) {
    customButton.setAttribute('aria-pressed', String(customSelected));
    customButton.className = customSelected
      ? 'w-full rounded-full bg-light-primary px-gutter-md py-gutter-sm font-headline text-label-md text-light-on-primary'
      : 'w-full rounded-full bg-light-surface-container px-gutter-md py-gutter-sm font-headline text-label-md text-light-on-surface hover:bg-light-surface-container-high';
  }
}

function currentDateKey() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function savePreviousMenuSnapshot() {
  const today = currentDateKey();
  const snapshot = readJson(VICKY_CONFIG.storageKeys.previousMenu, null);
  if (snapshot?.date === today) return;

  writeJson(VICKY_CONFIG.storageKeys.previousMenu, {
    date: today,
    activeDishIds: getDishes().filter((dish) => dish.active).map((dish) => dish.id),
  });
}

function updatePreviousMenuControls() {
  const button = document.getElementById('restore-previous-menu-btn');
  const status = document.getElementById('previous-menu-status');
  if (!button || !status) return;

  const snapshot = readJson(VICKY_CONFIG.storageKeys.previousMenu, null);
  const knownDishIds = new Set(getDishes().map((dish) => dish.id));
  const restorableCount = Array.isArray(snapshot?.activeDishIds)
    ? snapshot.activeDishIds.filter((id) => knownDishIds.has(id)).length
    : 0;
  button.disabled = restorableCount === 0;

  if (!restorableCount) {
    status.textContent = 'Le menu actuel sera mémorisé sur cet appareil lors de la première modification de la journée.';
    return;
  }

  const savedDate = new Date(snapshot.date + 'T12:00:00').toLocaleDateString('fr-FR');
  status.textContent = restorableCount + ' plat' + (restorableCount > 1 ? 's' : '') + ' mémorisé' +
    (restorableCount > 1 ? 's' : '') + ' le ' + savedDate + ' sur cet appareil.';
}

async function restorePreviousMenu() {
  const snapshot = readJson(VICKY_CONFIG.storageKeys.previousMenu, null);
  const snapshotIds = new Set(Array.isArray(snapshot?.activeDishIds) ? snapshot.activeDishIds : []);
  const dishes = getDishes();
  const restoredDishes = dishes.map((dish) => ({ ...dish, active: snapshotIds.has(dish.id) }));
  const changedDishes = restoredDishes.filter((dish, index) => dish.active !== Boolean(dishes[index].active));
  const feedback = document.getElementById('publish-feedback');

  if (!snapshotIds.size || !dishes.some((dish) => snapshotIds.has(dish.id))) {
    showPublishFeedback(feedback, 'Aucun menu précédent disponible sur cet appareil.', true);
    return;
  }
  if (changedDishes.length === 0) {
    showPublishFeedback(feedback, 'Le menu mémorisé est déjà affiché.', false);
    return;
  }

  if (window.location.protocol !== 'file:') {
    try {
      for (const dish of changedDishes) {
        const res = await fetch('/api/dishes/' + encodeURIComponent(dish.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ active: dish.active }),
        });
        if (!res.ok) {
          throw new Error('La mise à jour du menu a échoué (HTTP ' + res.status + ').');
        }
      }
    } catch (error) {
      console.error('[menu précédent] Impossible de restaurer le menu.', error);
      await fetchDishesFromApi(true);
      renderGestionDishes();
      showPublishFeedback(feedback, 'Impossible de reprendre le menu. Vérifiez votre connexion puis réessayez.', true);
      return;
    }
  }

  saveDishesLocal(restoredDishes);
  renderGestionDishes();
  showPublishFeedback(
    feedback,
    'Menu repris avec succès (' + restoredDishes.filter((dish) => dish.active).length + ' plats).',
    false
  );
}

async function toggleDishActive(dishId, isActive) {
  const dishes = getDishes();
  const target = dishes.find((d) => d.id === dishId);
  if (target) {
    if (Boolean(target.active) !== Boolean(isActive)) savePreviousMenuSnapshot();
    target.active = Boolean(isActive);
    saveDishesLocal(dishes);
  }
  updateActiveCount();
  updatePreviousMenuControls();

  if (window.location.protocol !== 'file:') {
    try {
      await fetch('/api/dishes/' + encodeURIComponent(dishId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ active: Boolean(isActive) }),
      });
    } catch {
      // Ignore network error
    }
  }
}

function initializeDeleteDishDialog() {
  const dialog = document.getElementById('delete-dish-dialog');
  if (!dialog || dialog.dataset.confirmationReady) return;
  dialog.dataset.confirmationReady = 'true';
  dialog.addEventListener('close', () => {
    if (deleteDishConfirmationResolver) resolveDeleteDishConfirmation(false);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) resolveDeleteDishConfirmation(false);
  });
}

function confirmDeleteDish(dish) {
  const dialog = document.getElementById('delete-dish-dialog');
  if (!dialog || typeof dialog.showModal !== 'function') {
    return Promise.resolve(window.confirm('Supprimer "' + (dish.shortName || dish.name) + '" du menu ?'));
  }

  document.getElementById('delete-dish-heading').textContent = 'Supprimer ce plat ?';
  document.getElementById('delete-dish-message').textContent = 'Cette action est définitive.';
  document.getElementById('delete-dish-name').textContent = dish.shortName || dish.name;
  return new Promise((resolve) => {
    deleteDishConfirmationResolver = resolve;
    dialog.showModal();
    document.getElementById('cancel-delete-dish-btn')?.focus();
  });
}

function confirmDeleteEventVideo(video) {
  const dialog = document.getElementById('delete-dish-dialog');
  if (!dialog || typeof dialog.showModal !== 'function') {
    return Promise.resolve(window.confirm('Supprimer la vidéo "' + video.title + '" ?'));
  }

  document.getElementById('delete-dish-heading').textContent = 'Supprimer cette vidéo ?';
  document.getElementById('delete-dish-message').textContent = 'Elle sera retirée de la page d’accueil.';
  document.getElementById('delete-dish-name').textContent = video.title;
  return new Promise((resolve) => {
    deleteDishConfirmationResolver = resolve;
    dialog.showModal();
    document.getElementById('cancel-delete-dish-btn')?.focus();
  });
}

function resolveDeleteDishConfirmation(confirmed) {
  const dialog = document.getElementById('delete-dish-dialog');
  const resolve = deleteDishConfirmationResolver;
  deleteDishConfirmationResolver = null;
  if (dialog?.open) dialog.close();
  if (resolve) resolve(Boolean(confirmed));
}

async function deleteDish(dishId) {
  const dishes = getDishes();
  const dish = dishes.find((d) => d.id === dishId);
  if (!dish || !(await confirmDeleteDish(dish))) return;

  if (window.location.protocol !== 'file:') {
    try {
      const res = await fetch('/api/dishes/' + encodeURIComponent(dishId), {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('La suppression a échoué (HTTP ' + res.status + ').');
    } catch (error) {
      console.error('[suppression plat] Impossible de supprimer le plat.', error);
      showPublishFeedback(document.getElementById('publish-feedback'), 'Impossible de supprimer ce plat. Réessayez.', true);
      return;
    }
  }

  writeJson(
    VICKY_CONFIG.storageKeys.favoriteDishes,
    getFavoriteDishIds().filter((id) => id !== dishId)
  );
  saveDishesLocal(dishes.filter((d) => d.id !== dishId));
  renderGestionDishes();
}

function updateActiveCount() {
  const countEl = document.getElementById('active-count');
  if (!countEl) return;
  const checked = document.querySelectorAll('.dish-toggle:checked').length;
  countEl.textContent = checked + (checked > 1 ? ' actifs' : ' actif');
}

function compressImageFile(file, maxWidth = 1200, quality = 0.82) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => resolve(blob || file), 'image/jpeg', quality);
      };
      img.onerror = () => resolve(file);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

function clearDishImagePreviews() {
  const preview = document.getElementById('new-dish-preview');
  dishPreviewUrls.forEach((url) => URL.revokeObjectURL(url));
  dishPreviewUrls = [];
  if (preview) {
    preview.replaceChildren();
    preview.classList.add('hidden');
  }
}

async function previewDishImage(input) {
  const requestId = ++dishImagePreviewRequest;
  const files = Array.from(input.files || []);
  const feedback = document.getElementById('publish-feedback');
  const btn = document.getElementById('publish-dish-btn');
  const btnLabel = document.getElementById('publish-dish-label');
  selectedCompressedBlobs = [];
  clearDishImagePreviews();

  if (files.length > 2) {
    input.value = '';
    showPublishFeedback(feedback, 'Vous pouvez sélectionner au maximum 2 photos.', true);
    return;
  }

  if (files.length) {
    if (btn) btn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Optimisation des photos...';
  }
  try {
    const compressedBlobs = [];
    for (const file of files) {
      compressedBlobs.push(await compressImageFile(file));
    }
    if (requestId !== dishImagePreviewRequest) return;
    selectedCompressedBlobs = compressedBlobs;

    const preview = document.getElementById('new-dish-preview');
    if (preview && selectedCompressedBlobs.length) {
      selectedCompressedBlobs.forEach((blob, index) => {
        const url = URL.createObjectURL(blob);
        dishPreviewUrls.push(url);
        const image = document.createElement('img');
        image.src = url;
        image.alt = 'Aperçu de la photo ' + (index + 1);
        image.className = 'w-full h-36 object-cover rounded-md border border-light-outline-variant/50';
        preview.appendChild(image);
      });
      preview.classList.remove('hidden');
    }
  } finally {
    if (files.length && requestId === dishImagePreviewRequest) {
      if (btn) btn.disabled = isPublishingDish;
      if (btnLabel) btnLabel.textContent = isPublishingDish ? 'Publication...' : 'Publier le plat';
    }
  }
}

async function publishDish() {
  const nameInput = document.getElementById('new-dish-name');
  const priceInput = document.getElementById('new-dish-price');
  const periodInput = document.getElementById('new-dish-period');
  const catInput = document.getElementById('new-dish-category');
  const descInput = document.getElementById('new-dish-description');
  const fileInput = document.getElementById('new-dish-image');
  const feedback = document.getElementById('publish-feedback');
  const btn = document.getElementById('publish-dish-btn');
  const btnLabel = document.getElementById('publish-dish-label');

  const rawName = (nameInput?.value || '').trim();
  const price = Number(priceInput?.value || '');
  const period = periodInput?.value || '';
  const category = catInput?.value || '';
  const imageCount = fileInput?.files?.length || 0;
  const missingFields = [];
  if (!rawName) missingFields.push('nom du plat');
  if (!Number.isInteger(price) || price < 100) missingFields.push('prix valide');
  if (!['Menu du jour', 'Semaine'].includes(period)) missingFields.push('période');
  if (!['local', 'grill'].includes(category)) missingFields.push('catégorie');
  if (imageCount < 1 || imageCount > 2) missingFields.push('une ou deux photos');

  if (missingFields.length) {
    const options = document.getElementById('dish-extra-options');
    if (options && missingFields.some((field) => ['période', 'catégorie', 'une ou deux photos'].includes(field))) {
      options.open = true;
    }
    showPublishFeedback(feedback, 'Veuillez compléter les champs obligatoires : ' + missingFields.join(', ') + '.', true);
    if (missingFields[0] === 'prix valide') {
      selectCustomDishPrice();
    } else if (missingFields[0] === 'une ou deux photos') {
      fileInput?.focus();
    } else if (missingFields[0] === 'période') {
      periodInput?.focus();
    } else if (missingFields[0] === 'catégorie') {
      catInput?.focus();
    } else {
      nameInput?.focus();
    }
    return;
  }

  if (isPublishingDish) return;
  if (selectedCompressedBlobs.length !== imageCount) {
    showPublishFeedback(feedback, 'Patientez pendant l’optimisation des photos.', true);
    return;
  }

  const description = (descInput?.value || '').trim() || 'Plat maison préparé par Vicky avec des ingrédients frais du marché.';

  savePreviousMenuSnapshot();
  isPublishingDish = true;
  if (btn) btn.disabled = true;
  if (btnLabel) btnLabel.textContent = 'Publication...';

  try {
    let createdDish = null;
    if (window.location.protocol !== 'file:') {
      const formData = new FormData();
      formData.append('name', rawName);
      formData.append('price', String(price));
      formData.append('period', period);
      formData.append('category', category);
      formData.append('description', description);
      selectedCompressedBlobs.forEach((blob, index) => {
        const fieldName = selectedCompressedBlobs.length === 1 ? 'image' : 'images';
        formData.append(fieldName, blob, 'plat-' + (index + 1) + '.jpg');
      });

      const res = await fetch('/api/dishes', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        console.error('[publication plat] Échec de la requête API', {
          status: res.status,
          statusText: res.statusText,
          error: data.error || 'Erreur lors de la publication.',
          submittedFields: Array.from(formData.keys()),
          selectedImageCount: selectedCompressedBlobs.length,
        });
        showPublishFeedback(feedback, data.error || 'Erreur lors de la publication.', true);
        return;
      }
      createdDish = data.dish;
    } else {
      createdDish = {
        id: 'plat-' + Date.now(),
        name: rawName,
        shortName: rawName,
        price,
        category,
        period,
        badge: period,
        description,
        image: '',
        alt: rawName,
        active: true,
      };
    }

    const dishes = getDishes();
    dishes.unshift(createdDish);
    saveDishesLocal(dishes);

    nameInput.value = '';
    priceInput.value = '';
    priceInput.classList.add('hidden');
    updateDishPriceSelection(null, false);
    periodInput.value = '';
    catInput.value = '';
    if (descInput) descInput.value = '';
    if (fileInput) fileInput.value = '';
    selectedCompressedBlobs = [];
    clearDishImagePreviews();

    renderGestionDishes();
    showPublishFeedback(feedback, 'Menu mis à jour avec succès sur la carte !', false);
  } catch {
    showPublishFeedback(feedback, 'Erreur réseau lors de la publication.', true);
  } finally {
    isPublishingDish = false;
    if (btn) btn.disabled = false;
    if (btnLabel) btnLabel.textContent = 'Publier le plat';
  }
}

function showPublishFeedback(el, msg, isError) {
  if (!el) return;
  el.textContent = msg;
  el.className = 'font-body text-body-sm text-center ' + (isError ? 'text-light-error' : 'text-light-tertiary');
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
}

async function loadAdminOrders() {
  const container = document.getElementById('orders-list');
  if (!container) return;

  if (window.location.protocol === 'file:') {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Démarrez le serveur Node.js pour voir les commandes enregistrées en base.</p>';
    return;
  }

  try {
    const res = await fetch('/api/orders', { credentials: 'same-origin' });
    if (!res.ok) {
      container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Impossible de charger les commandes.</p>';
      return;
    }
    const data = await res.json();
    const orders = data.orders || [];

    const tabLabel = document.getElementById('orders-tab-label');
    if (tabLabel) tabLabel.textContent = 'Commandes (' + orders.length + ')';

    if (orders.length === 0) {
      container.innerHTML =
        '<div class="bg-light-surface-container-low rounded-lg border border-light-outline-variant/40 p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">' +
        'Aucune commande enregistrée pour le moment.' +
        '</div>';
      return;
    }

    container.innerHTML = orders
      .map((order) => {
        const dateStr = new Date(order.createdAt).toLocaleString('fr-FR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        const itemsHtml = (order.items || [])
          .map((it) => '<li>' + it.qty + '× ' + escapeHtml(it.name) + ' (' + formatPrice(it.lineTotal) + ')</li>')
          .join('');
        return (
          '<article class="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/40 p-gutter-lg flex flex-col gap-gutter-sm">' +
            '<div class="flex items-center justify-between gap-gutter-sm">' +
              '<span class="font-mono text-mono-sm text-light-primary">' + escapeHtml(order.orderCode) + '</span>' +
              '<span class="font-body text-body-sm text-light-on-surface-variant">' + escapeHtml(dateStr) + '</span>' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<span class="font-headline text-title-lg text-light-on-surface">' + escapeHtml(order.clientName) + (order.clientPhone ? ' • ' + escapeHtml(order.clientPhone) : '') + '</span>' +
              '<span class="font-body text-body-sm text-light-on-surface-variant">' + escapeHtml(order.clientAddress) + '</span>' +
              (order.clientNote ? '<span class="font-body text-body-sm text-light-secondary">Note : ' + escapeHtml(order.clientNote) + '</span>' : '') +
            '</div>' +
            '<ul class="font-body text-body-sm text-light-on-surface list-disc list-inside border-t border-light-outline-variant/30 pt-gutter-sm">' + itemsHtml + '</ul>' +
            '<div class="flex items-center justify-end border-t border-light-outline-variant/30 pt-gutter-sm">' +
              '<span class="font-headline text-title-lg text-light-primary tabular-nums">' + formatPrice(order.total) + '</span>' +
            '</div>' +
          '</article>'
        );
      })
      .join('');
  } catch {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Erreur de connexion au serveur.</p>';
  }
}

function renderAdminEventVideos(videos) {
  const list = document.getElementById('event-video-admin-list');
  if (!list) return;

  adminEventVideos = Array.isArray(videos) ? videos : [];
  const count = document.getElementById('event-video-count');
  const limitNote = document.getElementById('event-video-limit-note');
  const uploadButton = document.getElementById('event-video-upload-btn');
  const uploadLabel = document.getElementById('event-video-upload-label');
  const atLimit = adminEventVideos.length >= adminEventVideoLimit;
  if (count) count.textContent = adminEventVideos.length + '/' + adminEventVideoLimit;
  if (limitNote) limitNote.classList.toggle('hidden', !atLimit);
  if (uploadButton) uploadButton.disabled = atLimit;
  if (uploadLabel) uploadLabel.textContent = atLimit ? 'Limite de vidéos atteinte' : 'Publier la vidéo';
  if (adminEventVideos.length === 0) {
    list.innerHTML =
      '<p class="rounded-lg bg-light-surface-container-low p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">Aucune vidéo publiée pour le moment.</p>';
    return;
  }

  list.innerHTML = adminEventVideos
    .map((video) =>
      '<article class="flex items-center gap-gutter-md rounded-lg border border-light-outline-variant/40 bg-light-surface-container-lowest p-gutter-sm">' +
        '<video src="' + escapeHtml(video.url) + '" controls playsinline preload="none" aria-label="Aperçu : ' + escapeHtml(video.title) + '" class="h-20 w-28 shrink-0 rounded-md bg-light-surface-container object-cover"></video>' +
        '<div class="flex min-w-0 flex-1 items-center justify-between gap-gutter-xs">' +
          '<span class="truncate font-headline text-label-md text-light-on-surface">' + escapeHtml(video.title) + '</span>' +
          '<button type="button" onclick="deleteEventVideo(' + Number(video.id) + ')" aria-label="Supprimer la vidéo ' + escapeHtml(video.title) + '" class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-light-error transition-colors hover:bg-light-error-container/40">' +
            '<span class="material-symbols-outlined" aria-hidden="true">delete</span>' +
          '</button>' +
        '</div>' +
      '</article>'
    )
    .join('');
}

async function loadAdminEventVideos() {
  const list = document.getElementById('event-video-admin-list');
  if (!list) return;
  if (window.location.protocol === 'file:') {
    list.innerHTML =
      '<p class="rounded-lg bg-light-surface-container-low p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">L’envoi de vidéos est disponible depuis le site hébergé, après connexion.</p>';
    return;
  }

  list.innerHTML = '<p class="font-body text-body-sm text-light-on-surface-variant">Chargement des vidéos...</p>';
  try {
    const res = await fetch('/api/event-videos', { credentials: 'same-origin' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Impossible de charger les vidéos événementielles.');
    if (Number.isSafeInteger(data.maxVideos) && data.maxVideos > 0) {
      adminEventVideoLimit = data.maxVideos;
    }
    renderAdminEventVideos(data.videos);
  } catch (error) {
    console.error('[vidéos événementielles] Chargement admin impossible.', error);
    list.innerHTML =
      '<p class="rounded-lg bg-light-error-container/40 p-gutter-md text-center font-body text-body-sm text-light-error">Impossible de charger les vidéos. Réessayez.</p>';
  }
}

function showEventVideoFeedback(message, isError) {
  const feedback = document.getElementById('event-video-feedback');
  if (!feedback) return;
  feedback.textContent = message;
  feedback.className = 'text-center font-body text-body-sm ' + (isError ? 'text-light-error' : 'text-light-tertiary');
  feedback.classList.remove('hidden');
}

function updateEventVideoProgress(progress, message) {
  const wrapper = document.getElementById('event-video-progress');
  const label = document.getElementById('event-video-progress-label');
  const bar = document.getElementById('event-video-progress-bar');
  const progressbar = wrapper?.querySelector('[role="progressbar"]');
  const percent = Math.max(0, Math.min(100, Math.round(progress)));
  if (wrapper) wrapper.classList.remove('hidden');
  if (label) label.textContent = message;
  if (bar) bar.style.width = percent + '%';
  if (progressbar) progressbar.setAttribute('aria-valuenow', String(percent));
}

function uploadVideoFileToCloudinary(file, uploadDetails, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', uploadDetails.apiKey);
    formData.append('timestamp', String(uploadDetails.timestamp));
    formData.append('public_id', uploadDetails.publicId);
    formData.append('signature', uploadDetails.signature);

    const request = new XMLHttpRequest();
    request.open(
      'POST',
      'https://api.cloudinary.com/v1_1/' + encodeURIComponent(uploadDetails.cloudName) + '/video/upload'
    );
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    });
    request.addEventListener('load', () => {
      let data;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        reject(new Error('Cloudinary a renvoyé une réponse illisible.'));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(data.error?.message || 'Échec de l’envoi vidéo vers Cloudinary.'));
        return;
      }
      resolve(data);
    });
    request.addEventListener('error', () => reject(new Error('Connexion à Cloudinary impossible.')));
    request.send(formData);
  });
}

async function uploadEventVideo() {
  const titleInput = document.getElementById('event-video-title');
  const fileInput = document.getElementById('event-video-file');
  const button = document.getElementById('event-video-upload-btn');
  const buttonLabel = document.getElementById('event-video-upload-label');
  const title = (titleInput?.value || '').trim();
  const file = fileInput?.files?.[0];
  const validVideoType = file?.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|ogv)$/i.test(file?.name || '');

  if (window.location.protocol === 'file:') {
    showEventVideoFeedback('Connectez-vous à l’espace Vicky sur le site hébergé pour envoyer une vidéo.', true);
    return;
  }
  if (!title || title.length > 120) {
    showEventVideoFeedback('Veuillez saisir un titre (120 caractères maximum).', true);
    titleInput?.focus();
    return;
  }
  if (!file || !validVideoType) {
    showEventVideoFeedback('Veuillez choisir un fichier vidéo valide.', true);
    fileInput?.focus();
    return;
  }
  if (adminEventVideos.length >= adminEventVideoLimit) {
    showEventVideoFeedback('La limite de ' + adminEventVideoLimit + ' vidéos est atteinte. Supprimez-en une pour continuer.', true);
    return;
  }
  if (file.size > 100 * 1024 * 1024) {
    showEventVideoFeedback('La vidéo dépasse la limite de 100 Mo.', true);
    fileInput?.focus();
    return;
  }

  if (button) button.disabled = true;
  if (buttonLabel) buttonLabel.textContent = 'Envoi en cours...';
  showEventVideoFeedback('', false);
  updateEventVideoProgress(0, 'Préparation de l’envoi...');

  try {
    const signatureResponse = await fetch('/api/event-videos/upload-signature', {
      method: 'POST',
      credentials: 'same-origin',
    });
    const signatureData = await signatureResponse.json();
    if (!signatureResponse.ok) {
      throw new Error(signatureData.error || 'Impossible de préparer l’envoi vidéo.');
    }

    const uploaded = await uploadVideoFileToCloudinary(file, signatureData, (progress) => {
      updateEventVideoProgress(progress, 'Envoi de la vidéo : ' + Math.round(progress) + '%');
    });
    if (uploaded.resource_type !== 'video' || uploaded.public_id !== signatureData.publicId) {
      throw new Error('Cloudinary n’a pas confirmé le fichier vidéo attendu.');
    }

    updateEventVideoProgress(100, 'Enregistrement de la vidéo...');
    const saveResponse = await fetch('/api/event-videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ title, publicId: uploaded.public_id }),
    });
    const saveData = await saveResponse.json();
    if (!saveResponse.ok) throw new Error(saveData.error || 'Impossible d’enregistrer la vidéo.');

    adminEventVideos.unshift(saveData.video);
    renderAdminEventVideos(adminEventVideos);
    titleInput.value = '';
    fileInput.value = '';
    showEventVideoFeedback('Vidéo publiée sur la page d’accueil.', false);
  } catch (error) {
    console.error('[vidéo événementielle] Envoi impossible.', error);
    showEventVideoFeedback(error.message || 'Impossible d’envoyer la vidéo. Réessayez.', true);
  } finally {
    document.getElementById('event-video-progress')?.classList.add('hidden');
    const atLimit = adminEventVideos.length >= adminEventVideoLimit;
    if (button) button.disabled = atLimit;
    if (buttonLabel) buttonLabel.textContent = atLimit ? 'Limite de vidéos atteinte' : 'Publier la vidéo';
  }
}

async function deleteEventVideo(videoId) {
  const video = adminEventVideos.find((item) => Number(item.id) === Number(videoId));
  if (!video || !(await confirmDeleteEventVideo(video))) return;

  try {
    const res = await fetch('/api/event-videos/' + encodeURIComponent(video.id), {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Impossible de supprimer la vidéo.');
    adminEventVideos = adminEventVideos.filter((item) => Number(item.id) !== Number(videoId));
    renderAdminEventVideos(adminEventVideos);
    showEventVideoFeedback('Vidéo supprimée.', false);
  } catch (error) {
    console.error('[vidéo événementielle] Suppression impossible.', error);
    showEventVideoFeedback(error.message || 'Impossible de supprimer la vidéo. Réessayez.', true);
  }
}

function initializeHomeAnimations() {
  const home = document.getElementById('home-page');
  if (!home || typeof IntersectionObserver !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const revealElements = Array.from(home.querySelectorAll('[data-home-reveal]'));
  if (!revealElements.length) return;

  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      currentObserver.unobserve(entry.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -24px 0px' });

  home.classList.add('home-motion-ready');
  revealElements.forEach((element, index) => {
    element.style.setProperty('--home-reveal-delay', Math.min(index * 55, 220) + 'ms');
    observer.observe(element);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  initializeHomeAnimations();
  loadEventVideos();
  await fetchDishesFromApi(false);
  syncCartIndicators();
  renderCarteDishes();
  restoreClientInfo();
  renderCartPage();
  await initGestionPage();
});
