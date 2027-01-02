// Every file the game downloads. Vite puts a fingerprint in each name, so a browser can keep them for good and never mixes old with new.
const packed = import.meta.glob('./packed/*', { query: '?url', import: 'default', eager: true }), media = import.meta.glob('./media/*', { query: '?url', import: 'default', eager: true });
export const mediaUrl = (name) => media[`./media/${name}`];
export async function load(name) {
  const url = packed[`./packed/${name}.bin`], text = packed[`./packed/${name}.json`]; let z;
  if (url) z = new Uint8Array(await (await fetch(url)).arrayBuffer()); else { const s = atob((await (await fetch(text)).json()).base64); z = new Uint8Array(s.length); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i); }
  if (z[0] !== 31) return z; // the server already unzipped it
  if (!window.DecompressionStream) return (await import('fflate')).gunzipSync(z); // iPads from before 2023
  return new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
