'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, getDemoMode, setDemoMode, getForcedError, setForcedError, resetDemoDb } from '@/utils/api';

export default function DemoController() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [demoMode, setDemoActive] = useState(true);
  const [forcedError, setForcedErr] = useState('');
  const [keysList, setKeysList] = useState([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [decryptResult, setDecryptResult] = useState(null);
  const [credits, setCredits] = useState(25);
  const [activeTab, setActiveTab] = useState('config'); // 'config' | 'logins' | 'decrypt'

  const refreshState = () => {
    if (typeof window === 'undefined') return;
    setDemoActive(getDemoMode());
    setForcedErr(getForcedError() || '');
    
    const keys = JSON.parse(localStorage.getItem('sv_keys') || '[]');
    setKeysList(keys);
    if (keys.length > 0 && !selectedKey) {
      setSelectedKey(keys[0].key_string);
    }
    
    const remainingCredits = parseInt(localStorage.getItem('sv_seller_credits') || '0', 10);
    setCredits(remainingCredits);
  };

  useEffect(() => {
    refreshState();
    window.addEventListener('storage', refreshState);
    window.addEventListener('auth-change', refreshState);
    
    return () => {
      window.removeEventListener('storage', refreshState);
      window.removeEventListener('auth-change', refreshState);
    };
  }, []);

  const handleToggleDemoMode = (e) => {
    const active = e.target.checked;
    setDemoActive(active);
    setDemoMode(active);
    window.dispatchEvent(new Event('storage'));
    showToast(`Switched to ${active ? 'Interactive Mock' : 'Real API'} Mode`);
  };

  const handleSetError = (err) => {
    setForcedErr(err);
    setForcedError(err);
    showToast(err ? `Next API call will fail with: ${err}` : 'API Error injection cleared');
  };

  const handleQuickLogin = (role) => {
    const emails = {
      buyer: 'buyer@securevault.io',
      seller: 'seller@securevault.io',
      admin: 'admin@securevault.io'
    };
    
    // Quick login by executing API call directly
    api.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: emails[role],
        password: 'password123',
        totp_code: role === 'admin' ? '123456' : undefined
      })
    }).then(() => {
      window.dispatchEvent(new Event('auth-change'));
      showToast(`Logged in as ${role.toUpperCase()}`);
      
      if (role === 'buyer') router.push('/buyer');
      else if (role === 'seller') router.push('/seller');
      else if (role === 'admin') router.push('/admin');
    }).catch(err => {
      showToast(`Login failed: ${err.message}`);
    });
  };

  const handleSimulateDecrypt = (failCode = null) => {
    if (!selectedKey) {
      showToast('No key selected to decrypt.');
      return;
    }
    
    setDecryptResult('loading');
    
    setTimeout(() => {
      const res = api.simulateVerify(selectedKey, failCode);
      if (res.success) {
        setDecryptResult({ success: true, key: res.key });
        showToast('Decryption simulated successfully! Key count updated.');
      } else {
        setDecryptResult({ success: false, error: res.error });
        showToast(`Verification denied: ${res.error}`);
      }
      refreshState();
    }, 800);
  };

  const handleAddCredits = (amount) => {
    api.simulateAddCredits(amount);
    showToast(`Added +${amount} key credits to Seller.`);
    refreshState();
  };

  const handleReset = () => {
    if (confirm('Are you sure you want to restore the Mock Database to original defaults?')) {
      resetDemoDb();
      window.dispatchEvent(new Event('auth-change'));
      window.dispatchEvent(new Event('storage'));
      showToast('Database reset successfully!');
      router.push('/');
      refreshState();
    }
  };

  // Inline Toast System
  const [toastMsg, setToastMsg] = useState('');
  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  return (
    <>
      {toastMsg && (
        <div className="demo-toast">
          <div className="toast-glow"></div>
          <span className="toast-content">{toastMsg}</span>
        </div>
      )}

      <div className={`demo-controller-wrapper ${isOpen ? 'expanded' : ''}`}>
        {!isOpen ? (
          <button className="demo-trigger-btn" onClick={() => setIsOpen(true)}>
            <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
            <span>Demo Portal</span>
            <span className={`status-dot ${demoMode ? 'active' : ''}`}></span>
          </button>
        ) : (
          <div className="demo-panel glass-panel glow-teal">
            <div className="panel-header">
              <div className="title-area">
                <h4>Interactive Demo Console</h4>
                <p>Verify edge cases & audit logs instantly</p>
              </div>
              <button className="close-btn" onClick={() => setIsOpen(false)}>&times;</button>
            </div>

            <div className="panel-tabs">
              <button className={`tab-btn ${activeTab === 'config' ? 'active' : ''}`} onClick={() => setActiveTab('config')}>Config</button>
              <button className={`tab-btn ${activeTab === 'logins' ? 'active' : ''}`} onClick={() => setActiveTab('logins')}>Logins</button>
              <button className={`tab-btn ${activeTab === 'decrypt' ? 'active' : ''}`} onClick={() => setActiveTab('decrypt')}>Decrypt Simulator</button>
            </div>

            <div className="panel-body">
              {activeTab === 'config' && (
                <div className="tab-content">
                  <div className="ctrl-group">
                    <label className="toggle-label">
                      <span>Enable Interactive Mock Mode</span>
                      <input 
                        type="checkbox" 
                        checked={demoMode} 
                        onChange={handleToggleDemoMode} 
                      />
                    </label>
                    <p className="help-text">Simulates databases, Razorpay, and delay curves locally.</p>
                  </div>

                  <div className="ctrl-group">
                    <label className="section-label">Inject API Error Code</label>
                    <div className="button-grid">
                      <button 
                        className={`err-btn ${forcedError === '' ? 'active' : ''}`} 
                        onClick={() => handleSetError('')}
                      >
                        Clear (OK)
                      </button>
                      <button 
                        className={`err-btn ${forcedError === 'HWID_MISMATCH' ? 'active' : ''}`}
                        onClick={() => handleSetError('HWID_MISMATCH')}
                      >
                        HWID Mismatch
                      </button>
                      <button 
                        className={`err-btn ${forcedError === 'SELLER_OUT_OF_CREDITS' ? 'active' : ''}`}
                        onClick={() => handleSetError('SELLER_OUT_OF_CREDITS')}
                      >
                        Out of Credits
                      </button>
                      <button 
                        className={`err-btn ${forcedError === 'USES_EXHAUSTED' ? 'active' : ''}`}
                        onClick={() => handleSetError('USES_EXHAUSTED')}
                      >
                        Exhausted Key
                      </button>
                      <button 
                        className={`err-btn ${forcedError === 'RATE_LIMITED' ? 'active' : ''}`}
                        onClick={() => handleSetError('RATE_LIMITED')}
                      >
                        Rate Limit
                      </button>
                      <button 
                        className={`err-btn ${forcedError === 'TOKEN_EXPIRED' ? 'active' : ''}`}
                        onClick={() => handleSetError('TOKEN_EXPIRED')}
                      >
                        Token Expired
                      </button>
                    </div>
                    <p className="help-text">Forced errors test global notification handler shapes.</p>
                  </div>

                  <div className="ctrl-group">
                    <label className="section-label">Seller Key Credits ({credits})</label>
                    <div className="flex-row">
                      <button className="btn btn-outline btn-sm" onClick={() => handleAddCredits(20)}>+20 Credits</button>
                      <button className="btn btn-outline btn-sm" onClick={() => handleAddCredits(100)}>+100 Pack</button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'logins' && (
                <div className="tab-content">
                  <label className="section-label">Click to instantly login:</label>
                  <div className="login-list">
                    <button className="login-card" onClick={() => handleQuickLogin('buyer')}>
                      <div className="login-role buyer">Buyer</div>
                      <div className="login-email">buyer@securevault.io</div>
                      <div className="login-pass">Pass: password123</div>
                    </button>
                    <button className="login-card" onClick={() => handleQuickLogin('seller')}>
                      <div className="login-role seller">Seller</div>
                      <div className="login-email">seller@securevault.io</div>
                      <div className="login-pass">Pass: password123</div>
                    </button>
                    <button className="login-card" onClick={() => handleQuickLogin('admin')}>
                      <div className="login-role admin">Admin (TOTP)</div>
                      <div className="login-email">admin@securevault.io</div>
                      <div className="login-pass">Pass: password123</div>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'decrypt' && (
                <div className="tab-content">
                  <p className="help-text">Simulates the standalone desktop application verifying a key. Triggering updates will edit uses remaining and append rows in the admin disputes timeline.</p>
                  
                  <div className="form-group">
                    <label className="form-label">Select License Key to verify</label>
                    <select 
                      className="form-input" 
                      value={selectedKey} 
                      onChange={(e) => setSelectedKey(e.target.value)}
                    >
                      {keysList.length === 0 ? (
                        <option>No keys available. Purchase first.</option>
                      ) : (
                        keysList.map(k => (
                          <option key={k.key_string} value={k.key_string}>
                            {k.key_string} ({k.uses_remaining} uses left - {k.status})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="flex-row">
                    <button 
                      className="btn btn-primary btn-sm"
                      onClick={() => handleSimulateDecrypt()}
                      disabled={!selectedKey}
                    >
                      Simulate Decrypt Success
                    </button>
                    <button 
                      className="btn btn-outline btn-sm text-danger"
                      onClick={() => handleSimulateDecrypt('HWID_MISMATCH')}
                      disabled={!selectedKey}
                    >
                      Simulate HWID Mismatch
                    </button>
                  </div>

                  {decryptResult === 'loading' && (
                    <div className="sim-result-box skeleton">Verifying and decrypting...</div>
                  )}

                  {decryptResult && decryptResult !== 'loading' && (
                    <div className={`sim-result-box ${decryptResult.success ? 'success' : 'failed'}`}>
                      {decryptResult.success ? (
                        <div>
                          <strong>Verification Confirmed!</strong>
                          <p>Token Issued: SV-DEC-{Math.floor(Math.random() * 99999)}</p>
                          <p>Uses Remaining: {decryptResult.key.uses_remaining}</p>
                        </div>
                      ) : (
                        <div>
                          <strong>Verification Rejected!</strong>
                          <p>Code: {decryptResult.error}</p>
                          <p>Logged in Audit Trail</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="panel-footer">
              <button className="reset-btn" onClick={handleReset}>Reset Mock DB Defaults</button>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        .demo-toast {
          position: fixed;
          top: 24px;
          right: 24px;
          background: rgba(10, 15, 30, 0.9);
          border: 1px solid var(--primary);
          color: #fff;
          padding: 14px 24px;
          border-radius: 8px;
          font-family: var(--font-display);
          font-weight: 500;
          font-size: 0.9rem;
          z-index: 1000;
          animation: fadeIn 0.3s ease-out;
          box-shadow: 0 10px 30px rgba(0, 245, 212, 0.15);
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .toast-glow {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--primary);
          box-shadow: 0 0 10px var(--primary);
        }

        .demo-controller-wrapper {
          position: fixed;
          bottom: 24px;
          right: 24px;
          z-index: 999;
          font-family: var(--font-sans);
        }

        .demo-trigger-btn {
          display: flex;
          align-items: center;
          gap: 8px;
          background: #0d1426;
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: var(--text-main);
          padding: 10px 18px;
          border-radius: 30px;
          cursor: pointer;
          font-weight: 600;
          font-family: var(--font-display);
          font-size: 0.85rem;
          transition: var(--transition);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
        }

        .demo-trigger-btn:hover {
          border-color: var(--primary);
          box-shadow: 0 4px 20px rgba(0, 245, 212, 0.2);
          transform: translateY(-2px);
        }

        .status-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--text-muted);
        }

        .status-dot.active {
          background: var(--primary);
          box-shadow: 0 0 8px var(--primary);
        }

        .demo-panel {
          width: 380px;
          max-height: 520px;
          display: flex;
          flex-direction: column;
          background: rgba(10, 15, 30, 0.95) !important;
          border: 1px solid var(--border-color);
        }

        .panel-header {
          display: flex;
          justify-content: space-between;
          padding: 16px;
          border-bottom: 1px solid var(--border-color);
        }

        .title-area h4 {
          font-size: 0.95rem;
          margin-bottom: 2px;
          color: #fff;
        }

        .title-area p {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        .close-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          font-size: 1.5rem;
          cursor: pointer;
          line-height: 1;
        }

        .close-btn:hover {
          color: #fff;
        }

        .panel-tabs {
          display: flex;
          border-bottom: 1px solid var(--border-color);
          background: rgba(0, 0, 0, 0.2);
        }

        .tab-btn {
          flex: 1;
          background: transparent;
          border: none;
          color: var(--text-muted);
          padding: 10px 0;
          font-size: 0.8rem;
          font-family: var(--font-display);
          font-weight: 600;
          cursor: pointer;
          text-align: center;
          transition: var(--transition);
        }

        .tab-btn.active {
          color: var(--primary);
          background: rgba(255, 255, 255, 0.02);
          box-shadow: inset 0 -2px 0 var(--primary);
        }

        .panel-body {
          padding: 16px;
          overflow-y: auto;
          flex: 1;
        }

        .ctrl-group {
          margin-bottom: 20px;
        }

        .toggle-label {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.85rem;
          font-weight: 600;
          color: #fff;
          cursor: pointer;
        }

        .section-label {
          display: block;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--text-muted);
          margin-bottom: 10px;
          font-weight: 600;
        }

        .help-text {
          font-size: 0.7rem;
          color: var(--text-muted);
          margin-top: 6px;
          line-height: 1.3;
        }

        .button-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 6px;
        }

        .err-btn {
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid var(--border-color);
          color: var(--text-main);
          padding: 8px;
          border-radius: 6px;
          font-size: 0.75rem;
          cursor: pointer;
          text-align: left;
          transition: var(--transition);
        }

        .err-btn:hover {
          background: rgba(255, 255, 255, 0.05);
        }

        .err-btn.active {
          border-color: var(--primary);
          color: var(--primary);
          background: rgba(0, 245, 212, 0.05);
        }

        .flex-row {
          display: flex;
          gap: 10px;
        }

        .login-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .login-card {
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid var(--border-color);
          border-radius: 8px;
          padding: 10px 14px;
          text-align: left;
          cursor: pointer;
          transition: var(--transition);
          display: flex;
          flex-direction: column;
          gap: 2px;
          width: 100%;
        }

        .login-card:hover {
          border-color: var(--primary);
          background: rgba(0, 245, 212, 0.02);
        }

        .login-role {
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
        }
        
        .login-role.buyer { color: var(--primary); }
        .login-role.seller { color: var(--accent); }
        .login-role.admin { color: var(--danger); }

        .login-email {
          font-size: 0.85rem;
          color: #fff;
          font-weight: 500;
        }

        .login-pass {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        .sim-result-box {
          margin-top: 14px;
          padding: 12px;
          border-radius: 6px;
          font-size: 0.8rem;
          line-height: 1.4;
        }

        .sim-result-box.success {
          background: rgba(0, 245, 212, 0.08);
          border: 1px solid var(--primary);
          color: #fff;
        }

        .sim-result-box.failed {
          background: rgba(255, 0, 85, 0.08);
          border: 1px solid var(--danger);
          color: #fff;
        }

        .panel-footer {
          padding: 12px 16px;
          border-top: 1px solid var(--border-color);
          display: flex;
        }

        .reset-btn {
          width: 100%;
          background: transparent;
          border: 1px solid rgba(255, 0, 85, 0.3);
          color: var(--danger);
          padding: 8px 0;
          border-radius: 6px;
          font-size: 0.75rem;
          font-family: var(--font-display);
          font-weight: 600;
          cursor: pointer;
          transition: var(--transition);
        }

        .reset-btn:hover {
          background: rgba(255, 0, 85, 0.1);
          border-color: var(--danger);
        }

        .text-danger {
          color: var(--danger) !important;
        }
      `}</style>
    </>
  );
}
