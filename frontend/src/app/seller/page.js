'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, calculateCommission, getDemoMode, openRazorpayCheckout, computeSha256Hex, putFileToUploadUrl } from '@/utils/api';

export default function SellerDashboard() {
  const router = useRouter();
  
  const [files, setFiles] = useState([]);
  const [credits, setCredits] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Dropzone drag-drop states
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [computingHash, setComputingHash] = useState(false);
  const [computedHashPreview, setComputedHashPreview] = useState('');

  // Upload Modal State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadValidity, setUploadValidity] = useState('30 Days');
  const [uploadSource, setUploadSource] = useState('');
  const [uploadStandardPrice, setUploadStandardPrice] = useState('');
  
  // Real-time Commission calculation
  const [commRate, setCommRate] = useState(1);
  const [commAmount, setCommAmount] = useState(0);
  const [finalPrice, setFinalPrice] = useState(0);

  const [uploadingState, setUploadingState] = useState('idle'); // 'idle' | 'get-url' | 'uploading' | 'registering' | 'complete'
  const [uploadProgress, setUploadProgress] = useState(0);

  // Buy Credits Pack State
  const [isBuyPackOpen, setIsBuyPackOpen] = useState(false);
  const [packs, setPacks] = useState([]); // tiered catalog from GET /seller/key-packs
  const [selectedPack, setSelectedPack] = useState(null); // the chosen pack object
  const [razorpayOrder, setRazorpayOrder] = useState(null);
  const [isProcessingPack, setIsProcessingPack] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const user = api.getCurrentUser();
      if (!user || user.role !== 'seller') {
        router.push('/auth');
        return;
      }

      const filesRes = await api.request('/seller/files');
      setFiles(filesRes);

      const creditsRes = await api.request('/seller/keys-remaining');
      setCredits(creditsRes.keys_remaining);

      const packsRes = await api.request('/seller/key-packs');
      setPacks(packsRes);
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Failed to sync Seller Vault database.');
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

  // Update commission calculations in real time as the price is edited
  useEffect(() => {
    const calc = calculateCommission(uploadStandardPrice);
    setCommRate(calc.rate);
    setCommAmount(calc.amount);
    setFinalPrice(calc.finalPrice);
  }, [uploadStandardPrice]);

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDropFile = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      handleFileSelected(file);
    }
  };

  const handleFileSelected = async (file) => {
    setSelectedFile(file);
    setComputingHash(true);

    if (!uploadName) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
      setUploadName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
    }

    try {
      const hash = await computeSha256Hex(file);
      setComputedHashPreview(hash);
    } catch {
      setComputedHashPreview('');
    } finally {
      setComputingHash(false);
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (credits <= 0) {
      setErrorMsg('No key credits remaining. Please purchase credits to list new products.');
      setIsUploadOpen(false);
      return;
    }

    setErrorMsg('');
    setUploadingState('get-url');
    setUploadProgress(15);

    try {
      // Step 1: Request an upload target (dev: local PUT URL; prod: S3/R2 presigned).
      const uploadRes = await api.request('/seller/upload-url', { method: 'POST' });
      const { upload_url, storage_key } = uploadRes;

      setUploadingState('uploading');
      setUploadProgress(30);

      // Step 2: In real mode, push the actual file bytes to the upload target.
      // Demo mode has no real file/endpoint, so it simulates progress instead.
      let declaredHash = computedHashPreview;
      if (!getDemoMode()) {
        if (!selectedFile) {
          throw new Error(JSON.stringify({ error_code: 'VALIDATION_ERROR', message: 'Please choose a file to upload.' }));
        }
        if (!declaredHash) {
          declaredHash = await computeSha256Hex(selectedFile);
          setComputedHashPreview(declaredHash);
        }
        setUploadProgress(55);
        await putFileToUploadUrl(upload_url, selectedFile);
        setUploadProgress(90);
      } else {
        for (let p = 45; p <= 90; p += 15) {
          setUploadProgress(p);
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }

      setUploadingState('registering');
      setUploadProgress(95);

      const randomHash = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');

      // Step 3: Register the listing metadata (references the uploaded blob).
      await api.request('/seller/files', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadName,
          price: finalPrice, // buyer pays final price
          standard_price: parseFloat(uploadStandardPrice),
          platform_commission: commAmount,
          validity_period: uploadValidity,
          source_location: uploadSource,
          storage_key,
          declared_hash: declaredHash || randomHash
        })
      });

      setUploadingState('complete');
      setUploadProgress(100);
      setSuccessMsg('Product registered and encrypted successfully!');
      
      setTimeout(() => {
        setIsUploadOpen(false);
        setUploadName('');
        setUploadValidity('30 Days');
        setUploadSource('');
        setUploadStandardPrice('');
        setSelectedFile(null);
        setComputedHashPreview('');
        setUploadingState('idle');
        setUploadProgress(0);
        setSuccessMsg('');
        loadData();
      }, 1500);

    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Upload metadata registration failed.');
      }
      setUploadingState('idle');
      setUploadProgress(0);
      setIsUploadOpen(false);
    }
  };

  const handleOpenBuyPack = async (pack) => {
    setSelectedPack(pack);
    setErrorMsg('');
    setIsProcessingPack(true);

    try {
      const order = await api.request('/seller/buy-pack', {
        method: 'POST',
        body: JSON.stringify({ pack_id: pack.id })
      });
      setRazorpayOrder(order);

      if (getDemoMode()) {
        // Demo: show the simulated checkout modal.
        setIsBuyPackOpen(true);
      } else {
        // Real: open the actual Razorpay Checkout widget. On success the backend
        // webhook credits the account (see setup notes re: the localhost webhook).
        const user = api.getCurrentUser();
        await openRazorpayCheckout({
          order,
          name: 'SecureVault — Key Credits',
          description: `${order.credits} license key credits`,
          prefillEmail: user ? user.email : '',
          onSuccess: () => {
            setRazorpayOrder(null);
            setSelectedPack(null);
            setSuccessMsg('Payment received. Your key credits will appear once our server confirms the payment.');
            setTimeout(() => { setSuccessMsg(''); loadData(); }, 3500);
          },
          onDismiss: () => { setRazorpayOrder(null); setSelectedPack(null); },
          onError: () => { setErrorMsg('Payment failed or was declined. No credits were added.'); setRazorpayOrder(null); setSelectedPack(null); }
        });
      }
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Payment gateway initialization failed.');
      }
      setIsBuyPackOpen(false);
    } finally {
      setIsProcessingPack(false);
    }
  };

  const handleSimulatePaymentSuccess = async () => {
    if (!razorpayOrder || !selectedPack) return;

    setIsProcessingPack(true);
    await new Promise(resolve => setTimeout(resolve, 1200));

    // Demo-only: simulate the capture webhook crediting the account.
    const credited = razorpayOrder.credits || selectedPack.credits;
    api.simulateAddCredits(credited);

    setIsProcessingPack(false);
    setRazorpayOrder(null);
    setIsBuyPackOpen(false);

    setSuccessMsg(`Successfully purchased and credited +${credited} keys!`);
    setTimeout(() => setSuccessMsg(''), 4000);
    loadData();
  };

  // Convert raw value to display format showing '00' if zero
  const formatStatVal = (val) => {
    if (val === 0) return '00';
    return val;
  };

  const formatRevenueVal = () => {
    if (files.length === 0) return '₹00.00';
    const total = files.reduce((sum, f) => sum + (f.price * 3.5), 0);
    return `₹${total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="container py-8 animate-fade-in">
      {/* Stat Panels */}
      <div className="stats-row">
        <div className="stat-card glass-panel glow-purple animate-pulse-glow">
          <div className="stat-header">
            <span>License Credit Pool</span>
            <span className="purple-indicator">SELLER</span>
          </div>
          <div className="stat-value">{formatStatVal(credits)} <span className="stat-unit">keys</span></div>
          <p className="stat-desc">Remaining decryptions you can sell before restocking.</p>
          {credits <= 5 && credits > 0 && (
            <div className="warning-text animate-slide-down">
              ⚠️ Warning: Key credits critical!
            </div>
          )}
          {credits === 0 && (
            <div className="warning-text danger-text animate-slide-down">
              🛑 Critical: No credits. Buy pack to distribute.
            </div>
          )}
        </div>

        <div className="stat-card glass-panel">
          <div className="stat-header">
            <span>Active Listings</span>
            <span>STORE</span>
          </div>
          <div className="stat-value">{formatStatVal(files.length)} <span className="stat-unit">products</span></div>
          <p className="stat-desc">Secure binaries registered in our distributed ledger.</p>
        </div>

        <div className="stat-card glass-panel">
          <div className="stat-header">
            <span>Estimated Revenue</span>
            <span>TOTAL</span>
          </div>
          <div className="stat-value">{formatRevenueVal()}</div>
          <p className="stat-desc">Simulated historical sales based on key distributions.</p>
        </div>
      </div>

      {successMsg && (
        <div className="success-alert max-w-alert animate-slide-down">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><polyline points="20 6 9 17 4 12"></polyline></svg>
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="error-alert max-w-alert animate-slide-down">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Grid: Listings and Restock Pack Panel */}
      <div className="main-grid">
        <div className="listings-panel glass-panel">
          <div className="panel-header">
            <h3>Registered Software Assets</h3>
            <button 
              className="btn btn-primary btn-sm"
              onClick={() => setIsUploadOpen(true)}
              disabled={credits <= 0}
            >
              + Register New Product
            </button>
          </div>

          {isLoading ? (
            <div className="skeleton-rows">
              {[1, 2].map(i => <div key={i} className="row-skeleton skeleton"></div>)}
            </div>
          ) : files.length === 0 ? (
            <div className="empty-state">
              <p>No products registered under this seller profile yet.</p>
              <span className="empty-hint">Use the register action above to list your first product.</span>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Product Name</th>
                    <th>Validity</th>
                    <th>Procurement Source</th>
                    <th>Standard Price</th>
                    <th>Commission</th>
                    <th>Final Price</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {files.map(file => (
                    <tr key={file.id}>
                      <td className="font-bold">{file.title}</td>
                      <td>{file.validity_period}</td>
                      <td className="mono-txt" title={file.source_location}>{file.source_location}</td>
                      <td>₹{(file.standard_price || file.price).toFixed(2)}</td>
                      <td className="commission-rate-cell">₹{(file.platform_commission || 0).toFixed(2)}</td>
                      <td className="final-price-cell">₹{file.price.toFixed(2)}</td>
                      <td>
                        <span className="badge badge-active">active</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="restock-panel glass-panel">
          <h3>Replenish Key Credits</h3>
          <p className="panel-desc">We charge a micro-fee per license key issued. Restock your vault credit balance in bulk bundles.</p>
          
          <div className="packs-list">
            {packs.map(p => (
              <div key={p.id} className="pack-card">
                <div>
                  <div className="pack-name">{p.label}</div>
                  <div className="pack-sub">{p.credits} license keys</div>
                </div>
                <button className="btn btn-outline-primary btn-sm" onClick={() => handleOpenBuyPack(p)} disabled={isProcessingPack}>
                  ₹{p.price.toFixed(2)}
                </button>
              </div>
            ))}
            {packs.length === 0 && (
              <p className="pack-sub">Loading packs…</p>
            )}
          </div>
        </div>
      </div>

      {/* Upload Metadata Drawer Drawer/Modal */}
      {isUploadOpen && (
        <div className="modal-overlay">
          <div className="upload-modal glass-panel">
            <div className="modal-header">
              <h4>Register Software Product</h4>
              <button className="close-btn" onClick={() => setIsUploadOpen(false)}>&times;</button>
            </div>

            <form onSubmit={handleUploadSubmit} className="modal-body">
              {uploadingState === 'idle' ? (
                <>
                  <div className="form-group">
                    <label className="form-label">Product Name *</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder="e.g. Quantum Shader Core" 
                      value={uploadName}
                      onChange={(e) => setUploadName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Validity Period *</label>
                    <select
                      className="form-input"
                      value={uploadValidity}
                      onChange={(e) => setUploadValidity(e.target.value)}
                      required
                    >
                      <option value="30 Days">30 Days</option>
                      <option value="90 Days">90 Days</option>
                      <option value="180 Days">180 Days</option>
                      <option value="1 Year">1 Year</option>
                      <option value="Lifetime">Lifetime</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Procured Software Binary *</label>
                    <div 
                      className={`drag-drop-zone ${dragOver ? 'drag-active' : ''} ${selectedFile ? 'has-file' : ''}`}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDropFile}
                      onClick={() => document.getElementById('binary-file-input').click()}
                      style={{
                        border: '2px dashed var(--border-color)',
                        borderRadius: '12px',
                        padding: '24px',
                        textAlign: 'center',
                        background: 'rgba(255,255,255,0.01)',
                        cursor: 'pointer',
                        transition: 'all 0.3s ease',
                        position: 'relative'
                      }}
                    >
                      <input 
                        type="file" 
                        id="binary-file-input" 
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleFileSelected(e.target.files[0]);
                          }
                        }}
                      />
                      {computingHash ? (
                        <div className="hash-loader" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                          <span className="spinner-glow" style={{
                            display: 'inline-block',
                            width: '20px',
                            height: '20px',
                            border: '2px solid rgba(0, 245, 212, 0.2)',
                            borderTopColor: 'var(--primary)',
                            borderRadius: '50%',
                            animation: 'slowSpin 1s infinite linear'
                          }}></span>
                          <span style={{ fontSize: '0.8rem', color: 'var(--primary)' }}>Computing Cryptographic Hash (SHA-256)...</span>
                        </div>
                      ) : selectedFile ? (
                        <div>
                          <div style={{ fontSize: '1.25rem' }}>📦</div>
                          <strong style={{ display: 'block', fontSize: '0.85rem', color: '#fff', marginTop: '6px' }}>{selectedFile.name}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                          {computedHashPreview && (
                            <code style={{ display: 'block', fontSize: '0.68rem', color: 'var(--primary)', marginTop: '8px', wordBreak: 'break-all', background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                              SHA-256: {computedHashPreview.substr(0, 32)}...
                            </code>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div style={{ fontSize: '1.25rem', color: 'var(--text-muted)' }}>📤</div>
                          <strong style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-main)', marginTop: '6px' }}>Drag & drop binary or click to browse</strong>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Supports .exe, .zip, .dll, .bin (max 100MB)</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Procured From / Source Location *</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder="e.g. github.com/my-org/project-repo" 
                      value={uploadSource}
                      onChange={(e) => setUploadSource(e.target.value)}
                      required
                    />
                    <span className="input-tip">URL, repository, or binary directory path</span>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Standard Price (INR ₹) *</label>
                    <input 
                      type="number" 
                      step="0.01"
                      className="form-input" 
                      placeholder="e.g. 500" 
                      value={uploadStandardPrice}
                      onChange={(e) => setUploadStandardPrice(e.target.value)}
                      required
                    />
                  </div>

                  {/* Commission pricing display widget */}
                  {uploadStandardPrice && parseFloat(uploadStandardPrice) > 0 && (
                    <div className="commission-calculator-widget animate-slide-down">
                      <div className="comm-title">Pricing & Commission breakdown:</div>
                      <div className="comm-row">
                        <span>Standard Price:</span>
                        <strong>₹{parseFloat(uploadStandardPrice).toFixed(2)}</strong>
                      </div>
                      <div className="comm-row">
                        <span>Platform Commission ({commRate}%):</span>
                        <strong className="text-danger">+ ₹{commAmount.toFixed(2)}</strong>
                      </div>
                      <div className="comm-divider"></div>
                      <div className="comm-row final-row">
                        <span>Final Listing Price (Buyer Pays):</span>
                        <strong className="text-primary">₹{finalPrice.toFixed(2)}</strong>
                      </div>
                    </div>
                  )}

                  <div className="modal-actions">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setIsUploadOpen(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm">
                      Upload and Register Listing
                    </button>
                  </div>
                </>
              ) : (
                <div className="upload-progress-container">
                  <div className="progress-status-title">
                    {uploadingState === 'get-url' && 'Acquiring Pre-signed Upload URL...'}
                    {uploadingState === 'uploading' && 'Streaming Encrypted Binary to Storage...'}
                    {uploadingState === 'registering' && 'Registering Ledgers & Metadata...'}
                    {uploadingState === 'complete' && 'Asset Registered!'}
                  </div>
                  
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${uploadProgress}%` }}></div>
                  </div>
                  
                  <span className="progress-pct">{uploadProgress}% Complete</span>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Razorpay Simulated Pack checkout (DEMO MODE only) */}
      {isBuyPackOpen && razorpayOrder && selectedPack && (
        <div className="modal-overlay">
          <div className="razorpay-modal glass-panel">
            <div className="rp-header">
              <div className="rp-merchant">
                <span className="logo-circ">SV</span>
                <div>
                  <h5>SECUREVAULT DISTRIBUTOR</h5>
                  <p>billing.securevault.io</p>
                </div>
              </div>
              <span className="rp-badge">MEMBER BILLING</span>
            </div>

            <div className="rp-body">
              <div className="product-summary">
                <span>Credit Pack</span>
                <strong>{(razorpayOrder.credits || selectedPack.credits)} License Keys</strong>
              </div>
              <div className="product-summary">
                <span>Order ID</span>
                <code>{razorpayOrder.razorpay_order_id}</code>
              </div>
              <div className="total-due">
                <span>Total Due</span>
                <h3>₹{Number(razorpayOrder.amount).toFixed(2)}</h3>
              </div>

              <div className="payment-simulation-box">
                <p><strong>Razorpay Merchant Checkout Simulation</strong></p>
                <p className="text-muted text-xs">Simulating seller credentials validation. Click Pay to increment the license pool balance.</p>
              </div>
            </div>

            <div className="rp-footer">
              <button className="btn btn-outline btn-sm" onClick={() => { setIsBuyPackOpen(false); setRazorpayOrder(null); }}>
                Cancel
              </button>
              <button className="btn btn-accent btn-sm" onClick={handleSimulatePaymentSuccess} disabled={isProcessingPack}>
                {isProcessingPack ? 'Crediting Account...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .py-8 {
          padding-top: 32px;
          padding-bottom: 32px;
        }

        .stats-row {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 24px;
          margin-bottom: 32px;
        }

        .stat-card {
          padding: 24px;
        }

        .stat-header {
          display: flex;
          justify-content: space-between;
          font-size: 0.75rem;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.05em;
          font-weight: 600;
        }

        .purple-indicator {
          color: var(--accent);
          font-weight: 700;
        }

        .stat-value {
          font-size: 2.25rem;
          font-family: var(--font-display);
          font-weight: 800;
          color: #fff;
          margin: 12px 0 6px 0;
        }

        .stat-unit {
          font-size: 1rem;
          font-weight: 400;
          color: var(--text-muted);
        }

        .stat-desc {
          font-size: 0.8rem;
          color: var(--text-muted);
          line-height: 1.4;
        }

        .warning-text {
          margin-top: 10px;
          font-size: 0.75rem;
          color: #d4a373;
          font-weight: 600;
        }

        .danger-text {
          color: var(--danger) !important;
        }

        .max-w-alert {
          max-width: 800px;
          margin: 0 auto 24px auto;
        }

        .main-grid {
          display: grid;
          grid-template-columns: 2fr 1fr;
          gap: 24px;
        }

        @media (max-width: 900px) {
          .main-grid {
            grid-template-columns: 1fr;
          }
        }

        .listings-panel {
          padding: 24px;
        }

        .panel-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
          border-bottom: 1px solid var(--border-color);
          padding-bottom: 16px;
        }

        .font-bold {
          font-weight: 600;
          color: #fff;
        }

        .mono-txt {
          font-family: monospace;
          font-size: 0.8rem;
          color: var(--text-muted);
          max-width: 140px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .commission-rate-cell {
          color: var(--danger);
          font-weight: 500;
        }

        .final-price-cell {
          color: var(--primary);
          font-weight: 600;
        }

        .skeleton-rows {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .row-skeleton {
          height: 50px;
          border-radius: 8px;
        }

        /* Restock Panel */
        .restock-panel {
          padding: 24px;
          height: fit-content;
        }

        .restock-panel h3 {
          font-size: 1.15rem;
          margin-bottom: 8px;
        }

        .panel-desc {
          font-size: 0.8rem;
          color: var(--text-muted);
          line-height: 1.4;
          margin-bottom: 20px;
        }

        .packs-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .pack-card {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 14px 16px;
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid var(--border-color);
          transition: var(--transition);
        }

        .pack-card:hover {
          border-color: var(--accent);
          background: rgba(157, 78, 221, 0.02);
        }

        .pack-name {
          font-weight: 600;
          color: #fff;
          font-size: 0.9rem;
        }

        .pack-sub {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        /* Modals */
        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.75);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .upload-modal {
          width: 100%;
          max-width: 480px;
          background: #0b0f19 !important;
          border-radius: 16px;
          overflow: hidden;
        }

        .modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 20px 24px;
          border-bottom: 1px solid var(--border-color);
        }

        .close-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          font-size: 1.5rem;
          cursor: pointer;
        }

        .close-btn:hover {
          color: #fff;
        }

        .modal-body {
          padding: 24px;
        }

        .input-tip {
          display: block;
          font-size: 0.75rem;
          color: var(--text-muted);
          margin-top: 4px;
        }

        /* Commission Display Widget */
        .commission-calculator-widget {
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid var(--border-color);
          border-radius: 8px;
          padding: 14px;
          margin-bottom: 20px;
        }

        .comm-title {
          font-size: 0.75rem;
          font-weight: 700;
          text-transform: uppercase;
          color: var(--text-muted);
          margin-bottom: 8px;
          letter-spacing: 0.02em;
        }

        .comm-row {
          display: flex;
          justify-content: space-between;
          font-size: 0.8rem;
          margin-bottom: 6px;
        }

        .comm-row span {
          color: var(--text-muted);
        }

        .comm-row strong {
          color: #fff;
        }

        .comm-divider {
          height: 1px;
          background: var(--border-color);
          margin: 10px 0;
        }

        .final-row {
          font-size: 0.85rem;
        }

        .final-row span {
          font-weight: 600;
          color: #fff;
        }

        .modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          border-top: 1px solid var(--border-color);
          margin-top: 24px;
          padding-top: 16px;
        }

        /* Progress Bar styles */
        .upload-progress-container {
          padding: 10px 0;
          text-align: center;
        }

        .progress-status-title {
          font-size: 0.9rem;
          font-weight: 600;
          color: #fff;
          margin-bottom: 14px;
        }

        .progress-track {
          height: 6px;
          border-radius: 3px;
          background: rgba(255, 255, 255, 0.05);
          margin-bottom: 10px;
          overflow: hidden;
        }

        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, var(--primary) 0%, var(--accent) 100%);
          border-radius: 3px;
          transition: width 0.2s ease;
        }

        .progress-pct {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        /* Razorpay modal */
        .razorpay-modal {
          width: 100%;
          max-width: 440px;
          background: #0b0f19 !important;
          border-radius: 16px;
          overflow: hidden;
        }

        .rp-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 20px 24px;
          border-bottom: 1px solid var(--border-color);
          background: rgba(0, 0, 0, 0.2);
        }

        .rp-merchant {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .logo-circ {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #060913;
          font-weight: 800;
          font-size: 0.85rem;
        }

        .rp-merchant h5 {
          font-size: 0.85rem;
          color: #fff;
        }

        .rp-merchant p {
          font-size: 0.7rem;
          color: var(--text-muted);
        }

        .rp-badge {
          font-size: 0.65rem;
          padding: 4px 8px;
          background: rgba(0, 245, 212, 0.08);
          color: var(--primary);
          border: 1px solid rgba(0, 245, 212, 0.2);
          border-radius: 4px;
          font-weight: 700;
        }

        .rp-body {
          padding: 24px;
        }

        .product-summary {
          display: flex;
          justify-content: space-between;
          font-size: 0.85rem;
          margin-bottom: 14px;
        }

        .product-summary span {
          color: var(--text-muted);
        }

        .product-summary strong {
          color: #fff;
        }

        .total-due {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-top: 1px solid var(--border-color);
          margin-top: 16px;
          padding-top: 16px;
          margin-bottom: 24px;
        }

        .total-due span {
          font-size: 0.90rem;
          color: #fff;
          font-weight: 600;
        }

        .total-due h3 {
          font-size: 1.5rem;
          color: var(--primary);
        }

        .payment-simulation-box {
          background: rgba(255, 255, 255, 0.02);
          border: 1px dashed var(--border-color);
          border-radius: 8px;
          padding: 16px;
          font-size: 0.8rem;
          line-height: 1.4;
        }

        .text-xs {
          font-size: 0.75rem;
        }

        .rp-footer {
          padding: 16px 24px;
          background: rgba(0, 0, 0, 0.25);
          border-top: 1px solid var(--border-color);
          display: flex;
          justify-content: flex-end;
          gap: 12px;
        }

        .table-responsive {
          overflow-x: auto;
        }

        .empty-state {
          padding: 40px 20px;
          text-align: center;
        }

        .empty-state p {
          font-size: 0.9rem;
          font-weight: 600;
          color: #fff;
          margin-bottom: 4px;
        }

        .empty-hint {
          font-size: 0.8rem;
          color: var(--text-muted);
        }

        .text-danger {
          color: var(--danger) !important;
        }

        .text-primary {
          color: var(--primary) !important;
        }
      `}</style>
    </div>
  );
}
