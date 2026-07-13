'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/utils/api';

export default function BuyerProfile() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [keys, setKeys] = useState([]);
  const [keyFilter, setKeyFilter] = useState('all'); // 'all' | 'active' | 'exhausted' | 'revoked'
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const currentUser = api.getCurrentUser();
      if (!currentUser) {
        router.push('/auth');
        return;
      }
      setUser(currentUser);

      const keysRes = await api.request('/buyer/my-keys');
      setKeys(keysRes);
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Failed to load user keys profile.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('storage', loadData);
    return () => {
      window.removeEventListener('storage', loadData);
    };
  }, []);

  const handleCopyKey = (keyString, e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(keyString);
    const target = e.currentTarget;
    const origHtml = target.innerHTML;
    target.innerHTML = '<span class="text-primary" style="font-size:0.75rem; font-weight:600;">Copied!</span>';
    setTimeout(() => {
      target.innerHTML = origHtml;
    }, 2000);
  };

  const filteredKeys = keys.filter(k => {
    if (keyFilter === 'all') return true;
    return k.status === keyFilter;
  });

  return (
    <div className="container py-8 animate-fade-in">
      {/* Dashboard Sub Header */}
      <div className="dashboard-header glass-panel">
        <div>
          <h1>Account Profile</h1>
          <p>Inspect your cryptographic credentials, licensing keys, and active nodes.</p>
        </div>
      </div>

      {errorMsg && (
        <div className="error-alert max-w-alert animate-slide-down">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="profile-layout">
        {/* Profile Card */}
        {user && (
          <div className="profile-card glass-panel animate-pulse-glow">
            <div className="profile-icon-large">👤</div>
            <h3>{user.email}</h3>
            <span className={`badge badge-profile-role badge-${user.role}`}>
              {user.role} NODE
            </span>
            
            <div className="profile-meta">
              <div className="meta-row">
                <span>Account Status:</span>
                <strong className="text-primary">ACTIVE</strong>
              </div>
              <div className="meta-row">
                <span>Total Keys:</span>
                <strong>{keys.length}</strong>
              </div>
              <div className="meta-row">
                <span>Audited:</span>
                <strong>Immutable</strong>
              </div>
            </div>
          </div>
        )}

        {/* Owned Keys View */}
        <div className="keys-section glass-panel">
          <div className="section-header">
            <h3>My License Keys ({filteredKeys.length})</h3>
            <div className="filter-group">
              {['all', 'active', 'exhausted', 'revoked'].map(f => (
                <button 
                  key={f}
                  className={`filter-btn ${keyFilter === f ? 'active' : ''}`}
                  onClick={() => setKeyFilter(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="skeleton-rows" style={{ padding: '20px' }}>
              {[1, 2, 3].map(i => <div key={i} className="row-skeleton skeleton" style={{ height: '40px', marginBottom: '12px' }}></div>)}
            </div>
          ) : filteredKeys.length === 0 ? (
            <div className="empty-state">
              <p>No license keys matching the selected criteria.</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>License Key String</th>
                    <th>Product Name</th>
                    <th>Remaining Uses</th>
                    <th>Status</th>
                    <th>Issued At</th>
                    <th>Copy</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.map(k => (
                    <tr key={k.key_string}>
                      <td className="key-string-cell">{k.key_string}</td>
                      <td>{k.file_title || 'Secure Vault Binary'}</td>
                      <td>
                        <span className="uses-indicator">
                          <span className="uses-text">{k.uses_remaining} Uses</span>
                        </span>
                      </td>
                      <td>
                        <span className={`badge badge-${k.status}`}>
                          {k.status}
                        </span>
                      </td>
                      <td className="date-cell">{new Date(k.issued_at).toLocaleDateString()}</td>
                      <td>
                        <button className="copy-action-btn" onClick={(e) => handleCopyKey(k.key_string, e)}>
                          <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <style jsx>{`
        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 28px 40px;
          margin-bottom: 40px;
        }

        .dashboard-header h1 {
          font-size: 1.8rem;
          margin-bottom: 6px;
        }

        .dashboard-header p {
          color: var(--text-muted);
          font-size: 0.9rem;
        }

        .profile-layout {
          display: grid;
          grid-template-columns: 1fr 2.5fr;
          gap: 30px;
        }

        @media (max-width: 900px) {
          .profile-layout {
            grid-template-columns: 1fr;
          }
        }

        .profile-card {
          padding: 40px 30px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          border-radius: 20px;
          height: fit-content;
        }

        .profile-icon-large {
          font-size: 3.5rem;
          margin-bottom: 20px;
        }

        .profile-card h3 {
          font-size: 1.2rem;
          margin-bottom: 12px;
          word-break: break-all;
        }

        .badge-profile-role {
          background: rgba(0, 245, 212, 0.06);
          color: var(--primary);
          border: 1px solid rgba(0, 245, 212, 0.15);
          font-weight: 700;
          font-size: 0.7rem;
          margin-bottom: 30px;
        }

        .badge-profile-role.badge-seller {
          background: rgba(157, 78, 221, 0.06);
          color: var(--accent);
          border: 1px solid rgba(157, 78, 221, 0.15);
        }

        .badge-profile-role.badge-admin {
          background: rgba(255, 0, 85, 0.06);
          color: var(--danger);
          border: 1px solid rgba(255, 0, 85, 0.15);
        }

        .profile-meta {
          width: 100%;
          border-top: 1px solid rgba(255, 255, 255, 0.04);
          padding-top: 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .meta-row {
          display: flex;
          justify-content: space-between;
          font-size: 0.85rem;
        }

        .meta-row span {
          color: var(--text-muted);
        }

        .meta-row strong {
          color: #fff;
        }

        .keys-section {
          padding: 30px;
          border-radius: 20px;
        }

        .section-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
          flex-wrap: wrap;
          gap: 12px;
        }

        .filter-group {
          display: flex;
          background: rgba(0, 0, 0, 0.2);
          padding: 2px;
          border-radius: 6px;
        }

        .filter-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          padding: 4px 12px;
          font-size: 0.72rem;
          font-family: var(--font-display);
          text-transform: uppercase;
          font-weight: 600;
          cursor: pointer;
          border-radius: 4px;
          transition: var(--transition);
        }

        .filter-btn:hover {
          color: #fff;
        }

        .filter-btn.active {
          color: var(--primary);
          background: rgba(0, 245, 212, 0.06);
        }

        .key-string-cell {
          font-family: monospace;
          color: var(--primary);
          font-size: 0.85rem;
        }

        .uses-indicator {
          font-size: 0.85rem;
          font-weight: 600;
          color: #fff;
        }

        .copy-action-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          transition: var(--transition);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4px;
        }

        .copy-action-btn:hover {
          color: var(--primary);
          transform: scale(1.1);
        }

        .empty-state {
          text-align: center;
          padding: 60px 20px;
          color: var(--text-muted);
          font-size: 0.9rem;
        }

        .row-skeleton {
          border-radius: 6px;
        }

        .error-alert {
          display: flex;
          align-items: center;
          gap: 12px;
          background: rgba(255, 0, 85, 0.08);
          border: 1px solid var(--danger);
          color: #fff;
          padding: 16px 20px;
          border-radius: 12px;
          font-size: 0.9rem;
          margin-bottom: 30px;
        }
      `}</style>
    </div>
  );
}
