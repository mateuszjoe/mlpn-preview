// GitHub project sites share an origin; keep this review's practice scores separate.
export const gameStorageKey = key => process.env.REACT_APP_REVIEW_PREVIEW === 'true' ? `mlpn-preview:${key}` : key;
