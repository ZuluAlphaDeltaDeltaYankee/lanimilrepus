(function(){
 'use strict';
 var state=window.SceneLoading={busy:true,lightingReady:false,lastShader:performance.now(),frames:0,links:0,lateLinks:0,history:[]};
 var overlay=document.createElement('div');overlay.id='scene-loading-screen';overlay.setAttribute('role','status');
 overlay.style.cssText='position:fixed;inset:0;z-index:9;display:grid;place-items:center;background:#111;color:#b5bdd3;font:14px ui-monospace,monospace;text-align:center';
 overlay.textContent='Loading…';overlay.style.transition='opacity 160ms ease';document.body.appendChild(overlay);
 function begin(){if(state.busy)return;state.busy=true;state.lightingReady=false;state.frames=0;state.started=performance.now();overlay.hidden=false;overlay.style.display='grid';overlay.style.opacity='1';overlay.textContent='';setTimeout(function(){if(state.busy)overlay.textContent='Loading…';},800);}
 state.begin=begin;
 state.started=performance.now();
 function log(message){
  var text=String(message);
  if(text.indexOf('Browser shader preload')>=0){
   var label='Loading…';
   overlay.textContent=label;
   var initial=document.querySelector('#game-loader > div');if(initial)initial.textContent=label;
  }
  // Ordinary resource cleanup also prints UnloadTime while playing. Only real
  // lightmap requests should open a new transition screen.
  if(text.indexOf('Original lightmaps ready:')>=0){state.lightingReady=true;state.frames=0;state.lastShader=performance.now();overlay.textContent='Loading…';}
 }
 var originalLog=console.log;console.log=function(){for(var i=0;i<arguments.length;i++)log(arguments[i]);return originalLog.apply(console,arguments);};
 var open=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(method,url){if(String(url).includes('/WebLightmaps/'))begin();return open.apply(this,arguments);};
 var fetch=window.fetch;window.fetch=function(input){var url=typeof input==='string'?input:input.url;if(String(url).includes('/WebLightmaps/'))begin();return fetch.apply(this,arguments);};
 var pending=new Set();
 for(var name of ['WebGLRenderingContext','WebGL2RenderingContext']){
  var ctor=window[name];if(!ctor)continue;
  (function(p){var link=p.linkProgram;p.linkProgram=function(program){state.lastShader=performance.now();state.frames=0;state.links++;if(!state.busy)state.lateLinks++;var result=link.apply(this,arguments);pending.add({gl:this,program:program});return result;};})(ctor.prototype);
 }
 function frame(){
  if(state.busy&&state.lightingReady){
   state.frames++;
   if(state.frames>=2&&performance.now()-state.lastShader>=100){
    var compiling=false;
    pending.forEach(function(item){if(!item.gl.isProgram(item.program)){pending.delete(item);return;}var ext=item.gl.getExtension('KHR_parallel_shader_compile');if(ext&&!item.gl.getProgramParameter(item.program,ext.COMPLETION_STATUS_KHR))compiling=true;else pending.delete(item);});
    if(!compiling){state.busy=false;overlay.style.opacity='0';setTimeout(function(){if(!state.busy){overlay.hidden=true;overlay.style.display='none';}},160);state.history.push({durationMs:performance.now()-state.started,linkedPrograms:state.links});window.dispatchEvent(new Event('scene-render-ready'));}
   }
  }
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
 // Capture gameplay input while assets and active-camera shader programs prepare.
 for(var event of ['keydown','keyup','pointerdown','pointerup','mousedown','mouseup','wheel'])window.addEventListener(event,function(e){if(state.busy&&(e.target.tagName==='CANVAS'||e.target===document.body)&&!e.ctrlKey&&!e.metaKey){e.stopImmediatePropagation();e.preventDefault();}},true);
})();
