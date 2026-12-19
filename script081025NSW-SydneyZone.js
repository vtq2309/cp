document.addEventListener('DOMContentLoaded', () => {
  let data = [];
  let currentState = null;
  let currentStateLabel = null;

  // Map state -> data file
  const DATA_URLS = {
    NSW: 'data/dataNSW.json',                        // Suburb, Postcode, SortCode
    NSW_SYDNEYZONE: 'data/dataNSW-SydneyZone.json',  // Suburb, Postcode, Zone, Run, Chute
    VIC: 'data/dataVIC.json',                        // Suburb, Postcode, SortCode
	ALL: 'data/dataAll.json',
  };

  // DOM refs
  const combo            = document.getElementById('state-combobox');
  const trigger          = document.getElementById('state-trigger');
  const listbox          = document.getElementById('state-list');
  const suburbInput      = document.getElementById('suburb-input');
  const suggestions      = document.getElementById('suggestions');
  const result           = document.getElementById('result');
  const suburbNameEl     = document.getElementById('suburb');
  const postcodeEl       = document.getElementById('postcode');
  const dynamicFieldsEl  = document.getElementById('dynamic-fields');
  const mapBtnContainer  = document.getElementById('map-button-container');

  // Popup (Show all runs in Zone)
  const popupOverlay     = document.getElementById('popupOverlay');
  const modalTitle       = document.getElementById('modal-title');
  const modalRunList     = document.getElementById('modalRunList');
  const modalCloseButton = document.getElementById('modalCloseButton');

  // Toast + progress
  const dataToast        = document.getElementById('data-toast');
  const progressWrap     = document.getElementById('data-progress');
  const progressBar      = document.getElementById('data-progress-bar');

  // ---------- UI Helpers ----------
  function clearUI() {
    suggestions.innerHTML = '';
    suggestions.style.display = 'none';
    result.style.display = 'none';

    suburbNameEl.textContent = '';
    postcodeEl.textContent   = '';
    if (dynamicFieldsEl) dynamicFieldsEl.innerHTML = '';

    // Gỡ link show-all cũ nếu có
    const old = document.getElementById('show-all-runs');
    if (old) old.remove();

    // Đóng popup nếu đang mở
    if (popupOverlay) popupOverlay.style.display = 'none';
  }

  function setProgress(pct) {
    if (!progressWrap || !progressBar) return;
    progressWrap.style.display = 'block';
    progressWrap.setAttribute('aria-hidden', 'false');
    progressBar.classList.remove('indeterminate');
    progressBar.style.width = `${pct}%`;
    progressWrap.setAttribute('aria-valuenow', String(Math.floor(pct)));
  }
  function setProgressIndeterminate() {
    if (!progressWrap || !progressBar) return;
    progressWrap.style.display = 'block';
    progressWrap.setAttribute('aria-hidden', 'false');
    progressBar.style.width = '30%';
    progressBar.classList.add('indeterminate');
    progressWrap.setAttribute('aria-valuenow', '0');
  }
  function hideProgress() {
    if (!progressWrap || !progressBar) return;
    progressWrap.style.display = 'none';
    progressWrap.setAttribute('aria-hidden', 'true');
    progressBar.classList.remove('indeterminate');
    progressBar.style.width = '0%';
  }

  const TOAST_DURATION_MS = 3000;
  function showToastLoaded(label) {
    if (!dataToast) return;
    dataToast.classList.remove('error');
    dataToast.innerHTML = `<span class="check">✔</span> Data for ${label} loaded`;
    dataToast.style.display = 'block';
    setTimeout(() => { dataToast.style.display = 'none'; }, TOAST_DURATION_MS);
  }
  function showToastError(message) {
    if (!dataToast) return;
    dataToast.classList.add('error');
    dataToast.innerHTML = `<span class="cross">❌</span> ${message}`;
    dataToast.style.display = 'block';
    setTimeout(() => { dataToast.style.display = 'none'; }, 3000);
  }

  // ---------- Fetch with real progress ----------
  async function fetchJsonWithProgress(url) {
    let total = null;
    try {
      const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      const len = head.headers.get('content-length') || head.headers.get('Content-Length');
      if (len && !isNaN(parseInt(len, 10))) total = parseInt(len, 10);
    } catch {/* ignore */}

    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    if (total && total > 0) setProgress(0); else setProgressIndeterminate();

    if (!res.body) {
      const text = await res.text();
      hideProgress();
      return JSON.parse(text);
    }

    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total && total > 0) {
        const pct = Math.max(0.01, Math.min(99.0, (received / total) * 100));
        setProgress(pct);
      }
    }

    const blob = new Blob(chunks, { type: 'application/json' });
    const text = await blob.text();
    hideProgress();
    return JSON.parse(text);
  }

  async function loadDataFor(stateCode, displayLabel = '') {
    const url = DATA_URLS[stateCode];
    if (!url) return;
    clearUI();
    data = [];

    try {
      const json = await fetchJsonWithProgress(url);
      data = Array.isArray(json) ? json : [];
      showToastLoaded(displayLabel || stateCode);
    } catch (e) {
      console.error('Error loading data:', e);
      data = [];
      hideProgress();
      showToastError('Failed to load data. Please check your network and try again.');
    }
  }

  // ---------- Combobox behaviors ----------
  function openCombo() {
    combo.classList.add('open');
    combo.setAttribute('aria-expanded', 'true');
  }
  function closeCombo() {
    combo.classList.remove('open');
    combo.setAttribute('aria-expanded', 'false');
  }
  function toggleCombo() {
    if (combo.classList.contains('open')) closeCombo(); else openCombo();
  }

  function selectState(value, label) {
    trigger.textContent = label || 'Choose…';
    currentState = value || null;
    currentStateLabel = label || value || '';

    // Map button chỉ hiển thị khi chọn NSW - SydneyZone
    if (mapBtnContainer) {
      mapBtnContainer.style.display = (currentState === 'NSW_SYDNEYZONE') ? 'block' : 'none';
    }

    // Reset input + enable khi có state
    suburbInput.value = '';
    suburbInput.disabled = !currentState;
    suburbInput.placeholder = currentState ? ' ' : '';

    // Tải dữ liệu
    loadDataFor(currentState, currentStateLabel);
  }

  // Ẩn map button ban đầu
  if (mapBtnContainer) mapBtnContainer.style.display = 'none';

  // Events cho combobox
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCombo();
  });
  listbox.querySelectorAll('.combo-option').forEach(opt => {
    opt.addEventListener('click', () => {
      const value = opt.getAttribute('data-value');
      const label = opt.textContent.trim();
      listbox.querySelectorAll('.combo-option').forEach(o => o.removeAttribute('aria-selected'));
      opt.setAttribute('aria-selected', 'true');
      selectState(value, label);
      closeCombo();
    });
  });
  document.addEventListener('click', () => closeCombo());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCombo(); });

  // ---------- Render kết quả động ----------
  const PREFERRED_ORDER = ['SortCode', 'Zone', 'Run', 'Chute']; // ưu tiên hiển thị nếu có
  function renderDynamicFields(item) {
    if (!dynamicFieldsEl) return;
    dynamicFieldsEl.innerHTML = '';

    // Lấy tất cả key trừ Suburb, Postcode
    const keys = Object.keys(item || {}).filter(k => k !== 'Suburb' && k !== 'Postcode');

    if (!keys.length) return;

    // Sắp xếp: các key trong PREFERRED_ORDER trước, còn lại theo alphabet
    keys.sort((a, b) => {
      const ia = PREFERRED_ORDER.indexOf(a);
      const ib = PREFERRED_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    // Render
    for (const key of keys) {
      const value = item[key];
      // Bỏ qua undefined/null/chuỗi rỗng
      if (value === undefined || value === null || String(value).trim() === '') continue;

      const p = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = key + ':';
      const span = document.createElement('span');
      span.textContent = ' ' + String(value);

      p.appendChild(strong);
      p.appendChild(span);
      dynamicFieldsEl.appendChild(p);
    }
  }

  // ---------- Suburb/Postcode search ----------
  suburbInput.addEventListener('input', function () {
    const input = suburbInput.value.trim().toLowerCase();
    suggestions.innerHTML = '';

    if (!currentState) {
      suggestions.style.display = 'block';
      suggestions.innerHTML = `<div>Please select a state first.</div>`;
      result.style.display = 'none';
      return;
    }

    if (!input) {
      suggestions.style.display = 'none';
      result.style.display = 'none';
      return;
    }

    let matched = data.filter(item => {
      const suburb = (item.Suburb || '').toLowerCase();
      const pcStr  = item.Postcode != null ? String(item.Postcode) : '';
      return suburb.startsWith(input) || pcStr.startsWith(input);
    });

    matched.sort((a, b) => {
      const bySuburb = (a.Suburb || '').localeCompare(b.Suburb || '');
      if (bySuburb !== 0) return bySuburb;
      return (a.Postcode ?? 0) - (b.Postcode ?? 0);
    });

    if (!matched.length) {
      suggestions.style.display = 'block';
      suggestions.innerHTML = `<div>No match found.</div>`;
      return;
    }

    suggestions.style.display = 'block';
    matched.forEach(item => {
      const row = document.createElement('div');
      row.textContent = `${item.Suburb} (${item.Postcode})`;
      row.addEventListener('click', () => showItem(item));
      suggestions.appendChild(row);
    });
  });

  // Hiện kết quả 1 suburb (dùng chung cho gợi ý và cho Scan Barcode)
  function showItem(item) {
    // Clear input + fill common
    suburbInput.value = '';
    suburbNameEl.textContent = item.Suburb ?? '';
    postcodeEl.textContent   = item.Postcode ?? '';

    // Render động các field còn lại
    renderDynamicFields(item);

    // THÊM LINK: “Show all Run Numbers in Zone …” (chỉ NSW_SYDNEYZONE & có Zone)
    const old = document.getElementById('show-all-runs');
    if (old) old.remove();

    if (currentState === 'NSW_SYDNEYZONE' && item.Zone != null && String(item.Zone).trim() !== '') {
      const showAll = document.createElement('p');
      showAll.id = 'show-all-runs';
      showAll.classList.add('small-text', 'clickable');
      showAll.textContent = `Show all Run Numbers in Zone ${item.Zone}`;
      showAll.addEventListener('click', () => showRunPopup(item.Zone));
      result.appendChild(showAll);
    }

    result.style.display = 'block';
    suggestions.innerHTML = '';
    suggestions.style.display = 'none';
  }

  // ---------- “Show all Run Numbers in Zone …” ----------
  function removeRunDuplicates(arr) {
    const seen = new Set();
    return arr.filter(item => {
      const runVal = item.Run != null ? String(item.Run) : '';
      if (!runVal) return false;
      if (seen.has(runVal)) return false;
      seen.add(runVal);
      return true;
    });
  }

  function showRunPopup(zoneNumber) {
    if (currentState !== 'NSW_SYDNEYZONE') return; // chỉ cho SydneyZone
    // Lọc các record trong Zone, có Run
    let runsInZone = data.filter(item => String(item.Zone) === String(zoneNumber) && item.Run != null);
    let uniqueRuns = removeRunDuplicates(runsInZone);
    uniqueRuns.sort((a, b) => Number(a.Run) - Number(b.Run));

    // Render modal
    modalTitle.textContent = `Run Numbers in Zone ${zoneNumber}`;
    let html = `<table class="run-table"><thead><tr><th>Run Number</th></tr></thead><tbody>`;
    uniqueRuns.forEach(item => {
      html += `<tr><td>Run ${item.Run}</td></tr>`;
    });
    html += `</tbody></table>`;
    modalRunList.innerHTML = html;

    popupOverlay.style.display = 'flex';
  }

  if (modalCloseButton) {
    modalCloseButton.addEventListener('click', () => { popupOverlay.style.display = 'none'; });
  }
  // =====================================================================
  // SCAN BARCODE (camera) -> hỏi PC đang đăng nhập EDI (PairScanner) lấy suburb -> tra data -> Chute/Run/Zone
  //   Điện thoại --WebSocket--> Cloudflare relay (phòng LOOKUP_ROOM) --> PairScanner (role edi) --> CP EDI
  // =====================================================================
  const RELAY_WS     = 'wss://pair-scanner-relay.vtq2309.workers.dev/ws';
  const LOOKUP_ROOM  = 'CPSuburbLookupPemulwuy2026';      // giống Config.LookupRoom trong PairScanner.cs
  const PER_TRY_TIMEOUT_MS = 9000;                        // chờ 1 nguồn (app hoặc ext) trả lời trước khi thử nguồn kia
  // Thứ tự nguồn tra EDI: 'app' = PairScanner trên PC, 'ext' = extension Chrome.
  // Muốn ưu tiên extension (Chrome gần như luôn đăng nhập EDI) thì đổi thành ['ext','app'].
  const PROVIDER_ORDER = ['app', 'ext'];
  const SAME_CODE_IGNORE_MS = 4000;                       // camera đọc lại cùng 1 nhãn -> bỏ qua trong 4 giây

  const scanOpenBtn   = document.getElementById('scan-open');
  const scanBtnWrap   = scanOpenBtn ? scanOpenBtn.parentElement : null;   // .scan-button-container
  const scanOverlay   = document.getElementById('scanOverlay');
  const scanCloseBtn  = document.getElementById('scan-close');
  const scanStatus    = document.getElementById('scan-status');
  const scanStatusTxt = document.getElementById('scan-status-text');
  const scanResult    = document.getElementById('scan-result');
  const scanManual    = document.getElementById('scan-manual');
  const scanManualIn  = document.getElementById('scan-manual-input');

  const deviceId = 'w' + Math.random().toString(36).slice(2, 12);
  let ws = null, wsPing = null, wsRetry = null;
  let ediApp = 0, ediExt = 0;                             // số nguồn EDI đang online theo loại
  const ediTotal = () => ediApp + ediExt;
  let scanner = null;
  let scanOpen = false;
  let lastCode = '', lastCodeAt = 0;
  let pending = null, pendingTimer = null;                // pending = { id, code, order, idx }

  // Nút Scan Barcode chỉ hiện khi có ít nhất 1 PC đang đăng nhập EDI
  function updateScanButton() {
    if (!scanBtnWrap) return;
    const ready = !!ws && ws.readyState === 1 && ediTotal() > 0;
    scanBtnWrap.style.display = ready ? 'block' : 'none';
  }

  function setScanStatus(kind, text) {      // kind: ok | bad | wait
    scanStatus.className = 'scan-status ' + kind;
    scanStatusTxt.textContent = text;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }

  // ---------- Âm thanh + rung báo kết quả ----------
  // Tiếng bíp chạy được cả iPhone lẫn Android (Web Audio). iPhone không hỗ trợ rung nên bíp là chính.
  let audioCtx = null;
  function ensureAudio() {
    try {
      if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function beep(freq, dur) {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.6, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t); osc.stop(t + dur + 0.02);
    } catch (e) {}
  }
  // iPhone: resume() thôi chưa chắc mở loa; phát 1 đoạn âm câm ngay trong cử chỉ chạm để mở khoá chắc chắn.
  function unlockAudio() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) {}
  }
  function vibrate(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {} }
  function signalOk()    { beep(1500, 0.12); vibrate(80); }          // thành công: bíp cao, rung ngắn
  function signalFail()  { beep(400, 0.25);  vibrate([60, 40, 60]); } // không ra: bíp trầm, rung 2 nhịp

  function showScanHint() {
    scanResult.className = 'scan-result';
    scanResult.innerHTML = `<div class="scan-hint">Point the camera at the parcel barcode</div>`;
  }
  function showScanBusy(code) {
    scanResult.className = 'scan-result';
    scanResult.innerHTML = `<div class="scan-hint">Looking up…</div><div class="scan-code">${esc(code)}</div>`;
  }
  function showScanError(code, msg) {
    scanResult.className = 'scan-result error';
    scanResult.innerHTML = `<div class="scan-error">${esc(msg)}</div>` + (code ? `<div class="scan-code">${esc(code)}</div>` : '');
    signalFail();
  }

  // ---------- WebSocket tới relay ----------
  function wsConnect() {
    if (ws) return;
    setScanStatus('wait', 'Connecting…');
    const url = `${RELAY_WS}?room=${LOOKUP_ROOM}&role=client&id=${deviceId}&name=phone`;
    let sock;
    try { sock = new WebSocket(url); } catch (e) { wsScheduleRetry(); return; }
    ws = sock;
    sock.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'edi') {
        if (m.app === undefined && m.ext === undefined) {   // worker đời cũ chỉ gửi "online"
          ediApp = Number(m.online) || 0; ediExt = 0;
        } else {
          ediApp = Number(m.app) || 0; ediExt = Number(m.ext) || 0;
        }
        updateScanButton();
        if (ediTotal() > 0) setScanStatus('ok', 'Lookup ready');
        else setScanStatus('bad', 'Lookup source offline – type the suburb instead');
      } else if (m.t === 'result') {
        onLookupResult(m);
      }
    };
    sock.onclose = () => {
      if (ws === sock) ws = null;
      clearInterval(wsPing); wsPing = null;
      ediApp = 0; ediExt = 0;
      updateScanButton();
      setScanStatus('bad', 'No connection – retrying…');
      wsScheduleRetry();
    };
    sock.onerror = () => { try { sock.close(); } catch (e) {} };
    clearInterval(wsPing);
    wsPing = setInterval(() => { try { if (ws && ws.readyState === 1) ws.send('ping'); } catch (e) {} }, 25000);
  }
  function wsScheduleRetry() {
    clearTimeout(wsRetry);
    wsRetry = setTimeout(wsConnect, 3000);
  }

  // ---------- Tra cứu (có nguồn dự phòng) ----------
  function lookupCode(code) {
    code = String(code || '').trim();
    if (!code) return;
    const now = Date.now();
    if (code === lastCode && now - lastCodeAt < SAME_CODE_IGNORE_MS) return;
    if (pending) return;                                    // đang chờ kết quả mã trước
    lastCode = code; lastCodeAt = now;

    if (!ws || ws.readyState !== 1) { showScanError(code, 'No connection to the lookup server – try again'); return; }
    // Chỉ dùng những nguồn đang online, theo đúng thứ tự ưu tiên
    const order = PROVIDER_ORDER.filter(k => (k === 'app' ? ediApp : ediExt) > 0);
    if (order.length === 0) { showScanError(code, 'Lookup source offline – type the suburb on the main screen'); return; }

    showScanBusy(code);
    startLookup(code, order, 0);
  }

  function startLookup(code, order, idx) {
    const prefer = order[idx];
    const id = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    pending = { id, code, order, idx };
    try { ws.send(JSON.stringify({ t: 'lookup', id, code, prefer })); } catch (e) {}
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => advanceOrFail(id, 'No answer from the lookup source', true), PER_TRY_TIMEOUT_MS);
  }

  // Thử nguồn kế tiếp nếu nguồn hiện tại không lấy được dữ liệu (logout/lỗi/không trả lời),
  // còn "không tìm thấy barcode" thì dừng luôn (nguồn kia cũng cho kết quả như vậy).
  function advanceOrFail(id, msg, retryable) {
    if (!pending || pending.id !== id) return;
    clearTimeout(pendingTimer);
    const p = pending;
    if (retryable && p.idx + 1 < p.order.length) {
      startLookup(p.code, p.order, p.idx + 1);
      return;
    }
    pending = null;
    showScanError(p.code, msg);
  }

  // Quét luôn tra trên data NSW - All (dataNSW.json) để phủ nhiều suburb hơn, và trả về SortCode.
  // Độc lập với dropdown trên màn hình chính.
  // Tải data cho phần quét theo yêu cầu. NSW nhẹ nên tải khi mở; All lớn (cả nước) nên chỉ tải khi NSW không có.
  function makeLoader(urlKey) {
    let arr = null, loading = null;
    return {
      get: () => arr,
      ensure: () => {
        if (arr) return Promise.resolve(arr);
        if (loading) return loading;
        loading = fetch(DATA_URLS[urlKey], { cache: 'no-store' })
          .then(r => r.ok ? r.json() : [])
          .then(json => { arr = Array.isArray(json) ? json : []; loading = null; return arr; })
          .catch(() => { loading = null; return null; });   // cho phép thử lại lần sau
        return loading;
      }
    };
  }
  const nswLoader = makeLoader('NSW');
  const allLoader = makeLoader('ALL');
  const ensureScanData = () => nswLoader.ensure();          // giữ tên cũ: tải sẵn NSW khi mở màn hình quét

  // Khớp CẢ suburb LẪN postcode trong một danh sách
  function matchIn(list, sub, pc) {
    return (list || []).find(it =>
      String(it.Suburb || '').trim().toUpperCase() === sub &&
      String(it.Postcode ?? '').trim() === pc
    ) || null;
  }

  function onLookupResult(m) {
    if (!pending || m.id !== pending.id) return;
    const code = pending.code;

    if (!m.ok) { advanceOrFail(m.id, m.msg || 'Not found', m.retry === true); return; }

    pending = null;
    clearTimeout(pendingTimer);
    renderScanOk(code, m.suburb, m.postcode);
  }

  async function renderScanOk(code, suburb, postcode) {
    const sub = String(suburb || '').trim().toUpperCase();
    const pc  = String(postcode || '').trim();

    // 1) Tìm trong NSW trước
    await nswLoader.ensure();
    let item = matchIn(nswLoader.get(), sub, pc);

    // 2) Không có trong NSW -> tìm tiếp trong All (cả nước)
    if (!item) {
      await allLoader.ensure();
      item = matchIn(allLoader.get(), sub, pc);
    }

    if (!nswLoader.get() && !allLoader.get()) {             // không tải được data nào
      showScanError(code, 'Suburb data not loaded – scan again in a moment');
      return;
    }

    if (!item) {
      scanResult.className = 'scan-result warn';
      scanResult.innerHTML =
        `<div class="scan-suburb">${esc(suburb)} ${esc(postcode)}</div>` +
        `<div class="scan-error">Not in NSW or All list</div>` +
        `<div class="scan-code">${esc(code)}</div>`;
      signalFail();
      return;
    }

    const has = (v) => v != null && String(v).trim() !== '';
    const big = has(item.SortCode) ? item.SortCode : '–';
    const st  = has(item.State) && String(item.State).trim().toUpperCase() !== 'NSW' ? ' ' + esc(item.State) : '';

    scanResult.className = 'scan-result ok';
    scanResult.innerHTML =
      `<div class="scan-chute-label">SORT CODE</div>` +
      `<div class="scan-chute">${esc(big)}</div>` +
      `<div class="scan-suburb">${esc(item.Suburb)}${st} ${esc(item.Postcode)}</div>` +
      `<div class="scan-code">${esc(code)}</div>`;

    signalOk();
  }

  // ---------- Camera ----------
  async function startCamera() {
    if (typeof Html5Qrcode === 'undefined') {
      showScanError('', 'Camera scanner failed to load – check the internet connection');
      return;
    }
    const F = Html5QrcodeSupportedFormats;
    const makeScanner = () => new Html5Qrcode('scan-reader', {
      verbose: false,
      formatsToSupport: [F.CODE_128, F.CODE_39],                        // nhãn CP có cả Code 128 (OneFlo) lẫn Code 39 (MachShip)
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },   // Android: dùng bộ giải mã có sẵn (nhanh hơn nhiều)
    });
    const scanConfig = {
      fps: 12,
      disableFlip: true,                                              // nhãn không bị lật -> bỏ quét ảnh gương cho nhanh
      qrbox: (w, h) => ({ width: Math.floor(w * 0.92), height: Math.floor(Math.min(w, h) * 0.42) }),
    };
    const onScan = (text) => lookupCode(text);
    // Thử lần lượt, mở được cấu hình nào thì dùng cấu hình đó:
    //   1) Nét cao + lấy nét liên tục  -> nhạy nhất (như v11)
    //   2) Nét cao                      -> khi iPhone không nhận lấy nét
    //   3) Cơ bản                       -> luôn mở được
    const attempts = [
      { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] },
      { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      { facingMode: 'environment' },
    ];
    for (let i = 0; i < attempts.length; i++) {
      try {
        scanner = makeScanner();
        await scanner.start(attempts[i], scanConfig, onScan, () => {});
        applyFocus();                                                 // ép lấy nét liên tục sau khi chạy (nếu máy hỗ trợ)
        return;                                                       // mở được -> xong
      } catch (e) {
        try { if (scanner) scanner.clear(); } catch (_) {}
        scanner = null;
      }
    }
    showScanError('', 'Cannot open the camera. Allow camera access, or type the barcode below.');
  }

  // Một số máy chỉ nhận focusMode sau khi camera đã chạy -> áp lại qua track
  function applyFocus() {
    try {
      const video = document.querySelector('#scan-reader video');
      const track = video && video.srcObject && video.srcObject.getVideoTracks
        ? video.srcObject.getVideoTracks()[0] : null;
      if (!track || !track.getCapabilities) return;
      const caps = track.getCapabilities();
      if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) {
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      }
    } catch (e) {}
  }

  async function stopCamera() {
    const s = scanner; scanner = null;
    if (!s) return;
    try { await s.stop(); } catch (e) {}
    try { s.clear(); } catch (e) {}
    await new Promise(r => setTimeout(r, 300));                       // cho iOS giải phóng camera trước khi mở lại
  }

  function openScan() {
    if (scanOpen) return;
    scanOpen = true;
    lastCode = ''; lastCodeAt = 0; pending = null;
    scanOverlay.style.display = 'flex';
    showScanHint();
    unlockAudio();                                         // mở khoá âm thanh ngay khi bấm (iPhone cần cử chỉ chạm)
    // Tải sẵn CẢ dataNSW và dataAll ngay khi mở (lúc người dùng đang canh camera),
    // để khi khớp barcode là tra ra ngay, không phải chờ tải file.
    nswLoader.ensure();
    allLoader.ensure();
    wsConnect();
    startCamera();
  }

  function closeScan() {
    scanOpen = false;
    clearTimeout(pendingTimer); pending = null;
    scanOverlay.style.display = 'none';
    stopCamera();
  }

  if (scanOpenBtn) {
    scanOpenBtn.addEventListener('click', openScan);
    scanCloseBtn.addEventListener('click', closeScan);
    scanManual.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = scanManualIn.value.trim();
      if (!v) return;
      lastCode = '';                                       // gõ tay: luôn tra lại
      lookupCode(v);
      scanManualIn.value = '';
      scanManualIn.blur();
    });
    // Ẩn tab / khoá màn hình -> tắt camera cho đỡ pin; mở lại thì bật lại
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !ws) wsConnect();          // điện thoại mở lại -> nối lại ngay để cập nhật nút Scan
      if (!scanOpen) return;
      if (document.hidden) stopCamera();
      else if (!scanner) startCamera();
    });
  }

  // Kết nối ngay khi vào trang để biết có PC EDI online không (ẩn/hiện nút Scan)
  if (scanOpenBtn) wsConnect();

  // ===== Default chọn NSW - SydneyZone khi vào trang =====
  const defaultOpt = listbox.querySelector('[data-value="NSW_SYDNEYZONE"]');
  if (defaultOpt) defaultOpt.setAttribute('aria-selected', 'true');
  selectState('NSW_SYDNEYZONE', 'NSW - SydneyZone');
});
