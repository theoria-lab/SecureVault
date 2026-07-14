'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, getDemoMode, openRazorpayCheckout } from '@/utils/api';

export default function BuyerDashboard() {
  const router = useRouter();
  
  const [files, setFiles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Filter & Search States (Defaulting maximum price scale to 2000 for sliding flexibility)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPublisher, setSelectedPublisher] = useState('all');
  const [maxPrice, setMaxPrice] = useState(2000);
  const [highestPrice, setHighestPrice] = useState(2000);
  const [selectedValidity, setSelectedValidity] = useState('all');
  const [sortBy, setSortBy] = useState('default'); // 'default' | 'price-asc' | 'price-desc' | 'name-asc' | 'uses-desc'

  // Detail Modal State
  const [detailFile, setDetailFile] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState(null);
  
  // Shopping Cart States
  const [cart, setCart] = useState([]);
  const [showCartDropdown, setShowCartDropdown] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const user = api.getCurrentUser();
      if (!user) {
        router.push('/auth');
        return;
      }
      
      const filesRes = await api.request('/buyer/marketplace');
      setFiles(filesRes);

      // Load user-scoped cart
      const savedCart = localStorage.getItem(`sv_cart_${user.email}`);
      if (savedCart) {
        try {
          setCart(JSON.parse(savedCart));
        } catch {
          setCart([]);
        }
      } else {
        setCart([]);
      }

      // Determine highest price from actual files, but set a minimum scale of 2000 so users can slide freely
      if (filesRes && filesRes.length > 0) {
        const prices = filesRes.map(f => f.price);
        const maxP = Math.max(...prices, 2000);
        setHighestPrice(maxP);
      }
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Failed to load database listings.');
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

  const handleOpenPurchase = async (file) => {
    setSelectedFile(file);
    setErrorMsg('');
    setIsPurchasing(true);

    try {
      // Create the Razorpay order on the backend.
      const order = await api.request('/buyer/purchase', {
        method: 'POST',
        body: JSON.stringify({ file_id: file.id })
      });

      if (getDemoMode()) {
        // Demo: show the simulated checkout modal.
        setRazorpayOrder(order);
        setIsPurchasing(false);
      } else {
        // Real: open the Razorpay Checkout widget. On success the backend webhook
        // issues the license key (see setup notes re: the localhost webhook).
        const user = api.getCurrentUser();
        await openRazorpayCheckout({
          order,
          name: 'SecureVault DRM',
          description: file.title,
          prefillEmail: user ? user.email : '',
          onSuccess: () => {
            setIsPurchasing(false);
            setSelectedFile(null);
            setRazorpayOrder(null);
            router.push('/buyer/profile');
          },
          onDismiss: () => { setIsPurchasing(false); setSelectedFile(null); setRazorpayOrder(null); },
          onError: () => { setErrorMsg('Payment failed or was declined. You were not charged.'); setIsPurchasing(false); setSelectedFile(null); setRazorpayOrder(null); }
        });
      }
    } catch (err) {
      try {
        const errObj = JSON.parse(err.message);
        setErrorMsg(errObj.message);
      } catch {
        setErrorMsg('Payment gateway initialization failed.');
      }
      setIsPurchasing(false);
      setSelectedFile(null);
    }
  };

  const handleSimulatePaymentSuccess = async () => {
    if (!selectedFile || !razorpayOrder) return;
    
    setIsPurchasing(true);
    await new Promise(resolve => setTimeout(resolve, 1500)); // Simulate webhook delay

    try {
      // Step 2: Simulate complete order capturing & issuing key
      const res = api.simulatePurchaseKey(selectedFile.id);
      if (res.error) {
        if (res.error === 'SELLER_OUT_OF_CREDITS') {
          setErrorMsg('Purchase failed: Seller is out of distribution credits.');
        } else {
          setErrorMsg('Purchase registration failed.');
        }
        setIsPurchasing(false);
        setRazorpayOrder(null);
        setSelectedFile(null);
        return;
      }

      setRazorpayOrder(null);
      setIsPurchasing(false);
      setSelectedFile(null);
      router.push('/buyer/profile'); // Redirect to profile page to see the new key!
    } catch {
      setErrorMsg('Transaction verification failed.');
      setIsPurchasing(false);
    }
  };

  const handleAddToCart = (file) => {
    const user = api.getCurrentUser();
    if (!user) return;
    if (cart.some(item => item.id === file.id)) {
      alert(`${file.title} is already in your cart!`);
      return;
    }
    const updatedCart = [...cart, file];
    setCart(updatedCart);
    localStorage.setItem(`sv_cart_${user.email}`, JSON.stringify(updatedCart));
  };

  const handleRemoveFromCart = (fileId) => {
    const user = api.getCurrentUser();
    if (!user) return;
    const updatedCart = cart.filter(item => item.id !== fileId);
    setCart(updatedCart);
    localStorage.setItem(`sv_cart_${user.email}`, JSON.stringify(updatedCart));
  };

  const handleCartCheckout = async () => {
    const user = api.getCurrentUser();
    if (!user) return;
    if (cart.length === 0) return;
    if (!getDemoMode()) {
      setErrorMsg('Live cart checkout is coming soon — use "Purchase License" on each item to pay individually.');
      setShowCartDropdown(false);
      return;
    }
    setErrorMsg('');
    setIsPurchasing(true);
    
    try {
      for (const item of cart) {
        const res = api.simulatePurchaseKey(item.id);
        if (res.error) {
          if (res.error === 'SELLER_OUT_OF_CREDITS') {
            setErrorMsg(`Purchase failed for ${item.title}: Seller is out of distribution credits.`);
          } else {
            setErrorMsg(`Purchase failed for ${item.title}.`);
          }
          setIsPurchasing(false);
          return;
        }
      }
      
      setCart([]);
      localStorage.removeItem(`sv_cart_${user.email}`);
      setIsPurchasing(false);
      setShowCartDropdown(false);
      router.push('/buyer/profile');
    } catch {
      setErrorMsg('Cart checkout transaction failed.');
      setIsPurchasing(false);
    }
  };

  // Prepopulate standard validation periods and all publishers in database
  const defaultValidities = ['30 Days', '90 Days', '1 Year', 'Lifetime'];
  const uniqueValidities = ['all', ...new Set([...defaultValidities, ...files.map(f => f.validity_period).filter(Boolean)])];

  const defaultPublishers = ['seller@securevault.io', 'test-seller@securevault.io', 'seller1@securevault.io', 'seller2@securevault.io', 'seller3@securevault.io'];
  const uniquePublishers = ['all', ...new Set([...defaultPublishers, ...files.map(f => f.seller_id).filter(Boolean)])];

  // Process filters and sorting on a duplicated array copy for stable sorting
  const getFilteredAndSortedFiles = () => {
    let result = [...files].filter(file => {
      const matchesSearch = file.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            file.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesPublisher = selectedPublisher === 'all' || file.seller_id === selectedPublisher;
      const matchesPrice = file.price <= maxPrice;
      const matchesValidity = selectedValidity === 'all' || file.validity_period === selectedValidity;
      return matchesSearch && matchesPublisher && matchesPrice && matchesValidity;
    });

    if (sortBy === 'price-asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'name-asc') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'uses-desc') {
      result.sort((a, b) => b.default_uses_per_key - a.default_uses_per_key);
    }

    return result;
  };

  const filteredFiles = getFilteredAndSortedFiles();

  return (
    <div className="container py-8 animate-fade-in">
      {/* Dashboard Sub Header */}
      <div className="dashboard-header glass-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', flexWrap: 'wrap', gap: '20px', zIndex: 12 }}>
        <div>
          <h1>Buyer Marketplace</h1>
          <p>Browse digital products, acquire secure licenses, and check security specs.</p>
        </div>

        {/* Dynamic Shopping Cart Widget */}
        <div style={{ position: 'relative' }}>
          <button 
            className="btn btn-outline" 
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '30px', cursor: 'pointer' }}
            onClick={() => setShowCartDropdown(prev => !prev)}
          >
            🛒 Cart <span style={{ background: 'var(--primary)', color: '#060913', padding: '2px 8px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 'bold' }}>{cart.length}</span>
          </button>

          {showCartDropdown && (
            <div className="glass-panel" style={{
              position: 'absolute',
              top: '50px',
              right: 0,
              width: '320px',
              padding: '20px',
              zIndex: 10,
              boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
              border: '1px solid rgba(255,255,255,0.08)'
            }}>
              <h5 style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '10px', marginBottom: '12px' }}>🛒 Shopping Cart</h5>
              {cart.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', margin: '20px 0' }}>Your cart is empty.</p>
              ) : (
                <div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '200px', overflowY: 'auto', marginBottom: '16px', paddingRight: '4px' }}>
                    {cart.map(item => (
                      <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                        <div>
                          <strong style={{ display: 'block', color: '#fff' }}>{item.title}</strong>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>₹{item.price.toFixed(2)}</span>
                        </div>
                        <button 
                          style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontSize: '1rem' }}
                          onClick={() => handleRemoveFromCart(item.id)}
                          title="Remove item"
                        >
                          🗑️
                        </button>
                      </div>
                    ))}
                  </div>
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total:</span>
                    <strong style={{ fontSize: '1rem', color: 'var(--primary)' }}>₹{cart.reduce((sum, item) => sum + item.price, 0).toFixed(2)}</strong>
                  </div>
                  <button 
                    className="btn btn-primary" 
                    style={{ width: '100%', padding: '10px 0', fontSize: '0.85rem', borderRadius: '30px', cursor: 'pointer' }}
                    onClick={handleCartCheckout}
                    disabled={isPurchasing}
                  >
                    {isPurchasing ? 'Checking out...' : 'Checkout & Purchase'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="error-alert max-w-alert animate-slide-down">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Advanced Filter Section */}
      {!isLoading && (
        <div className="filter-bar glass-panel animate-slide-down">
          <h4 className="filter-title">🔍 ADVANCED REGISTRY FILTERS</h4>
          
          <div className="filter-grid">
            {/* Search Box */}
            <div className="filter-item">
              <label className="filter-label">Search Product / ID</label>
              <input 
                type="text" 
                className="form-input" 
                placeholder="e.g. Shader, Security..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Publisher Selector */}
            <div className="filter-item">
              <label className="filter-label">App Publisher</label>
              <select 
                className="form-input select-styled" 
                value={selectedPublisher} 
                onChange={(e) => setSelectedPublisher(e.target.value)}
              >
                {uniquePublishers.map(pub => (
                  <option key={pub} value={pub}>{pub === 'all' ? 'All Publishers' : pub}</option>
                ))}
              </select>
            </div>

            {/* Validity Selector */}
            <div className="filter-item">
              <label className="filter-label">Validity Period</label>
              <select 
                className="form-input select-styled" 
                value={selectedValidity} 
                onChange={(e) => setSelectedValidity(e.target.value)}
              >
                {uniqueValidities.map(val => (
                  <option key={val} value={val}>{val === 'all' ? 'All Validities' : val}</option>
                ))}
              </select>
            </div>

            {/* Sorting */}
            <div className="filter-item">
              <label className="filter-label">Sort By</label>
              <select 
                className="form-input select-styled" 
                value={sortBy} 
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="default">Default Order</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="name-asc">Name: A to Z</option>
                <option value="uses-desc">Uses: High to Low</option>
              </select>
            </div>
          </div>

          {/* Range Slider for Price */}
          <div className="slider-section">
            <div className="slider-header">
              <span>Maximum Price Constraint:</span>
              <span className="slider-val">₹{maxPrice.toFixed(2)}</span>
            </div>
            <input 
              type="range" 
              min="0" 
              max={highestPrice} 
              step="1"
              value={maxPrice} 
              onChange={(e) => setMaxPrice(parseFloat(e.target.value))}
              className="price-slider"
            />
          </div>
        </div>
      )}

      {/* Main Sections */}
      {isLoading ? (
        <div className="grid-list">
          {[1, 2, 3].map(i => (
            <div key={i} className="card-skeleton glass-panel skeleton"></div>
          ))}
        </div>
      ) : (
        <div className="marketplace-section">
          {files.length === 0 ? (
            <div className="empty-state glass-panel">
              <h3>No Active Listings</h3>
              <p>Sellers have not registered any software modules for purchase yet.</p>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="empty-state glass-panel animate-slide-down">
              <h3>No Matching Products</h3>
              <p>No listings match the current search filters. Try adjusting your query parameters.</p>
              <button className="btn btn-outline btn-sm" style={{ marginTop: '16px' }} onClick={() => {
                setSearchQuery('');
                setSelectedPublisher('all');
                setMaxPrice(highestPrice);
                setSelectedValidity('all');
                setSortBy('default');
              }}>
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid-list">
              {filteredFiles.map(file => (
                <div 
                  key={file.id} 
                  className="file-card glass-panel animate-pulse-glow" 
                  onClick={() => setDetailFile(file)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="card-badge">SECURE KEY</div>
                  <h3 className="file-title">{file.title}</h3>
                  <div className="file-metadata">
                    <span>Includes {file.default_uses_per_key} Decrypts</span>
                    <span className="file-id-txt">ID: {file.id.substr(0, 8)}...</span>
                  </div>
                  <div className="card-footer">
                    <span className="file-price">₹{file.price.toFixed(2)}</span>
                    <button 
                      className="btn btn-outline-primary btn-sm" 
                      onClick={(e) => { e.stopPropagation(); handleOpenPurchase(file); }}
                    >
                      Purchase License
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Razorpay Simulated Overlay Modal */}
      {selectedFile && razorpayOrder && (
        <div className="modal-overlay">
          <div className="razorpay-modal glass-panel">
            <div className="rp-header">
              <div className="rp-merchant">
                <span className="logo-circ">SV</span>
                <div>
                  <h5>SECUREVAULT DRM</h5>
                  <p>securevault.io/checkout</p>
                </div>
              </div>
              <span className="rp-badge">SECURE BILLING</span>
            </div>

            <div className="rp-body">
              <div className="product-summary">
                <span>Item</span>
                <strong>{selectedFile.title} (License Key Pack)</strong>
              </div>
              <div className="product-summary">
                <span>Order ID</span>
                <code className="order-id-txt">{razorpayOrder.razorpay_order_id}</code>
              </div>
              <div className="total-due">
                <span>Total Due</span>
                <h3>₹{selectedFile.price.toFixed(2)}</h3>
              </div>

              <div className="payment-simulation-box">
                <p><strong>Razorpay Payment simulation</strong></p>
                <p className="text-muted text-xs">Simulating credit card checkouts and response loops. Click to confirm payment.</p>
              </div>
            </div>

            <div className="rp-footer">
              <button className="btn btn-outline btn-sm" onClick={() => { setSelectedFile(null); setRazorpayOrder(null); }}>
                Cancel Order
              </button>
              <button className="btn btn-primary btn-sm" onClick={handleSimulatePaymentSuccess} disabled={isPurchasing}>
                {isPurchasing ? 'Processing Order...' : 'Pay with Razorpay'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Detail Modal Overlay */}
      {detailFile && (
        <div className="modal-overlay">
          <div className="glass-panel animate-slide-down" style={{
            width: '90%',
            maxWidth: '650px',
            background: 'rgba(10, 15, 30, 0.95)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '24px',
            padding: '30px',
            position: 'relative',
            boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
            maxHeight: '90vh',
            overflowY: 'auto'
          }}>
            {/* Close Button */}
            <button 
              style={{
                position: 'absolute',
                top: '20px',
                right: '20px',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '1.5rem',
                cursor: 'pointer',
                transition: 'color 0.2s'
              }}
              onClick={() => setDetailFile(null)}
              onMouseEnter={(e) => e.target.style.color = '#fff'}
              onMouseLeave={(e) => e.target.style.color = 'var(--text-muted)'}
            >
              ✕
            </button>

            {/* Modal Header */}
            <div style={{ marginBottom: '24px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '16px' }}>
              <span className="badge badge-active" style={{ fontSize: '0.62rem', marginBottom: '8px' }}>SOFTWARE PRODUCT SPECS</span>
              <h2 style={{ fontSize: '1.7rem', color: '#fff', margin: '4px 0' }}>{detailFile.title}</h2>
              <code style={{ fontSize: '0.72rem', color: 'var(--primary)' }}>ID: {detailFile.id}</code>
            </div>

            {/* Modal Body Columns */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '24px', marginBottom: '30px' }}>
              {/* Left Column: Description & Specs */}
              <div>
                <h5 style={{ color: 'var(--primary)', fontSize: '0.85rem', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>What is this app?</h5>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: '1.5', marginBottom: '20px' }}>
                  {detailFile.what_is_this || "This is a premium secure software module distributed under SecureVault hardware-locked licensing."}
                </p>

                <h5 style={{ color: 'var(--primary)', fontSize: '0.85rem', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Short Description</h5>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  {detailFile.description || "High-performance cryptographically protected software bundle."}
                </p>
              </div>

              {/* Right Column: Upload details */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ background: 'rgba(0, 0, 0, 0.2)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.03)' }}>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Uploaded By (Creator)</span>
                  <strong style={{ display: 'block', fontSize: '0.8rem', color: '#fff', marginTop: '4px', wordBreak: 'break-all' }}>
                    {detailFile.creator || detailFile.seller_id}
                  </strong>
                </div>

                <div style={{ background: 'rgba(0, 0, 0, 0.2)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.03)' }}>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Taken From (Origin)</span>
                  <strong style={{ display: 'block', fontSize: '0.8rem', color: 'var(--accent)', marginTop: '4px', wordBreak: 'break-all' }}>
                    {detailFile.origin_location || detailFile.source_location || "SecureVault Central Procurement Registry"}
                  </strong>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div style={{ background: 'rgba(0, 0, 0, 0.2)', padding: '12px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.03)' }}>
                    <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Validity</span>
                    <strong style={{ display: 'block', fontSize: '0.8rem', color: '#fff', marginTop: '4px' }}>
                      {detailFile.validity_period || "Lifetime"}
                    </strong>
                  </div>

                  <div style={{ background: 'rgba(0, 0, 0, 0.2)', padding: '12px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.03)' }}>
                    <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Decrypt Limit</span>
                    <strong style={{ display: 'block', fontSize: '0.8rem', color: '#fff', marginTop: '4px' }}>
                      {detailFile.default_uses_per_key} Uses
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '20px' }}>
              <button 
                className="btn btn-outline" 
                style={{ padding: '12px 24px', borderRadius: '30px', cursor: 'pointer' }}
                onClick={() => { handleAddToCart(detailFile); setDetailFile(null); }}
              >
                🛒 Add to Cart
              </button>
              <button 
                className="btn btn-primary" 
                style={{ padding: '12px 28px', borderRadius: '30px', cursor: 'pointer' }}
                onClick={() => { const file = detailFile; setDetailFile(null); handleOpenPurchase(file); }}
              >
                💳 Purchase Now (₹{detailFile.price.toFixed(2)})
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 28px 40px;
          margin-bottom: 40px;
          position: relative;
          z-index: 12;
        }

        .dashboard-header h1 {
          font-size: 1.8rem;
          margin-bottom: 6px;
        }

        .dashboard-header p {
          color: var(--text-muted);
          font-size: 0.9rem;
        }

        /* Filter Section Styles */
        .filter-bar {
          padding: 24px 30px;
          border-radius: 20px;
          margin-bottom: 30px;
          background: rgba(10, 15, 30, 0.45);
        }

        .filter-title {
          font-size: 0.85rem;
          color: var(--primary);
          font-weight: 700;
          letter-spacing: 0.08em;
          margin-bottom: 20px;
        }

        .filter-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 20px;
          align-items: end;
        }

        .filter-item {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .filter-label {
          font-size: 0.72rem;
          color: var(--text-muted);
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .select-styled {
          background: rgba(5, 7, 14, 0.8) !important;
          color: #fff !important;
          cursor: pointer;
        }

        .select-styled option {
          background: #0d1426;
          color: #fff;
        }

        .slider-section {
          margin-top: 24px;
          border-top: 1px solid rgba(255, 255, 255, 0.04);
          padding-top: 20px;
        }

        .slider-header {
          display: flex;
          justify-content: space-between;
          margin-bottom: 10px;
          font-size: 0.8rem;
          color: var(--text-muted);
          font-weight: 500;
        }

        .slider-val {
          color: var(--primary);
          font-weight: 800;
          font-family: var(--font-display);
        }

        .price-slider {
          width: 100%;
          accent-color: var(--primary);
          background: rgba(255, 255, 255, 0.1);
          height: 6px;
          border-radius: 3px;
          outline: none;
          cursor: pointer;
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

        .max-w-alert {
          width: 100%;
        }

        .grid-list {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
          gap: 30px;
        }

        .card-skeleton {
          height: 200px;
        }

        .file-card {
          padding: 30px;
          display: flex;
          flex-direction: column;
          gap: 16px;
          position: relative;
          overflow: hidden;
          border-radius: 20px;
        }

        .card-badge {
          position: absolute;
          top: 0;
          right: 0;
          background: rgba(0, 245, 212, 0.08);
          color: var(--primary);
          border-left: 1px solid rgba(0, 245, 212, 0.15);
          border-bottom: 1px solid rgba(0, 245, 212, 0.15);
          padding: 6px 12px;
          font-size: 0.65rem;
          font-weight: 700;
          border-bottom-left-radius: 10px;
          letter-spacing: 0.05em;
        }

        .file-title {
          font-size: 1.25rem;
          color: #fff;
          margin-top: 8px;
        }

        .file-metadata {
          display: flex;
          justify-content: space-between;
          font-size: 0.8rem;
          color: var(--text-muted);
          border-top: 1px solid rgba(255, 255, 255, 0.03);
          border-bottom: 1px solid rgba(255, 255, 255, 0.03);
          padding: 10px 0;
        }

        .file-id-txt {
          font-family: monospace;
        }

        .card-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: auto;
        }

        .file-price {
          font-size: 1.35rem;
          font-weight: 800;
          color: var(--primary);
          font-family: var(--font-display);
        }

        .empty-state {
          text-align: center;
          padding: 80px 40px;
          border-radius: 20px;
        }

        .empty-state h3 {
          font-size: 1.4rem;
          margin-bottom: 8px;
        }

        .empty-state p {
          color: var(--text-muted);
          font-size: 0.95rem;
        }

        /* Razorpay Modal Overlay */
        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(4, 6, 12, 0.8);
          backdrop-filter: blur(10px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          animation: fadeIn 0.3s ease;
        }

        .razorpay-modal {
          width: 100%;
          max-width: 460px;
          border-radius: 24px;
          overflow: hidden;
          background: rgba(13, 20, 38, 0.85) !important;
          border-color: rgba(0, 245, 212, 0.15) !important;
          box-shadow: 0 20px 50px rgba(0, 245, 212, 0.1);
        }

        .rp-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 24px;
          background: rgba(0, 0, 0, 0.2);
          border-bottom: 1px solid rgba(255, 255, 255, 0.03);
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
          color: #060913;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.95rem;
        }

        .rp-merchant h5 {
          font-size: 0.9rem;
          color: #fff;
        }

        .rp-merchant p {
          font-size: 0.72rem;
          color: var(--text-muted);
        }

        .rp-badge {
          font-size: 0.65rem;
          color: var(--primary);
          background: rgba(0, 245, 212, 0.08);
          border: 1px solid rgba(0, 245, 212, 0.2);
          padding: 4px 8px;
          border-radius: 4px;
          font-weight: 600;
        }

        .rp-body {
          padding: 24px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .product-summary {
          display: flex;
          justify-content: space-between;
          font-size: 0.85rem;
          color: var(--text-muted);
        }

        .product-summary strong {
          color: #fff;
        }

        .order-id-txt {
          font-family: monospace;
          background: rgba(255, 255, 255, 0.03);
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 0.75rem;
        }

        .total-due {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-top: 1px solid rgba(255, 255, 255, 0.05);
          padding-top: 16px;
          margin-top: 8px;
        }

        .total-due h3 {
          font-size: 1.5rem;
          color: var(--primary);
        }

        .payment-simulation-box {
          background: rgba(0, 245, 212, 0.03);
          border: 1px dashed rgba(0, 245, 212, 0.2);
          padding: 16px;
          border-radius: 12px;
          text-align: center;
          margin-top: 10px;
        }

        .text-xs {
          font-size: 0.72rem;
        }

        .rp-footer {
          display: flex;
          justify-content: space-between;
          padding: 20px 24px;
          background: rgba(0, 0, 0, 0.1);
          border-top: 1px solid rgba(255, 255, 255, 0.03);
        }
      `}</style>
    </div>
  );
}
