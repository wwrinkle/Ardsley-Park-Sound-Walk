// The licenses the admin ships with: its bundled assets' notices and every npm package it runs, from licenses.json
// (scripts/licenses.mjs, run on npm install).
import licenses from './licenses.json';

export function LicensesPanel() {
  return (
    <div className="rows">
      <p className="small muted">
        Ardsley Park Sound Walk is built with the sounds, map data and open-source software below.
      </p>
      {licenses.assets.map((asset) => (
        <details key={asset.title} className="card">
          <summary className="label">{asset.title}</summary>
          <pre className="license">{asset.text}</pre>
        </details>
      ))}
      {licenses.packages.map((group) => (
        <details key={group.packages[0]} className="card">
          <summary className="label">
            {group.packages.join(', ')} <span className="small muted">({group.license})</span>
          </summary>
          <pre className="license">{group.text}</pre>
        </details>
      ))}
    </div>
  );
}
