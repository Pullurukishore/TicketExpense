/**
 * Unified Proof / Receipt Helpers for Raydoo
 * Handles receipt extraction, URL normalization, format detection, and filename parsing.
 */

export function getApiBase() {
  if (typeof window !== 'undefined') {
    const currentHost = window.location.hostname;
    const protocol = window.location.protocol;
    if (currentHost === 'localhost' || currentHost === '127.0.0.1') {
      return `${protocol}//${currentHost}:5000`;
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(currentHost)) {
      return `${protocol}//${currentHost}:5000`;
    }
  }
  return (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api')
    .replace(/\/api\/?$/, '');
}

/**
 * Normalizes relative or absolute receipt URLs into fully qualified endpoints.
 */
export function resolveProofUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const clean = url.trim();
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('blob:') ||
    clean.startsWith('data:')
  ) {
    return clean;
  }
  const base = getApiBase();
  const cleanPath = clean.startsWith('/') ? clean : `/${clean}`;
  return `${base}${cleanPath}`;
}

/**
 * Checks if a given URL or filename is a PDF document.
 */
export function isPdfUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return clean.endsWith('.pdf');
}

/**
 * Checks if a given URL is an image file.
 */
export function isImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('blob:') || url.startsWith('data:image/')) return true;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(jpe?g|png|webp|gif|svg|bmp|avif)$/i.test(clean) || !clean.endsWith('.pdf');
}

/**
 * Returns a clean, human-readable file name for a receipt URL.
 */
export function getProofFileName(url, defaultLabel = 'Receipt Proof') {
  if (!url || typeof url !== 'string') return defaultLabel;
  try {
    const withoutQuery = url.split('?')[0].split('#')[0];
    const segment = withoutQuery.split('/').pop();
    if (segment && segment.trim()) {
      return decodeURIComponent(segment);
    }
  } catch {
    // fallback
  }
  return defaultLabel;
}

/**
 * Extracts and deduplicates all attached proof documents from an expense claim.
 * Gathers proofs from:
 *   - item.receiptUrl (comma-separated or single)
 *   - claim.receipts (comma-separated string or array of objects)
 *   - raw arrays of strings or file objects
 */
export function extractAllProofs(data) {
  if (!data) return [];

  // If passed directly an array of items/proofs
  if (Array.isArray(data)) {
    const list = [];
    const seen = new Set();
    data.forEach((item, idx) => {
      const rawUrl = typeof item === 'string' ? item : (item?.url || item?.receiptUrl);
      if (!rawUrl || typeof rawUrl !== 'string') return;
      const clean = rawUrl.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);

      const fullUrl = resolveProofUrl(clean);
      const isPdf = isPdfUrl(clean);
      const fileName = typeof item === 'object' && item?.name
        ? item.name
        : getProofFileName(clean, `Proof #${idx + 1}`);

      list.push({
        id: `proof-${idx}-${clean}`,
        rawUrl: clean,
        url: fullUrl,
        fileName,
        label: typeof item === 'object' && item?.label ? item.label : fileName,
        category: (typeof item === 'object' && item?.category) || null,
        isPdf,
      });
    });
    return list;
  }

  const claim = data.expense || data.claim || data;
  const list = [];
  const seen = new Set();

  const addProof = (rawUrl, label, category = null) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const clean = rawUrl.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);

    const fullUrl = resolveProofUrl(clean);
    const isPdf = isPdfUrl(clean);
    const fileName = getProofFileName(clean, label || `Receipt #${list.length + 1}`);

    list.push({
      id: `proof-${list.length}-${clean}`,
      rawUrl: clean,
      url: fullUrl,
      fileName,
      label: label || (isPdf ? 'PDF Receipt' : 'Receipt Photo'),
      category: category || null,
      isPdf,
    });
  };

  // 1. Line items proofs
  if (Array.isArray(claim.items)) {
    claim.items.forEach((item) => {
      if (item.receiptUrl) {
        const parts = item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean);
        parts.forEach((pUrl, pIdx) => {
          const cat = item.category || 'Expense';
          const label = parts.length > 1 ? `${cat} Bill #${pIdx + 1}` : `${cat} Bill`;
          addProof(pUrl, label, item.category);
        });
      }
    });
  }

  // 2. Claim-level string receipts
  if (typeof claim.receipts === 'string' && claim.receipts.trim()) {
    const parts = claim.receipts.split(',').map((u) => u.trim()).filter(Boolean);
    parts.forEach((pUrl, pIdx) => {
      addProof(pUrl, `Claim Proof ${parts.length > 1 ? `#${pIdx + 1}` : ''}`);
    });
  }

  // 3. Claim-level array receipts
  if (Array.isArray(claim.receipts)) {
    claim.receipts.forEach((r, idx) => {
      const url = typeof r === 'string' ? r : r?.url;
      const label = (typeof r === 'object' && (r?.name || r?.label))
        ? (r.name || r.label)
        : `Claim Proof #${idx + 1}`;
      addProof(url, label);
    });
  }

  return list;
}
