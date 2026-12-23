(() => {
  const STORAGE_DEVMODE = 'bhagam_devmode_auth_v1';
  const SESSION_DURATION_MS = 60 * 60 * 1000; // 1 hour

  // AES-256-GCM encrypted dev mode password + 96-bit IV + 256-bit key
  const ENCRYPTED_CONFIG = {
    iv: 'SIugcImRwuZkXeMD',
    key: 'xTyAxegnQtvk47BhG+bE194KLyV50WE9XjGzm+ttSc0=',
    cipher: '0BUDRqa1Fw756/pOrjE3GjnhO3n4ZPVfpdi/XX3fmJ6H9R7W3ZZaTw=='
  };

  let expiryTimer = null;
  let activeCallbacks = null;

  function isDevModeQuery() {
    const params = new URLSearchParams(window.location.search);
    return params.get('devmode') === '01';
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function constantTimeEqual(a, b) {
    const maxLen = Math.max(a.length, b.length);
    let diff = a.length ^ b.length;
    for (let i = 0; i < maxLen; i++) {
      const ca = i < a.length ? a.charCodeAt(i) : 0;
      const cb = i < b.length ? b.charCodeAt(i) : 0;
      diff |= ca ^ cb;
    }
    return diff === 0;
  }

  async function decryptEmbeddedPassword() {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Web Crypto API requires a secure context (localhost or HTTPS).');
    }
    const keyBytes = base64ToBytes(ENCRYPTED_CONFIG.key);
    const ivBytes = base64ToBytes(ENCRYPTED_CONFIG.iv);
    const cipherBytes = base64ToBytes(ENCRYPTED_CONFIG.cipher);

    const cryptoKey = await window.crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      cryptoKey,
      cipherBytes
    );

    return new TextDecoder().decode(plainBuffer);
  }

  async function verifyPassword(input) {
    if (typeof input !== 'string' || !input) return false;
    const expected = await decryptEmbeddedPassword();
    return constantTimeEqual(input, expected);
  }

  function clearExpiryTimer() {
    if (expiryTimer !== null) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  }

  function resetPermission() {
    clearExpiryTimer();
    try {
      localStorage.removeItem(STORAGE_DEVMODE);
    } catch {
      // Ignore storage errors
    }
  }

  function getStoredSession() {
    try {
      const raw = localStorage.getItem(STORAGE_DEVMODE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.expiresAt !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function isAuthorized() {
    if (!isDevModeQuery()) return false;
    const session = getStoredSession();
    if (!session) return false;
    return Date.now() < session.expiresAt;
  }

  function scheduleExpiry(remainingMs) {
    clearExpiryTimer();
    const delay = Math.max(0, remainingMs);
    expiryTimer = setTimeout(() => {
      resetPermission();
      if (activeCallbacks && typeof activeCallbacks.onExpire === 'function') {
        activeCallbacks.onExpire();
      }
    }, delay);
  }

  function grantSession() {
    const now = Date.now();
    const session = {
      grantedAt: now,
      expiresAt: now + SESSION_DURATION_MS
    };
    try {
      localStorage.setItem(STORAGE_DEVMODE, JSON.stringify(session));
    } catch {
      // Ignore storage errors
    }
    scheduleExpiry(SESSION_DURATION_MS);
    if (activeCallbacks && typeof activeCallbacks.onGrant === 'function') {
      activeCallbacks.onGrant();
    }
  }

  function init(callbacks) {
    activeCallbacks = callbacks || {};
    if (!isDevModeQuery()) {
      clearExpiryTimer();
      return;
    }

    const session = getStoredSession();
    if (session && Date.now() < session.expiresAt) {
      scheduleExpiry(session.expiresAt - Date.now());
      if (typeof activeCallbacks.onGrant === 'function') {
        activeCallbacks.onGrant();
      }
    } else {
      resetPermission();
      if (typeof activeCallbacks.onRequirePassword === 'function') {
        activeCallbacks.onRequirePassword();
      }
    }
  }

  window.DevMode = {
    isDevModeQuery,
    isAuthorized,
    verifyPassword,
    grantSession,
    resetPermission,
    init
  };
})();
