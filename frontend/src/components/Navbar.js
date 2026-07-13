'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/utils/api';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState(null);

  const fetchUser = () => {
    const currentUser = api.getCurrentUser();
    setUser(currentUser);
  };

  useEffect(() => {
    fetchUser();
    
    // Refresh navbar state on login, logout, or storage changes
    window.addEventListener('storage', fetchUser);
    window.addEventListener('auth-change', fetchUser);
    
    return () => {
      window.removeEventListener('storage', fetchUser);
      window.removeEventListener('auth-change', fetchUser);
    };
  }, []);

  const handleLogout = () => {
    api.logout();
    setUser(null);
    window.dispatchEvent(new Event('auth-change'));
    router.push('/');
  };

  return (
    <header className="glass-header">
      <div className="nav-container">
        <div className="nav-logo" onClick={() => router.push('/')}>
          <div className="logo-icon">SV</div>
          <span className="logo-text">SECURE<span className="text-primary">VAULT</span></span>
        </div>

        <nav className="nav-links">
          <button 
            className={`nav-link ${pathname === '/' ? 'active' : ''}`} 
            onClick={() => router.push('/')}
          >
            Portal Hub
          </button>
          
          {user && (
            <button 
              className={`nav-link ${pathname === '/buyer' ? 'active' : ''}`} 
              onClick={() => router.push('/buyer')}
            >
              Marketplace
            </button>
          )}

          {user && (
            <button 
              className={`nav-link ${pathname === '/buyer/profile' ? 'active' : ''}`} 
              onClick={() => router.push('/buyer/profile')}
            >
              {user.role === 'buyer' ? 'Buyer Profile' : 'My Profile'}
            </button>
          )}

          {user && user.role === 'seller' && (
            <button 
              className={`nav-link ${pathname === '/seller' ? 'active' : ''}`} 
              onClick={() => router.push('/seller')}
            >
              Seller Studio
            </button>
          )}

          {user && user.role === 'admin' && (
            <button 
              className={`nav-link ${pathname === '/admin' ? 'active' : ''}`} 
              onClick={() => router.push('/admin')}
            >
              Admin Audits
            </button>
          )}
        </nav>

        <div className="nav-actions">
          {user ? (
            <div className="user-profile">
              <span className={`badge badge-role badge-${user.role}`}>
                {user.role}
              </span>
              <span className="user-email">{user.email}</span>
              <button className="btn btn-outline btn-sm" onClick={handleLogout}>
                Logout
              </button>
            </div>
          ) : (
            <div className="auth-buttons">
              <button 
                className="btn btn-outline-primary btn-sm"
                onClick={() => router.push('/auth')}
              >
                Sign In
              </button>
              <button 
                className="btn btn-primary btn-sm"
                onClick={() => router.push('/auth?tab=register')}
              >
                Create Account
              </button>
            </div>
          )}
        </div>
      </div>

      <style jsx>{`
        .glass-header {
          background: rgba(8, 12, 24, 0.7);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          position: sticky;
          top: 0;
          z-index: 100;
          height: 72px;
        }

        .nav-container {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .nav-logo {
          display: flex;
          align-items: center;
          gap: 10px;
          cursor: pointer;
        }

        .logo-icon {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          background: linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%);
          color: #060913;
          font-weight: 800;
          font-family: var(--font-display);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.9rem;
          box-shadow: 0 0 15px rgba(0, 245, 212, 0.25);
        }

        .logo-text {
          font-family: var(--font-display);
          font-weight: 800;
          letter-spacing: 0.05em;
          font-size: 1.15rem;
          color: #fff;
        }

        .text-primary {
          color: var(--primary);
        }

        .nav-links {
          display: flex;
          gap: 6px;
        }

        .nav-link {
          background: transparent;
          border: none;
          color: var(--text-muted);
          font-family: var(--font-display);
          font-weight: 500;
          font-size: 0.95rem;
          padding: 8px 16px;
          border-radius: 6px;
          cursor: pointer;
          transition: var(--transition);
        }

        .nav-link:hover, .nav-link.active {
          color: #fff;
          background: rgba(255, 255, 255, 0.03);
        }

        .nav-link.active {
          box-shadow: inset 0 -2px 0 var(--primary);
          border-radius: 6px 6px 0 0;
        }

        .nav-actions {
          display: flex;
          align-items: center;
        }

        .auth-buttons {
          display: flex;
          gap: 12px;
        }

        .user-profile {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .user-email {
          font-size: 0.85rem;
          color: var(--text-muted);
          max-width: 150px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .badge-role {
          font-size: 0.65rem;
          padding: 2px 8px;
        }

        .badge-buyer {
          background: rgba(0, 245, 212, 0.1);
          color: var(--primary);
          border: 1px solid rgba(0, 245, 212, 0.2);
        }

        .badge-seller {
          background: rgba(157, 78, 221, 0.1);
          color: var(--accent);
          border: 1px solid rgba(157, 78, 221, 0.2);
        }

        .badge-admin {
          background: rgba(255, 0, 85, 0.1);
          color: var(--danger);
          border: 1px solid rgba(255, 0, 85, 0.2);
        }

        :global(.btn-sm) {
          padding: 8px 14px !important;
          font-size: 0.8rem !important;
        }
      `}</style>
    </header>
  );
}
