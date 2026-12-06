import { createCspReportHandler } from '../lib/csp-report.js';
import { createGuard } from '../lib/guard.js';

const handle = createGuard()(createCspReportHandler(), { name: 'csp-report', limit: { limit: 30, windowMs: 60_000 }, maxBody: 8 * 1024 });

export default {
  fetch: request => handle(request),
};
