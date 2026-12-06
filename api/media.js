import { createMediaHandler } from '../lib/bar-server.js';
import { blobStore } from '../lib/bar-store.js';

const handle = createMediaHandler({ store: blobStore });
export default { fetch: request => handle(request) };
