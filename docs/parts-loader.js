(function () {
  'use strict';
  const root = new URL('.', document.currentScript.src);
  const fetchOriginal = window.fetch.bind(window);
  const XHR = window.XMLHttpRequest;
  const configuredBase = document.currentScript.dataset.assetBase;
  const loaderVersion = new URL(document.currentScript.src).search;
  function assetRoot() {
    if (window.GAME_ASSET_BASE) return new URL(window.GAME_ASSET_BASE, root);
    const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
    if (!local && configuredBase) return new URL(configuredBase, root);
    if (location.hostname.endsWith('.github.io')) {
      const owner = location.hostname.split('.')[0];
      const repository = location.pathname.split('/').filter(Boolean)[0] || owner + '.github.io';
      return new URL('https://raw.githubusercontent.com/' + owner + '/' + repository + '/main/assets/');
    }
    return new URL('../assets/', root);
  }
  const base = assetRoot();
  const manifestURL = new URL('parts-manifest.json', root);manifestURL.search=loaderVersion;
  const ready = fetchOriginal(manifestURL).then(response => {
    if (!response.ok) throw Error('Asset manifest download failed: ' + response.status);
    return response.json();
  });
  function keyFor(url) {
    const absolute = new URL(url, document.baseURI);
    if (absolute.origin !== root.origin || !absolute.pathname.startsWith(root.pathname)) return null;
    return decodeURIComponent(absolute.pathname.slice(root.pathname.length));
  }
  function mime(key) {
    if (/\.mp4$/.test(key)) return 'video/mp4';
    if (/\.mp3$/.test(key)) return 'audio/mpeg';
    if (/\.wasm(?:\.code)?(?:\.unityweb)?$/.test(key)) return 'application/wasm';
    if (/(?:\.js|\.wasm\.framework\.unityweb)$/.test(key)) return 'application/javascript';
    return 'application/octet-stream';
  }
  const pending = new Map();
  function singleAssetURL(part) {
    const url=new URL(part.path,base);
    if(part.path.endsWith('.wasm.framework.unityweb')&&part.sha256)url.searchParams.set('sha256',part.sha256);
    return url;
  }
  async function assemble(key, entry, onProgress) {
    if (pending.has(key)) return pending.get(key);
    const promise = (async () => {
      const chunks = new Array(entry.parts.length);
      let loaded = 0;
      async function downloadPart(part, index) {
        const response = await fetchOriginal(new URL(part.path, base));
        if (!response.ok) throw Error('Asset download failed: ' + part.path + ' (' + response.status + ')');
        const blob = await response.blob();
        if (blob.size !== part.size) throw Error('Truncated asset: ' + part.path);
        if (crypto.subtle) {
          const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('');
          if (hash !== part.sha256) throw Error('Corrupt asset: ' + part.path);
        }
        chunks[index] = blob;
        loaded += blob.size;
        if (onProgress) onProgress(loaded, entry.size);
      }
      // Bound simultaneous downloads and hashing buffers while hiding latency.
      for (let offset = 0; offset < entry.parts.length; offset += 3) {
        await Promise.all(entry.parts.slice(offset, offset + 3).map((part, index) => downloadPart(part, offset + index)));
      }
      const result = new Blob(chunks, { type: mime(key) });
      if (result.size !== entry.size) throw Error('Incorrect asset size: ' + key);
      return result;
    })();
    pending.set(key, promise);
    try { return await promise; } finally { pending.delete(key); }
  }
  window.fetch = async function (input, options) {
    const key = keyFor(typeof input === 'string' || input instanceof URL ? input : input.url);
    const manifest = await ready, entry = manifest[key];
    if (!entry) return fetchOriginal(input, options);
    if (entry.parts.length === 1) return fetchOriginal(singleAssetURL(entry.parts[0]), options);
    const blob = await assemble(key, entry);
    return new Response(blob, { status: 200, headers: { 'Content-Type': mime(key), 'Content-Length': String(blob.size) } });
  };
  const open = XHR.prototype.open, send = XHR.prototype.send;
  XHR.prototype.open = function (method, url, asynchronous, user, password) {
    this.__gameRequest = { method, url, asynchronous: asynchronous !== false, user, password };
    return open.apply(this, arguments);
  };
  XHR.prototype.send = function (body) {
    const xhr = this, request = xhr.__gameRequest;
    if (!request || request.method.toUpperCase() !== 'GET' || !request.asynchronous) return send.call(xhr, body);
    ready.then(async manifest => {
      const key = keyFor(request.url), entry = manifest[key];
      if (!entry) return send.call(xhr, body);
      const responseType = xhr.responseType, timeout = xhr.timeout;
      let url;
      if (entry.parts.length === 1) url = singleAssetURL(entry.parts[0]).href;
      else {
        url = URL.createObjectURL(await assemble(key, entry, (loaded, total) => xhr.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total }))));
        xhr.addEventListener('loadend', () => URL.revokeObjectURL(url), { once: true });
      }
      open.call(xhr, 'GET', url, true);
      xhr.responseType = responseType; xhr.timeout = timeout;
      send.call(xhr, body);
    }).catch(error => {
      console.error(error);
      xhr.dispatchEvent(new ProgressEvent('error'));
      xhr.dispatchEvent(new ProgressEvent('loadend'));
    });
  };
  // Unity's VideoPlayer assigns HTML video.src directly rather than using XHR.
  const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  const setAttribute = Element.prototype.setAttribute;
  function assignMedia(element, value) {
    const sequence = element.__gameMediaSequence = (element.__gameMediaSequence || 0) + 1;
    function releasePrevious() {
      if (element.__gameMediaBlob) URL.revokeObjectURL(element.__gameMediaBlob);
      element.__gameMediaBlob = null;
    }
    const key = keyFor(value);
    if (!value || !key) { source.set.call(element, value); releasePrevious(); return; }
    ready.then(async manifest => {
      if (element.__gameMediaSequence !== sequence) return;
      const entry = manifest[key];
      if (!entry) { source.set.call(element, value); releasePrevious(); return; }
      const blob = await assemble(key, entry);
      if (element.__gameMediaSequence !== sequence) return;
      releasePrevious();
      element.__gameMediaBlob = URL.createObjectURL(blob);
      source.set.call(element, element.__gameMediaBlob);
    }).catch(error => { console.error(error); element.dispatchEvent(new Event('error')); });
  }
  Object.defineProperty(HTMLMediaElement.prototype, 'src', { configurable: true, enumerable: source.enumerable, get: source.get, set(value) { assignMedia(this, value); } });
  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLMediaElement && name.toLowerCase() === 'src') return assignMedia(this, value);
    return setAttribute.call(this, name, value);
  };
  window.UnityParts = { ready, assetBase: base.href };
})();
