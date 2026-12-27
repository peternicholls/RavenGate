import config from '../../../frontend/vite.config.ts';
export default { ...config, server: { ...config.server, hmr: false } };
