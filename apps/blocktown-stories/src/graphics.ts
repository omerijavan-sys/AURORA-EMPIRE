let software: boolean | null = null;

/** True when the browser draws with the processor because it may not, or cannot, use the graphics card. Everything 3D is then five to ten times slower. */
export function drawsInSoftware(): boolean {
  if (software !== null) return software;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { software = false; }
  return software;
}
