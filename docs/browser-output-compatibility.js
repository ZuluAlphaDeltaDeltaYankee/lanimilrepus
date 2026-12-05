// WebGL requires every enabled color attachment to have a shader output.
// Keep depth writes and all declared outputs; leave unwritten attachments intact.
(function () {
  'use strict';
  if (window.__webglOutputCompatibility) return;
  const report = window.__webglOutputCompatibility = { corrections: 0, programs: [] };
  const proto = WebGL2RenderingContext.prototype;
  const bind = proto.bindFramebuffer, use = proto.useProgram, buffers = proto.drawBuffers, link = proto.linkProgram;
  const contexts = new WeakMap();
  function state(gl) {
    let value = contexts.get(gl);
    if (!value) {
      value = { framebuffer: null, program: null, masks: new WeakMap(), fragments: new WeakMap(), frames: new WeakMap(), defaultFrame: { requested: 1, actual: 1 }, lists: new Map() };
      contexts.set(gl, value);
    }
    return value;
  }
  function frame(s) {
    if (!s.framebuffer) return s.defaultFrame;
    let value = s.frames.get(s.framebuffer);
    if (!value) { value = { requested: 1, actual: 1 }; s.frames.set(s.framebuffer, value); }
    return value;
  }
  proto.bindFramebuffer = function (target, value) {
    const result = bind.call(this, target, value);
    if (target === this.FRAMEBUFFER || target === this.DRAW_FRAMEBUFFER) state(this).framebuffer = value;
    return result;
  };
  proto.useProgram = function (program) { state(this).program = program; return use.call(this, program); };
  proto.linkProgram = function (program) {
    const s = state(this);
    s.fragments.set(program, (this.getAttachedShaders(program) || []).filter(shader => this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER).map(shader => this.getShaderSource(shader) || ''));
    s.masks.delete(program);
    return link.call(this, program);
  };
  proto.drawBuffers = function (values) {
    const f = frame(state(this));
    f.requested = f.actual = values.reduce((mask, value, index) => mask | (value !== this.NONE ? 1 << index : 0), 0);
    return buffers.call(this, values);
  };
  function outputMask(gl, s) {
    if (!s.program) return 255;
    if (s.masks.has(s.program)) return s.masks.get(s.program);
    let mask = 0, source = '';
    const fragments = s.fragments.get(s.program) || (gl.getAttachedShaders(s.program) || []).filter(shader => gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER).map(shader => gl.getShaderSource(shader) || '');
    for (source of fragments) {
      const declarations = source.matchAll(/\bout\s+(?:(?:highp|mediump|lowp|flat|centroid)\s+)*\w+\s+(\w+)(?:\s*\[\s*(\d+)\s*\])?\s*;/g);
      for (const declaration of declarations) {
        const count = Number(declaration[2]) || 1;
        for (let index = 0; index < count; index++) {
          const location = gl.getFragDataLocation(s.program, declaration[1] + (declaration[2] ? '[' + index + ']' : ''));
          if (location >= 0) mask |= 1 << location;
        }
      }
      if (source.includes('gl_FragColor')) mask |= 1;
    }
    if (!source) mask = 255;
    s.masks.set(s.program, mask);
    return mask;
  }
  function prepare(gl) {
    const s = state(gl), f = frame(s), mask = outputMask(gl, s), desired = f.requested & mask;
    // Colorless discard passes are repaired in their shader; retain native
    // single-target state here, including Unity's default-framebuffer handling.
    if (f.requested <= 1) { restore(gl); return; }
    if (desired === f.actual) return;
    const key = desired + (s.framebuffer ? 256 : 0);
    let values = s.lists.get(key);
    if (!values) {
      if (!s.framebuffer) values = [desired & 1 ? gl.BACK : gl.NONE];
      else { values = []; for (let index = 0; index < 8; index++) if (desired >> index) values.push(desired & 1 << index ? gl.COLOR_ATTACHMENT0 + index : gl.NONE); if (!values.length) values.push(gl.NONE); }
      s.lists.set(key, values);
    }
    buffers.call(gl, values); f.actual = desired; report.corrections++;
    if (report.programs.length < 100 && !report.programs.some(row => row.outputMask === mask && row.requestedMask === f.requested)) report.programs.push({ outputMask: mask, requestedMask: f.requested, enabledMask: desired });
  }
  function restore(gl) {
    const s = state(gl), f = frame(s);
    if (f.actual === f.requested) return;
    const values = [];
    if (!s.framebuffer) values.push(f.requested & 1 ? gl.BACK : gl.NONE);
    else { for (let index = 0; index < 8; index++) if (f.requested >> index) values.push(f.requested & 1 << index ? gl.COLOR_ATTACHMENT0 + index : gl.NONE); if (!values.length) values.push(gl.NONE); }
    buffers.call(gl, values); f.actual = f.requested;
  }
  for (const name of ['clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi', 'blitFramebuffer']) {
    const original = proto[name];
    proto[name] = function () { restore(this); return original.apply(this, arguments); };
  }
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const original = proto[name];
    proto[name] = function () { prepare(this); return original.apply(this, arguments); };
  }
})();
