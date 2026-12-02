// The standalone HTML resolves these same paths from its embedded files.
export function asset(path){
 return globalThis.anvilAtlasFile ? globalThis.anvilAtlasFile(path) : new URL(path,document.baseURI).href
}
