'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/utils/api';

function AuthFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('buyer'); // 'buyer' | 'seller'
  const [totpCode, setTotpCode] = useState(''); // Admin security token
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Define admin emails that trigger token input
  const adminEmails = ['theoria.labs@gmail.com'];
  const showTokenField = isLogin && adminEmails.includes(email.toLowerCase().trim());

  useEffect(() => {
    const tab = searchParams.get('tab');
    const redirectRole = searchParams.get('redirect');
    
    if (tab === 'register') {
      setIsLogin(false);
    } else {
      setIsLogin(true);
    }
    
    if (redirectRole === 'seller' || redirectRole === 'buyer') {
      setRole(redirectRole);
    }
  }, [searchParams]);

  const toggleAuthMode = () => {
    setIsLogin(!isLogin);
    setErrorMsg('');
    setSuccessMsg('');
    setPassword('');
    setTotpCode('');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      if (isLogin) {
        // Authenticate Login
        const res = await api.request('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ 
            email, 
            password,
            totp_code: showTokenField ? totpCode : undefined
          })
        });

        setSuccessMsg('Authentication successful! Routing to portal...');
        window.dispatchEvent(new Event('auth-change'));
        
        setTimeout(() => {
          const user = api.getCurrentUser();
          if (!user) {
            setErrorMsg('Signed in, but the session could not be established. Please try again.');
            return;
          }
          if (user.role === 'admin') router.push('/admin');
          else if (user.role === 'seller') router.push('/seller');
          else router.push('/buyer');
        }, 1000);
      } else {
        // Register (Buyer/Seller with selected role)
        await api.request('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, role })
        });

        setSuccessMsg(`Account created! Authenticating as ${role.toUpperCase()}...`);
        window.dispatchEvent(new Event('auth-change'));
        
        setTimeout(() => {
          if (role === 'seller') router.push('/seller');
          else router.push('/buyer');
        }, 1000);
      }
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message || 'Verification failed.');
      } catch {
        setErrorMsg('An unexpected connection error occurred.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-card">
      {/* Glow highlight strip on top */}
      <div className="card-accent-bar"></div>

      <div className="auth-header">
        <div className="logo-badge">SV</div>
        <h2 className={isLogin ? "text-gradient-teal" : "text-gradient-purple"}>
          {isLogin ? 'Access SecureVault' : 'Create Vault Account'}
        </h2>
        <div className="title-separator"></div>
        <p className="subtitle" style={{ marginTop: '16px' }}>
          {isLogin 
            ? 'Enter credentials to access keys and dashboard' 
            : 'Register once and purchase cryptographic license keys'}
        </p>
      </div>

      {/* Custom Tab Selector */}
      <div className="tab-control">
        <button 
          className={`tab-item ${isLogin ? 'active' : ''}`}
          onClick={() => {
            setIsLogin(true);
            setErrorMsg('');
          }}
        >
          🔑 Sign In
        </button>
        <button 
          className={`tab-item ${!isLogin ? 'active' : ''}`}
          onClick={() => {
            setIsLogin(false);
            setErrorMsg('');
          }}
        >
          🛡️ Create Account
        </button>
      </div>

      {errorMsg && (
        <div className="error-alert">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="success-alert">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><polyline points="20 6 9 17 4 12"></polyline></svg>
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleAuthSubmit}>
        {/* Registration Role Selector */}
        {!isLogin && (
          <div className="form-group animate-slide-down" style={{ marginBottom: '24px' }}>
            <label className="form-label">Select Profile Mode</label>
            <div className="role-selector-grid">
              <div 
                className={`role-option-card ${role === 'buyer' ? 'selected' : ''}`}
                onClick={() => setRole('buyer')}
              >
                <div className="role-option-icon">🛒</div>
                <div className="role-option-details">
                  <h5>Buyer Account</h5>
                  <p>Acquire and run secure license keys</p>
                </div>
                <span className="select-dot"></span>
              </div>
              <div 
                className={`role-option-card seller-card ${role === 'seller' ? 'selected' : ''}`}
                onClick={() => setRole('seller')}
              >
                <div className="role-option-icon">💿</div>
                <div className="role-option-details">
                  <h5>Seller Workspace</h5>
                  <p>Register binaries & distribute credits</p>
                </div>
                <span className="select-dot"></span>
              </div>
            </div>
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Email Address</label>
          <div className="input-wrapper">
            <span className="input-icon">📧</span>
            <input 
              type="email" 
              className="form-input with-icon" 
              placeholder="user@securevault.io" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Password</label>
          <div className="input-wrapper">
            <span className="input-icon">🔒</span>
            <input 
              type="password" 
              className="form-input with-icon" 
              placeholder="••••••••" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Dynamic Admin Token Gating */}
        {showTokenField && (
          <div className="form-group animate-slide-down">
            <label className="form-label text-primary">Admin Security Token</label>
            <div className="input-wrapper">
              <span className="input-icon">🔑</span>
              <input 
                type="text" 
                className="form-input with-icon" 
                style={{ borderColor: 'var(--primary)', boxShadow: '0 0 12px rgba(0, 245, 212, 0.15)' }}
                placeholder="e.g. ADM-123" 
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required={showTokenField}
              />
            </div>
          </div>
        )}

        <button 
          type="submit" 
          className="btn w-full btn-primary" 
          disabled={isLoading}
          style={{ marginTop: '14px' }}
        >
          {isLoading ? (
            <span className="spinner"></span>
          ) : isLogin ? (
            'Access Dashboard'
          ) : (
            `Register Account`
          )}
        </button>
      </form>

      <div className="auth-footer">
        {isLogin ? (
          <p>
            Need a secure profile?{' '}
            <span className="toggle-link" onClick={toggleAuthMode}>
              Create one here
            </span>
          </p>
        ) : (
          <p>
            Already registered?{' '}
            <span className="toggle-link" onClick={toggleAuthMode}>
              Sign in here
            </span>
          </p>
        )}
      </div>

      <style jsx>{`
        .auth-card {
          width: 100%;
          max-width: 440px;
          padding: 40px;
          border-radius: 24px;
          background: rgba(8, 12, 28, 0.7);
          border: 1px solid rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(25px);
          -webkit-backdrop-filter: blur(25px);
          box-shadow: 
            0 25px 50px -12px rgba(0, 0, 0, 0.6),
            0 0 40px rgba(0, 245, 212, 0.05);
          position: relative;
          z-index: 2;
          overflow: hidden;
        }

        .card-accent-bar {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 4px;
          background: linear-gradient(90deg, var(--primary), var(--accent));
        }

        .auth-header {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          margin-bottom: 28px;
        }

        .logo-badge {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%);
          color: #060913;
          font-weight: 800;
          font-family: var(--font-display);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.3rem;
          margin-bottom: 16px;
          box-shadow: 0 5px 15px rgba(0, 245, 212, 0.25);
        }

        .auth-header h2 {
          font-size: 1.7rem;
          margin-bottom: 2px;
          letter-spacing: -0.015em;
        }

        .title-separator {
          width: 32px;
          height: 3px;
          background: linear-gradient(90deg, var(--primary), var(--accent));
          border-radius: 2px;
          margin-top: 8px;
        }

        .subtitle {
          font-size: 0.82rem;
          color: var(--text-muted);
          line-height: 1.45;
        }

        .tab-control {
          display: flex;
          background: rgba(0, 0, 0, 0.35);
          border-radius: 30px;
          padding: 4px;
          margin-bottom: 28px;
          border: 1px solid rgba(255, 255, 255, 0.05);
        }

        .tab-item {
          flex: 1;
          background: transparent;
          border: none;
          color: var(--text-muted);
          padding: 11px 0;
          font-size: 0.82rem;
          font-family: var(--font-display);
          font-weight: 700;
          border-radius: 26px;
          cursor: pointer;
          transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .tab-item:hover {
          color: #fff;
        }

        .tab-item.active {
          color: #05070e;
          background: var(--primary);
          box-shadow: 0 4px 15px rgba(0, 245, 212, 0.3);
        }

        .form-group {
          margin-bottom: 20px;
          position: relative;
        }

        .form-label {
          display: block;
          font-size: 0.72rem;
          font-weight: 600;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.06em;
          margin-bottom: 8px;
        }

        .input-wrapper {
          position: relative;
          width: 100%;
        }

        .input-icon {
          position: absolute;
          left: 16px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 1rem;
          opacity: 0.6;
          z-index: 1;
          pointer-events: none;
        }

        .form-input {
          width: 100%;
          padding: 14px 18px;
          background: rgba(5, 7, 14, 0.5) !important;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          color: #fff !important;
          font-size: 0.88rem;
          outline: none;
          transition: all 0.3s ease;
        }

        .form-input.with-icon {
          padding-left: 46px;
        }

        .form-input:focus {
          border-color: var(--primary);
          box-shadow: 0 0 15px rgba(0, 245, 212, 0.12);
          background: rgba(5, 7, 14, 0.7) !important;
        }

        .form-input::placeholder {
          color: rgba(255, 255, 255, 0.2);
        }

        .role-selector-grid {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-bottom: 8px;
        }

        .role-option-card {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 16px 20px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.01);
          border: 1px solid rgba(255, 255, 255, 0.05);
          cursor: pointer;
          transition: all 0.3s ease;
          position: relative;
        }

        .role-option-card:hover {
          background: rgba(255, 255, 255, 0.03);
          border-color: rgba(255, 255, 255, 0.12);
          transform: translateY(-1px);
        }

        .role-option-card.selected {
          border-color: var(--primary);
          background: rgba(0, 245, 212, 0.03);
          box-shadow: 0 0 15px rgba(0, 245, 212, 0.06);
        }

        .role-option-card.seller-card.selected {
          border-color: var(--accent);
          background: rgba(157, 78, 221, 0.03);
          box-shadow: 0 0 15px rgba(157, 78, 221, 0.06);
        }

        .role-option-icon {
          font-size: 1.4rem;
        }

        .role-option-details h5 {
          font-size: 0.85rem;
          color: #fff;
          margin-bottom: 2px;
        }

        .role-option-details p {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        .select-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.1);
          position: absolute;
          right: 20px;
          transition: all 0.3s ease;
        }

        .role-option-card.selected .select-dot {
          background: var(--primary);
          box-shadow: 0 0 10px var(--primary);
        }

        .role-option-card.seller-card.selected .select-dot {
          background: var(--accent);
          box-shadow: 0 0 10px var(--accent);
        }

        .btn-primary {
          background: linear-gradient(135deg, var(--primary) 0%, #00d2b4 100%);
          color: #05070e;
          font-weight: 700;
          padding: 15px 0;
          border-radius: 30px;
          box-shadow: 0 4px 20px rgba(0, 245, 212, 0.25);
          position: relative;
          overflow: hidden;
          transition: all 0.3s ease;
          border: none;
          cursor: pointer;
        }

        .btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 25px rgba(0, 245, 212, 0.45);
        }

        .btn-primary::after {
          content: '';
          position: absolute;
          top: 0;
          left: -50%;
          width: 20%;
          height: 100%;
          background: linear-gradient(to right, rgba(255,255,255,0) 0%, rgba(255,255,255,0.3) 50%, rgba(255,255,255,0) 100%);
          transform: skewX(-25deg);
          transition: all 0.75s ease;
        }

        .btn-primary:hover::after {
          left: 125%;
        }

        .error-alert {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(255, 0, 85, 0.08);
          border: 1px solid var(--danger);
          color: #fff;
          padding: 12px 16px;
          border-radius: 12px;
          font-size: 0.85rem;
          margin-bottom: 24px;
          line-height: 1.4;
        }

        .success-alert {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(0, 245, 212, 0.08);
          border: 1px solid var(--primary);
          color: #fff;
          padding: 12px 16px;
          border-radius: 12px;
          font-size: 0.85rem;
          margin-bottom: 24px;
        }

        .w-full {
          width: 100%;
        }

        .auth-footer {
          margin-top: 24px;
          text-align: center;
          font-size: 0.85rem;
          color: var(--text-muted);
        }

        .toggle-link {
          color: var(--primary);
          cursor: pointer;
          font-weight: 600;
          text-decoration: underline;
        }

        .toggle-link:hover {
          color: #fff;
        }

        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .animate-slide-down {
          animation: slideDown 0.3s ease forwards;
        }

        .spinner {
          display: inline-block;
          width: 18px;
          height: 18px;
          border: 2px solid rgba(255, 255, 255, 0.3);
          border-radius: 50%;
          border-top-color: #fff;
          animation: spin 0.8s ease-in-out infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

export default function AuthPage() {
  return (
    <div className="auth-wrapper animate-fade-in">
      <Suspense fallback={
        <div className="auth-card glass-panel skeleton-card skeleton flex-center">
          <div className="spinner-large"></div>
        </div>
      }>
        <AuthFormContent />
      </Suspense>

      <style jsx>{`
        .auth-wrapper {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: calc(100vh - 72px);
          padding: 40px 20px;
        }
        
        .skeleton-card {
          width: 440px;
          height: 480px;
          border-radius: 20px;
        }

        .flex-center {
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .spinner-large {
          display: inline-block;
          width: 32px;
          height: 32px;
          border: 3px solid rgba(255, 255, 255, 0.1);
          border-radius: 50%;
          border-top-color: var(--primary);
          animation: spin 0.8s ease-in-out infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
