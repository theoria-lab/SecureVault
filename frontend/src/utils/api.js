import { INITIAL_FILES, INITIAL_KEYS, INITIAL_AUDIT_LOGS } from './mockData';

const BASE_URL = (typeof process !== 'undefined' && process.env && process.env.NEXT_PUBLIC_API_BASE_URL) || 'http://localhost:8000';

// Helper to delay async responses for premium skeleton screen states
const delay = (ms = 600) => new Promise(resolve => setTimeout(resolve, ms));

// Helper to initialize local storage virtual database
function initLocalDb() {
  if (typeof window === 'undefined') return;
  
  // Auto-detect and migrate old database structures
  const usersStr = localStorage.getItem('sv_users');
  if (usersStr) {
    try {
      const parsedUsers = JSON.parse(usersStr);
      const hasNewAdmin = parsedUsers.some(u => u.email === 'theoria.labs@gmail.com');
      if (!hasNewAdmin) {
        localStorage.removeItem('sv_files');
        localStorage.removeItem('sv_keys');
        localStorage.removeItem('sv_logs');
        localStorage.removeItem('sv_users');
        localStorage.removeItem('sv_seller_credits');
        localStorage.removeItem('sv_token');
        localStorage.removeItem('sv_user');
      }
    } catch {
      localStorage.removeItem('sv_users');
    }
  }

  // Force re-seeding if the seeded files lack descriptive parameters
  const filesStr = localStorage.getItem('sv_files');
  if (filesStr) {
    try {
      const parsedFiles = JSON.parse(filesStr);
      if (parsedFiles.length > 0 && !parsedFiles[0].description) {
        localStorage.removeItem('sv_files');
      }
    } catch {
      localStorage.removeItem('sv_files');
    }
  }

  if (!localStorage.getItem('sv_files')) {
    // Map initial files to have pre-seeded seller-id and default fields
    const enrichedFiles = INITIAL_FILES.map(f => ({
      ...f,
      seller_id: 'seller@securevault.io', // Map to pre-seeded seller account
      validity_period: 'Lifetime',
      source_location: 'github.com/securevault/core-modules',
      standard_price: f.price,
      platform_commission: 0
    }));
    localStorage.setItem('sv_files', JSON.stringify(enrichedFiles));
  }
  if (!localStorage.getItem('sv_keys')) {
    localStorage.setItem('sv_keys', JSON.stringify(INITIAL_KEYS));
  }
  if (!localStorage.getItem('sv_logs')) {
    localStorage.setItem('sv_logs', JSON.stringify(INITIAL_AUDIT_LOGS));
  }
  if (!localStorage.getItem('sv_seller_credits')) {
    localStorage.setItem('sv_seller_credits', '25'); // Pre-seeded seller starts with 25 credits
  }
  if (localStorage.getItem('sv_demo_mode') === null) {
    localStorage.setItem('sv_demo_mode', 'false'); // Use the real backend by default; toggle demo mode in the Demo Controller
  }
  if (!localStorage.getItem('sv_users')) {
    const defaultUsers = [
      { email: 'theoria.labs@gmail.com', role: 'admin', status: 'active', created_at: '2026-07-07T12:00:00Z' }
    ];
    localStorage.setItem('sv_users', JSON.stringify(defaultUsers));
  }
  if (!localStorage.getItem('sv_commission_rates')) {
    const defaultRates = [
      { min: 0, max: 100, rate: 1 },
      { min: 100, max: 500, rate: 5 },
      { min: 500, max: 1000, rate: 10 },
      { min: 1000, max: 999999, rate: 15 }
    ];
    localStorage.setItem('sv_commission_rates', JSON.stringify(defaultRates));
  }
}

// Ensure database is initialized in browser context
if (typeof window !== 'undefined') {
  initLocalDb();
}

// Read states from LocalStorage
export const getDemoMode = () => {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem('sv_demo_mode') === 'true';
};

export const setDemoMode = (val) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem('sv_demo_mode', String(val));
};

export const getForcedError = () => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('sv_forced_error') || null;
};

export const setForcedError = (err) => {
  if (typeof window === 'undefined') return;
  if (!err) {
    localStorage.removeItem('sv_forced_error');
  } else {
    localStorage.setItem('sv_forced_error', err);
  }
};

// Reset function
export const resetDemoDb = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('sv_files');
  localStorage.removeItem('sv_keys');
  localStorage.removeItem('sv_logs');
  localStorage.removeItem('sv_seller_credits');
  localStorage.removeItem('sv_token');
  localStorage.removeItem('sv_user');
  localStorage.removeItem('sv_users');
  localStorage.removeItem('sv_commission_rates');
  initLocalDb();
};

// Define Admins Database (with unique security tokens)
const MOCK_ADMINS = [
  { email: 'theoria.labs@gmail.com', password: 'SecureVault@26', token: 'SV-ADMIN-26' }
];

// Commission Pricing Tier Helper
export const calculateCommission = (standardPrice) => {
  const price = parseFloat(standardPrice) || 0;
  let ratePercent = 1; // default fallback 1%
  
  if (typeof window !== 'undefined') {
    try {
      const ratesStr = localStorage.getItem('sv_commission_rates');
      if (ratesStr) {
        const brackets = JSON.parse(ratesStr);
        const match = brackets.find(b => price >= b.min && price < b.max);
        if (match) {
          ratePercent = match.rate;
        }
      }
    } catch {
      // fallback
    }
  } else {
    // SSR fallback
    if (price > 1000) ratePercent = 15;
    else if (price > 500) ratePercent = 10;
    else if (price > 100) ratePercent = 5;
  }

  const rate = ratePercent / 100;
  const amount = price * rate;
  return {
    rate: ratePercent, // percentage
    amount: parseFloat(amount.toFixed(2)),
    finalPrice: parseFloat((price + amount).toFixed(2))
  };
};

// API Client
export const api = {
  // Common request handler that respects demo mode and forced errors
  async request(path, options = {}) {
    const isDemo = getDemoMode();
    if (isDemo) await delay(); // simulated latency for demo skeleton screens only

    const forcedError = getForcedError();

    if (isDemo && forcedError) {
      // Clear error immediately after throwing so it behaves like a single failure injection
      setForcedError(null);
      const errorMap = {
        HWID_MISMATCH: { error_code: 'HWID_MISMATCH', message: 'This key is already bound to a different device.' },
        SELLER_OUT_OF_CREDITS: { error_code: 'SELLER_OUT_OF_CREDITS', message: 'This seller is temporarily out of key credits.' },
        RATE_LIMITED: { error_code: 'RATE_LIMITED', message: 'Too many requests. Please try again in 15 minutes.' },
        USES_EXHAUSTED: { error_code: 'USES_EXHAUSTED', message: 'The decryption limit for this license key has been reached.' },
        KEY_REVOKED: { error_code: 'KEY_REVOKED', message: 'This license has been administrative revoked due to refund abuse.' },
        TOKEN_EXPIRED: { error_code: 'TOKEN_EXPIRED', message: 'Your login token has expired. Please authenticate again.' }
      };
      
      const resErr = errorMap[forcedError] || { error_code: 'VALIDATION_ERROR', message: 'An unexpected validation error occurred.' };
      throw new Error(JSON.stringify(resErr));
    }

    // Intercept active requests to check for user suspension
    if (typeof window !== 'undefined') {
      const currentUser = this.getCurrentUser();
      if (currentUser && currentUser.role !== 'admin') {
        const users = JSON.parse(localStorage.getItem('sv_users') || '[]');
        const u = users.find(usr => usr.email === currentUser.email);
        if (u && u.status === 'suspended') {
          this.logout();
          window.dispatchEvent(new Event('auth-change'));
          throw new Error(JSON.stringify({ error_code: 'ACCOUNT_SUSPENDED', message: 'Session terminated. Your account has been suspended.' }));
        }
      }
    }

    if (!isDemo) {
      // Execute REAL HTTP call to backend
      try {
        const headers = { 'Content-Type': 'application/json', ...options.headers };
        const token = localStorage.getItem('sv_token');
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        
        const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(JSON.stringify(body || { error_code: 'SERVER_ERROR', message: 'Server returned a status ' + res.status }));
        }
        if (res.status === 204) return null;
        const data = await res.json();
        // Persist the session after a successful real-backend auth. Demo mode stores
        // the user/token inside mockFlows; the real path previously stored nothing, so
        // getCurrentUser() returned null and the post-login redirect crashed.
        if ((path === '/auth/login' || path === '/auth/register') && data && data.access_token) {
          this.setSession(data.access_token, options.body);
        }
        return data;
      } catch (err) {
        if (err.message && err.message.startsWith('{')) throw err;
        throw new Error(JSON.stringify({ error_code: 'CONNECTION_FAILED', message: 'Unable to connect to local server at ' + BASE_URL }));
      }
    }

    // Otherwise, execute the LOCAL STORAGE MOCK DB flows
    return this.mockFlows(path, options);
  },

  mockFlows(path, options) {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : {};
    
    // Auth endpoints
    if (path === '/auth/register' && method === 'POST') {
      const { email, role } = body;
      const selectedRole = role || 'buyer';

      const users = JSON.parse(localStorage.getItem('sv_users') || '[]');
      const suspendedUser = users.find(u => u.email === email && u.status === 'suspended');
      if (suspendedUser) {
        throw new Error(JSON.stringify({ error_code: 'ACCOUNT_SUSPENDED', message: 'Your account has been suspended for policy violations.' }));
      }
      
      const existingUser = users.find(u => u.email === email);
      if (!existingUser) {
        users.push({ email, role: selectedRole, status: 'active', created_at: new Date().toISOString() });
        localStorage.setItem('sv_users', JSON.stringify(users));
      }
      
      const user = { email, role: selectedRole };
      localStorage.setItem('sv_user', JSON.stringify(user));
      localStorage.setItem('sv_token', 'mock-jwt-token-' + selectedRole);
      
      if (selectedRole === 'seller') {
        localStorage.setItem('sv_seller_credits', '0'); // New seller accounts start with 0 credits
      }
      
      return { access_token: 'mock-jwt-token-' + selectedRole, token_type: 'bearer', expires_in: 1800 };
    }

    if (path === '/auth/login' && method === 'POST') {
      const { email, password, totp_code } = body;
      
      // Is it an Admin account?
      const matchingAdmin = MOCK_ADMINS.find(a => a.email === email);
      if (matchingAdmin) {
        if (matchingAdmin.password !== password || matchingAdmin.token !== totp_code) {
          throw new Error(JSON.stringify({ error_code: 'UNAUTHORIZED', message: 'Invalid credentials or incorrect security token.' }));
        }
        const user = { email, role: 'admin' };
        localStorage.setItem('sv_user', JSON.stringify(user));
        localStorage.setItem('sv_token', 'mock-jwt-token-admin');
        return { access_token: 'mock-jwt-token-admin', token_type: 'bearer', expires_in: 900 };
      }

      // Check standard login profiles
      const users = JSON.parse(localStorage.getItem('sv_users') || '[]');
      const existingUser = users.find(u => u.email === email);
      if (existingUser && existingUser.status === 'suspended') {
        throw new Error(JSON.stringify({ error_code: 'ACCOUNT_SUSPENDED', message: 'Your account has been administrative suspended for audit violations.' }));
      }

      let role = email.includes('seller') ? 'seller' : 'buyer';
      if (existingUser) {
        role = existingUser.role;
      } else {
        users.push({ email, role, status: 'active', created_at: new Date().toISOString() });
        localStorage.setItem('sv_users', JSON.stringify(users));
      }

      const user = { email, role };
      localStorage.setItem('sv_user', JSON.stringify(user));
      localStorage.setItem('sv_token', 'mock-jwt-token-' + role);
      
      return { access_token: 'mock-jwt-token-' + role, token_type: 'bearer', expires_in: 1800 };
    }

    if (path === '/auth/refresh' && method === 'POST') {
      const user = this.getCurrentUser();
      if (!user || user.role === 'admin') {
        throw new Error(JSON.stringify({ error_code: 'UNAUTHORIZED', message: 'Session expired or not authorized.' }));
      }
      return { access_token: 'mock-jwt-token-refreshed', token_type: 'bearer', expires_in: 1800 };
    }

    // Seller endpoints
    if (path === '/seller/files') {
      const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
      const currentUser = this.getCurrentUser();
      
      if (method === 'GET') {
        if (!currentUser) return [];
        // Only return files owned by this logged-in seller
        return files.filter(f => f.seller_id === currentUser.email);
      }
      
      if (method === 'POST') {
        const credits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
        if (credits <= 0) {
          throw new Error(JSON.stringify({ error_code: 'SELLER_OUT_OF_CREDITS', message: 'No key credits remaining to register files.' }));
        }
        
        const newFile = {
          id: 'file-uuid-' + Math.random().toString(36).substr(2, 9),
          title: body.title,
          price: parseFloat(body.price),
          standard_price: parseFloat(body.standard_price || body.price),
          platform_commission: parseFloat(body.platform_commission || 0),
          validity_period: body.validity_period || 'Lifetime',
          source_location: body.source_location || 'procured',
          default_uses_per_key: 5,
          seller_id: currentUser ? currentUser.email : 'seller@securevault.io',
          is_active: true,
          created_at: new Date().toISOString(),
          storage_key: body.storage_key,
          declared_hash: body.declared_hash
        };
        
        files.push(newFile);
        localStorage.setItem('sv_files', JSON.stringify(files));
        return newFile;
      }
    }

    if (path === '/seller/upload-url' && method === 'POST') {
      const randKey = 'uploads/file_' + Math.random().toString(36).substr(2, 9) + '.enc';
      return {
        upload_url: 'https://mock-s3-upload-bucket.s3.amazonaws.com/' + randKey + '?signature=mock',
        storage_key: randKey
      };
    }

    if (path === '/seller/keys-remaining' && method === 'GET') {
      const currentUser = this.getCurrentUser();
      // If new registered seller, starting credits is synced via storage
      const credits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
      return { keys_remaining: credits };
    }

    if (path === '/seller/key-packs' && method === 'GET') {
      // Mirrors the backend KEY_PACKS catalog so demo mode matches real mode.
      return [
        { id: 'starter', label: 'Starter — 5 keys', credits: 5, price: 299.0 },
        { id: 'value', label: 'Value — 12 keys (10 + 2 free)', credits: 12, price: 550.0 }
      ];
    }

    if (path === '/seller/buy-pack' && method === 'POST') {
      // Simulate Razorpay pack order creation for the chosen tier.
      const mockPacks = {
        starter: { credits: 5, price: 299.0 },
        value: { credits: 12, price: 550.0 }
      };
      const pack = mockPacks[body.pack_id];
      if (!pack) {
        throw new Error(JSON.stringify({ error_code: 'VALIDATION_ERROR', message: 'Unknown key pack.' }));
      }
      return {
        razorpay_order_id: 'order_sell_' + Math.random().toString(36).substr(2, 9).toUpperCase(),
        amount: pack.price,
        credits: pack.credits,
        pack_id: body.pack_id
      };
    }

    // Buyer endpoints
    if (path.startsWith('/buyer/marketplace')) {
      const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
      
      // Check if it is a single file details
      const idMatch = path.match(/\/buyer\/marketplace\/([a-zA-Z0-9-]+)/);
      if (idMatch) {
        const fileId = idMatch[1];
        const file = files.find(f => f.id === fileId);
        if (!file) throw new Error(JSON.stringify({ error_code: 'INVALID_KEY', message: 'Listing not found.' }));
        return file;
      }

      // Return active listings
      return files.filter(f => f.is_active);
    }

    if (path === '/buyer/purchase' && method === 'POST') {
      const { file_id } = body;
      
      // Look up files to find seller email
      const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
      const file = files.find(f => f.id === file_id);
      if (!file) {
        throw new Error(JSON.stringify({ error_code: 'INVALID_KEY', message: 'Asset not found.' }));
      }
      
      const credits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
      if (credits <= 0) {
        throw new Error(JSON.stringify({ error_code: 'SELLER_OUT_OF_CREDITS', message: 'This seller is temporarily out of key credits.' }));
      }

      return {
        razorpay_order_id: 'order_buy_' + Math.random().toString(36).substr(2, 9).toUpperCase(),
        amount: file.price // Set order price to listing price
      };
    }

    if (path === '/buyer/my-keys' && method === 'GET') {
      return JSON.parse(localStorage.getItem('sv_keys') || '[]');
    }

    // Admin endpoints
    if (path.startsWith('/admin/disputes/')) {
      const keyString = path.split('/')[3];
      const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
      const keyExists = keys.find(k => k.key_string === keyString);

      if (!keyExists && keyString !== 'INVALID_TEST_KEY') {
        throw new Error(JSON.stringify({ error_code: 'INVALID_KEY', message: 'No license key found for that key_string.' }));
      }

      const logs = JSON.parse(localStorage.getItem('sv_logs') || '{}');
      return logs[keyString] || [];
    }

    if (path === '/admin/users' && method === 'GET') {
      return JSON.parse(localStorage.getItem('sv_users') || '[]');
    }

    if (path === '/admin/users/toggle-status' && method === 'POST') {
      const { email } = body;
      const users = JSON.parse(localStorage.getItem('sv_users') || '[]');
      const index = users.findIndex(u => u.email === email);
      if (index !== -1) {
        users[index].status = users[index].status === 'active' ? 'suspended' : 'active';
        localStorage.setItem('sv_users', JSON.stringify(users));
        return users[index];
      }
      throw new Error(JSON.stringify({ error_code: 'USER_NOT_FOUND', message: 'Account profile not found.' }));
    }

    if (path === '/admin/commission-rates' && method === 'GET') {
      return JSON.parse(localStorage.getItem('sv_commission_rates') || '[]');
    }

    if (path === '/admin/commission-rates' && method === 'POST') {
      const { brackets } = body;
      localStorage.setItem('sv_commission_rates', JSON.stringify(brackets));
      return brackets;
    }

    if (path === '/admin/files' && method === 'GET') {
      const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
      return files.map(f => ({
        id: f.id,
        title: f.title,
        price: f.price,
        is_active: f.is_active !== false,
        default_uses_per_key: f.default_uses_per_key || 3,
        seller_email: f.seller_id || 'seller@securevault.io',
        created_at: f.created_at || new Date().toISOString()
      }));
    }

    if (path === '/admin/keys' && method === 'GET') {
      const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
      const currentUser = this.getCurrentUser();
      return keys.map(k => ({
        key_string: k.key_string,
        file_title: k.file_title || 'Protected File',
        seller_email: 'seller@securevault.io',
        buyer_email: currentUser ? currentUser.email : 'buyer@securevault.dev',
        uses_remaining: k.uses_remaining != null ? k.uses_remaining : 3,
        status: k.status || 'active',
        issued_at: k.issued_at || new Date().toISOString()
      }));
    }

    if (path === '/admin/transactions' && method === 'GET') {
      const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
      const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
      const currentUser = this.getCurrentUser();
      return keys.map((k, i) => {
        const file = files.find(f => f.id === k.file_id) || {};
        const price = file.price || 9.99;
        const comm = calculateCommission(price);
        return {
          id: 'txn-' + i,
          buyer_email: currentUser ? currentUser.email : 'buyer@securevault.dev',
          item: k.file_title || file.title || 'Protected File',
          amount: price,
          commission_amount: comm.amount,
          commission_rate: comm.rate,
          status: 'paid',
          created_at: k.issued_at || new Date().toISOString()
        };
      });
    }

    throw new Error(JSON.stringify({ error_code: 'VALIDATION_ERROR', message: 'Route mockup not implemented.' }));
  },

  // Interactive local helpers (called by Demo Controller to simulate backend updates)
  getCurrentUser() {
    if (typeof window === 'undefined') return null;
    const userStr = localStorage.getItem('sv_user');
    return userStr ? JSON.parse(userStr) : null;
  },

  // Persist a real-backend session: store the JWT and derive {email, role} from it.
  // Role is read from the signed JWT claim the backend embeds; email is the one just
  // submitted. This mirrors what demo-mode mockFlows already does in local storage.
  setSession(accessToken, rawBody) {
    if (typeof window === 'undefined' || !accessToken) return null;
    localStorage.setItem('sv_token', accessToken);

    let email = '';
    try {
      if (rawBody) email = (JSON.parse(rawBody).email || '').toLowerCase().trim();
    } catch { /* body not JSON — leave email blank */ }

    let role = 'buyer';
    try {
      const part = accessToken.split('.')[1];
      if (part) {
        let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const claims = JSON.parse(atob(b64));
        if (claims.role) role = claims.role;
      }
    } catch { /* malformed token — fall back to buyer */ }

    const user = { email, role };
    localStorage.setItem('sv_user', JSON.stringify(user));
    return user;
  },

  logout() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem('sv_token');
    localStorage.removeItem('sv_user');
  },

  // Simulator helper: simulates client decryption triggering verify API requests
  simulateVerify(keyString, failCode = null) {
    if (typeof window === 'undefined') return;
    
    const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
    const logs = JSON.parse(localStorage.getItem('sv_logs') || '{}');
    const index = keys.findIndex(k => k.key_string === keyString);
    
    if (index === -1) return { error: 'Key not found' };
    const key = keys[index];
    
    if (!logs[keyString]) logs[keyString] = [];
    const logId = logs[keyString].length + 1;
    
    const entry = {
      id: logId,
      ip_address: '109.122.' + Math.floor(Math.random() * 255) + '.' + Math.floor(Math.random() * 255),
      hwid_hash: failCode === 'HWID_MISMATCH' ? 'hwid-attacker-device-666' : 'hwid-user-pc-primary-322',
      action: 'verify_attempt',
      created_at: new Date().toISOString()
    };

    if (failCode) {
      entry.result = failCode.toLowerCase();
      logs[keyString].push(entry);
      localStorage.setItem('sv_logs', JSON.stringify(logs));
      return { success: false, error: failCode };
    }

    if (key.status === 'revoked') {
      entry.result = 'revoked';
      logs[keyString].push(entry);
      localStorage.setItem('sv_logs', JSON.stringify(logs));
      return { success: false, error: 'KEY_REVOKED' };
    }

    if (key.uses_remaining <= 0) {
      entry.result = 'exhausted';
      logs[keyString].push(entry);
      localStorage.setItem('sv_logs', JSON.stringify(logs));
      return { success: false, error: 'USES_EXHAUSTED' };
    }

    // Success verify
    entry.result = 'success';
    logs[keyString].push(entry);
    
    // Auto confirm decrypt 2 seconds later in simulation
    const confirmEntry = {
      id: logId + 1,
      ip_address: entry.ip_address,
      hwid_hash: entry.hwid_hash,
      action: 'decrypt_confirmed',
      result: 'success',
      created_at: new Date(Date.now() + 2000).toISOString()
    };
    logs[keyString].push(confirmEntry);
    
    key.uses_remaining = Math.max(0, key.uses_remaining - 1);
    if (key.uses_remaining === 0) {
      key.status = 'exhausted';
    }
    
    keys[index] = key;
    localStorage.setItem('sv_keys', JSON.stringify(keys));
    localStorage.setItem('sv_logs', JSON.stringify(logs));
    
    // Dispatch a storage event to alert open tabs
    window.dispatchEvent(new Event('storage'));
    return { success: true, key };
  },

  // Simulates credit additions
  simulateAddCredits(amount = 100) {
    if (typeof window === 'undefined') return;
    const credits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
    localStorage.setItem('sv_seller_credits', String(credits + amount));
    window.dispatchEvent(new Event('storage'));
  },

  // Simulates a successful key purchase
  simulatePurchaseKey(fileId) {
    if (typeof window === 'undefined') return;
    
    const files = JSON.parse(localStorage.getItem('sv_files') || '[]');
    const file = files.find(f => f.id === fileId);
    if (!file) return { error: 'File not found' };

    const credits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
    if (credits <= 0) {
      return { error: 'SELLER_OUT_OF_CREDITS' };
    }

    // Decrement credits
    localStorage.setItem('sv_seller_credits', String(credits - 1));

    // Generate license key
    const newKey = {
      key_string: 'SV-' + Math.random().toString(36).substr(2, 4).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase(),
      file_id: fileId,
      file_title: file.title,
      uses_remaining: file.default_uses_per_key,
      status: 'active',
      issued_at: new Date().toISOString()
    };

    const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
    keys.unshift(newKey);
    localStorage.setItem('sv_keys', JSON.stringify(keys));

    // Seed empty logs
    const logs = JSON.parse(localStorage.getItem('sv_logs') || '{}');
    logs[newKey.key_string] = [];
    localStorage.setItem('sv_logs', JSON.stringify(logs));

    window.dispatchEvent(new Event('storage'));
    return { success: true, key: newKey };
  }
};



// ---------------------------------------------------------------------------
// Payment (Razorpay Checkout) + real file-upload helpers.
// Used by the seller (buy-pack) and buyer (purchase) flows in REAL mode. In
// demo mode the pages keep their built-in simulation instead of calling these.
// ---------------------------------------------------------------------------

// The publishable Razorpay key id for the browser Checkout widget. This is the
// PUBLIC key_id (safe to expose); the secret stays on the backend only.
export const getRazorpayKeyId = () =>
  (typeof process !== 'undefined' && process.env && process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID) || '';

// Inject Razorpay's checkout.js once and resolve when it is ready.
export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);
    const existing = document.getElementById('razorpay-checkout-js');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const s = document.createElement('script');
    s.id = 'razorpay-checkout-js';
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// Open the real Razorpay Checkout widget for an order returned by the backend.
// order: { razorpay_order_id, amount }. Throws (with the app error envelope) if
// the key isn't configured or the script can't load, so callers can surface it.
export async function openRazorpayCheckout({ order, name = 'SecureVault', description = '', prefillEmail = '', onSuccess, onDismiss, onError }) {
  const keyId = getRazorpayKeyId();
  if (!keyId) {
    throw new Error(JSON.stringify({
      error_code: 'VALIDATION_ERROR',
      message: 'Razorpay is not configured yet. Add NEXT_PUBLIC_RAZORPAY_KEY_ID to frontend/.env.local (and the backend keys) to take live payments.'
    }));
  }
  const ok = await loadRazorpayScript();
  if (!ok || typeof window === 'undefined' || !window.Razorpay) {
    throw new Error(JSON.stringify({
      error_code: 'CONNECTION_FAILED',
      message: 'Could not load Razorpay Checkout. Check your network connection.'
    }));
  }
  const options = {
    key: keyId,
    order_id: order.razorpay_order_id,
    amount: Math.round((order.amount || 0) * 100), // paise
    currency: 'INR',
    name,
    description,
    theme: { color: '#00f5d4' },
    handler: (response) => { if (onSuccess) onSuccess(response); },
    modal: { ondismiss: () => { if (onDismiss) onDismiss(); } }
  };
  if (prefillEmail) options.prefill = { email: prefillEmail };
  const rzp = new window.Razorpay(options);
  if (onError) rzp.on('payment.failed', (resp) => onError(resp));
  rzp.open();
}

// Compute the real SHA-256 hex digest of a File/Blob in the browser.
export async function computeSha256Hex(file) {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// PUT the raw file bytes to the upload target from POST /seller/upload-url.
// The dev/local backend returns a relative path (/seller/upload-raw/{key}); a
// real S3/R2 presigned URL is absolute — both are handled. No auth header: the
// URL itself is the capability (a presigned URL rejects extra signed headers).
export async function putFileToUploadUrl(uploadUrl, file) {
  const url = /^https?:\/\//i.test(uploadUrl) ? uploadUrl : `${BASE_URL}${uploadUrl}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file
    });
  } catch {
    throw new Error(JSON.stringify({ error_code: 'CONNECTION_FAILED', message: 'Could not reach the upload endpoint at ' + BASE_URL }));
  }
  if (!res.ok) {
    throw new Error(JSON.stringify({ error_code: 'FILE_IO_ERROR', message: 'File upload failed (HTTP ' + res.status + ').' }));
  }
  return true;
}
