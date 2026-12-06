import { createSiteHandler } from '../lib/bar-server.js';
import { blobStore } from '../lib/bar-store.js';

const handle = createSiteHandler({ store: blobStore });
export default { fetch: request => handle(request) };
