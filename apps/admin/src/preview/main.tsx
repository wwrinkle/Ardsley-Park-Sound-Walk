// The zone preview (docs/ARCHITECTURE.md, section 5.2): plays a zone's code with no map or GPS, and follows its file as
// it's saved. Opened from VS Code with Ctrl+Shift+B in a zone file (.vscode/tasks.json, scripts/preview-zone.mjs).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../admin.css';
import './preview.css';
import { Preview } from './Preview';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
