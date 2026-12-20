/** A small WebGL2 kit for the celebrations: programs, buffers, render targets and the noise every scene draws from. */

export type UniformValue = number | readonly number[] | Float32Array | WebGLTexture;
export type Uniforms = Record<string, UniformValue>;

export interface Program { handle: WebGLProgram; set(values: Uniforms): void }
export interface Geometry { draw(mode: number, count: number, instances?: number): void }
export interface Target { texture: WebGLTexture; width: number; height: number; begin(): void; finish(): void; resize(width: number, height: number): void }
export type Blend = "off" | "add" | "over";

export interface Kit {
  gl: WebGL2RenderingContext;
  noise: WebGLTexture;
  program(vertex: string, fragment: string): Program;
  geometry(...streams: { data: Float32Array; sizes: number[]; perInstance?: boolean }[]): Geometry;
  target(options?: { depth?: boolean; samples?: boolean }): Target;
  texture(source: TexImageSource): WebGLTexture;
  blend(mode: Blend): void;
  /** Covers the current target with one triangle. */
  cover(program: Program, values: Uniforms): void;
  screen(width: number, height: number): void;
  dispose(): void;
}

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** vUv is 0..1; vP has y in -1..1 and x scaled by the aspect, which is the space every 2D scene is laid out in. */
export const COVER_VERTEX = `
uniform float uAspect;
out vec2 vUv; out vec2 vP;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vP = (vUv * 2. - 1.) * vec2(uAspect, 1.);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

/** R: soft fbm. G: billowing cells for clouds. B: fine grain fbm. A: white noise. It tiles. */
const NOISE_FRAGMENT = `
in vec2 vUv; out vec4 color;
float hash(vec2 p, float period) { p = mod(p, period); vec3 q = fract(vec3(p.xyx) * .1031 + period * .0137); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i, period), hash(i + vec2(1, 0), period), f.x), mix(hash(i + vec2(0, 1), period), hash(i + 1., period), f.x), f.y);
}
float cells(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p); float near = 1.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y); vec2 c = i + o;
    vec2 d = o + vec2(hash(c, period), hash(c + 17.3, period)) - f;
    near = min(near, dot(d, d));
  }
  return 1. - sqrt(near);
}
void main() {
  float soft = 0., fine = 0., billow = 0., a = .5;
  for (int o = 0; o < 5; o++) { float s = 4. * exp2(float(o)); soft += a * value(vUv * s, s); fine += a * value(vUv * s * 4. + 5.2, s * 4.); a *= .5; }
  a = .6;
  for (int o = 0; o < 4; o++) { float s = 5. * exp2(float(o)); billow += a * cells(vUv * s, s); a *= .42; }
  color = vec4(soft, billow * .92, fine, hash(floor(gl_FragCoord.xy), 512.));
}`;

export const canUseWebGL = (): boolean => typeof WebGL2RenderingContext !== "undefined";

export function createKit(canvas: HTMLCanvasElement): Kit | null {
  if (!canUseWebGL()) return null;
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const hdr = Boolean(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
  gl.getExtension("OES_texture_float_linear");
  const format = hdr ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const samples = Math.min(4, offered?.[0] ?? 0);

  const must = <T,>(value: T | null): T => {
    if (value === null) throw new Error("WebGL could not create an object");
    return value;
  };

  const compile = (type: number, source: string) => {
    const shader = must(gl.createShader(type));
    gl.shaderSource(shader, HEAD + source);
    gl.compileShader(shader);
    return shader;
  };

  const program = (vertex: string, fragment: string): Program => {
    const handle = must(gl.createProgram());
    const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
    for (const shader of shaders) gl.attachShader(handle, shader);
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      throw new Error(`Celebration shader failed: ${shaders.map((shader) => gl.getShaderInfoLog(shader)).join(" ")} ${gl.getProgramInfoLog(handle)}`);
    }
    for (const shader of shaders) gl.deleteShader(shader);

    const slots = new Map<string, { location: WebGLUniformLocation; type: number; unit: number }>();
    let units = 0;
    const total = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    for (let index = 0; index < total; index += 1) {
      const info = must(gl.getActiveUniform(handle, index));
      const location = gl.getUniformLocation(handle, info.name);
      if (location) slots.set(info.name.replace("[0]", ""), { location, type: info.type, unit: info.type === gl.SAMPLER_2D ? units++ : 0 });
    }
    return {
      handle,
      set(values) {
        gl.useProgram(handle);
        for (const name in values) {
          const slot = slots.get(name);
          if (!slot) continue;
          const value = values[name];
          const { location } = slot;
          if (slot.type === gl.SAMPLER_2D) {
            gl.activeTexture(gl.TEXTURE0 + slot.unit);
            gl.bindTexture(gl.TEXTURE_2D, value as WebGLTexture);
            gl.uniform1i(location, slot.unit);
          } else if (slot.type === gl.INT) gl.uniform1i(location, value as number);
          else if (slot.type === gl.FLOAT) {
            if (typeof value === "number") gl.uniform1f(location, value);
            else gl.uniform1fv(location, value as readonly number[]);
          } else if (slot.type === gl.FLOAT_VEC2) gl.uniform2fv(location, value as readonly number[]);
          else if (slot.type === gl.FLOAT_VEC3) gl.uniform3fv(location, value as readonly number[]);
          else if (slot.type === gl.FLOAT_VEC4) gl.uniform4fv(location, value as readonly number[]);
          else if (slot.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(location, false, value as Float32Array);
        }
      },
    };
  };

  const empty = must(gl.createVertexArray());

  const geometry: Kit["geometry"] = (...streams) => {
    const array = must(gl.createVertexArray());
    gl.bindVertexArray(array);
    let slot = 0;
    for (const { data, sizes, perInstance } of streams) {
      gl.bindBuffer(gl.ARRAY_BUFFER, must(gl.createBuffer()));
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const stride = sizes.reduce((sum, size) => sum + size, 0) * 4;
      let offset = 0;
      for (const size of sizes) {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset);
        if (perInstance) gl.vertexAttribDivisor(slot, 1);
        offset += size * 4;
        slot += 1;
      }
    }
    gl.bindVertexArray(null);
    return {
      draw(mode, count, instances) {
        gl.bindVertexArray(slot === 0 ? empty : array);
        if (instances === undefined) gl.drawArrays(mode, 0, count);
        else gl.drawArraysInstanced(mode, 0, count, instances);
        gl.bindVertexArray(null);
      },
    };
  };

  const target: Kit["target"] = ({ depth = false, samples: smooth = false } = {}) => {
    const count = smooth ? samples : 0;
    const texture = must(gl.createTexture());
    const resolved = must(gl.createFramebuffer());
    const drawn = count > 0 ? must(gl.createFramebuffer()) : resolved;
    const color = count > 0 ? must(gl.createRenderbuffer()) : null;
    const deep = depth ? must(gl.createRenderbuffer()) : null;
    const self: Target = {
      texture,
      width: 0,
      height: 0,
      resize(width, height) {
        if (self.width === width && self.height === height) return;
        self.width = width;
        self.height = height;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
        for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, resolved);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, drawn);
        if (color) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, color);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, format, width, height);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
        }
        if (deep) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, deep);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, gl.DEPTH_COMPONENT24, width, height);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
        }
      },
      begin() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, drawn);
        gl.viewport(0, 0, self.width, self.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | (deep ? gl.DEPTH_BUFFER_BIT : 0));
      },
      finish() {
        if (!color) return;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawn);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved);
        gl.blitFramebuffer(0, 0, self.width, self.height, 0, 0, self.width, self.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      },
    };
    return self;
  };

  const cover: Kit["cover"] = (shader, values) => {
    shader.set(values);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  };

  const texture: Kit["texture"] = (source) => {
    const made = must(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    return made;
  };

  const bakeNoise = () => {
    const size = 512;
    const made = must(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const frame = must(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    gl.viewport(0, 0, size, size);
    const baker = program(COVER_VERTEX, NOISE_FRAGMENT);
    cover(baker, { uAspect: 1 });
    gl.deleteProgram(baker.handle);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return made;
  };

  return {
    gl,
    noise: bakeNoise(),
    program,
    geometry,
    target,
    texture,
    cover,
    blend(mode) {
      if (mode === "off") return gl.disable(gl.BLEND);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, mode === "add" ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    },
    screen(width, height) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    // Losing the context frees every buffer, texture and program at once, which matters on a machine with little memory.
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}

/** A number as a GLSL float literal. */
export const float = (value: number): string => (Number.isInteger(value) ? `${value}.` : String(value));
