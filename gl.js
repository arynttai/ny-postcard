export function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
  }
  ['aPosition', 'aNormal', 'aUv'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name, type, size } = gl.getActiveUniform(p, i);
    at[name.replace('[0]', '')] = { at: gl.getUniformLocation(p, name), type, size };
  }
  const kinds = {
    [gl.FLOAT]: '1f', [gl.FLOAT_VEC2]: '2f', [gl.FLOAT_VEC3]: '3f', [gl.FLOAT_VEC4]: '4f',
    [gl.INT]: '1i', [gl.SAMPLER_2D]: '1i',
  };
  return {
    use() { gl.useProgram(p); return this; },
    set(values) {
      for (const name in values) {
        const u = at[name];
        if (!u) continue;
        const v = values[name];
        gl['uniform' + kinds[u.type] + 'v'](u.at, typeof v === 'number' ? [v] : v);
      }
      return this;
    },
  };
}

export function texture(gl, source) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export function shadowMap(gl, size) {
  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { map, frame, size };
}

export class Sheet {
  constructor(gl, columns, rows) {
    Object.assign(this, { gl, columns, rows });
    const n = (columns + 1) * (rows + 1);
    this.data = new Float32Array(n * 8);
    this.point = [0, 0, 0, 0, 0];
    const index = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x, b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    this.count = index.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  // place(u, v, out) пишет x, y, z, u, v
  shape(place) {
    const { data: d, columns: c, rows: r, point } = this, w = c + 1;
    for (let y = 0, i = 0; y <= r; y++) for (let x = 0; x <= c; x++, i += 8) {
      place(x / c, y / r, point);
      d[i] = point[0]; d[i + 1] = point[1]; d[i + 2] = point[2];
      d[i + 6] = point[3]; d[i + 7] = point[4];
    }
    for (let y = 0, i = 0; y <= r; y++) for (let x = 0; x <= c; x++, i += 8) {
      const l = i - (x ? 8 : 0), m = i + (x < c ? 8 : 0);
      const t = i - (y ? 8 * w : 0), b = i + (y < r ? 8 * w : 0);
      const ax = d[m] - d[l], ay = d[m + 1] - d[l + 1], az = d[m + 2] - d[l + 2];
      const bx = d[b] - d[t], by = d[b + 1] - d[t + 1], bz = d[b + 2] - d[t + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const k = 1 / (Math.hypot(nx, ny, nz) || 1);
      d[i + 3] = nx * k; d[i + 4] = ny * k; d[i + 5] = nz * k;
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, d);
  }

  draw() {
    this.gl.bindVertexArray(this.vao);
    this.gl.drawElements(this.gl.TRIANGLES, this.count, this.gl.UNSIGNED_SHORT, 0);
  }
}

// x, y, z, size, r, g, b, a, kind, turn
export class Specks {
  constructor(gl, limit) {
    this.gl = gl;
    this.data = new Float32Array(limit * 10);
    this.limit = limit;
    this.count = 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [4, 16], [2, 32]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, offset);
    });
    gl.bindVertexArray(null);
  }
  add(...values) {
    if (this.count < this.limit && values[7] > .003) this.data.set(values, this.count++ * 10);
  }
  draw() {
    if (!this.count) return;
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * 10));
    gl.drawArrays(gl.POINTS, 0, this.count);
    this.count = 0;
  }
}
