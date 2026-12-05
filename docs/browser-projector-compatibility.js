(function () {
 'use strict';
 if(window.__projectorCompatibility)return;
 const report=window.__projectorCompatibility={uninitializedDrawsSkipped:0,feedbackDrawsSkipped:0,comparisonDrawsCorrected:0,renderedDraws:0,depthMapDraws:0};
 const p=WebGL2RenderingContext.prototype,contexts=new WeakMap(),formats=new WeakMap(),modes=new WeakMap(),targets=new WeakMap(),attachments=new WeakMap();
 const active=p.activeTexture,bind=p.bindTexture,image=p.texImage2D,storage=p.texStorage2D,link=p.linkProgram,use=p.useProgram,param=p.texParameteri,bindFrame=p.bindFramebuffer,attach=p.framebufferTexture2D,attachBuffer=p.framebufferRenderbuffer;
 const depthFormats=new Set([6402,34041,33189,33190,35056,36012,36013]);
 function state(gl){let s=contexts.get(gl);if(!s){s={unit:0,textures:new Map(),program:null,frame:null,readFrame:null};contexts.set(gl,s);}return s;}
 p.bindFramebuffer=function(target,frame){const s=state(this);if(target===this.FRAMEBUFFER||target===this.DRAW_FRAMEBUFFER)s.frame=frame;if(target===this.FRAMEBUFFER||target===this.READ_FRAMEBUFFER)s.readFrame=frame;return bindFrame.call(this,target,frame);};
 function attachment(gl,target,slot,texture){const s=state(gl),frame=target===gl.READ_FRAMEBUFFER?s.readFrame:s.frame;if(!frame)return;let list=attachments.get(frame);if(!list){list=new Map();attachments.set(frame,list);}list.set(slot,texture);}
 p.framebufferTexture2D=function(target,slot,textureTarget,texture,level){attachment(this,target,slot,texture);return attach.call(this,target,slot,textureTarget,texture,level);};
 p.framebufferRenderbuffer=function(target,slot,bufferTarget,buffer){attachment(this,target,slot,null);return attachBuffer.call(this,target,slot,bufferTarget,buffer);};
 p.activeTexture=function(unit){state(this).unit=unit-this.TEXTURE0;return active.call(this,unit);};
 p.bindTexture=function(target,texture){if(target===this.TEXTURE_2D){const s=state(this);s.textures.set(s.unit,texture);}return bind.call(this,target,texture);};
 p.texImage2D=function(...args){if(args[0]===this.TEXTURE_2D){const s=state(this),t=s.textures.get(s.unit);if(t)formats.set(t,args[2]);}return image.apply(this,args);};
 p.texStorage2D=function(target,levels,format,width,height){if(target===this.TEXTURE_2D){const s=state(this),t=s.textures.get(s.unit);if(t)formats.set(t,format);}return storage.call(this,target,levels,format,width,height);};
 p.texParameteri=function(target,name,value){if(target===this.TEXTURE_2D&&name===this.TEXTURE_COMPARE_MODE){const s=state(this),t=s.textures.get(s.unit);if(t)modes.set(t,value);}return param.call(this,target,name,value);};
 p.linkProgram=function(program){const result=link.call(this,program);const source=(this.getAttachedShaders(program)||[]).filter(shader=>this.getShaderParameter(shader,this.SHADER_TYPE)===this.FRAGMENT_SHADER).map(shader=>this.getShaderSource(shader)||'').join('\n');
  if(source.includes('_ShadowTex')&&source.includes('_FalloffTex'))targets.set(program,{units:null,unit:null});return result;};
 p.useProgram=function(program){state(this).program=program;return use.call(this,program);};
 function prepare(gl){const s=state(gl),target=targets.get(s.program);if(!target)return null;
  if(target.units===null){target.units=[];for(const name of ['_ShadowTex','_FalloffTex','hlslcc_zcmp_ShadowMapTexture']){const location=gl.getUniformLocation(s.program,name);if(location===null)continue;const unit=gl.getUniform(s.program,location);target.units.push(unit);if(name==='hlslcc_zcmp_ShadowMapTexture')target.unit=unit;}}
  const attached=s.frame&&attachments.get(s.frame);
  if(attached&&target.units.some(unit=>{const texture=s.textures.get(unit);return texture&&Array.from(attached.values()).includes(texture);})){report.feedbackDrawsSkipped++;return false;}
  if(target.unit===null){report.renderedDraws++;return null;}
  const texture=s.textures.get(target.unit),format=texture&&formats.get(texture);
  // Unity's white color placeholder is not a depth map. Auxiliary projector
  // cameras can encounter it before the real map is rendered and assigned.
  if(!texture||format!==undefined&&!depthFormats.has(format)){report.uninitializedDrawsSkipped++;return false;}
  if(format===undefined)return null;
  const previousUnit=s.unit;active.call(gl,gl.TEXTURE0+target.unit);
  const mode=modes.get(texture)||gl.NONE;
  if(mode!==gl.COMPARE_REF_TO_TEXTURE){param.call(gl,gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);report.comparisonDrawsCorrected++;}
  active.call(gl,gl.TEXTURE0+previousUnit);
  report.renderedDraws++;report.depthMapDraws++;
  return mode===gl.COMPARE_REF_TO_TEXTURE?null:{unit:target.unit,mode,previousUnit};
 }
 for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){const draw=p[name];p[name]=function(...args){const restore=prepare(this);if(restore===false)return;
  try{return draw.apply(this,args);}finally{if(restore){active.call(this,this.TEXTURE0+restore.unit);param.call(this,this.TEXTURE_2D,this.TEXTURE_COMPARE_MODE,restore.mode);active.call(this,this.TEXTURE0+restore.previousUnit);}}
 };}
})();
