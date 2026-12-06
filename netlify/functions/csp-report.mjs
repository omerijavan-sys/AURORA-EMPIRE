// Netlify entry point for CSP violation reports. It runs the same handler as api/csp-report.js.
import report from '../../api/csp-report.js';

export default request => report.fetch(request);

export const config = { path: '/api/csp-report' };
