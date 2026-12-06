(function () {
 'use strict';
 var state=window.GameShaderPrewarm={ready:false,programs:0,errors:[],retained:[],durationMs:0,cacheHits:0,cacheMisses:0};
 state.prepare=async function () {
  var response=await fetch('StreamingAssets/GameShaderPrograms.json');
  if(!response.ok)throw new Error('Shader catalog download failed: '+response.status);
  var catalog=await response.json();
  if(catalog.version!==1||!catalog.programs||!catalog.programs.length)throw new Error('Shader catalog is empty');
  var getContext=HTMLCanvasElement.prototype.getContext,done=false;
  HTMLCanvasElement.prototype.getContext=function(type){
   var gl=getContext.apply(this,arguments);
   if(!done&&gl&&(type==='webgl2'||type==='experimental-webgl2')&&this.closest('#unityContainer')){
    done=true;
    var start=performance.now(),shaders=new Map();state.preparing=true;
    gl.getExtension('KHR_parallel_shader_compile');
    console.log('Preparing captured game shader programs: '+catalog.programs.length);
    for(var item of catalog.programs){
     var program=gl.createProgram();
     for(var shaderInfo of item.shaders){
      var key=shaderInfo.type+'\n'+shaderInfo.source,shader=shaders.get(key);
      if(!shader){shader=gl.createShader(shaderInfo.type);gl.shaderSource(shader,shaderInfo.source);gl.compileShader(shader);shaders.set(key,shader);}
      gl.attachShader(program,shader);
     }
     for(var binding of item.bindings)gl.bindAttribLocation(program,binding[0],binding[1]);
     gl.linkProgram(program);
     state.retained.push(program);state.programs++;
    }
    // Submit the complete batch before querying status: querying each shader
    // immediately serializes the driver's compiler jobs.
    for(var shader of shaders.values())if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){var message=gl.getShaderInfoLog(shader);state.errors.push(message);throw new Error('Game shader preparation failed: '+message);}
    for(var program of state.retained)if(!gl.getProgramParameter(program,gl.LINK_STATUS)){var message=gl.getProgramInfoLog(program);state.errors.push(message);throw new Error('Game shader linking failed: '+message);}
    state.preparing=false;
    // Retain the compiled programs on the player's actual WebGL context.
    state.shaders=Array.from(shaders.values());state.context=gl;
    // Shader objects are immutable after compilation and may safely be attached
    // to multiple programs. Programs and their mutable uniforms remain separate.
    var p=Object.getPrototypeOf(gl),aliases=new WeakMap(),attachments=new WeakMap(),protectedShaders=new Set(state.shaders);
    var source=p.shaderSource,compile=p.compileShader,attach=p.attachShader,detach=p.detachShader,attached=p.getAttachedShaders,remove=p.deleteShader,removeProgram=p.deleteProgram;
    p.shaderSource=function(shader,text){if(this===gl){var cached=shaders.get(this.getShaderParameter(shader,this.SHADER_TYPE)+'\n'+text);if(cached){aliases.set(shader,cached);return;}aliases.delete(shader);}return source.apply(this,arguments);};
    p.compileShader=function(shader){if(this===gl){if(aliases.has(shader)){state.cacheHits++;return;}state.cacheMisses++;}return compile.apply(this,arguments);};
    p.attachShader=function(program,shader){if(this===gl){var rows=attachments.get(program);if(!rows)attachments.set(program,rows=[]);if(rows.indexOf(shader)<0)rows.push(shader);return attach.call(this,program,aliases.get(shader)||shader);}return attach.apply(this,arguments);};
    p.detachShader=function(program,shader){if(this===gl){var rows=attachments.get(program),index=rows?rows.indexOf(shader):-1;if(index>=0)rows.splice(index,1);return detach.call(this,program,aliases.get(shader)||shader);}return detach.apply(this,arguments);};
    p.getAttachedShaders=function(program){if(this===gl&&attachments.has(program))return attachments.get(program).slice();return attached.apply(this,arguments);};
    for(var method of ['getShaderParameter','getShaderInfoLog','getShaderSource','isShader']){
     (function(name,original){p[name]=function(shader){if(this===gl&&aliases.has(shader)){var args=Array.prototype.slice.call(arguments);args[0]=aliases.get(shader);return original.apply(this,args);}return original.apply(this,arguments);};})(method,p[method]);
    }
    p.deleteShader=function(shader){if(this===gl&&protectedShaders.has(shader))return;return remove.apply(this,arguments);};
    p.deleteProgram=function(program){if(this===gl)attachments.delete(program);return removeProgram.apply(this,arguments);};
    state.durationMs=performance.now()-start;state.ready=true;
    console.log('Captured game shader programs ready: '+state.programs+' in '+Math.round(state.durationMs)+' ms');
    catalog=null;
   }
   return gl;
  };
 };
})();
