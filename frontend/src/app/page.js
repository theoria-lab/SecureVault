'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/utils/api';

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  
  // Real-time animated mock stats
  const [activeNodes, setActiveNodes] = useState(142);
  const [secLatency, setSecLatency] = useState(48);
  const [totalDecrypts, setTotalDecrypts] = useState(18240);

  // Active Code Tab for Developer Snippets Section
  const [activeCodeLanguage, setActiveCodeLanguage] = useState('rust');
  const [copiedState, setCopiedState] = useState(false);

  // Interactive FAQ active indices
  const [activeFaqIndex, setActiveFaqIndex] = useState(null);

  // Interactive Resync states
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatusText, setSyncStatusText] = useState('SECURE SYNC');

  // Compatibility selector state
  const [activePlatform, setActivePlatform] = useState('windows');

  // Live Threat Logs state
  const [threatLogs, setThreatLogs] = useState([
    { id: 1, action: 'HWID_SPOOF_BLOCKED', file: 'QuantumShaderCore.dll', ip: '92.112.44.89', outcome: 'NODE_LOCKED' },
    { id: 2, action: 'REPLAY_ATTACK_PREVENTED', file: 'CoreOptimizer.exe', ip: '188.42.204.11', outcome: 'DECRYPT_REVOKED' },
    { id: 3, action: 'SIGNATURE_CORRUPTION_DETECTED', file: 'DataLattice.so', ip: '45.15.99.30', outcome: 'SESSION_TERMINATED' }
  ]);

  const fetchUser = () => {
    setUser(api.getCurrentUser());
  };

  useEffect(() => {
    fetchUser();
    window.addEventListener('storage', fetchUser);
    window.addEventListener('auth-change', fetchUser);
    
    // Animate mock metrics
    const intervalStats = setInterval(() => {
      setActiveNodes(prev => prev + (Math.random() > 0.5 ? 1 : -1));
      setSecLatency(prev => Math.max(30, Math.min(80, prev + Math.floor(Math.random() * 5) - 2)));
      setTotalDecrypts(prev => prev + Math.floor(Math.random() * 2));
    }, 4000);

    // Periodically update threat logs to simulate live hacking blocks
    const threatActions = ['HWID_SPOOF_BLOCKED', 'REPLAY_ATTACK_PREVENTED', 'SIGNATURE_CORRUPTION_DETECTED', 'TOKEN_HIJACK_BLOCKED'];
    const threatFiles = ['QuantumShaderCore.dll', 'CoreOptimizer.exe', 'DataLattice.so', 'VerificationHandshake.bin'];
    const threatOutcomes = ['NODE_LOCKED', 'DECRYPT_REVOKED', 'SESSION_TERMINATED'];
    
    const intervalThreats = setInterval(() => {
      const newLog = {
        id: Date.now(),
        action: threatActions[Math.floor(Math.random() * threatActions.length)],
        file: threatFiles[Math.floor(Math.random() * threatFiles.length)],
        ip: `109.${Math.floor(Math.random()*254)}.${Math.floor(Math.random()*254)}.${Math.floor(Math.random()*254)}`,
        outcome: threatOutcomes[Math.floor(Math.random() * threatOutcomes.length)]
      };
      
      setThreatLogs(prev => [newLog, ...prev.slice(0, 2)]);
    }, 6000);

    return () => {
      window.removeEventListener('storage', fetchUser);
      window.removeEventListener('auth-change', fetchUser);
      clearInterval(intervalStats);
      clearInterval(intervalThreats);
    };
  }, []);

  const handlePortalNavigate = (rolePath) => {
    if (!user) {
      router.push(`/auth?redirect=${rolePath}`);
      return;
    }
    
    if (user.role === rolePath) {
      router.push(`/${rolePath}`);
    } else {
      router.push('/auth');
    }
  };

  const handleToggleFaq = (index) => {
    setActiveFaqIndex(activeFaqIndex === index ? null : index);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(codeSnippets[activeCodeLanguage]);
    setCopiedState(true);
    setTimeout(() => setCopiedState(false), 2000);
  };

  const handlePingSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncStatusText('PING RE-SYNCING...');
    setSecLatency(12);

    setTimeout(() => {
      setIsSyncing(false);
      setSyncStatusText('SECURE SYNC');
      setSecLatency(Math.floor(Math.random() * 20) + 30);
      setActiveNodes(prev => prev + 1);
      setTotalDecrypts(prev => prev + 2);
    }, 1200);
  };

  // Code snippets content
  const codeSnippets = {
    rust: `// Rust integration using reqwest & decryption core
use reqwest::Client;
use serde_json::json;

async fn verify_license(key: &str, hwid: &str) -> Result<String, reqwest::Error> {
    let client = Client::new();
    let res = client.post("http://localhost:8000/license/verify")
        .json(&json!({
            "key_string": key,
            "file_id": "f8c3d9a1-0b5c-4e8a-9d2f-6b7c8d9e0a1b",
            "hwid_hash": hwid
        }))
        .send()
        .await?
        .json::<serde_json::Value>()
        .await?;
        
    Ok(res["decrypt_token"].as_str().unwrap().to_string())
}`,
    python: `# Python SDK Integration example
import requests

def verify_license(license_key: str, hardware_id: str):
    payload = {
        "key_string": license_key,
        "file_id": "f8c3d9a1-0b5c-4e8a-9d2f-6b7c8d9e0a1b",
        "hwid_hash": hardware_id
    }
    response = requests.post("http://localhost:8000/license/verify", json=payload)
    if response.status_code == 200:
        return response.json().get("decrypt_token")
    else:
        raise Exception(f"DRM Error: {response.json().get('message')}")`,
    node: `// Node.js implementation example
const axios = require('axios');

async function verifyLicense(licenseKey, hardwareId) {
  try {
    const response = await axios.post('http://localhost:8000/license/verify', {
      key_string: licenseKey,
      file_id: 'f8c3d9a1-0b5c-4e8a-9d2f-6b7c8d9e0a1b',
      hwid_hash: hardwareId
    });
    return response.data.decrypt_token;
  } catch (error) {
    throw new Error(\`DRM Verification Failed: \${error.response.data.message}\`);
  }
}`
  };

  return (
    <div className="landing-wrapper animate-fade-in">
      {/* Background Animated Neon Glow Mesh Blobs */}
      <div className="glow-blob blob-1"></div>
      <div className="glow-blob blob-2"></div>
      <div className="glow-blob blob-3"></div>
      
      <div className="container py-12">
        {/* Seamless Network Health Dashboard */}
        <div 
          className={`network-dashboard ${isSyncing ? 'syncing' : ''}`}
          onClick={handlePingSync}
          style={{ cursor: 'pointer', transition: 'all 0.3s ease' }}
          title="Click to ping and re-sync cryptographic ledger nodes"
        >
          <div className="net-stat">
            <span className={`net-dot ${isSyncing ? 'syncing-blink' : 'active'}`}></span>
            <span className="net-label">Ledger Network</span>
            <strong className="net-val text-primary" style={{ minWidth: '100px' }}>{syncStatusText}</strong>
          </div>
          <div className="divider"></div>
          <div className="net-stat">
            <span className="net-label">Nodes Online</span>
            <strong className="net-val">{activeNodes}</strong>
          </div>
          <div className="divider"></div>
          <div className="net-stat">
            <span className="net-label">Crypto Delay</span>
            <strong className="net-val">{secLatency}ms</strong>
          </div>
          <div className="divider"></div>
          <div className="net-stat">
            <span className="net-label">Audits Ledged</span>
            <strong className="net-val">{totalDecrypts.toLocaleString()}</strong>
          </div>
        </div>

        {/* Hero Section */}
        <section className="hero-section">
          <span className="hero-badge">SECURECRYPT DRM CORE v1.2</span>
          <h1 className="hero-title">
            Next-Gen Cryptographic <br/>
            <span className="text-gradient-teal">Digital Rights Management</span>
          </h1>
          <p className="hero-subtitle">
            Distribute binaries with hardware-locked licenses. SecureVault verifies execution requests and logs decryption timelines, giving sellers definitive audit proof to resolve disputes.
          </p>
          <div className="hero-actions">
            {!user ? (
              <button className="btn btn-primary" onClick={() => router.push('/auth')}>
                Initialize Security Profile
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => router.push(`/${user.role}`)}>
                Open {user.role.toUpperCase()} Workspace
              </button>
            )}
            <a href="#architecture" className="btn btn-outline">
              DRM Cryptography Core
            </a>
          </div>
        </section>

        {/* Portals Gateway Grid (Borderless Hover-cards) */}
        <section className="portals-section">
          <h2 className="section-title">Select Gateway Portal</h2>
          <p className="section-subtitle">Choose your node interface to interact with the platform ledgers</p>
          
          <div className="portal-grid">
            {/* Buyer Card */}
            <div className="portal-card buyer-glow" onClick={() => handlePortalNavigate('buyer')}>
              <div className="portal-card-header">
                <div className="portal-icon">🛒</div>
                <span className="portal-badge badge-buyer">Market Node</span>
              </div>
              <h3>Buyer Marketplace</h3>
              <p>Browse listings, purchase secure licenses via Razorpay, copy keys, and monitor remaining uses inside your Vault.</p>
              <div className="portal-action-link">
                <span>Browse Marketplace</span>
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </div>
            </div>

            {/* Seller Card */}
            <div className="portal-card seller-glow" onClick={() => handlePortalNavigate('seller')}>
              <div className="portal-card-header">
                <div className="portal-icon">💿</div>
                <span className="portal-badge badge-seller">Distributor</span>
              </div>
              <h3>Seller Studio</h3>
              <p>Register new software, view active listings, and replenish key credit packs to keep license distribution active.</p>
              <div className="portal-action-link accent-link">
                <span>Enter Studio</span>
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Compatibility Matrix Section */}
        <section className="compatibility-section glass-panel" style={{ padding: '40px', marginBottom: '60px', borderRadius: '24px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <span className="arch-tag" style={{ color: 'var(--primary)', letterSpacing: '0.05em' }}>INTEGRATION RUNTIMES</span>
            <h2 style={{ marginTop: '8px', fontSize: '1.7rem' }}>Multi-Language Compatibility Matrix</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>Select an ecosystem module to view client implementation requirements and hardware bound features.</p>
          </div>

          <div className="platforms-tabs" style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginBottom: '30px', flexWrap: 'wrap' }}>
            {[
              { id: 'windows', label: '🪟 Windows (C++ / C#)' },
              { id: 'linux', label: '🐧 Linux Binaries' },
              { id: 'rust', label: '🦀 Rust Crates' },
              { id: 'python', label: '🐍 Python Bytecode' }
            ].map(plat => (
              <button
                key={plat.id}
                className={`btn ${activePlatform === plat.id ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
                onClick={() => setActivePlatform(plat.id)}
              >
                {plat.label}
              </button>
            ))}
          </div>

          <div className="platform-details-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
            <div className="details-card" style={{ background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.02)', borderRadius: '12px', padding: '20px' }}>
              <h5 style={{ color: 'var(--primary)', fontSize: '0.9rem', marginBottom: '10px' }}>Hardware Binding Support</h5>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                {activePlatform === 'windows' && 'Collects Motherboard UUID, Primary Disk Serial, and CPU Identification via native WMI calls.'}
                {activePlatform === 'linux' && 'Extracts CPU Serial, machine-id, and mac address via sysfs/ioctl calls.'}
                {activePlatform === 'rust' && 'Cross-platform binding library using raw architecture assembly instruction blocks.'}
                {activePlatform === 'python' && 'Collects MAC address, platform architecture, and machine UUID via standard hashlib.'}
              </p>
            </div>

            <div className="details-card" style={{ background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.02)', borderRadius: '12px', padding: '20px' }}>
              <h5 style={{ color: 'var(--accent)', fontSize: '0.9rem', marginBottom: '10px' }}>Anti-Debugging & Tamper</h5>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                {activePlatform === 'windows' && 'Active hook detection, IsDebuggerPresent system checks, and memory signature verification.'}
                {activePlatform === 'linux' && 'Enforces ptrace anti-attachment checks and checks for gdb environment variables.'}
                {activePlatform === 'rust' && 'Zero-cost abstractions with compile-time inline macros that trigger SIGTRAP loops.'}
                {activePlatform === 'python' && 'Source code obfuscation templates and sys.settrace debugger block hooks.'}
              </p>
            </div>

            <div className="details-card" style={{ background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.02)', borderRadius: '12px', padding: '20px' }}>
              <h5 style={{ color: '#fff', fontSize: '0.9rem', marginBottom: '10px' }}>Security Rating</h5>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
                <span style={{ fontSize: '1rem' }}>
                  {activePlatform === 'windows' && '⭐⭐⭐⭐⭐ (Excellent)'}
                  {activePlatform === 'linux' && '⭐⭐⭐⭐ (Very Good)'}
                  {activePlatform === 'rust' && '⭐⭐⭐⭐⭐ (Maximum)'}
                  {activePlatform === 'python' && '⭐⭐⭐ (Moderate)'}
                </span>
              </div>
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                * Maximum grade includes binary obfuscation and dynamic instruction decryption.
              </p>
            </div>
          </div>
        </section>

        {/* Platform Security Pillars */}
        <section className="pillars-section">
          <h2 className="section-title">Cryptographic Defense Layers</h2>
          <p className="section-subtitle">Anti-tamper protection mechanisms wired natively into every verification node</p>
          <div className="pillars-grid">
            <div className="pillar-item glass-panel">
              <div className="pillar-icon">🔒</div>
              <h4>Hardware binding</h4>
              <p>Locks execution files to client machine IDs (HWID hashes), stopping unauthorized license redistribution.</p>
            </div>
            <div className="pillar-item glass-panel">
              <div className="pillar-icon">⚡</div>
              <h4>One-Time Tokens</h4>
              <p>Issues single-use decrypt sessions which self-expire within minutes, defeating capture-replay piracy.</p>
            </div>
            <div className="pillar-item glass-panel">
              <div className="pillar-icon">📊</div>
              <h4>Dispute Ledger</h4>
              <p>Maintains write-once audit logs mapping IP ranges and HWIDs to verify refund claims with concrete evidence.</p>
            </div>
          </div>
        </section>

        {/* Developer Integration SDKs */}
        <section className="sdk-section">
          <h2 className="section-title">Developer Integration</h2>
          <p className="section-subtitle">Integrate DRM checks directly into your application binaries</p>
          
          <div className="sdk-card glass-panel">
            <div className="sdk-header">
              <div className="sdk-tabs">
                <button 
                  className={`sdk-tab-btn ${activeCodeLanguage === 'rust' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLanguage('rust')}
                >
                  Rust Core
                </button>
                <button 
                  className={`sdk-tab-btn ${activeCodeLanguage === 'python' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLanguage('python')}
                >
                  Python
                </button>
                <button 
                  className={`sdk-tab-btn ${activeCodeLanguage === 'node' ? 'active' : ''}`}
                  onClick={() => setActiveCodeLanguage('node')}
                >
                  Node.js
                </button>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <span className="sdk-badge">API v1.1.0</span>
                <button 
                  className="btn" 
                  style={{
                    padding: '6px 12px',
                    fontSize: '0.72rem',
                    borderRadius: '4px',
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    color: copiedState ? 'var(--primary)' : 'var(--text-muted)',
                    background: 'transparent',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                  onClick={handleCopyCode}
                >
                  {copiedState ? '✓ Copied!' : '📋 Copy Code'}
                </button>
              </div>
            </div>
            
            <div className="sdk-code-box">
              <pre><code>{codeSnippets[activeCodeLanguage]}</code></pre>
            </div>
          </div>
        </section>

        {/* Cryptographic Flow Architecture */}
        <section id="architecture" className="architecture-section">
          <div className="arch-header">
            <span className="arch-tag">COMPILING PARADIGM</span>
            <h2>Double-Confirm Verification Handshake</h2>
            <p>How SecureVault handles client-side decryption audits dynamically</p>
          </div>
          
          <div className="arch-steps-grid">
            <div className="arch-step">
              <div className="step-number">01</div>
              <h5>Verify Request</h5>
              <p>The client app initiates decryptions by sending the license key and the hardware configuration (HWID) hash. If the HWID does not match the bound device, access is blocked and flagged as a mismatch.</p>
            </div>
            <div className="arch-arrow">
              <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </div>
            <div className="arch-step">
              <div className="step-number">02</div>
              <h5>Token Issuance</h5>
              <p>Upon verification success, the server issues a single-use, short-lived decryption token. The client receives the raw key material needed to run decrypt commands.</p>
            </div>
            <div className="arch-arrow">
              <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.5" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </div>
            <div className="arch-step">
              <div className="step-number">03</div>
              <h5>Double-Confirm</h5>
              <p>After local decryption runs successfully, the client sends a confirm endpoint request, marking the token as consumed and decrementing remaining uses to prevent replay verification attempts.</p>
            </div>
          </div>
        </section>

        {/* Pricing & Licensing Plans Section */}
        <section className="pricing-section" style={{ marginBottom: '60px', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: '40px' }}>
            <span className="arch-tag" style={{ color: 'var(--accent)', letterSpacing: '0.05em' }}>MEMBERSHIP PACKS</span>
            <h2 style={{ marginTop: '8px', fontSize: '1.7rem' }}>Sleek, Scalable Pricing Plans</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>Wired for publishers and independent studio software distributors</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '25px', width: '100%' }}>
            <div className="glass-panel" style={{ padding: '30px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.02)', display: 'flex', flexDirection: 'column', transition: 'all 0.3s ease' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Lite Coder</span>
              <h3 style={{ fontSize: '1.8rem', margin: '14px 0 6px 0', fontWeight: '800' }}>₹999<span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>/mo</span></h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '20px' }}>Ideal for indie software developers registering their first tool.</p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem', color: 'var(--text-main)', marginBottom: '30px', padding: 0 }}>
                <li>✓ <strong>500</strong> License Key Credits</li>
                <li>✓ 2.5% Platform Commission</li>
                <li>✓ Standard Hardware UUID Binding</li>
                <li>✓ Email Verification Timelines</li>
              </ul>
              <button className="btn btn-outline" style={{ marginTop: 'auto', padding: '10px 0', fontSize: '0.82rem', borderRadius: '30px', cursor: 'pointer' }} onClick={() => router.push('/auth')}>Get Started</button>
            </div>

            <div className="glass-panel glow-purple" style={{ padding: '35px 30px', borderRadius: '20px', border: '1px solid var(--accent)', display: 'flex', flexDirection: 'column', position: 'relative', transform: 'scale(1.03)', boxShadow: '0 10px 30px -10px rgba(157, 78, 221, 0.15)' }}>
              <span className="badge badge-seller" style={{ position: 'absolute', top: '20px', right: '20px', fontSize: '0.55rem' }}>MOST POPULAR</span>
              <span style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Pro Studio</span>
              <h3 style={{ fontSize: '1.8rem', margin: '14px 0 6px 0', fontWeight: '800' }}>₹2,999<span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>/mo</span></h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '20px' }}>For professional publishers requiring custom commissions and scales.</p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem', color: 'var(--text-main)', marginBottom: '30px', padding: 0 }}>
                <li>✓ <strong>2,500</strong> License Key Credits</li>
                <li>✓ Custom Platform Commission rates</li>
                <li>✓ Double-Confirm Handshake API</li>
                <li>✓ Priority Telegram Node support</li>
              </ul>
              <button className="btn btn-accent" style={{ marginTop: 'auto', padding: '10px 0', fontSize: '0.82rem', borderRadius: '30px', cursor: 'pointer' }} onClick={() => router.push('/auth')}>Upgrade Now</button>
            </div>

            <div className="glass-panel" style={{ padding: '30px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.02)', display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Enterprise Vault</span>
              <h3 style={{ fontSize: '1.8rem', margin: '14px 0 6px 0', fontWeight: '800' }}>Custom</h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '20px' }}>For large distribution platforms requiring dedicated validation ledgers.</p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem', color: 'var(--text-main)', marginBottom: '30px', padding: 0 }}>
                <li>✓ <strong>Unlimited</strong> Key Credits</li>
                <li>✓ Dedicated node server clustering</li>
                <li>✓ Custom domain mapping</li>
                <li>✓ 24/7 SLA Uptime Guarantee</li>
              </ul>
              <button className="btn btn-outline" style={{ marginTop: 'auto', padding: '10px 0', fontSize: '0.82rem', borderRadius: '30px', cursor: 'pointer' }} onClick={() => alert('Contacting enterprise team at secure@securevault.io')}>Contact Sales</button>
            </div>
          </div>
        </section>

        {/* Real-time Threat Mitigation Ledger Section */}
        <section className="threat-ledger-section glass-panel" style={{ padding: '40px', marginBottom: '60px', borderRadius: '24px', border: '1px solid rgba(255, 0, 85, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <span className="arch-tag" style={{ color: 'var(--danger)', letterSpacing: '0.05em' }}>LEDGER INTRUSION PREVENTIONS</span>
              <h2 style={{ marginTop: '8px', fontSize: '1.5rem' }}>Global Node Threat Ledger</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: '4px' }}>Real-time streaming ledger log of blocked license crack and spoof attempts.</p>
            </div>
            <span className="badge badge-revoked" style={{ animation: 'pulseBlink 1.5s infinite alternate ease-in-out' }}>🔴 LIVE SHIELD MONITOR</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {threatLogs.map(log => (
              <div 
                key={log.id} 
                className="threat-row" 
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: 'rgba(255,0,85,0.01)',
                  border: '1px solid rgba(255,0,85,0.06)',
                  borderRadius: '8px',
                  padding: '12px 18px',
                  fontSize: '0.8rem',
                  animation: 'fadeInUp 0.5s ease-in-out'
                }}
              >
                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <code style={{ color: 'var(--danger)', fontWeight: '700' }}>[{log.action}]</code>
                  <span style={{ color: '#fff' }}>Target: <code>{log.file}</code></span>
                </div>
                <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Origin: <code>{log.ip}</code></span>
                  <span className="badge badge-revoked" style={{ fontSize: '0.65rem', textTransform: 'uppercase' }}>{log.outcome}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive DRM Threat Model FAQ */}
        <section className="faq-section" style={{ marginBottom: '60px' }}>
          <h2 className="section-title">Mitigation & FAQ</h2>
          <p className="section-subtitle">Common questions regarding software licensing security</p>
          
          <div className="faq-list">
            {[
              {
                q: "How does Hardware Binding prevent license sharing?",
                a: "During the verify request, the client computes a hash combining Motherboard ID, CPU Serial, and Primary Drive UUID. This hash is cross-checked on the server. Mismatches block token issuance and log dispute flags."
              },
              {
                q: "Can buyers spoof decryption confirm events?",
                a: "No. The confirm token is issued as a cryptographically signed payload valid for 5 minutes. Failing to call confirm-decrypt leaves the transaction flagged, preventing subsequent verifications."
              },
              {
                q: "How does this platform resolve chargeback disputes?",
                a: "If a buyer opens a PayPal or Razorpay chargeback claiming the key failed, admins look up the audit trail. Logs proving successful 'decrypt_confirmed' states provide definitive evidence to reject claims."
              }
            ].map((faq, i) => (
              <div key={i} className={`faq-item-card glass-panel ${activeFaqIndex === i ? 'expanded' : ''}`} onClick={() => handleToggleFaq(i)}>
                <div className="faq-question">
                  <h5>{faq.q}</h5>
                  <span className="faq-arrow">{activeFaqIndex === i ? '−' : '+'}</span>
                </div>
                {activeFaqIndex === i && (
                  <div className="faq-answer animate-slide-down">
                    <p>{faq.a}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Platform Professional Footer */}
      <footer className="platform-footer">
        <div className="footer-container">
          <div className="footer-brand">
            <span className="footer-logo">SV</span>
            <span>SECUREVAULT DRM</span>
          </div>
          <div className="footer-links">
            <span onClick={() => router.push('/')}>Hub</span>
            <span onClick={() => router.push('/buyer')}>Market</span>
            <span onClick={() => router.push('/seller')}>Studio</span>
          </div>
          <div className="footer-copy">
            &copy; 2026 SecureVault DRM, Inc. Cryptographic verification network.
          </div>
        </div>
      </footer>

      <style jsx>{`
        .landing-wrapper {
          position: relative;
          min-height: calc(100vh - 72px);
        }

        /* Seamless Health Dashboard */
        .network-dashboard {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 20px;
          margin-bottom: 50px;
          flex-wrap: wrap;
          gap: 12px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.03);
          background: rgba(8, 12, 24, 0.15);
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.02);
          overflow: hidden;
        }

        .network-dashboard::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: linear-gradient(
            to bottom,
            transparent 0%,
            rgba(0, 245, 212, 0.04) 10%,
            transparent 20%
          );
          background-size: 100% 200%;
          animation: scanLine 8s linear infinite;
          pointer-events: none;
        }

        @keyframes scanLine {
          0% { background-position: 0% 0%; }
          100% { background-position: 0% 200%; }
        }

        .net-stat {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .net-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--text-muted);
        }

        .net-dot.active {
          background: var(--primary);
          box-shadow: 0 0 10px var(--primary);
        }

        .net-label {
          font-size: 0.75rem;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .net-val {
          font-size: 0.85rem;
          color: #fff;
          font-weight: 600;
        }

        .divider {
          width: 1px;
          height: 20px;
          background: rgba(255, 255, 255, 0.06);
        }

        @media (max-width: 768px) {
          .network-dashboard {
            justify-content: center;
            gap: 16px;
            border-bottom: none;
          }
          .divider {
            display: none;
          }
        }

        /* Hero */
        .hero-section {
          position: relative;
          z-index: 2;
          padding: 40px 0;
          text-align: center;
          margin-bottom: 60px;
        }

        .hero-badge {
          display: inline-block;
          font-size: 0.7rem;
          font-weight: 700;
          color: var(--primary);
          border: 1px solid rgba(0, 245, 212, 0.15);
          background: rgba(0, 245, 212, 0.03);
          padding: 6px 14px;
          border-radius: 30px;
          margin-bottom: 24px;
          letter-spacing: 0.08em;
          animation: badgeGlow 2.5s infinite alternate ease-in-out;
        }

        @keyframes badgeGlow {
          0% {
            box-shadow: 0 0 5px rgba(0, 245, 212, 0.15);
            border-color: rgba(0, 245, 212, 0.15);
          }
          100% {
            box-shadow: 0 0 15px rgba(0, 245, 212, 0.4);
            border-color: rgba(0, 245, 212, 0.35);
          }
        }

        .hero-title {
          font-family: var(--font-display);
          font-size: 3.5rem;
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -0.03em;
          color: #fff;
          margin-bottom: 20px;
        }

        @media (max-width: 600px) {
          .hero-title {
            font-size: 2.5rem;
          }
        }

        .hero-subtitle {
          max-width: 850px;
          margin: 0 auto 36px auto;
          color: var(--text-muted);
          font-size: 1.05rem;
          line-height: 1.6;
        }

        .hero-actions {
          display: flex;
          gap: 16px;
          justify-content: center;
          flex-wrap: wrap;
        }

        /* Portals Section */
        .portals-section {
          position: relative;
          z-index: 2;
          margin-bottom: 60px;
          width: 100%;
        }

        .section-title {
          font-size: 1.85rem;
          text-align: center;
          margin-bottom: 8px;
          color: #fff;
        }

        .section-subtitle {
          text-align: center;
          color: var(--text-muted);
          font-size: 0.9rem;
          margin-bottom: 40px;
        }

        .portal-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
          gap: 30px;
          width: 100%;
          margin: 0 auto;
        }

        .portal-card {
          padding: 40px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 16px;
          border-radius: 24px;
          transition: var(--transition);
          position: relative;
          background: rgba(8, 12, 24, 0.4);
          border: 1px solid rgba(255, 255, 255, 0.02);
          overflow: hidden;
        }

        .portal-card::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 50%;
          height: 100%;
          background: linear-gradient(
            to right,
            rgba(255, 255, 255, 0) 0%,
            rgba(255, 255, 255, 0.04) 50%,
            rgba(255, 255, 255, 0) 100%
          );
          transform: skewX(-25deg);
          transition: 0.75s;
          pointer-events: none;
          z-index: 1;
        }

        .portal-card:hover::before {
          left: 125%;
        }

        .portal-card:hover {
          transform: translateY(-5px);
          background: rgba(14, 21, 40, 0.5);
        }

        .buyer-glow:hover {
          border-color: var(--primary-glow);
          box-shadow: 0 20px 40px -15px rgba(0, 245, 212, 0.15);
        }

        .seller-glow:hover {
          border-color: var(--accent-glow);
          box-shadow: 0 20px 40px -15px rgba(157, 78, 221, 0.15);
        }

        .portal-card-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 8px;
        }

        .portal-icon {
          font-size: 2.2rem;
        }

        .portal-badge {
          font-size: 0.65rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 4px;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }

        .badge-buyer {
          background: rgba(0, 245, 212, 0.06);
          color: var(--primary);
          border: 1px solid rgba(0, 245, 212, 0.15);
        }

        .badge-seller {
          background: rgba(157, 78, 221, 0.06);
          color: var(--accent);
          border: 1px solid rgba(157, 78, 221, 0.15);
        }

        .portal-card h3 {
          font-size: 1.35rem;
          color: #fff;
        }

        .portal-card p {
          color: var(--text-muted);
          font-size: 0.85rem;
          line-height: 1.5;
        }

        .portal-action-link {
          margin-top: auto;
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--primary);
          font-family: var(--font-display);
        }

        .portal-action-link.accent-link { color: var(--accent); }

        .portal-card:hover .portal-action-link svg {
          transform: translateX(4px);
        }

        .portal-action-link svg {
          transition: var(--transition);
        }

        /* Pillars Section */
        .pillars-section {
          width: 100%;
          margin: 0 auto 60px auto;
          position: relative;
          z-index: 2;
        }

        .pillars-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 25px;
          width: 100%;
        }

        .pillar-item {
          padding: 36px 28px;
          border-radius: 20px;
          text-align: center;
          transition: var(--transition);
        }

        .pillar-item:hover {
          border-color: rgba(0, 245, 212, 0.2);
          box-shadow: 0 10px 30px -10px rgba(0, 245, 212, 0.1);
          transform: translateY(-2px);
        }

        .pillar-icon {
          font-size: 2.2rem;
          margin-bottom: 16px;
        }

        .pillar-item h4 {
          font-size: 1.15rem;
          color: #fff;
          margin-bottom: 12px;
        }

        .pillar-item p {
          font-size: 0.85rem;
          color: var(--text-muted);
          line-height: 1.6;
        }

        /* SDK & Integration snippets */
        .sdk-section {
          width: 100%;
          margin: 0 auto 60px auto;
          position: relative;
          z-index: 2;
        }

        .sdk-card {
          padding: 36px;
          border-radius: 20px;
          width: 100%;
        }

        .sdk-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.04);
          padding-bottom: 14px;
          flex-wrap: wrap;
          gap: 12px;
        }

        .sdk-tabs {
          display: flex;
          background: rgba(0, 0, 0, 0.2);
          padding: 3px;
          border-radius: 6px;
        }

        .sdk-tab-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          padding: 6px 16px;
          font-size: 0.78rem;
          font-family: var(--font-display);
          font-weight: 600;
          border-radius: 4px;
          cursor: pointer;
          transition: var(--transition);
        }

        .sdk-tab-btn.active {
          color: var(--primary);
          background: rgba(0, 245, 212, 0.06);
        }

        .sdk-badge {
          font-size: 0.7rem;
          color: var(--accent);
          font-family: var(--font-display);
          font-weight: 700;
          letter-spacing: 0.05em;
        }

        .sdk-code-box {
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.01);
          border-radius: 12px;
          padding: 20px;
          overflow-x: auto;
        }

        .sdk-code-box pre {
          font-family: 'Courier New', Courier, monospace;
          font-size: 0.85rem;
          line-height: 1.45;
          color: #a5b4fc;
        }

        /* Architecture Card */
        .architecture-section {
          position: relative;
          z-index: 2;
          margin-bottom: 60px;
          width: 100%;
        }

        .arch-header {
          text-align: center;
          margin-bottom: 48px;
        }

        .arch-tag {
          font-size: 0.7rem;
          font-weight: 700;
          color: var(--accent);
          letter-spacing: 0.05em;
        }

        .arch-header h2 {
          font-size: 1.7rem;
          margin-top: 8px;
          margin-bottom: 6px;
        }

        .arch-header p {
          color: var(--text-muted);
          font-size: 0.85rem;
        }

        .arch-steps-grid {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          width: 100%;
          margin: 0 auto;
        }

        .arch-step {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 12px;
          background: rgba(8, 12, 24, 0.25);
          border: 1px solid rgba(255, 255, 255, 0.015);
          padding: 30px 24px;
          border-radius: 20px;
        }

        .step-number {
          font-family: var(--font-display);
          font-size: 2.2rem;
          font-weight: 800;
          background: linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .arch-step h5 {
          font-size: 1.05rem;
          color: #fff;
        }

        .arch-step p {
          font-size: 0.8rem;
          color: var(--text-muted);
          line-height: 1.5;
        }

        .arch-arrow {
          color: rgba(255, 255, 255, 0.05);
          display: flex;
          align-items: center;
        }

        @media (max-width: 768px) {
          .arch-steps-grid {
            flex-direction: column;
            gap: 20px;
            text-align: center;
          }
          .arch-arrow {
            transform: rotate(90deg);
          }
          .arch-step {
            width: 100%;
          }
        }

        .network-dashboard:hover {
          background: rgba(8, 12, 24, 0.35) !important;
          border-color: var(--primary) !important;
          box-shadow: 0 0 20px rgba(0, 245, 212, 0.08);
        }

        .syncing-blink {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--primary);
          animation: pulseBlink 0.35s infinite alternate ease-in-out;
        }

        @keyframes pulseBlink {
          0% { opacity: 0.25; transform: scale(0.85); }
          100% { opacity: 1; transform: scale(1.25); box-shadow: 0 0 10px var(--primary); }
        }

        /* FAQ Accordion */
        .faq-section {
          width: 100%;
          margin: 0 auto 80px auto;
          position: relative;
          z-index: 2;
        }

        .faq-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
          width: 100%;
        }

        .faq-item-card {
          padding: 20px 24px;
          cursor: pointer;
          border-radius: 12px;
          width: 100%;
        }

        .faq-question {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .faq-question h5 {
          font-size: 0.95rem;
          color: #fff;
          font-weight: 600;
        }

        .faq-arrow {
          font-size: 1.25rem;
          color: var(--primary);
          font-weight: 700;
          line-height: 1;
        }

        .faq-answer {
          margin-top: 14px;
          border-top: 1px solid rgba(255, 255, 255, 0.03);
          padding-top: 14px;
        }

        .faq-answer p {
          font-size: 0.82rem;
          color: var(--text-muted);
          line-height: 1.5;
        }

        /* Professional Footer */
        .platform-footer {
          position: relative;
          z-index: 2;
          border-top: 1px solid rgba(255, 255, 255, 0.03);
          background: rgba(4, 6, 12, 0.8);
          backdrop-filter: blur(12px);
          padding: 40px 0;
          font-family: var(--font-sans);
        }

        .footer-container {
          max-width: 1350px;
          margin: 0 auto;
          padding: 0 24px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 20px;
        }

        .footer-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          font-family: var(--font-display);
          font-weight: 700;
          font-size: 0.95rem;
          color: #fff;
        }

        .footer-logo {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          background: linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%);
          color: #060913;
          font-weight: 800;
          font-size: 0.75rem;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .footer-links {
          display: flex;
          gap: 24px;
          font-size: 0.85rem;
          font-weight: 500;
          color: var(--text-muted);
        }

        .footer-links span {
          cursor: pointer;
          transition: var(--transition);
        }

        .footer-links span:hover {
          color: #fff;
        }

        .footer-copy {
          font-size: 0.8rem;
          color: var(--text-muted);
          width: 100%;
          text-align: center;
          border-top: 1px solid rgba(255, 255, 255, 0.02);
          margin-top: 20px;
          padding-top: 20px;
        }

        @media (max-width: 600px) {
          .footer-container {
            flex-direction: column;
            text-align: center;
          }
          .footer-links {
            justify-content: center;
          }
        }
      `}</style>
    </div>
  );
}
