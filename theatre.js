import { program, texture, shadowMap, Sheet, Specks } from './gl.js';
import * as shaders from './shaders.js';
import { treeBulbs, ornaments, landscapeBaubles, portraitBaubles } from './lights.js';
import { landscape, portrait } from './motion.js';

export const LENGTH = 8.3;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = x => x * x * (3 - 2 * x);
const glide = x => x * x * x * (x * (x * 6 - 15) + 10);
const span = (t, a, b, ease = smooth) => ease(clamp((t - a) / (b - a)));
const bump = (t, a, b) => Math.sin(Math.PI * clamp((t - a) / (b - a))) ** 2;
const ring = (t, at, speed, decay) => t < at ? 0 : Math.sin((t - at) * speed) * Math.exp(-(t - at) * decay);
const settle = x => 1 - (1 - x) ** 3;
const seeds = Array.from({ length: 160 }, (_, i) => [1, 2, 3, 4, 5].map(k => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}));

// контур клапана, % от размера конверта
const leftEdge = [[0, 8], [1, 10], [4, 15.3], [16, 32.6], [29, 51.3], [40, 65.6], [47, 73.3], [48.4, 74], [50, 74.4]];
const rightEdge = [[100, 9], [99, 10.4], [96, 15.2], [85, 31.4], [72, 49.9], [60, 66.1], [53, 73.3], [51.6, 74], [50, 74.4]];
function trace(points, from, to, value) {
  if (value <= points[0][from]) return points[0][to];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (value <= b[from]) return mix(a[to], b[to], (value - a[from]) / (b[from] - a[from]));
  }
  return points.at(-1)[to];
}
const seam = x => x < .5 ? trace(leftEdge, 0, 1, x * 100) / 100 : trace([...rightEdge].reverse(), 0, 1, x * 100) / 100;

async function picture(name) {
  const image = new Image();
  image.src = new URL('./art/' + name, import.meta.url);
  await image.decode();
  return image;
}

// в цвете хранится наклон граней
function foilStamp(name, font) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  if (name) {
    c.fillStyle = 'rgb(128,128,128)';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 176;
    do c.font = `400 ${size}px ${font}`; while (c.measureText(name).width > 760 && (size -= 4) > 40);
    c.fillText(name, 512, 268);
    return canvas;
  }
  c.translate(512, 256);
  for (const [offset, long, waist] of [[Math.PI / 4, 58, 19], [0, 98, 21]]) {
    for (let i = 0; i < 8; i++) {
      const tip = offset + Math.floor((i + 1) / 2) * Math.PI / 2;
      const side = tip + (i % 2 ? -1 : 1) * Math.PI / 4;
      const lean = tip + (i % 2 ? -1 : 1) * Math.PI / 2;
      c.fillStyle = `rgb(${128 + Math.cos(lean) * 100},${128 - Math.sin(lean) * 100},128)`;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(tip) * long, Math.sin(tip) * long);
      c.lineTo(Math.cos(side) * waist, Math.sin(side) * waist);
      c.fill();
    }
  }
  return canvas;
}

export async function createTheatre(canvas, stage, name) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');
  const find = selector => stage.querySelector(selector);
  const tall = matchMedia('(max-aspect-ratio: 9/10)');
  const plateName = () => tall.matches ? 'winter' : 'table';
  const small = matchMedia('(max-width: 500px)').matches;
  const [envelopeArt, sealArt, treeArt] = await Promise.all([
    picture(small ? 'envelope-small.webp' : 'envelope.webp'), picture('seal.webp'), picture('tree.webp'),
    document.fonts.load('400 100px "Great Vibes"', name || 'А'),
  ]);
  const plates = {};
  async function loadPlate(which) {
    const [art, depth] = await Promise.all([picture(which + '.webp'), picture(which + '-depth.webp')]);
    plates[which] = { art: texture(gl, art), depth: texture(gl, depth), ratio: art.width / art.height };
  }
  await loadPlate(plateName());

  const pass = Object.fromEntries(Object.entries(shaders).filter(([, s]) => s.vertex)
    .map(([key, s]) => [key, program(gl, s.vertex, s.fragment)]));
  const art = {
    envelope: texture(gl, envelopeArt), seal: texture(gl, sealArt), tree: texture(gl, treeArt),
    foil: texture(gl, foilStamp(name, '"Great Vibes", Symbols, cursive')),
  };
  const shadows = shadowMap(gl, 1024);
  const mesh = {
    ground: new Sheet(gl, 1, 1), back: new Sheet(gl, 1, 1), pocket: new Sheet(gl, 60, 14), flap: new Sheet(gl, 30, 46),
    letter: new Sheet(gl, 6, 110), left: new Sheet(gl, 14, 12), right: new Sheet(gl, 14, 12),
    seal: new Sheet(gl, 4, 14), shard: new Sheet(gl, 4, 14),
  };
  mesh.ground.shape((u, v, o) => { o[0] = u * 2 - 1; o[1] = v * 2 - 1; o[2] = 0; });
  const specks = new Specks(gl, 520);

  let W = 1, H = 1, room = 1, ratio = 1, quality = 1;
  let home, letter, slip = [0, 0];
  let t = 0, clock = 0, playing, destroyed = false, still = false, frame, last = 0, times = [];
  let born = 0;
  const pointer = { x: 0, y: 0, seen: false, eyeX: 0, eyeY: 0, kick: 0 };
  const lamp = { x: 0, y: 0, z: 190, power: 0 };
  const feel = { hover: 0, press: 0, hovering: false, pressing: false };
  const drops = new Set([3, 13, 16, 27, 31]);
  const swing = ornaments.map((_, i) => ({ angle: 0, speed: 0, rate: 3.4 + seeds[i][0] * 2.2 }));

  const box = element => {
    const r = element.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  };
  function layout() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W = w; H = h; room = innerHeight;
    ratio = Math.min(devicePixelRatio, W < 600 ? 3 : 2, Math.sqrt(3400000 / (W * H))) * quality;
    const pw = Math.round(W * ratio), ph = Math.round(H * ratio);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    ratio = pw / W;
    if (!home || t === 0) {
      const next = box(find('.open'));
      if (next.w) {
        if (home && Math.abs(next.w - home.w) < 1) slip = [home.x + slip[0] - next.x, home.y + slip[1] - next.y];
        home = next;
      }
    }
    if (!find('.letter').hidden) {
      letter = box(find('.letter'));
      const hole = box(find('.tree'));
      letter.window = [hole.x - letter.x + hole.w / 2, hole.y - letter.y, hole.w / 2, hole.h];
      letter.inset = parseFloat(getComputedStyle(find('.frame')).left) || 12;
    }
  }

  function render() {
    if (destroyed || !home || gl.isContextLost()) return;
    const plateArt = plates[plateName()] || Object.values(plates)[0];
    const D = 1.35 * Math.max(W, room) + 300, cam = [W / 2, Math.min(H, room) / 2, D];
    const arrive = still ? 1 : settle(clamp((clock - born) / 2.1));
    const ew = home.w, eh = home.h, eye = [pointer.eyeX, pointer.eyeY];

    // конверт
    const calm = 1 - span(t, .5, 1.2), leave = span(t, 3.25, 4.75, x => x * x * (1.6 - .6 * x));
    const pressed = feel.press * calm + bump(t, 0, .5) * .9;
    const drop = Math.min(.24 * eh, room * .12), tight = Math.max(0, .744 * eh + 18 - home.y - drop);
    const raised = span(t, .7, 2.1, glide);
    const pose = {
      x: home.x + slip[0] + ew / 2,
      y: home.y + slip[1] + eh / 2 + raised * drop + ring(t, 2.05, 9, 4) * 5 + leave * room * 1.05,
      z: (1 - arrive) * 240 + feel.hover * 16 * calm - pressed * 9 - raised * Math.min(420, tight * 2.6) - leave * 520,
      rx: -pointer.eyeY * .1 * calm - ring(t, .5, 24, 7) * .012 - leave * .75 + (1 - arrive) * .16,
      ry: pointer.eyeX * .12 * calm, rz: (1 - arrive) * -.05 + leave * .07 + ring(t, 2.05, 8, 3.5) * .006,
    };
    const [sx, cx, sy, cy, sz, cz] = ['rx', 'ry', 'rz'].flatMap(k => [Math.sin(pose[k]), Math.cos(pose[k])]);
    function turn(x, y, z, o) {
      const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy, z2 = z1 * cy - x * sy;
      o[0] = x2 * cz - y1 * sz; o[1] = x2 * sz + y1 * cz; o[2] = z2;
      return o;
    }
    function inEnvelope(x, y, z, o) {
      turn(x, y, z, o);
      o[0] += pose.x; o[1] += pose.y; o[2] += pose.z;
      return o;
    }
    const across = turn(1, 0, 0, []);
    const stuffed = 1 - span(t, 1.8, 2.9);
    mesh.back.shape((u, v, o) => { inEnvelope((u - .5) * ew * .985, (v * .97 + .015 - .5) * eh, 0, o); o[3] = u; o[4] = v; });
    const pillow = (x, y) => (11 + 11 * stuffed) * smooth(clamp(Math.min(x, 1 - x) / .045)) * smooth(clamp((1 - y) / .05))
      + 5 * stuffed * Math.sin(Math.PI * x) * Math.sin(Math.PI * clamp(y));
    mesh.pocket.shape((u, v, o) => {
      const top = seam(u) + .003, y = mix(top, 1, v);
      inEnvelope((u - .5) * ew, (y - .5) * eh, pillow(u, y) + 1, o);
      o[3] = u; o[4] = y;
    });

    const L = .744 * eh, hinge = .012 * eh;
    const curiosity = feel.hover * calm * .055 + pressed * -.01;
    const theta = Math.PI * span(t, .72, 2.02, x => glide(x ** .92)) + ring(t, 1.98, 13, 5) * .09;
    const bend = curiosity * 2 + bump(t, .5, 1.35) * .95 - bump(t, 1.15, 2.15) * 1.05 + ring(t, 2.02, 15, 4.5) * .28;
    function onFlap(x, y, lift, o) {
      const s = y * eh - hinge, k = bend / L;
      const a = theta + k * Math.max(s, 0);
      let fy = s, fz = 0;
      if (s > 0) {
        if (Math.abs(k) < 1e-6) { fy = s * Math.cos(theta); fz = s * Math.sin(theta); }
        else { fy = (Math.sin(a) - Math.sin(theta)) / k; fz = (Math.cos(theta) - Math.cos(a)) / k; }
      }
      const closed = (Math.cos(theta) + 1) / 2;
      const base = 28 * smooth(clamp(s / (.12 * L))) * closed - 2 * (1 - closed);
      return inEnvelope((x - .5) * ew, hinge + fy - eh / 2 - Math.sin(a) * lift, Math.max(fz, -1.5) + base + Math.cos(a) * lift, o);
    }
    mesh.flap.shape((u, v, o) => {
      const y = .744 * (1 - (1 - v) ** 1.6);
      const l = y < .08 ? 0 : trace(leftEdge, 1, 0, y * 100) / 100, r = y < .09 ? 1 : trace(rightEdge, 1, 0, y * 100) / 100;
      const x = mix(l, r, u);
      onFlap(x, y, 0, o); o[3] = x; o[4] = y;
    });

    const size = .206 * ew, broken = t > .5;
    const waxLift = 3 - pressed * 2.4;
    mesh.seal.shape((u, v, o) => {
      onFlap(.5 + (u - .5) * .206, .726 + (v - .5) * size / eh, waxLift, o);
      o[3] = u; o[4] = v;
    });
    const slide = span(t, .5, .75, settle);
    mesh.shard.shape((u, v, o) => {
      inEnvelope((u - .5) * size, (.226 + (v - .5) * size / eh) * eh + slide * 2.5, 30 - pressed * 2.4 + slide * (v - .55) * -7, o);
      o[3] = u; o[4] = v;
    });

    // письмо
    let S, landed = 0, at, gw, gh, folds = 2, packet = 0, flight = 0, crease = 0;
    const doors = [0, 0];
    if (letter && t > .3) {
      const { w, h } = letter;
      const wide = .9 * ew / w, high = n => n * .82 * eh / h;
      folds = high(2) > wide * .85 ? 2 : 3;
      S = Math.min(wide, high(folds), .94);
      gw = w * S; gh = h * S;
      const p = gh / folds, base = folds === 2 ? 0 : 1, zEnd = D * (1 - S);
      const rise = .05 * span(t, 1.72, 1.98) + .95 * span(t, 2.02, 3.08, x => glide(x ** .9));
      flight = span(t, 2.86, 4.5, glide);
      landed = t >= 4.72 ? 1 : 0;
      const start = inEnvelope(Math.sin(rise * 5) * 3, mix(-.43 * eh + p / 2, -.47 * eh - p / 2, rise), 6, []);
      const centre = h / 2 - (base + .5) * h / folds;
      const goal = [cam[0] + (letter.x + w / 2 - cam[0]) * S, cam[1] + (letter.y + h / 2 - centre - cam[1]) * S, zEnd];
      at = start.map((v, i) => mix(v, goal[i], flight));
      at[1] -= Math.sin(Math.PI * flight) * room * .035;
      at[2] += Math.sin(Math.PI * flight ** 1.4) * 70 + ring(t, 4.36, 9, 5) * 16;
      const free = Math.sin(Math.PI * flight);
      const tilt = [
        mix(pose.rx, 0, flight) + free * .34 + ring(t, 4.3, 8, 4.6) * .05,
        mix(pose.ry, 0, flight) - free * .16, mix(pose.rz, 0, flight) - free * .055 + Math.sin(rise * 6.3) * .007,
      ];
      packet = (base + .5) / folds + 1 / folds;
      const lower = Math.PI * (1 - span(t, 3.12, 4.3, x => glide(x ** .95))) + ring(t, 4.24, 11, 5) * .1;
      const upper = Math.PI * (1 - span(t, 3.42, 4.46, glide)) + ring(t, 4.42, 11, 5) * .08;
      const drag = bump(t, 3.12, 4.4) * .75;
      crease = 1 - .8 * span(t, 4.3, 5.2);
      const rows = mesh.letter.rows, ys = [], zs = [], step = gh / rows, middle = Math.round((base + .5) / folds * rows);
      const angle = (s, edge, turnBy, width) => turnBy * smooth(clamp((s - edge + width / 2) / width)) + (s > edge ? drag * (s - edge) / p * Math.sign(turnBy + .001) * (turnBy > .02 ? 1 : 0) : 0);
      ys[middle] = zs[middle] = 0;
      for (let i = middle; i < rows; i++) {
        const a = angle((i + .5) * step, (base + 1) * p, lower, Math.max(16, step * 2.2));
        ys[i + 1] = ys[i] + Math.cos(a) * step; zs[i + 1] = zs[i] + Math.sin(a) * step;
      }
      for (let i = middle; i > 0; i--) {
        const a = base ? angle(gh - (i - .5) * step, gh - base * p, upper, Math.max(8, step * 1.6)) : 0;
        ys[i - 1] = ys[i] - Math.cos(a) * step; zs[i - 1] = zs[i] + Math.sin(a) * step;
      }
      const [a1, b1, a2, b2, a3, b3] = tilt.flatMap(a => [Math.sin(a), Math.cos(a)]);
      const curl = free * .00022 + ring(t, 4.4, 10, 4) * .00004;
      mesh.letter.shape((u, v, o) => {
        const i = Math.round(v * rows), x = (u - .5) * gw, y = ys[i], z = zs[i] + x * x * curl;
        const y1 = y * b1 - z * a1, z1 = y * a1 + z * b1, x2 = x * b2 + z1 * a2;
        o[0] = at[0] + x2 * b3 - y1 * a3; o[1] = at[1] + x2 * a3 + y1 * b3; o[2] = at[2] + z1 * b2 - x * a2;
        o[3] = u; o[4] = v;
      });

      const [wx, wy, hw, wh] = letter.window;
      [-1, 1].forEach((side, i) => {
        const from = 4.78 + i * .09;
        const a = doors[i] = 1.86 * span(t, from, from + 1.25, x => glide(x ** .85)) + ring(t, from + 1.18, 9, 3.6) * .075
          + (t >= LENGTH - .5 ? Math.sin(clock * .7 + i * 2) * .008 : 0);
        const warp = -bump(t, from, from + 1.15) * .5;
        mesh[side < 0 ? 'left' : 'right'].shape((across, v, o) => {
          const u = side < 0 ? across : 1 - across;
          const px = wx + side * hw * (1 - u);
          const top = wy + hw - Math.sqrt(Math.max(0, hw * hw - (px - wx) ** 2)), py = mix(top, wy + wh, v);
          const k = a + warp * u;
          o[0] = cam[0] + (letter.x + wx + side * hw * (1 - u * Math.cos((a + k) / 2)) - cam[0]) * S;
          o[1] = cam[1] + (letter.y + py - cam[1]) * S;
          o[2] = zEnd + u * hw * S * Math.sin((a + k) / 2) + .6;
          o[3] = px / w; o[4] = py / h;
        });
      });
    }

    const lit = span(t, 5.3, 6.75, x => x), blaze = span(t, 6.62, 7.0, settle);
    const focus = span(t, 2.9, 4.5), flare = bump(t, .44, .95);
    const spill = letter ? span(t, 4.9, 6.4) : 0;

    // тени
    const follow = letter ? flight : 0, sheetAt = at || [pose.x, pose.y, 0];
    const boxAt = [mix(pose.x, sheetAt[0], follow), mix(pose.y - .12 * eh, letter ? cam[1] + (letter.y + letter.h / 2 - cam[1]) * S : 0, follow)];
    const reachZ = mix(pose.z, sheetAt[2], follow);
    const shadowBox = [boxAt[0] + reachZ * .34, boxAt[1] + reachZ * .5, Math.max(ew * .62, eh * 1.25, follow * Math.max(gw || 0, gh || 0) * .62), 1];
    const envelopeSeen = leave < 1, letterSeen = letter && t > 1.0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadows.frame);
    gl.viewport(0, 0, shadows.size, shadows.size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    pass.depth.use().set({ uShadowBox: shadowBox });
    if (envelopeSeen) { mesh.pocket.draw(); mesh.flap.draw(); mesh.back.draw(); }
    if (letterSeen) mesh.letter.draw();
    if (doors[0] > .001) { mesh.left.draw(); mesh.right.draw(); }

    // фон
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    const ph = Math.max(H * 1.07, W * 1.07 / plateArt.ratio) * (1 + focus * .05), pw = ph * plateArt.ratio;
    const cover = [(W - pw) / 2, (H - ph) / 2, pw, ph];
    const touch = [lamp.x, lamp.y, lamp.z + (sheetAt[2] || 0) * follow, lamp.power * (.3 + .7 * arrive)];
    const optics = {
      uView: [W, H], uCamera: cam, uRatio: ratio, uTime: clock, uTouch: touch, uShadowBox: shadowBox, uShadow: 0,
      uExposure: (.4 + .6 * arrive) * (1 + flare * .1), uEye: eye,
    };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadows.map);
    const bind = (unit, map) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, map); };
    bind(1, plateArt.art); bind(2, plateArt.depth);
    const rise = Math.max(0, pose.z), up = clamp((t - 2) / 1.2) * (letter ? 1 : 0);
    const seen = sheetAt[2] ? D / (D - sheetAt[2]) : 1;
    const flat = letter ? [mix(sheetAt[0], letter.x + letter.w / 2, flight), mix(sheetAt[1], letter.y + letter.h / 2, flight)] : [0, 0];
    pass.plate.use().set({
      ...optics, uPlate: 1, uDepth: 2, uCover: cover, uFocus: focus, uHush: 1 - focus * .22 - flare * .12,
      uBox: [pose.x + 9 + rise * .3, pose.y + 17 + rise * .45, ew / 2 - 3, eh / 2 - 3, flat[0] + 12 * up, flat[1] + 26 * up,
        letter ? gw * seen / 2 - 4 : 1, letter ? mix(gh / folds, gh, flight) * seen / 2 - 4 : 1],
      uBoxSoft: [19 + rise * .35, envelopeSeen ? .8 * (1 - leave) : 0, pose.rz, 30 + 18 * flight, .72 * smooth(up) * flight, 0],
      uBauble: (tall.matches ? portraitBaubles : landscapeBaubles).flat(),
      uSpill: letter ? [letter.x + letter.window[0], letter.y + letter.window[1] + letter.window[3] * .55, letter.w * .75, spill * (.4 + .6 * lit)] : [0, 0, 1, 0],
    });
    mesh.ground.draw();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    (tall.matches ? portrait : landscape).forEach(([x, y], i) => {
      const px = cover[0] + pw * x / 100 + eye[0] * 9, py = cover[1] + ph * y / 100 + eye[1] * 9;
      const far = Math.hypot(px - pose.x, py - pose.y) / Math.hypot(W, H);
      const wave = bump(t, .5 + far * 1.3, 1.1 + far * 1.3) * 1.3;
      const glow = (.42 + .22 * Math.sin(clock * (.7 + seeds[i][0]) + i * 2.1) + .06 * Math.sin(clock * 7.3 + i) + wave) * mix(.15, 1, arrive) * (1 - focus * .35);
      const big = clamp(W * .05, 34, 74) * (1 + wave * .5 + focus * .8);
      specks.add(px, py, 0, big, 1, .62, .26, glow, 0, 0);
    });
    pass.specks.use().set({ ...optics, uClip: [0, 0, 0, 0] });
    specks.draw();

    // бумага
    gl.enable(gl.DEPTH_TEST);
    const shared = { ...optics, uArt: 1, uFoil: 2, uTree: 3, uAcross: across, uMute: 1 - leave * .55, uCrack: span(t, .22, .5), uPress: bump(t, .2, 1.05) };
    bind(1, art.envelope); bind(2, art.foil); bind(3, art.tree);
    const ink = pass.paper.use().set(shared);
    if (envelopeSeen) {
      ink.set({ uKind: 4, uPiece: 0, uSize: [ew, eh], uTexel: [1.4 / envelopeArt.width, 1.4 / envelopeArt.height] });
      mesh.back.draw();
      ink.set({ uKind: 0, uPiece: 0 });
      mesh.pocket.draw();
      ink.set({ uPiece: 1 });
      mesh.flap.draw();
    }
    if (letterSeen) {
      const [wx, wy, hw, wh] = letter.window, tw = Math.min(hw * 1.88, wh * .66), depth = hw * 1.15;
      const treeBox = [wx + (letter.x + wx - cam[0]) / D * depth * .42, wy + wh * .945, tw, depth];
      ink.set({
        uKind: 1, uAcross: [1, 0, 0], uSize: [letter.w, letter.h], uWindow: letter.window, uFrame: [letter.inset, folds, crease],
        uOpen: landed ? span(t, 4.74, 4.86) : 0, uLit: lit, uStar: blaze * (.92 + .08 * Math.sin(clock * 1.7)), uMute: 1, uPacket: packet, uTreeBox: treeBox,
        uBall: ornaments.flatMap(([x, y, r], i) => [x, y, r, swing[i].angle * (drops.has(i) ? .15 : 1)]),
      });
      mesh.letter.draw();
      if (doors[0] > .001) { ink.set({ uKind: 2 }); mesh.left.draw(); mesh.right.draw(); }
      if (landed) lights(treeBox, S, cam, eye, lit, blaze);
    }
    if (envelopeSeen) {
      bind(1, art.seal);
      ink.use().set({ ...shared, uKind: 3, uPiece: broken ? 2 : 0, uTexel: [1 / 440, 1 / 440], uSize: [size, size] });
      if (broken) { mesh.shard.draw(); ink.set({ uPiece: 1 }); }
      mesh.seal.draw();
    }
    debris(pose, eh, ew);
    gl.depthMask(false);
    pass.specks.use().set({ ...optics, uClip: letter ? [letter.x + letter.window[0], letter.y + letter.window[1], letter.window[2], letter.window[3]] : [0, 0, 0, 0] });
    specks.draw();
    gl.depthMask(true);
  }

  function debris(pose, eh, ew) {
    const age = t - .5;
    if (age < 0 || age > 3.4) return;
    const x0 = pose.x, y0 = pose.y + .23 * eh, unit = ew / 760;
    for (let i = 0; i < 26; i++) {
      const [a, b, c, d, e] = seeds[i], way = a * 6.283, speed = (50 + 230 * b) * unit;
      const fall = Math.min(age, .28 + c * .4), slow = 1 - Math.exp(-fall * 3.4);
      specks.add(x0 + (a - .5) * .14 * ew + Math.cos(way) * speed * slow, y0 + Math.sin(way) * speed * slow * .8 + 22 * fall * unit,
        34 + (180 * c + 60) * fall - 520 * fall * fall, (3.5 + 8 * d * d) * Math.max(.75, unit), .62, .05, .06, 1 - span(t, 2.6, 3.4), 2, e * 6.28 + fall * 9);
    }
    for (let i = 30; i < 120; i++) {
      const [a, b, c, d, e] = seeds[i], life = 1.1 + 1.6 * c, k = age / life;
      if (k > 1) continue;
      const way = -Math.PI * a, out = settle(k) * (60 + 190 * b) * unit;
      specks.add(x0 + (d - .5) * .16 * ew + Math.cos(way) * out + Math.sin(age * 3 + i) * 7, y0 + Math.sin(way) * out * .9 - 26 * k, 44 + 120 * k,
        (3 + 9 * e * e) * Math.max(.8, unit), 1, .7, .3, Math.sin(Math.PI * Math.sqrt(k)) * (.6 + .4 * Math.sin(clock * 14 * d + i)), e > .9 ? 1 : 0, a * 3);
    }
  }

  function lights([tx, base, tw, depth], S, cam, eye, lit, blaze) {
    const zEnd = D() * (1 - S), th = tw * 4 / 3;
    function D() { return cam[2]; }
    function put(x, y, back, size, r, g, b, a, kind, turn = 0) {
      const sx = letter.x + x, sy = letter.y + y;
      const px = sx - ((sx - cam[0]) / D() - eye[0] * .3) * depth * back, py = sy - ((sy - cam[1]) / D() - eye[1] * .3) * depth * back;
      specks.add(cam[0] + (px - cam[0]) * S, cam[1] + (py - cam[1]) * S, zEnd + 1.5, size * S, r, g, b, a, kind, turn);
    }
    const front = 1 - lit * 1.02;
    treeBulbs.forEach(([x, y], i) => {
      const [a, b, c] = seeds[i % 160], on = clamp((y - front) * 9 - a * .5);
      if (on <= 0) return;
      const catchFire = Math.exp(-Math.max(0, y - front) * 9) * (lit < 1 ? 1 : 0);
      const up = 1 - y, gust = Math.sin(clock * .62) * .6 + Math.sin(clock * .97 + 1.7) * .4;
      const dx = gust * .0075 * up ** 1.6, breath = .5 + .5 * Math.sin(clock * (.6 + b * 1.5) + a * 6.3);
      const sparkle = Math.max(0, Math.sin(clock * (.31 + c * .3) + b * 6.3) - .965) * 28;
      put(tx + (x - .5 + dx) * tw, base + (y - 1) * th, .5, tw * (.06 + .05 * c + .05 * catchFire + sparkle * .05),
        1, .66 + .1 * a, .3 + .12 * b, on * (.34 + .4 * breath + catchFire + sparkle * .5), 3 + (sparkle > .3 || c > .93 ? 1 : 0), a);
    });

    const comet = (t - 5.2) / 1.5;
    if (comet > 0 && comet < 1.9) for (let i = 0; i < 120; i++) {
      const [a, b, c, d] = seeds[i], lag = i / 120 * .34, h = comet - lag;
      if (h <= 0 || h > 1) continue;
      const turnAt = h * 6.283 * 3.1 + .6, reach = tw * (.5 * (1 - h) + .03) * 1.02, behind = Math.sin(turnAt);
      const fade = (1 - i / 120) ** 1.5 * (behind < 0 ? .13 : 1) * clamp((1.05 - comet + lag) * 8);
      const loose = lag * tw * .16;
      put(tx + Math.cos(turnAt) * reach + (a - .5) * loose, base - th * (.07 + .87 * h) + Math.sin(turnAt) * tw * .045 + (b - .5) * loose + lag * tw * .15,
        .42, tw * (i < 3 ? .15 : .018 + .038 * c), 1, .8, .48, fade * (i < 3 ? 1 : .55 + .45 * Math.sin(clock * 22 * d + i)), i < 1 ? 4 : 3, 0);
    }
    const burst = t - 6.62, starY = base - th * .934;
    if (burst > 0 && burst < 1.7) for (let i = 0; i < 46; i++) {
      const [a, b, c, d] = seeds[i + 60], k = burst / (.7 + b), way = a * 6.283, out = settle(clamp(k)) * tw * (.12 + .42 * c);
      if (k < 1) put(tx + Math.cos(way) * out, starY + Math.sin(way) * out + k * k * tw * .12, .4, tw * (.016 + .03 * d), 1, .84, .52, (1 - k) * .9, 3);
    }
    const gust = Math.sin(clock * .62) * .6 + Math.sin(clock * .97 + 1.7) * .4, flash = bump(t, 6.55, 7.5);
    if (blaze > 0) {
      const glow = blaze * (.8 + .1 * Math.sin(clock * 1.7) + .05 * Math.sin(clock * 6.1)) + flash * .6;
      put(tx + gust * .0065 * tw, starY, .5, tw * (.62 + .5 * flash), 1, .76, .42, glow * .62, 4, .0);
      put(tx + gust * .0065 * tw, starY, .5, tw * (1.1 + .4 * flash), 1, .5, .18, glow * .26, 3, 0);
    }
  }

  function advance(dt) {
    clock += dt;
    const ease = 1 - Math.exp(-dt * 4.2), quick = 1 - Math.exp(-dt * 13);
    const roam = pointer.seen ? 0 : 1;
    const ex = pointer.seen ? pointer.x / innerWidth * 2 - 1 : Math.sin(clock * .31) * .55;
    const ey = pointer.seen ? pointer.y / innerHeight * 2 - 1 : Math.sin(clock * .43 + 1) * .5;
    const before = pointer.eyeX;
    pointer.eyeX += (clamp(ex, -1, 1) * .62 - pointer.eyeX) * ease;
    pointer.eyeY += (clamp(ey, -1, 1) * .62 - pointer.eyeY) * ease;
    feel.hover += ((feel.hovering ? 1 : 0) - feel.hover) * ease * 1.4;
    feel.press += ((feel.pressing ? 1 : 0) - feel.press) * quick;
    slip = slip.map(v => Math.abs(v) < .1 ? 0 : v * (1 - ease));
    const directed = t > 0 && t < LENGTH ? clamp(Math.min(t * 3, (LENGTH - t) * 1.2)) : 0;
    const sealY = home ? home.y + home.h * (.72 - .5 * span(t, .8, 2.6)) : 0;
    const settled = letter ? span(t, 3, 4.6) : 0;
    const tx = mix(roam ? W * (.5 + .27 * Math.sin(clock * .37)) : pointer.x + scrollX, home ? mix(home.x + home.w * .42, letter ? letter.x + letter.window[0] : 0, settled) : 0, directed);
    const ty = mix(roam ? Math.min(H, room) * (.44 + .2 * Math.cos(clock * .29)) : pointer.y + scrollY, mix(sealY, letter ? letter.y + letter.window[1] + letter.window[3] * .6 : 0, settled), directed);
    lamp.x += (tx - lamp.x) * ease; lamp.y += (ty - lamp.y) * ease;
    lamp.power += ((t >= LENGTH - 1 ? .5 : .72) * (roam ? .85 : 1) - lamp.power) * ease;
    const nudge = (pointer.eyeX - before) / Math.max(dt, .001);
    swing.forEach((s, i) => {
      const wind = Math.sin(clock * .8 + i * 1.7) * .22 + (t > 6.6 && t < 6.85 ? (seeds[i][1] - .5) * 9 : 0);
      s.speed += (-s.rate * s.rate * s.angle - 1.1 * s.speed + wind + nudge * .75 * (seeds[i][2] * .6 + .7)) * dt;
      s.angle = clamp(s.angle + s.speed * dt, -.3, .3);
    });
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const real = (now - last) / 1000;
    last = now;
    const dt = Math.min(real, .05);
    if (playing) {
      const speed = playing.speed * (playing.speed < 0 ? .35 + .65 * clamp((LENGTH - t) * 2) : 1);
      t = clamp(t + dt * speed, 0, LENGTH);
      playing.seek(t);
    }
    advance(dt);
    render();
    // ровные 30 кадров — это энергосбережение, разрешение тут ни при чём
    if (real < .2) times.push(real * 1000);
    if (times.length >= 60) {
      times.sort((a, b) => a - b);
      const [low, mid, high] = [12, 30, 48].map(i => times[i]);
      const capped = Math.abs(mid - 33.3) < 2 && high - low < 5;
      times = [];
      if (mid > 24 && !capped && quality > .7) { quality -= .15; layout(); render(); }
    }
    if (playing && (playing.speed > 0 ? t >= LENGTH : t <= 0)) finish();
  }
  function finish() {
    const done = playing;
    playing = undefined;
    done?.resolve();
  }
  function run() {
    cancelAnimationFrame(frame);
    if (destroyed || document.hidden) return;
    if (still) { render(); return; }
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  let queued, watching = false;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => {
      if (destroyed) return;
      layout();
      render();
      if (!watching) observer.observe(find('.letter'));
      watching = true;
    });
  });
  setTimeout(() => destroyed || observer.observe(canvas));
  tall.addEventListener('change', async () => {
    if (!plates[plateName()]) await loadPlate(plateName()).catch(() => {});
    layout(); render();
  });
  document.addEventListener('visibilitychange', run);
  addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    Object.assign(pointer, { x: event.clientX, y: event.clientY, seen: true });
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.seen = false; });

  layout();
  lamp.x = W * .3; lamp.y = room * .3;
  render();

  return {
    canvas,
    begin(motionless) { still = motionless; born = clock; layout(); run(); },
    setStill(value) { still = value; run(); },
    feel(change) { Object.assign(feel, change); },
    play(speed, seek) {
      layout();
      feel.pressing = feel.hovering = false;
      return new Promise(resolve => { playing = { speed, seek, resolve }; });
    },
    skip() {
      if (!playing) return;
      t = playing.speed > 0 ? LENGTH : 0;
      playing.seek(t);
      finish();
      render();
    },
    jump(value) { t = value; layout(); render(); },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      finish();
    },
  };
}
