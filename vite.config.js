import { pack } from './tools/pack.mjs';
// Relative paths, so it runs from any folder. TEXT=1 writes the data as JSON, for hosts that will not serve binary files.
export const HOME = 'https://coziahr.com/projects/rollestate/';
export default { base: './', define: { HOME: JSON.stringify(process.env.TEXT ? '' : HOME) }, build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 }, plugins: [{ name: 'pack', config() { console.log(pack(!!process.env.TEXT)); } }] };
