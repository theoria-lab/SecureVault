'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/utils/api';

export default function AdminDashboard() {
  const router = useRouter();

  const [isAdmin, setIsAdmin] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  
  // Dashboard & Navigation tabs
  const [activeTab, setActiveTab] = useState('disputes'); // 'disputes' | 'users' | 'rates'
  const [users, setUsers] = useState([]);
  const [brackets, setBrackets] = useState([]);
  const [calcPrice, setCalcPrice] = useState('');
  const [calculatedPayout, setCalculatedPayout] = useState(null);

  // Oversight tabs (backed by the admin endpoints: files, keys, transactions)
  const [files, setFiles] = useState([]);
  const [keys, setKeys] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [tabLoading, setTabLoading] = useState(false);

  // Login Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [securityToken, setSecurityToken] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Disputes Search State
  const [searchKey, setSearchKey] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [activeSearchedKey, setActiveSearchedKey] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);

  // List of pre-seeded logs for easy dispute testing
  const demoKeys = [
    'SV-7F2A-9K1D-3M8Q-XZ01',
    'SV-4D88-7X1Z-9P4W-BC02',
    'SV-REV0-9999-VOID-KEYS'
  ];

  // List of mock admins for testing hints
  const testAdmins = [
    { email: 'theoria.labs@gmail.com', token: 'SV-ADMIN-26' }
  ];

  const loadAdminData = async () => {
    try {
      const usersRes = await api.request('/admin/users');
      setUsers(usersRes);
      
      const ratesRes = await api.request('/admin/commission-rates');
      setBrackets(ratesRes);
    } catch (err) {
      // Ignore initial load failure
    }
  };

  const loadOversight = async (tab) => {
    setTabLoading(true);
    setErrorMsg('');
    try {
      if (tab === 'listings') setFiles(await api.request('/admin/files'));
      else if (tab === 'keys') setKeys(await api.request('/admin/keys'));
      else if (tab === 'ledger') setTransactions(await api.request('/admin/transactions'));
    } catch (err) {
      setErrorMsg('Failed to load ' + tab + ' data.');
    } finally {
      setTabLoading(false);
    }
  };

  const verifyRole = async () => {
    setSessionLoading(true);
    const user = api.getCurrentUser();
    if (user && user.role === 'admin') {
      setIsAdmin(true);
      await loadAdminData();
    } else {
      setIsAdmin(false);
    }
    setSessionLoading(false);
  };

  useEffect(() => {
    verifyRole();
    window.addEventListener('storage', verifyRole);
    window.addEventListener('auth-change', verifyRole);
    return () => {
      window.removeEventListener('storage', verifyRole);
      window.removeEventListener('auth-change', verifyRole);
    };
  }, []);

  const handleAdminLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');

    try {
      await api.request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          totp_code: securityToken
        })
      });

      window.dispatchEvent(new Event('auth-change'));
      setIsAdmin(true);
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setLoginError(errObj.message || 'Invalid credentials or security token.');
      } catch {
        setLoginError('Authentication failed. Server could not be reached.');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSearchDispute = async (e) => {
    if (e) e.preventDefault();
    if (!searchKey.trim()) return;

    setSearchLoading(true);
    setErrorMsg('');
    setAuditLogs([]);
    setActiveSearchedKey('');

    try {
      const logs = await api.request(`/admin/disputes/${searchKey.trim()}`);
      setAuditLogs(logs);
      setActiveSearchedKey(searchKey.trim());
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Dispute audit lookup failed.');
      }
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectDemoKey = (keyStr) => {
    setSearchKey(keyStr);
    // Trigger lookup instantly
    setTimeout(() => {
      setSearchLoading(true);
      setErrorMsg('');
      setAuditLogs([]);
      setActiveSearchedKey('');
      
      api.request(`/admin/disputes/${keyStr}`).then(logs => {
        setAuditLogs(logs);
        setActiveSearchedKey(keyStr);
        setSearchLoading(false);
      }).catch(err => {
        try {
          const errObj = JSON.parse(err.message);
          setErrorMsg(errObj.message);
        } catch {
          setErrorMsg('Dispute audit lookup failed.');
        }
        setSearchLoading(false);
      });
    }, 100);
  };

  const handleToggleUserStatus = async (userEmail) => {
    try {
      setErrorMsg('');
      await api.request('/admin/users/toggle-status', {
        method: 'POST',
        body: JSON.stringify({ email: userEmail })
      });
      await loadAdminData();
    } catch (err) {
      setErrorMsg('Failed to update account status.');
    }
  };

  const handleUpdateBracketRate = (index, value) => {
    const updated = [...brackets];
    updated[index].rate = parseInt(value, 10) || 0;
    setBrackets(updated);
  };

  const handleSaveRates = async () => {
    try {
      setErrorMsg('');
      await api.request('/admin/commission-rates', {
        method: 'POST',
        body: JSON.stringify({ brackets })
      });
      window.dispatchEvent(new Event('storage'));
      alert('Pricing commission brackets successfully updated globally!');
    } catch {
      setErrorMsg('Failed to update commission brackets.');
    }
  };

  useEffect(() => {
    const price = parseFloat(calcPrice) || 0;
    if (price <= 0) {
      setCalculatedPayout(null);
      return;
    }

    const match = brackets.find(b => price >= b.min && price < b.max);
    const ratePercent = match ? match.rate : 1;
    const commissionVal = price * (ratePercent / 100);
    const taxVal = price * 0.18; // 18% GST tax
    const sellerPayout = price - commissionVal;
    const totalBuyerCost = price + taxVal;

    setCalculatedPayout({
      rate: ratePercent,
      commission: commissionVal,
      tax: taxVal,
      payout: sellerPayout,
      total: totalBuyerCost
    });
  }, [calcPrice, brackets]);

  if (sessionLoading) {
    return (
      <div className="container py-12 flex-center">
        <div className="skeleton-loader skeleton"></div>
        <style jsx>{`
          .flex-center {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: calc(100vh - 120px);
          }
          .skeleton-loader {
            width: 50px;
            height: 50px;
            border-radius: 50%;
          }
        `}</style>
      </div>
    );
  }

  // Render Admin Login Portal directly if not authenticated
  if (!isAdmin) {
    return (
      <div className="admin-login-wrapper animate-fade-in">
        <div className="admin-login-card glass-panel glow-purple">
          <div className="login-header">
            <div className="shield-icon">🛡️</div>
            <h2>Admin Gating Portal</h2>
            <p>Cryptographic key auditing room. Enter credentials and your unique security token.</p>
          </div>

          {loginError && (
            <div className="error-alert">
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleAdminLoginSubmit}>
            <div className="form-group">
              <label className="form-label">Admin Email</label>
              <input 
                type="email" 
                className="form-input" 
                placeholder="e.g. admin1@securevault.io" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <input 
                type="password" 
                className="form-input" 
                placeholder="••••••••" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Security Token</label>
              <input 
                type="text" 
                className="form-input token-input" 
                placeholder="Unique security key" 
                value={securityToken}
                onChange={(e) => setSecurityToken(e.target.value)}
                required
              />
              <span className="input-hint">Security token is unique per administrator</span>
            </div>

            <button type="submit" className="btn w-full btn-accent" disabled={loginLoading}>
              {loginLoading ? 'Verifying Node Access...' : 'Verify Cryptographic Credentials'}
            </button>
          </form>

          {/* Test Admin Accounts Box */}
          <div className="test-accounts-box">
            <span className="box-label font-display">Test Admins (Mock Data)</span>
            <div className="accounts-list">
              {testAdmins.map((adm, i) => (
                <div key={i} className="test-acc-row" onClick={() => {
                  setEmail(adm.email);
                  setPassword('123123123');
                  setSecurityToken(adm.token);
                }}>
                  <span className="acc-email">{adm.email}</span>
                  <span className="acc-token">Token: <code>{adm.token}</code></span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <style jsx>{`
          .admin-login-wrapper {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: calc(100vh - 72px);
            padding: 40px 20px;
          }

          .admin-login-card {
            width: 100%;
            max-width: 440px;
            padding: 40px;
            border-radius: 20px;
            background: rgba(13, 20, 38, 0.7);
          }

          .login-header {
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            margin-bottom: 24px;
          }

          .shield-icon {
            font-size: 2.5rem;
            margin-bottom: 12px;
          }

          .login-header h2 {
            font-size: 1.45rem;
            margin-bottom: 6px;
            color: #fff;
          }

          .login-header p {
            font-size: 0.8rem;
            color: var(--text-muted);
            line-height: 1.4;
          }

          .token-input {
            letter-spacing: 0.1em;
            font-weight: 600;
            text-align: center;
          }

          .input-hint {
            display: block;
            font-size: 0.75rem;
            color: var(--text-muted);
            margin-top: 6px;
          }

          .error-alert {
            display: flex;
            align-items: center;
            gap: 10px;
            background: rgba(255, 0, 85, 0.08);
            border: 1px solid var(--danger);
            color: #fff;
            padding: 12px 16px;
            border-radius: 8px;
            font-size: 0.85rem;
            margin-bottom: 24px;
            line-height: 1.4;
          }

          .w-full {
            width: 100%;
          }

          .test-accounts-box {
            margin-top: 24px;
            border-top: 1px dashed var(--border-color);
            padding-top: 18px;
          }

          .box-label {
            display: block;
            font-size: 0.7rem;
            font-weight: 700;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
            margin-bottom: 8px;
          }

          .accounts-list {
            display: flex;
            flex-direction: column;
            gap: 6px;
          }

          .test-acc-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: rgba(255, 255, 255, 0.01);
            border: 1px solid var(--border-color);
            border-radius: 6px;
            padding: 6px 12px;
            cursor: pointer;
            transition: var(--transition);
          }

          .test-acc-row:hover {
            border-color: var(--accent);
            background: rgba(157, 78, 221, 0.03);
          }

          .acc-email {
            font-size: 0.75rem;
            color: var(--text-main);
          }

          .acc-token {
            font-size: 0.75rem;
            color: var(--text-muted);
          }

          .acc-token code {
            color: var(--accent);
            font-weight: 600;
          }
        `}</style>
      </div>
    );
  }

  // Render Admin disputes Room if authenticated
  return (
    <div className="container py-8 animate-fade-in">
      <div className="dashboard-header glass-panel">
        <div>
          <h1>Admin Control Room</h1>
          <p>Manage users, configure licensing commission brackets, and search dispute logs.</p>
        </div>
        <div className="admin-status">
          <span className="status-label">IP FILTER ENFORCED</span>
          <span className="status-indicator"></span>
        </div>
      </div>

      {/* Key Metrics Stats Row */}
      <div className="stats-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '30px' }}>
        <div className="stat-card glass-panel glow-purple" style={{ padding: '20px', borderRadius: '12px' }}>
          <div className="stat-header" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>Active Buyers</div>
          <div className="stat-value" style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fff', marginTop: '10px' }}>
            {users.filter(u => u.role === 'buyer').length} <span style={{ fontSize: '0.8rem', color: 'var(--primary)' }}>nodes</span>
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>Registered buyers with decryption keys</p>
        </div>

        <div className="stat-card glass-panel glow-purple" style={{ padding: '20px', borderRadius: '12px' }}>
          <div className="stat-header" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>Active Sellers</div>
          <div className="stat-value" style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fff', marginTop: '10px' }}>
            {users.filter(u => u.role === 'seller').length} <span style={{ fontSize: '0.8rem', color: 'var(--accent)' }}>studios</span>
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>Licensed content publishers</p>
        </div>

        <div className="stat-card glass-panel glow-purple" style={{ padding: '20px', borderRadius: '12px' }}>
          <div className="stat-header" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>System Traffic</div>
          <div className="stat-value" style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fff', marginTop: '10px' }}>
            14,204 <span style={{ fontSize: '0.8rem', color: 'var(--primary)' }}>req/day</span>
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>Real-time cryptographic trail scans</p>
        </div>
      </div>

      {/* Admin Tab Switcher */}
      <div className="tab-control glass-panel" style={{ display: 'flex', gap: '10px', padding: '12px 24px', marginBottom: '30px', borderRadius: '14px', flexWrap: 'wrap' }}>
        <button 
          className={`btn ${activeTab === 'disputes' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setActiveTab('disputes')}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          ⚖️ Disputes & Timeline
        </button>
        <button 
          className={`btn ${activeTab === 'users' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setActiveTab('users')}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          👥 User Management
        </button>
        <button 
          className={`btn ${activeTab === 'listings' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setActiveTab('listings'); loadOversight('listings'); }}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          🗂️ Listings
        </button>
        <button 
          className={`btn ${activeTab === 'keys' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setActiveTab('keys'); loadOversight('keys'); }}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          🔑 License Keys
        </button>
        <button 
          className={`btn ${activeTab === 'ledger' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setActiveTab('ledger'); loadOversight('ledger'); }}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          💰 Commission Ledger
        </button>
        <button 
          className={`btn ${activeTab === 'rates' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setActiveTab('rates')}
          style={{ padding: '8px 18px', fontSize: '0.85rem' }}
        >
          ⚙️ Rates & Tax Configurator
        </button>
      </div>

      {/* Main Tab Render Switch */}
      {activeTab === 'disputes' && (
        <div className="disputes-layout">
          {/* Search Panel */}
          <div className="search-pane glass-panel">
            <h3>Verify Key License Trail</h3>
            <p className="pane-desc">Enter the exact license key string to fetch its verification attempts, hardware bindings, and confirmations.</p>

            <form onSubmit={handleSearchDispute} className="search-form">
              <div className="form-group">
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="e.g. SV-7F2A-9K1D-3M8Q-XZ01" 
                  value={searchKey}
                  onChange={(e) => setSearchKey(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-accent w-full" disabled={searchLoading}>
                {searchLoading ? 'Scanning Logs...' : 'Execute Audit Lookup'}
              </button>
            </form>

            <div className="demo-keys-box">
              <label className="section-label">Pre-seeded Keys in Database</label>
              <div className="demo-btn-list">
                {demoKeys.map(k => (
                  <button 
                    key={k} 
                    className={`demo-key-btn ${searchKey === k ? 'active' : ''}`}
                    onClick={() => handleSelectDemoKey(k)}
                  >
                    <code>{k}</code>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Timeline Panel */}
          <div className="timeline-pane glass-panel">
            <div className="pane-header">
              <h3>Audit Timeline</h3>
              {activeSearchedKey && (
                <span className="active-key-badge">
                  Key: <code>{activeSearchedKey}</code>
                </span>
              )}
            </div>

            {searchLoading ? (
              <div className="timeline-loader skeleton">
                <div className="scan-line"></div>
                <span>Decrypting immutable audit records...</span>
              </div>
            ) : errorMsg ? (
              <div className="error-alert max-w-timeline">
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                <span>{errorMsg}</span>
              </div>
            ) : !activeSearchedKey ? (
              <div className="empty-timeline-state">
                <div className="magnify-icon">🔍</div>
                <h4>No Active Audit View</h4>
                <p>Enter a license key string on the left or select a pre-seeded key to scan history.</p>
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="empty-timeline-state">
                <div className="magnify-icon">✓</div>
                <h4>No History Logged</h4>
                <p>This license key exists in the registry, but has no decryption attempts or verifications recorded yet.</p>
              </div>
            ) : (
              <div className="audit-timeline">
                <div className="scan-overlay"></div>
                {auditLogs.map((log, index) => {
                  const isSuccess = log.result === 'success';
                  return (
                    <div key={log.id || index} className={`audit-item ${isSuccess ? 'success' : 'failed'}`}>
                      <div className="audit-dot">
                        {isSuccess ? '✓' : '!'}
                      </div>
                      
                      <div className="audit-card glass-panel">
                        <div className="audit-card-header">
                          <span className="action-txt">{log.action.replace('_', ' ')}</span>
                          <span className={`badge badge-outcome badge-${log.result}`}>
                            {log.result}
                          </span>
                        </div>

                        <div className="audit-meta-grid">
                          <div className="meta-item">
                            <span className="meta-label">Origin IP</span>
                            <span className="meta-val">{log.ip_address}</span>
                          </div>
                          <div className="meta-item">
                            <span className="meta-label">Hardware Hash (HWID)</span>
                            <span className="meta-val hash-val" title={log.hwid_hash || 'None'}>
                              {log.hwid_hash ? `${log.hwid_hash.substr(0, 18)}...` : 'None'}
                            </span>
                          </div>
                          <div className="meta-item">
                            <span className="meta-label">Timestamp</span>
                            <span className="meta-val">{new Date(log.created_at).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="search-pane glass-panel" style={{ width: '100%', padding: '30px' }}>
          <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', borderBottom: '1px solid rgba(255, 255, 255, 0.04)', paddingBottom: '16px' }}>
            <div>
              <h3>User Account Management</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Monitor all buyers and sellers registered on SecureVault. Suspend or reactivate nodes instantly.</p>
            </div>
            <span className="badge badge-active">{users.length} Total Users</span>
          </div>

          <div className="table-responsive">
            <table className="premium-table">
              <thead>
                <tr>
                  <th>User Email</th>
                  <th>Account Type</th>
                  <th>Node Status</th>
                  <th>Registration Date</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.email}>
                    <td className="font-bold">{u.email}</td>
                    <td>
                      <span className={`badge badge-role badge-${u.role}`} style={{ textTransform: 'uppercase', fontSize: '0.65rem' }}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.status === 'active' ? 'badge-active' : 'badge-revoked'}`}>
                        {u.status}
                      </span>
                    </td>
                    <td className="date-cell">{new Date(u.created_at || Date.now()).toLocaleDateString()}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button 
                        className={`btn btn-xs ${u.status === 'active' ? 'btn-outline-danger' : 'btn-outline-primary'}`}
                        style={{
                          padding: '4px 10px',
                          fontSize: '0.72rem',
                          borderRadius: '4px',
                          borderColor: u.status === 'active' ? 'var(--danger)' : 'var(--primary)',
                          color: u.status === 'active' ? 'var(--danger)' : 'var(--primary)',
                          background: 'transparent',
                          cursor: 'pointer'
                        }}
                        onClick={() => handleToggleUserStatus(u.email)}
                      >
                        {u.status === 'active' ? '🚫 Suspend Account' : '🔄 Reactivate Node'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'rates' && (
        <div className="disputes-layout">
          {/* Rates Editor */}
          <div className="search-pane glass-panel">
            <h3>Pricing Commission Brackets</h3>
            <p className="pane-desc">Set dynamic commission rates globally based on transaction value. Bracket rules apply automatically to seller payouts.</p>
            
            <div className="table-responsive" style={{ marginBottom: '24px' }}>
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Price Range (₹)</th>
                    <th style={{ width: '100px' }}>Commission (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {brackets.map((br, index) => (
                    <tr key={index}>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {br.max >= 999999 ? `Above ₹${br.min}` : `₹${br.min} to ₹${br.max}`}
                      </td>
                      <td>
                        <input 
                          type="number" 
                          className="form-input" 
                          style={{ padding: '6px 10px', fontSize: '0.85rem', width: '80px', textAlign: 'center' }}
                          value={br.rate} 
                          onChange={(e) => handleUpdateBracketRate(index, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button className="btn btn-accent w-full" onClick={handleSaveRates}>
              💾 Save Global Brackets
            </button>
          </div>

          {/* Tax & Payout Calculator */}
          <div className="timeline-pane glass-panel">
            <h3>Tax & Payout Calculator</h3>
            <p className="pane-desc">Verify commission splits and GST tax breakdowns for a specific listing price in real time.</p>
            
            <div className="form-group" style={{ marginBottom: '20px' }}>
              <label className="form-label">Simulation Product Price (₹)</label>
              <input 
                type="number" 
                className="form-input" 
                placeholder="e.g. 1000" 
                value={calcPrice}
                onChange={(e) => setCalcPrice(e.target.value)}
              />
            </div>

            {calculatedPayout ? (
              <div className="calc-breakdown-box" style={{ background: 'rgba(0, 0, 0, 0.25)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '24px' }}>
                <h4 style={{ color: 'var(--primary)', marginBottom: '16px', fontSize: '0.9rem', letterSpacing: '0.05em' }}>TRANSACTION BREAKDOWN</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Commission Share Percentage:</span>
                    <strong>{calculatedPayout.rate}%</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Admin Commission Share:</span>
                    <strong style={{ color: 'var(--primary)' }}>₹{calculatedPayout.commission.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>GST Tax (18%):</span>
                    <strong>₹{calculatedPayout.tax.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Seller Net Payout:</span>
                    <strong style={{ color: 'var(--accent)' }}>₹{calculatedPayout.payout.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
                    <span style={{ color: '#fff', fontWeight: '600' }}>Total Buyer Checkout Cost:</span>
                    <strong style={{ color: 'var(--primary)', fontSize: '1.1rem' }}>₹{calculatedPayout.total.toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem', border: '1px dashed rgba(255,255,255,0.05)', borderRadius: '12px' }}>
                Input a standard product price above to calculate splits.
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'listings' && (
        <div className="search-pane glass-panel" style={{ width: '100%', padding: '30px' }}>
          <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '16px' }}>
            <div>
              <h3>All Marketplace Listings</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Every registered product and the seller who owns it.</p>
            </div>
            <span className="badge badge-active">{files.length} Listings</span>
          </div>
          {tabLoading ? <p style={{ color: 'var(--text-muted)' }}>Loading listings…</p> : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead><tr><th>Product</th><th>Seller</th><th>Price</th><th>Uses / Key</th><th>Status</th></tr></thead>
                <tbody>
                  {files.map((f, i) => (
                    <tr key={f.id || i}>
                      <td className="font-bold">{f.title}</td>
                      <td className="date-cell">{f.seller_email}</td>
                      <td>₹{Number(f.price).toFixed(2)}</td>
                      <td>{f.default_uses_per_key}</td>
                      <td><span className={`badge ${f.is_active ? 'badge-active' : 'badge-revoked'}`}>{f.is_active ? 'active' : 'inactive'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'keys' && (
        <div className="search-pane glass-panel" style={{ width: '100%', padding: '30px' }}>
          <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '16px' }}>
            <div>
              <h3>Issued License Keys</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Every key, the seller it came from, and the buyer who holds it.</p>
            </div>
            <span className="badge badge-active">{keys.length} Keys</span>
          </div>
          {tabLoading ? <p style={{ color: 'var(--text-muted)' }}>Loading keys…</p> : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead><tr><th>Key</th><th>Product</th><th>Seller</th><th>Buyer</th><th>Uses Left</th><th>Status</th></tr></thead>
                <tbody>
                  {keys.map((k, i) => (
                    <tr key={k.key_string || i}>
                      <td><code style={{ fontSize: '0.75rem', color: 'var(--primary)' }}>{k.key_string}</code></td>
                      <td>{k.file_title}</td>
                      <td className="date-cell">{k.seller_email}</td>
                      <td className="date-cell">{k.buyer_email}</td>
                      <td>{k.uses_remaining}</td>
                      <td><span className={`badge badge-${k.status}`}>{k.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="search-pane glass-panel" style={{ width: '100%', padding: '30px' }}>
          <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '16px' }}>
            <div>
              <h3>Commission Ledger</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Every transaction and the platform commission recorded on it.</p>
            </div>
            <span className="badge badge-active">₹{transactions.reduce((s, t) => s + (Number(t.commission_amount) || 0), 0).toFixed(2)} commission</span>
          </div>
          {tabLoading ? <p style={{ color: 'var(--text-muted)' }}>Loading ledger…</p> : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead><tr><th>Buyer</th><th>Item</th><th>Amount</th><th>Commission</th><th>Rate</th><th>Status</th></tr></thead>
                <tbody>
                  {transactions.map((t, i) => (
                    <tr key={t.id || i}>
                      <td className="date-cell">{t.buyer_email}</td>
                      <td>{t.item}</td>
                      <td>₹{Number(t.amount).toFixed(2)}</td>
                      <td style={{ color: 'var(--primary)', fontWeight: 600 }}>{t.commission_amount != null ? '₹' + Number(t.commission_amount).toFixed(2) : '—'}</td>
                      <td>{t.commission_rate != null ? t.commission_rate + '%' : '—'}</td>
                      <td><span className={`badge ${t.status === 'paid' ? 'badge-active' : 'badge-revoked'}`}>{t.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <style jsx>{`
        .py-8 {
          padding-top: 32px;
          padding-bottom: 32px;
        }

        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 24px;
          margin-bottom: 32px;
          flex-wrap: wrap;
          gap: 16px;
        }

        .dashboard-header p {
          color: var(--text-muted);
          font-size: 0.9rem;
          margin-top: 4px;
        }

        .admin-status {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 16px;
          background: rgba(255, 0, 85, 0.08);
          border: 1px solid rgba(255, 0, 85, 0.2);
          border-radius: 6px;
        }

        .status-label {
          font-size: 0.7rem;
          color: var(--danger);
          font-weight: 700;
          letter-spacing: 0.05em;
        }

        .status-indicator {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--danger);
          box-shadow: 0 0 8px var(--danger);
          animation: pulse 1.5s infinite;
        }

        @keyframes pulse {
          0% { opacity: 0.4; }
          50% { opacity: 1; }
          100% { opacity: 0.4; }
        }

        .disputes-layout {
          display: grid;
          grid-template-columns: 1fr 2fr;
          gap: 24px;
        }

        @media (max-width: 900px) {
          .disputes-layout {
            grid-template-columns: 1fr;
          }
        }

        .search-pane {
          padding: 24px;
          height: fit-content;
        }

        .search-pane h3 {
          font-size: 1.15rem;
          margin-bottom: 8px;
        }

        .pane-desc {
          font-size: 0.8rem;
          color: var(--text-muted);
          line-height: 1.4;
          margin-bottom: 24px;
        }

        .search-form {
          margin-bottom: 24px;
        }

        .w-full {
          width: 100%;
        }

        .demo-keys-box {
          border-top: 1px solid var(--border-color);
          padding-top: 20px;
        }

        .section-label {
          display: block;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--text-muted);
          margin-bottom: 12px;
          font-weight: 600;
        }

        .demo-btn-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .demo-key-btn {
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid var(--border-color);
          border-radius: 6px;
          padding: 10px;
          text-align: left;
          cursor: pointer;
          transition: var(--transition);
          width: 100%;
        }

        .demo-key-btn:hover {
          border-color: var(--accent);
          background: rgba(157, 78, 221, 0.03);
        }

        .demo-key-btn.active {
          border-color: var(--primary);
          background: rgba(0, 245, 212, 0.03);
        }

        .demo-key-btn code {
          font-family: monospace;
          font-weight: 700;
          color: #fff;
        }

        /* Timeline Pane */
        .timeline-pane {
          padding: 24px;
          min-height: 400px;
          position: relative;
        }

        .pane-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
          border-bottom: 1px solid var(--border-color);
          padding-bottom: 16px;
          flex-wrap: wrap;
          gap: 10px;
        }

        .active-key-badge {
          font-size: 0.8rem;
          padding: 4px 10px;
          background: rgba(255, 255, 255, 0.05);
          border-radius: 4px;
          color: #fff;
        }

        .active-key-badge code {
          color: var(--primary);
          font-weight: 700;
        }

        /* Timeline loaders */
        .timeline-loader {
          height: 300px;
          border-radius: 12px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: var(--text-muted);
          font-family: var(--font-display);
          font-size: 0.9rem;
          position: relative;
          overflow: hidden;
        }

        .scan-line {
          position: absolute;
          left: 0;
          right: 0;
          top: 0;
          height: 2px;
          background: var(--primary);
          box-shadow: 0 0 10px var(--primary);
          animation: scan 2s infinite ease-in-out;
        }

        @keyframes scan {
          0% { top: 0%; }
          50% { top: 100%; }
          100% { top: 0%; }
        }

        .max-w-timeline {
          max-width: 600px;
          margin: 40px auto;
        }

        /* Empty states */
        .empty-timeline-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 300px;
          text-align: center;
        }

        .magnify-icon {
          font-size: 2.5rem;
          margin-bottom: 16px;
          color: var(--text-muted);
        }

        .empty-timeline-state h4 {
          font-size: 1.1rem;
          margin-bottom: 6px;
        }

        .empty-timeline-state p {
          color: var(--text-muted);
          font-size: 0.85rem;
          max-width: 320px;
          line-height: 1.4;
        }

        /* Timeline Items styling */
        .audit-card {
          margin-left: 10px;
          padding: 16px 20px;
        }

        .audit-card-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.03);
          padding-bottom: 8px;
        }

        .action-txt {
          font-family: var(--font-display);
          font-weight: 700;
          text-transform: uppercase;
          font-size: 0.85rem;
          letter-spacing: 0.05em;
          color: #fff;
        }

        .badge-outcome {
          font-size: 0.65rem;
        }

        .badge-success { background: rgba(0, 245, 212, 0.1); color: var(--primary); border: 1px solid rgba(0, 245, 212, 0.2); }
        .badge-invalid_key { background: rgba(255, 0, 85, 0.1); color: var(--danger); border: 1px solid rgba(255, 0, 85, 0.2); }
        .badge-hwid_mismatch { background: rgba(255, 0, 85, 0.1); color: var(--danger); border: 1px solid rgba(255, 0, 85, 0.2); }
        .badge-exhausted { background: rgba(255, 255, 255, 0.05); color: var(--text-muted); border: 1px solid rgba(255, 255, 255, 0.1); }
        .badge-revoked { background: rgba(255, 0, 85, 0.1); color: var(--danger); border: 1px solid rgba(255, 0, 85, 0.2); }

        .audit-meta-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 12px;
        }

        .meta-item {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .meta-label {
          font-size: 0.7rem;
          color: var(--text-muted);
          text-transform: uppercase;
        }

        .meta-val {
          font-size: 0.85rem;
          color: #fff;
          font-weight: 500;
        }

        .hash-val {
          font-family: monospace;
          font-size: 0.8rem;
          color: var(--text-muted);
        }

        .error-alert {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(255, 0, 85, 0.08);
          border: 1px solid var(--danger);
          color: #fff;
          padding: 12px 16px;
          border-radius: 8px;
          font-size: 0.85rem;
          margin-bottom: 24px;
          line-height: 1.4;
        }
      `}</style>
    </div>
  );
}
