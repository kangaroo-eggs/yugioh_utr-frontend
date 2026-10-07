// --- 1. Firebase 初始化 ---
const firebaseConfig = {
  apiKey: "AIzaSyDPHIwxhpUAWWTLKA3dTEfI0wI82F2rJPY",
  authDomain: "yugioh-utr.firebaseapp.com",
  databaseURL: "https://yugioh-utr-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "yugioh-utr",
  storageBucket: "yugioh-utr.firebasestorage.app",
  messagingSenderId: "1060233460899",
  appId: "1:1060233460899:web:6fbeb76706afbf806b9316",
  measurementId: "G-QMS6G028MH"
};

// 全域變數宣告，讓所有函式都能存取
let db = null;
let auth = null;
let userRef = null;
let isGuest = true; // 標記目前是否為「訪客本地模式」
let collectionStatus = {};
window.authMode = 'signin';

function switchAuthMode(mode) {
  window.authMode = mode;
  // 支援舊版 .auth-tab 跟新版 .auth-panel-tab
  document.querySelectorAll('.auth-tab, .auth-panel-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  });
  const submitBtn = document.getElementById('authSubmitBtn');
  if (submitBtn) {
    submitBtn.innerText = mode === 'signin' ? '登入' : '註冊';
  }
}

function toggleAuthPanel(mode) {
  const panel = document.getElementById('auth-panel');
  if (panel) {
    panel.style.display = 'block';
    switchAuthMode(mode);
  }
}

function closeAuthPanel() {
  const panel = document.getElementById('auth-panel');
  if (panel) panel.style.display = 'none';
}

// 點擊面板外部關閉
document.addEventListener('click', (e) => {
  const panel = document.getElementById('auth-panel');
  if (panel && panel.style.display === 'block') {
    if (!panel.contains(e.target) && !e.target.closest('.auth-icon-btn')) {
      closeAuthPanel();
    }
  }
});

function handleAuthAction() {
  if (window.authMode === 'signin') {
    signInEmail();
  } else {
    signUpEmail();
  }
}

// 確保 SDK 載入後才執行
if (typeof firebase !== 'undefined') {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
  auth = firebase.auth();
  
  // 頁面載入時處理 Google OAuth redirect 結果
  auth.getRedirectResult().then((result) => {
    if (result && result.user) {
      console.log('Google OAuth redirect 登入成功', result.user.email);
    }
  }).catch((err) => {
    console.warn('Google OAuth redirect 處理失敗', err);
  });

  // 優先讀取 LocalStorage 作為初始畫面緩衝
  const localData = localStorage.getItem('myCards');
  if (localData) {
    try {
      collectionStatus = JSON.parse(localData);
    } catch (e) {
      console.warn('localStorage 資料損壞，重置', e);
      collectionStatus = {};
    }
  }

  // 監聽 Firebase 資料庫變動的函式
  function attachUserRefListener(ref) {
    ref.on('value', (snapshot) => {
      const data = snapshot.val() || {};
      collectionStatus = data;
      // 將雲端最新的資料覆蓋到本地暫存
      localStorage.setItem('myCards', JSON.stringify(collectionStatus));
      // 更新 UI 勾選狀態
      syncDOMWithCollection();
    });
  }

  // 將資料反映到 HTML 畫面上的功能
  function syncDOMWithCollection() {
    document.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      const id = cb.id;
      if (id && collectionStatus[id] !== undefined) {
        cb.checked = collectionStatus[id];
        const row = document.getElementById(`row-${id}`);
        if (row) row.classList.toggle('collected', cb.checked);
      } else {
        cb.checked = false;
        const row = document.getElementById(`row-${id}`);
        if (row) row.classList.remove('collected');
      }
    });
    updateStats();
  }

  // --- Firebase Auth 登入狀態監聽 ---
  auth.onAuthStateChanged((user) => {
    if (user) {
      updateUserUI(user);
      isGuest = false;
      // 移除舊的監聽，重新綁定登入用戶的資料路徑
      if (userRef) {
        try {
          userRef.off();
        } catch (e) {}
      }
      userId = user.uid;
      userRef = db.ref('users/' + userId + '/collection');
      attachUserRefListener(userRef);
      // 登入成功後，嘗試把訪客期間留在本地的舊資料推上雲端（同步）
      migrateOldData();
    } else {
      updateUserUI(null);
      // 未登入狀態：純本地訪客模式
      isGuest = true;
      userRef = null;
      // 從 localStorage 恢復使用者的本機資料
      const localData = localStorage.getItem('myCards');
      if (localData) {
        try {
          collectionStatus = JSON.parse(localData);
        } catch (e) {
          collectionStatus = {};
        }
      }
      syncDOMWithCollection();
    }
  });

  async function updateUserUI(user) {
    const guestDiv = document.getElementById('auth-guest');
    const loggedInDiv = document.getElementById('auth-logged-in');
    const userInfo = document.getElementById('user-info');
    if (!userInfo) return;
    if (user) {
      userInfo.innerText = `${user.email || user.uid} 你好 👋`;
      if (guestDiv) guestDiv.style.display = 'none';
      if (loggedInDiv) loggedInDiv.style.display = 'flex';
      // 登入後關閉面板
      closeAuthPanel();

      // 向後端 API 驗證 RBAC 角色 (AuthZ 檢查)
      try {
        const idToken = await user.getIdToken();
        const meResp = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { 'Authorization': `Bearer ${idToken}` }
        });
        if (meResp.ok) {
          const profile = await meResp.json();
          if (profile.is_admin) {
            userInfo.innerText = `👑 [管理員] ${user.email || user.uid} 你好 👋`;
          }
        }
      } catch (err) {
        console.warn("無法驗證管理員身分:", err);
      }
    } else {
      if (guestDiv) guestDiv.style.display = 'flex';
      if (loggedInDiv) loggedInDiv.style.display = 'none';
    }
  }

  // --- 將按鈕動作暴露給全域 HTML ---
  window.signUpEmail = async function() {
    const email = document.getElementById('emailInput').value.trim();
    const password = document.getElementById('passwordInput').value;
    if (!email) {
      alert('請輸入電子郵件');
      return;
    }
    if (!password) {
      alert('請輸入密碼');
      return;
    }
    if (password.length < 6) {
      alert('密碼至少需要 6 個字元');
      return;
    }
    try {
      await auth.createUserWithEmailAndPassword(email, password);
      alert('註冊成功並已自動登入！');
    } catch (err) {
      alert('註冊失敗：' + err.message);
    }
  };

  window.signInEmail = async function() {
    const email = document.getElementById('emailInput').value.trim();
    const password = document.getElementById('passwordInput').value;
    if (!email) {
      alert('請輸入電子郵件');
      return;
    }
    if (!password) {
      alert('請輸入密碼');
      return;
    }
    try {
      await auth.signInWithEmailAndPassword(email, password);
    } catch (err) {
      alert('登入失敗：' + err.message);
    }
  };

  window.signOutUser = async function() {
    try {
      await auth.signOut();
      localStorage.removeItem('myCards'); // 登出時清空本地暫存，避免污染下一個人
      collectionStatus = {};
      syncDOMWithCollection();
    } catch (err) {
      console.error(err);
    }
  };

    window.signInWithGoogle = async function(e) {
        if (e) e.preventDefault();
        
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.addScope('profile');
        provider.addScope('email');
        provider.setCustomParameters({
            prompt: 'select_account'
        });
        
        try {
            await auth.signInWithPopup(provider);
        } catch (err) {
            // 如果 popup 失敗（如 sessionStorage/cookie 限制），改用 redirect
            if (err.code === 'auth/unauthorized-domain' || 
                err.message.includes('sessionStorage') ||
                err.message.includes('missing initial state')) {
                try {
                    await auth.signInWithRedirect(provider);
                } catch (redirectErr) {
                    alert('Google 登入失敗：' + redirectErr.message);
                }
            } else {
                alert('Google 登入失敗：' + err.message);
            }
        }
    };

  // --- 核心功能：讀取本地卡片 JSON ---
  async function loadCards() {
    try {
      const response = await fetch('data/cards.json');
      if (!response.ok) throw new Error("HTTP 錯誤 " + response.status);
      const data = await response.json();
      renderCards(data);
      setupSearch();
      loadExchangeRate(); // 初始載入匯率
      await loadPrices(); // 初始載入價格（從後端快取，等待完成）
    } catch (error) {
      console.error("無法讀取資料庫:", error);
      const stats = document.getElementById('stats');
      if (stats) stats.innerText = "資料載入失敗，請確認檔案路徑。";
    }
  }

  function renderCards(data) {
    const listElement = document.getElementById('card-list');
    listElement.innerHTML = '';

    data.forEach(series => {
      const seriesDetails = document.createElement('details');
      seriesDetails.className = 'series-wrapper';
      const seriesSummary = document.createElement('summary');
      seriesSummary.className = 'series-header';
      seriesSummary.innerHTML = `
        <span class="series-title-text"></span>
        <span class="series-count"></span>
        <button class="series-toggle-btn">展開此期</button>
      `;
      seriesSummary.querySelector('.series-title-text').textContent = series.series;

      seriesSummary.querySelector('.series-toggle-btn').onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const button = e.currentTarget;
        const childSets = seriesDetails.querySelectorAll('.set-wrapper');
        const shouldOpen = !Array.from(childSets).every(s => s.open);
        seriesDetails.open = true;
        childSets.forEach(s => s.open = shouldOpen);
        button.innerText = shouldOpen ? "收合此期" : "展開此期";
      };
      seriesDetails.appendChild(seriesSummary);

      series.sets.forEach(set => {
        const setDetails = document.createElement('details');
        setDetails.className = 'set-wrapper';
        const setSummary = document.createElement('summary');
        setSummary.className = 'set-header';
        setSummary.innerHTML = `
          <span class="set-name"></span>
          <span class="set-count"></span>
          <span class="set-date"></span>
        `;
        setSummary.querySelector('.set-name').textContent = set.setName;
        setSummary.querySelector('.set-date').textContent = set.releaseDate || '';
        const cardTable = document.createElement('div');
        cardTable.className = 'card-table';
        set.cards.forEach(card => {
          const isChecked = collectionStatus[card.id] ? 'checked' : '';
          const collectedClass = collectionStatus[card.id] ? 'collected' : '';
          const cardRow = document.createElement('div');
          cardRow.className = `card-item ${collectedClass}`;
          cardRow.id = `row-${card.id}`;
          // 使用 textContent 防止 XSS（cards.json 資料雖為靜態，但養成習慣）
          cardRow.innerHTML = `
            <input type="checkbox">
            <span class="card-id"></span>
            <span class="card-name"></span>
            <span class="card-price"></span>
          `;
          const cb = cardRow.querySelector('input[type="checkbox"]');
          cb.id = card.id;
          if (isChecked) cb.checked = true;
          cb.addEventListener('change', () => toggleCard(card.id));
          cardRow.querySelector('.card-id').textContent = card.id;
          cardRow.querySelector('.card-name').textContent = card.name;
          const priceSpan = cardRow.querySelector('.card-price');
          priceSpan.id = `price-${card.id}`;
          priceSpan.setAttribute('data-card-name', card.name);
          cardTable.appendChild(cardRow);
        });

        setDetails.appendChild(setSummary);
        setDetails.appendChild(cardTable);
        seriesDetails.appendChild(setDetails);
      });

      listElement.appendChild(seriesDetails);
    });
    syncDOMWithCollection(); // 渲染完畢後同步一次打勾狀態
    window.updateSeriesToggleButtons();
  }

  window.updateSeriesToggleButtons = function() {
    document.querySelectorAll('.series-wrapper').forEach(seriesEl => {
      const childSets = seriesEl.querySelectorAll('.set-wrapper');
      const btn = seriesEl.querySelector('.series-toggle-btn');
      if (!btn) return;
      const anyOpen = Array.from(childSets).some(set => set.open);
      btn.innerText = anyOpen ? "收合此期" : "展開此期";
    });
  };

  // 核心卡片勾選切換
  window.toggleCard = function(id) {
    const isChecked = !collectionStatus[id];
    collectionStatus[id] = isChecked;
    // 1. 無論如何都先存在使用者本地電腦
    localStorage.setItem('myCards', JSON.stringify(collectionStatus));
    // 2. 更新畫面 UI 樣式
    const row = document.getElementById(`row-${id}`);
    if (row) row.classList.toggle('collected', isChecked);
    updateStats();

    // 3. 如果有登入，才同步更新至 Firebase 雲端
    if (!isGuest && userRef) {
      userRef.update({ [id]: isChecked });
    }
  };

  function updateStats() {
    const allCbs = document.querySelectorAll('input[type="checkbox"]');
    const total = allCbs.length;
    const collected = Array.from(allCbs).filter(cb => cb.checked).length;
    const statsDiv = document.getElementById('stats');
    if (statsDiv) statsDiv.innerText = `總收集進度：${collected}/${total}`;

    document.querySelectorAll('.series-wrapper').forEach(seriesEl => {
      const sCbs = seriesEl.querySelectorAll('input[type="checkbox"]');
      const sTotal = sCbs.length;
      const sCollected = Array.from(sCbs).filter(cb => cb.checked).length;
      const sCountEl = seriesEl.querySelector('.series-count');
      if (sCountEl) {
        sCountEl.innerText = `(${sCollected}/${sTotal})`;
        sCountEl.style.color = (sTotal > 0 && sCollected === sTotal) ? "#2ecc71" : "#bdc3c7";
      }
    });
  }

  function setupSearch() {
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('searchClearBtn');
    if (!searchInput) return;

    const doFilter = function(term) {
      if (term === "") {
        document.querySelectorAll('.card-item, .set-wrapper, .series-wrapper').forEach(el => {
          el.style.display = (el.classList.contains('card-item')) ? 'flex' : 'block';
        });
        return;
      }

      document.querySelectorAll('.card-item').forEach(item => {
        const isMatch = item.innerText.toLowerCase().includes(term);
        item.style.display = isMatch ? 'flex' : 'none';
      });

      document.querySelectorAll('.set-wrapper').forEach(set => {
        const cards = set.querySelectorAll('.card-item');
        const hasVisible = Array.from(cards).some(c => c.style.display !== 'none');
        set.style.display = hasVisible ? 'block' : 'none';
        if (hasVisible) set.open = true;
      });

      document.querySelectorAll('.series-wrapper').forEach(series => {
        const sets = series.querySelectorAll('.set-wrapper');
        const hasVisible = Array.from(sets).some(s => s.style.display !== 'none');
        series.style.display = hasVisible ? 'block' : 'none';
        if (hasVisible) series.open = true;
      });
    };

    searchInput.addEventListener('input', (e) => {
      const term = e.target.value.trim().toLowerCase();
      if (clearBtn) clearBtn.classList.toggle('visible', e.target.value.length > 0);
      doFilter(term);
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        searchInput.value = '';
        clearBtn.classList.remove('visible');
        doFilter('');
        searchInput.focus();
      });
    }
  }

  function migrateOldData() {
    const oldData = JSON.parse(localStorage.getItem('myCards'));
    if (oldData && Object.keys(oldData).length > 0 && userRef) {
      // 先讀取伺服器現有資料，避免覆蓋
      userRef.once('value').then((snapshot) => {
        const serverData = snapshot.val() || {};
        // 合併：伺服器資料優先，本地資料作為補充
        const merged = { ...oldData, ...serverData };
        if (JSON.stringify(merged) !== JSON.stringify(oldData)) {
          userRef.set(merged);
        }
      });
    }
  }

  // 啟動載入
  loadCards();
}

// --- 6. 全域全展開/全收合函式 (移到最外層，確保 HTML 的 onclick 絕對找得到) ---
window.toggleAll = function(isOpen) {
  const allDetails = document.querySelectorAll('details');
  allDetails.forEach(d => {
    d.open = isOpen;
  });

  // Safari WebKit 渲染修正
  if (!isOpen) {
    allDetails.forEach(d => {
      const originalDisplay = d.style.display;
      d.style.display = 'none';
      d.offsetHeight; // 觸發 Reflow
      d.style.display = originalDisplay || 'block';
    });
  }

  if (typeof window.updateSeriesToggleButtons === 'function') {
    window.updateSeriesToggleButtons();
  }
};


// --- 7. 呼叫遠端爬蟲 API ---
// API 基礎 URL（智慧判斷：GitHub Pages、本機 Docker 或雲端負載平衡器 /api）
const API_BASE_URL = window.API_BASE_URL || (
  window.location.hostname.includes("github.io")
    ? "https://api.301056.uk"
    : (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
      ? "http://localhost:8000"
      : "/api"
);

// 貨幣與匯率狀態
let currentCurrency = "JPY"; // "JPY" 或 "TWD"
let exchangeRateInfo = {
  rate: 0.24,
  source: "fallback",
  is_fallback: false,
  last_updated: 0,
};

// 價格資料快取
let priceDataCache = null;
let priceDate = null; // 價格資料的日期字串（如 "2026年6月17日"）

// 更新「取得最新市價」按鈕顯示的日期
function updatePriceButtonLabel() {
  const btn = document.getElementById('fetchPriceBtn');
  if (!btn) return;
  if (priceDate) {
    btn.innerText = `🔄 取得最新市價（上次更新：${priceDate}）`;
  } else {
    btn.innerText = '🔄 取得最新市價';
  }
}

// 載入價格資料（優先從 Firebase RTDB，fallback 到後端 API）
async function loadPrices() {
  // 優先從 Firebase RTDB 讀取
  try {
    const snapshot = await db.ref('otachu_prices').once('value');
    const data = snapshot.val();
    if (data && data.items) {
      priceDataCache = data;
      priceDate = data.date;
      renderPrices();
      updatePriceButtonLabel();
      return;
    }
  } catch (e) {
    console.warn("Firebase 價格載入失敗，嘗試後端 API", e);
  }
  // Fallback: 從後端 API 獲取
  try {
    const resp = await fetch(`${API_BASE_URL}/prices`);
    if (resp.ok) {
      const data = await resp.json();
      priceDataCache = data;
      priceDate = data.date;
      renderPrices();
      updatePriceButtonLabel();
    }
  } catch (e) {
    console.warn("價格載入失敗（Firebase 與後端 API 均不可用）", e);
  }
}

// 載入匯率資訊（優先從 Firebase RTDB，fallback 到後端 API）
async function loadExchangeRate() {
  // 優先從 Firebase RTDB 讀取
  try {
    const snapshot = await db.ref('exchangeRate').once('value');
    const data = snapshot.val();
    if (data && data.rate) {
      exchangeRateInfo = {
        rate: data.rate,
        source: data.source,
        is_fallback: data.is_fallback,
        last_updated: data.last_updated || Date.now() / 1000,
      };
      updateExchangeRateDisplay();
      return;
    }
  } catch (e) {
    console.warn("Firebase 匯率載入失敗，嘗試後端 API", e);
  }
  // Fallback: 從後端 API 獲取
  try {
    const resp = await fetch(`${API_BASE_URL}/exchange_rate`);
    if (resp.ok) {
      const data = await resp.json();
      exchangeRateInfo = {
        rate: data.rate,
        source: data.source,
        is_fallback: data.is_fallback,
        last_updated: data.ts || data.last_updated || Date.now() / 1000,
      };
      updateExchangeRateDisplay();
      return;
    }
  } catch (e) {
    console.warn("匯率載入失敗（Firebase 與後端 API 均不可用）", e);
  }
  // 最終 fallback: 備用匯率
  exchangeRateInfo = {
    rate: 0.24,
    source: "fallback",
    is_fallback: true,
    last_updated: Date.now() / 1000,
  };
  updateExchangeRateDisplay();
}

// 更新匯率顯示
function updateExchangeRateDisplay() {
  const el = document.getElementById("exchange-rate-info");
  if (!el) return;

  const rate = exchangeRateInfo.rate;
  const source = exchangeRateInfo.source;
  const isFallback = exchangeRateInfo.is_fallback;
  const lastUpdated = new Date(exchangeRateInfo.last_updated * 1000);
  const timeStr = lastUpdated.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
  });

  // 使用 textContent 防止 XSS（source 來自後端 API）
  el.innerHTML = `
    匯率：1 JPY = ${rate.toFixed(4)} TWD
    ｜來源：<span class="rate-source"></span>
    ｜更新：${timeStr}
    ${isFallback ? '<span class="fallback-badge">⚠ 備用匯率</span>' : ""}
  `;
  el.querySelector('.rate-source').textContent = source;
}

// 切換貨幣
window.toggleCurrency = function () {
  currentCurrency = currentCurrency === "JPY" ? "TWD" : "JPY";
  document.getElementById("currency-btn").textContent =
    currentCurrency === "JPY" ? "JPY" : "TWD";
  renderPrices();
};

// 格式化價格
function formatPrice(jpyPrice) {
  if (!jpyPrice || jpyPrice <= 0) return "";
  if (currentCurrency === "JPY") {
    return `¥${jpyPrice.toLocaleString()}`;
  }
  const twdPrice = Math.round(jpyPrice * exchangeRateInfo.rate);
  return `NT$${twdPrice.toLocaleString()}`;
}

// 渲染價格到畫面
/**
 * 將價格渲染到指定的 DOM 元素
 */
function renderPriceForElement(priceEl, items, cid) {
  // 如果有多個項目擁有相同 card_id 但不同 name，顯示下拉選單
  if (items.length > 1) {
    const names = items.map((i) => i.name).filter((n) => n);
    if (new Set(names).size > 1) {
      // 使用 DOM API 建構，防止 XSS（item.name 來自爬蟲 API）
      const select = document.createElement('select');
      select.className = 'price-variant-select';
      select.addEventListener('change', () => onVariantChange(cid, select.value));
      items.forEach((item, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = item.name;
        select.appendChild(opt);
      });
      const priceSpan = document.createElement('span');
      priceSpan.className = 'price-variant-text';
      priceSpan.textContent = formatPrice(items[0].price);
      priceEl.innerHTML = '';
      priceEl.appendChild(select);
      priceEl.appendChild(priceSpan);
      priceEl._items = items;
      return 1;
    }
  }

  // 單一項目或所有項目名稱相同
  const prices = items.map((i) => Number(i.price) || 0).filter((p) => p > 0);
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const priceText = formatPrice(maxPrice);
  const names = items.map((i) => i.name).filter((n) => n);
  priceEl.textContent = priceText;
  priceEl.title = names.length ? `${names.join(" / ")} — ${priceText}` : priceText;
  return 1;
}

function renderPrices() {
  if (!priceDataCache || !priceDataCache.items) return;

  // 建立 card_id -> items 的映射
  const priceMap = new Map();
  for (const item of priceDataCache.items) {
    const cid = item.card_id;
    if (!cid) continue;
    if (!priceMap.has(cid)) priceMap.set(cid, []);
    priceMap.get(cid).push(item);
  }

  // 建立 name -> items 的映射 (fallback 用)
  const namePriceMap = new Map();
  for (const item of priceDataCache.items) {
    const name = item.name;
    if (!name) continue;
    if (!namePriceMap.has(name)) namePriceMap.set(name, []);
    namePriceMap.get(name).push(item);
  }

  let matchedCount = 0;

  // Phase 1: 用 card_id 直接匹配
  for (const [cid, items] of priceMap) {
    const priceEl = document.getElementById(`price-${cid}`);
    if (!priceEl) continue;
    matchedCount += renderPriceForElement(priceEl, items, cid);
  }

  // Phase 2: 用卡片名稱匹配 (fallback)
  const allPriceEls = document.querySelectorAll('.card-price');
  for (const priceEl of allPriceEls) {
    if (priceEl.textContent) continue; // 已經有價格了，跳過
    const cardName = priceEl.getAttribute('data-card-name');
    if (!cardName) continue;

    const items = namePriceMap.get(cardName);
    if (!items || items.length === 0) continue;
    matchedCount += renderPriceForElement(priceEl, items, cardName);
  }
}

// 下拉選單變更事件
window.onVariantChange = function (cid, idx) {
  const priceEl = document.getElementById(`price-${cid}`);
  if (!priceEl || !priceEl._items) return;
  const item = priceEl._items[parseInt(idx)];
  const priceText = formatPrice(item.price);
  // 更新選單旁的價格 span
  const priceSpan = priceEl.querySelector(".price-variant-text");
  if (priceSpan) priceSpan.textContent = priceText;
};


window.fetchLatestPrices = async function() {
  const btn = document.getElementById('fetchPriceBtn');
  const statusDiv = document.getElementById('price-status');

  // 1. 取得登入身分與 JWT ID Token (AuthN)
  let headers = { 'Content-Type': 'application/json' };
  let bodyPayload = {};

  if (auth && auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      headers['Authorization'] = `Bearer ${idToken}`;
    } catch (e) {
      console.warn("取得 Firebase ID Token 失敗:", e);
    }
  }

  // 2. 如果未登入或未取得 Token，彈出密碼備用選項
  if (!headers['Authorization']) {
    const userKey = prompt("您尚未登入。\n請輸入管理員金鑰觸發爬蟲，或先登入管理員帳號：");
    if (!userKey) return;
    bodyPayload.password = userKey;
  }

  // 3. 切換 UI 狀態為載入中
  btn.disabled = true;
  btn.innerText = "⏳ 爬蟲執行中...";
  if (statusDiv) statusDiv.innerText = "⏳ 正在驗證身分並排程卡店價格爬蟲...";

  let pollInterval = null;
  let pollCount = 0;
  const MAX_POLLS = 100; // 5 分鐘上限（100 × 3 秒）

  try {
    // 4. 啟動背景爬蟲 (帶上 JWT Bearer Token 或備用金鑰)
    const response = await fetch(`${API_BASE_URL}/scrape`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(bodyPayload),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      if (response.status === 403) {
        throw new Error(`🚫 權限不足 (403 Forbidden)：${errData.detail || '您的帳號非管理員，無法執行爬蟲'}`);
      } else if (response.status === 401) {
        throw new Error(`🔒 認證失敗 (401 Unauthorized)：${errData.detail || '請先登入管理員帳號'}`);
      }
      throw new Error(errData.detail || `伺服器回應錯誤: ${response.status}`);
    }

    // 4. 開始 polling /scrape/status
    let lastStatus = null;
    pollInterval = setInterval(async () => {
      pollCount++;

      try {
        const statusResp = await fetch(`${API_BASE_URL}/scrape/status`);
        if (!statusResp.ok) return;

        const statusData = await statusResp.json();
        lastStatus = statusData;

        if (statusData.status === 'done') {
          clearInterval(pollInterval);
          // 爬蟲完成 → 從 Firebase 讀取最新資料
          await loadPrices();
          await loadExchangeRate();
          if (statusDiv) {
            statusDiv.innerText = `✅ 成功取得 ${statusData.count} 筆市價資料，已更新顯示！`;
          }
        } else if (statusData.status === 'error') {
          clearInterval(pollInterval);
          if (statusDiv) {
            statusDiv.innerText = `❌ 爬蟲執行失敗：${statusData.message}`;
          }
        } else if (pollCount >= MAX_POLLS) {
          clearInterval(pollInterval);
          if (statusDiv) {
            statusDiv.innerText = '❌ 爬蟲執行超時（超過 5 分鐘），請稍後再試。';
          }
        }
      } catch (e) {
        console.warn('polling 失敗', e);
      }

      // 清理：無論完成、錯誤或超時，都恢復按鈕
      if ((lastStatus && (lastStatus.status === 'done' || lastStatus.status === 'error')) || pollCount >= MAX_POLLS) {
        btn.disabled = false;
        updatePriceButtonLabel();
      }
    }, 3000);

  } catch (error) {
    console.error("❌ 爬蟲請求失敗（Server 可能未開啟）：", error);
    // Server 沒開時，從 Firebase 讀舊資料
    await loadPrices();
    await loadExchangeRate();
    if (statusDiv) statusDiv.innerText = `⚠️ 爬蟲無法觸發，已顯示 Firebase 最新資料`;
    btn.disabled = false;
    updatePriceButtonLabel();
  }
};