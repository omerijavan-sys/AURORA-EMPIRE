// Netlify entry point for BlockTown Stories. It runs the same handler as api/blocktown.js.
import blocktown from '../../api/blocktown.js';

export default request => blocktown.fetch(request);

export const config = { path: '/api/blocktown' };
