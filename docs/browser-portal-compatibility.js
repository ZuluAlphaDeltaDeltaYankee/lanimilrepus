(function(){
 'use strict';
 if(window.PortalRendering)return;
 const state=window.PortalRendering={correctedShaders:0};
 function correct(source){
  if(!source.includes('_GrabTexture')||!source.includes('_ambertex'))return source;
  // The exported glass shader retained Direct3D's top-origin grab UV.
  // WebGL framebuffer textures use bottom-origin UV, including portal views.
  return source.replace(/\(-_ProjectionParams\.x\)\s*\*\s*_ProjectionParams\.x/g,()=>{
   state.correctedShaders++;return '(_ProjectionParams.x * _ProjectionParams.x)';
  });
 }
 state.correctSource=correct;
 for(const name of ['WebGLRenderingContext','WebGL2RenderingContext']){
  const ctor=window[name];if(!ctor)continue;
  const p=ctor.prototype,source=p.shaderSource;
  p.shaderSource=function(shader,text){return source.call(this,shader,correct(text));};
 }
})();
