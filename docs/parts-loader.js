(function () {
  'use strict';
  const root = new URL('.', document.currentScript.src);
  const fetchOriginal = window.fetch.bind(window);
  const XHR = window.XMLHttpRequest;
  const configuredBase = document.currentScript.dataset.assetBase;
  const rawLighting=document.currentScript.dataset.rawLighting==='true';
  const loaderVersion = new URL(document.currentScript.src).search;
  function assetRoot() {
    if(rawLighting)return root;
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
  const manifestURL = new URL(rawLighting?'raw-lightmap-manifest.json':'parts-manifest.json', root);manifestURL.search=loaderVersion;
  const ready = fetchOriginal(manifestURL).then(response => {
    if (!response.ok) throw Error('Asset manifest download failed: ' + response.status);
    return response.json().then(value=>rawLighting?Object.fromEntries(value.entries.map(row=>['StreamingAssets/WebLightmaps/'+row.info.file,{size:row.bytes,parts:[{path:'StreamingAssets/WebLightmaps/'+row.info.file,size:row.bytes,sha256:row.sha256}]}])):value);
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
  const partPending=new Map(), hot=new Map(), queue=[];
  const stats={active:0,maxActive:0,networkParts:0,diskHits:0,memoryHits:0,bytes:0,scene:null};
  let hotBytes=0,sequence=0;
  function schedule(run,priority){return new Promise((resolve,reject)=>{queue.push({run,priority,sequence:sequence++,resolve,reject});pump();});}
  function pump(){while(stats.active<8&&queue.length){queue.sort((a,b)=>b.priority-a.priority||a.sequence-b.sequence);const job=queue.shift();stats.active++;stats.maxActive=Math.max(stats.maxActive,stats.active);Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{stats.active--;pump();});}}
  const dbReady=new Promise(resolve=>{let finished=false;const finish=value=>{if(finished){if(value)value.close();return;}finished=true;clearTimeout(timer);resolve(value);};const timer=setTimeout(()=>finish(null),1500);try{const request=indexedDB.open('SuperliminalLightingCacheV2',1);request.onupgradeneeded=()=>{const db=request.result;db.createObjectStore('parts',{keyPath:'url'}).createIndex('used','used');db.createObjectStore('meta');};request.onsuccess=()=>finish(request.result);request.onerror=request.onblocked=()=>finish(null);}catch(error){finish(null);}});
  async function stored(url,checkOnly=false){const db=await dbReady;if(!db)return null;return new Promise(resolve=>{const timer=setTimeout(()=>resolve(null),1000);try{const store=db.transaction('parts').objectStore('parts'),request=checkOnly?store.getKey(url):store.get(url);request.onsuccess=()=>{clearTimeout(timer);resolve(checkOnly?!!request.result:(request.result?.data||null));};request.onerror=()=>{clearTimeout(timer);resolve(null);};}catch(error){clearTimeout(timer);resolve(null);}});}
  async function persist(url,data){const db=await dbReady;if(!db)return;const size=data.byteLength;return new Promise(resolve=>{try{
    const tx=db.transaction(['parts','meta'],'readwrite'),parts=tx.objectStore('parts'),meta=tx.objectStore('meta'),timer=setTimeout(()=>{try{tx.abort();}catch(error){}resolve();},2000);tx.oncomplete=tx.onerror=tx.onabort=()=>{clearTimeout(timer);resolve();};
    const request=meta.get('bytes');request.onsuccess=()=>{let total=request.result||0;const previous=parts.getKey(url);previous.onsuccess=()=>{const oldSize=meta.get(url);oldSize.onsuccess=()=>{total-=oldSize.result||0;const put=()=>{parts.put({url,data,size,used:[Date.now(),size]});meta.put(size,url);meta.put(total+size,'bytes');};if(total+size<=1_250_000_000){put();return;}const cursor=parts.index('used').openKeyCursor();cursor.onsuccess=()=>{const row=cursor.result;if(!row){put();return;}if(row.primaryKey!==url){total-=row.key[1];parts.delete(row.primaryKey);meta.delete(row.primaryKey);}if(total+size<=1_250_000_000)put();else row.continue();};};};};
   }catch(error){resolve();}});}
  function remember(url,data){if(hot.has(url))return;hot.set(url,data);hotBytes+=data.byteLength;while(hotBytes>64_000_000&&hot.size>1){const key=hot.keys().next().value;hotBytes-=hot.get(key).byteLength;hot.delete(key);}}
  function singleAssetURL(part) {
    const url=new URL(part.path,base);
    if(part.sha256)url.searchParams.set('sha256',part.sha256);
    return url;
  }
  function downloadPart(part,priority=100){
    const url=singleAssetURL(part).href;
    const cacheable=part.path.includes('WebLightmaps/');
    if(hot.has(url)){stats.memoryHits++;return Promise.resolve(hot.get(url));}
    if(partPending.has(url))return partPending.get(url);
    const promise=schedule(async()=>{
      const cached=cacheable?await stored(url):null;if(cached&&cached.byteLength===part.size){stats.diskHits++;remember(url,cached);return cached;}
      let data;
      for(let attempt=0;attempt<3;attempt++){try{const response=await fetchOriginal(url,{cache:cacheable?'no-store':'force-cache'});if(!response.ok)throw Error('Asset download failed: '+part.path+' ('+response.status+')');data=await response.arrayBuffer();if(data.byteLength!==part.size)throw Error('Truncated asset: '+part.path);break;}catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));}}
      if(crypto.subtle&&part.sha256){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),byte=>byte.toString(16).padStart(2,'0')).join('');if(hash!==part.sha256)throw Error('Corrupt asset: '+part.path);}
      stats.networkParts++;stats.bytes+=data.byteLength;if(cacheable){remember(url,data);await persist(url,data);}return data;
    },priority);
    partPending.set(url,promise);promise.finally(()=>partPending.delete(url)).catch(()=>{});return promise;
  }
  async function assemble(key, entry, onProgress, priority=100) {
    if (pending.has(key)) return pending.get(key);
    const promise = (async () => {
      const chunks = new Array(entry.parts.length);
      let loaded = 0;
      async function loadPart(part, index) {
        const blob = await downloadPart(part,priority);
        chunks[index] = blob;
        loaded += blob.byteLength;
        if (onProgress) onProgress(loaded, entry.size);
      }
      await Promise.all(entry.parts.map((part,index)=>loadPart(part,index)));
      const result = new Blob(chunks, { type: mime(key) });
      if (result.size !== entry.size) throw Error('Incorrect asset size: ' + key);
      return result;
    })();
    pending.set(key, promise);
    try { return await promise; } finally { pending.delete(key); }
  }
  const bufferPending=new Map();
  async function assembleBuffer(key,entry,onProgress){
    if(entry.parts.length===1){const data=await downloadPart(entry.parts[0],100);if(onProgress)onProgress(data.byteLength,entry.size);return data;}
    if(bufferPending.has(key))return bufferPending.get(key);
    const promise=(async()=>{const result=new Uint8Array(entry.size);let offset=0,loaded=0;const positions=entry.parts.map(part=>{const position=offset;offset+=part.size;return position;});await Promise.all(entry.parts.map(async(part,index)=>{const bytes=await downloadPart(part,100);result.set(new Uint8Array(bytes),positions[index]);loaded+=bytes.byteLength;if(onProgress)onProgress(loaded,entry.size);}));return result.buffer;})();
    bufferPending.set(key,promise);try{return await promise;}finally{bufferPending.delete(key);}
  }
  window.fetch = async function (input, options) {
    const key = keyFor(typeof input === 'string' || input instanceof URL ? input : input.url);
    const manifest = await ready, entry = manifest[key];
    if (!entry) return fetchOriginal(input, options);
    if (key?.startsWith('StreamingAssets/WebLightmaps/'))activateLighting(key);
    return new Response(await assembleBuffer(key,entry),{status:200,headers:{'Content-Type':mime(key),'Content-Length':String(entry.size)}});
  };
  const open = XHR.prototype.open, send = XHR.prototype.send,abort=XHR.prototype.abort;
  XHR.prototype.abort=function(){this.__gameCancelled=true;return abort.apply(this,arguments);};
  XHR.prototype.open = function (method, url, asynchronous, user, password) {
    this.__gameCancelled=false;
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
      if(key?.startsWith('StreamingAssets/WebLightmaps/'))activateLighting(key);
      if(responseType==='arraybuffer'){
        const buffer=await assembleBuffer(key,entry,(loaded,total)=>xhr.dispatchEvent(new ProgressEvent('progress',{lengthComputable:true,loaded,total})));if(xhr.__gameCancelled)return;
        for(const [name,value] of Object.entries({response:buffer,responseURL:new URL(request.url,root).href,status:200,statusText:'OK',readyState:4}))Object.defineProperty(xhr,name,{configurable:true,get:()=>value});
        xhr.getResponseHeader=name=>({'content-length':String(entry.size),'content-type':mime(key)})[String(name).toLowerCase()]||null;
        xhr.getAllResponseHeaders=()=>('content-length: '+entry.size+'\r\ncontent-type: '+mime(key)+'\r\n');
        xhr.dispatchEvent(new Event('readystatechange'));xhr.dispatchEvent(new ProgressEvent('load',{lengthComputable:true,loaded:entry.size,total:entry.size}));xhr.dispatchEvent(new ProgressEvent('loadend',{lengthComputable:true,loaded:entry.size,total:entry.size}));return;
      }
      let url;
      if(key?.startsWith('StreamingAssets/WebLightmaps/'))activateLighting(key);
      {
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
      if (element.__gameMediaBlob) {
        const previous=element.__gameMediaBlob;let released=false;
        const release=()=>{if(released)return;released=true;URL.revokeObjectURL(previous);element.removeEventListener('emptied',release);};
        // Let the media decoder stop reading the previous URL before revoking it.
        element.addEventListener('emptied',release,{once:true});setTimeout(release,5000);
      }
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
  let plan=null,manifest=null,currentScene=null,prefetchGeneration=0;
  function prefetchScene(scene,priority){if(!scene||!manifest)return;const generation=prefetchGeneration;let cursor=0;async function worker(){while(cursor<scene.files.length&&generation===prefetchGeneration){if(priority<10&&window.__gameReady&&window.requestIdleCallback)await new Promise(resolve=>requestIdleCallback(resolve,{timeout:250}));if(generation!==prefetchGeneration)return;const key=scene.files[cursor++],entry=manifest[key];try{if(entry.parts.length===1&&await stored(singleAssetURL(entry.parts[0]).href,true))continue;await Promise.all(entry.parts.map(part=>downloadPart(part,priority)));}catch(error){console.warn('Background lighting download deferred:',key,error.message);}}}const workers=priority<10&&window.__gameReady?2:4;for(let i=0;i<workers;i++)worker();}
  function activateLighting(key){if(!plan||!manifest)return;const scene=plan.scenes.find(s=>s.files.includes(key));if(!scene||currentScene===scene.index)return;currentScene=scene.index;stats.scene=scene.name;prefetchGeneration++;prefetchScene(scene,70);}
  function nextScene(){if(!plan)return;const position=plan.scenes.findIndex(s=>s.index===currentScene);if(position<0)return;const scene=plan.scenes[position];if(scene.index>=10)return;prefetchScene(plan.scenes[position+1],5);if(scene.index===0)prefetchScene(plan.scenes.find(s=>s.index===2),4);}
  Promise.all([ready,fetchOriginal(new URL('scene-download-plan.json',root)).then(r=>r.ok?r.json():null).catch(()=>null)]).then(([m,p])=>{manifest=m;plan=p;if(plan){currentScene=0;prefetchScene(plan.scenes.find(s=>s.index===0),40);prefetchScene(plan.scenes.find(s=>s.index===1),10);prefetchScene(plan.scenes.find(s=>s.index===2),4);}});
  window.addEventListener('scene-render-ready',nextScene);
  const logOriginal=console.log;console.log=function(...args){for(const message of args){const match=String(message).match(/Original lightmaps ready: \d+ textures in ([^\r\n]+)/);if(match&&plan){const scene=plan.scenes.find(s=>s.name===match[1].trim());if(scene){currentScene=scene.index;stats.scene=scene.name;}}}return logOriginal.apply(this,args);};
  window.UnityParts = { ready, assetBase: base.href,stats,prefetchScene:index=>{if(plan)prefetchScene(plan.scenes.find(s=>s.index===index),5);} };
})();
