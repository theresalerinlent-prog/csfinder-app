// Fills in the "Data as of" line in the footer. Both pages use it, so it lives in its own small file.
// If the request fails for any reason, the page just keeps its plain footer. Nothing breaks.
(async () => {
  const spot = document.getElementById('data-asof');
  if (!spot) return;
  try {
    const res = await fetch('/api/meta');
    if (!res.ok) return;
    const meta = await res.json();
    const parts = [];
    if (meta.dataAsOf) {
      // "2026-12-22" read as a plain date. Adding the time and zone stops it from sliding back a day.
      const when = new Date(`${meta.dataAsOf}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
      parts.push(`Data as of ${when}.`);
    }
    if (typeof meta.schoolCount === 'number') parts.push(`${meta.schoolCount} schools.`);
    spot.textContent = parts.join(' ');
  } catch {}
})();
