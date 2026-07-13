import './globals.css';
import Navbar from '@/components/Navbar';
import dynamic from 'next/dynamic';

const InteractiveBackground = dynamic(() => import('@/components/InteractiveBackground'), {
  ssr: false
});

export const metadata = {
  title: 'SecureVault DRM | Premium Licensing Platform',
  description: 'Sleek, secure, and transparent digital rights management (DRM) platform. List files, purchase licenses, and inspect audits.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        {/* Background Interactive Vector Elements (Active across entire website) */}
        <div className="bg-decorations-container">
          <div className="bg-shape shape-circle-1" title="Interactive Core Node"></div>
          <div className="bg-shape shape-ring-2" title="Cryptographic Ring"></div>
          <div className="bg-shape shape-cross-3" title="Crosshair Node"></div>
          <div className="bg-shape shape-grid-4" title="Data Lattice"></div>
          <div className="bg-shape shape-cross-5" title="Crosshair Node"></div>
        </div>

        <InteractiveBackground />
        <Navbar />
        
        {/* Main Content Pane (Mounted with high z-index above background decorations) */}
        <div style={{ minHeight: 'calc(100vh - 72px)', position: 'relative', zIndex: 1 }}>
          {children}
        </div>
      </body>
    </html>
  );
}
