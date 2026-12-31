/** Browser protection. vercel.json repeats these for the files Vercel serves itself, and a test keeps the two the same. */
export const HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self'",
    "img-src 'self' data:", // data: is the preview of a meal photo
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
/** Only sent over HTTPS, because it tells browsers never to use plain HTTP for this address again. */
export const HSTS = ['Strict-Transport-Security', 'max-age=63072000'];
