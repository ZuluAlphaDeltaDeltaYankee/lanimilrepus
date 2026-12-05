// Restore the original RGBM lightmap decode instructions after raw streaming.
// Native exported color maps have TextureUsageMode.BakedLightmapRGBM (2).
// Runtime Texture2D uploads lose that private Unity texture usage metadata.
(function () {
  'use strict';
  if (window.__originalLightmapEncoding) return;
  const state = window.__originalLightmapEncoding = { locations: 0, updates: 0, encoding: 'RGBM', colorSpace: 'Linear' };
  const decode = new Float32Array([34.493242, 2.2, 0, 0]);
  for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
    const constructor = window[name];
    if (!constructor) continue;
    const prototype = constructor.prototype, locations = new WeakSet();
    const get = prototype.getUniformLocation, vector = prototype.uniform4fv, scalar = prototype.uniform4f;
    prototype.getUniformLocation = function (program, key) {
      const location = get.call(this, program, key);
      if (location && key === 'unity_Lightmap_HDR') { locations.add(location); state.locations++; }
      return location;
    };
    prototype.uniform4fv = function (location, data, offset) {
      const start = offset || 0;
      if (locations.has(location) && data && data[start] === 1 && data[start + 1] === 1) {
        state.updates++;
        return vector.call(this, location, decode);
      }
      return vector.apply(this, arguments);
    };
    prototype.uniform4f = function (location, x, y, z, w) {
      if (locations.has(location) && x === 1 && y === 1) {
        state.updates++;
        return scalar.call(this, location, decode[0], decode[1], 0, 0);
      }
      return scalar.apply(this, arguments);
    };
  }
})();
