(function () {
 'use strict';
 var intro=document.querySelector('.loading-intro');
 var loader=document.createElement('div'),text=document.createElement('div'),bar=document.createElement('div'),fill=document.createElement('div');
 loader.id='game-loader';loader.setAttribute('role','status');loader.setAttribute('aria-live','polite');
 loader.style.cssText='width:min(340px,78vw);margin:22px auto 0;pointer-events:none;color:#b5bdd3;font:400 11px/1.6 ui-monospace,monospace;text-align:center;letter-spacing:.08em;transition:opacity .6s';
 bar.style.cssText='margin-top:14px;height:2px;border-radius:2px;background:rgba(185,205,255,.13);overflow:hidden';
 fill.style.cssText='height:100%;width:0;background:linear-gradient(90deg,#9dbaff,#eef3ff,#c7adff);box-shadow:0 0 12px #b9cdff80;border-radius:2px;transition:width .3s ease';
 text.textContent='Preparing…';bar.appendChild(fill);loader.appendChild(text);loader.appendChild(bar);intro.appendChild(loader);
 var nativePixelRatio=window.devicePixelRatio||1;
 function renderPixelRatio(){return Math.min(nativePixelRatio,Math.sqrt(1920*1080/(innerWidth*innerHeight)));}
 var initialized=false,ready=false,failed=false;
 function finish(){if(ready||failed)return;ready=true;window.__gameReady=true;fill.style.width='100%';text.textContent='Ready';window.dispatchEvent(new Event('game-ready'));}
 function fail(message){if(failed)return;failed=true;text.textContent='Unable to load the game. '+message;fill.style.background='#ff8d8d';loader.setAttribute('role','alert');}
 // The original scene lighting is streamed after Unity's engine download finishes.
 // Keep the intro until the game reports that those lightmaps are ready.
 function startPlayer(){
 var instance=UnityLoader.instantiate('unityContainer','Build/WebGLFinalQualityBuild.json',{
  onProgress:function(game,progress){
   if(failed||ready)return;
   if(progress>=1){initialized=true;fill.style.width='96%';text.textContent='Starting the game…';}
   else {var pc=Math.max(0,Math.min(90,progress*90));fill.style.width=pc+'%';text.textContent='Loading game files… '+Math.round(pc)+'%';}
  },
  Module:{
   devicePixelRatio:renderPixelRatio(),
   print:function(message){console.log(message);},
   printErr:function(message){console.error(message);if(/abort\(|Cannot enlarge memory|Failed to download|Lighting (download|load) failed/i.test(String(message)))fail('Please reload and try again.');}
  }
 });
 window.unityInstance=instance;
 window.addEventListener('resize',function(){if(instance.Module)instance.Module.devicePixelRatio=renderPixelRatio();},true);
 window.addEventListener('unhandledrejection',function(event){if(!ready)fail('Please check your connection and reload.');});
 window.addEventListener('scene-render-ready',finish,{once:true});
 }
 text.textContent='Preparing game shaders...';
 GameShaderPrewarm.prepare().then(startPlayer).catch(function(error){console.error(error);fail('Shader preparation failed. Please reload.');});
})();
