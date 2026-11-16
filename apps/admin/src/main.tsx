// The admin (docs/ARCHITECTURE.md, section 5.2): a local tool, the web walker's rich view plus a Zones tab to place the
// registered zones and their points. Run it with `npm run admin` at the repo root.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './admin.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
