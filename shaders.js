// координаты в CSS-пикселях, y вниз, z к зрителю
const camera = `
uniform vec2 uView;
uniform vec3 uCamera;
vec4 project(vec3 p) {
  float w = uCamera.z - p.z;
  vec2 q = uCamera.xy * w + (p.xy - uCamera.xy) * uCamera.z;
  return vec4(q.x * 2. / uView.x - w, w - q.y * 2. / uView.y, (w * 6000. - 480000.) / 5900., w);
}`;

const optics = `
uniform float uTime, uExposure;
uniform vec3 uCamera;
uniform vec4 uTouch;      // позиция и сила света
uniform sampler2D uShadow;
uniform vec4 uShadowBox;  // центр, половина размера, вкл
const vec2 SLANT = vec2(.34, .5);
const vec3 KEY = vec3(-.42, -.6, .68);
const vec3 WARM = vec3(1., .8, .52);

float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float luma(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
float candle() { return 1. + .035 * sin(uTime * 2.3) + .025 * sin(uTime * 5.7 + 1.) + .018 * sin(uTime * 11.3); }

float shade(vec3 p, float bias) {
  if (uShadowBox.w < .5) return 1.;
  vec2 uv = (p.xy + p.z * SLANT - uShadowBox.xy) / uShadowBox.z * .5 + .5;
  if (min(uv.x, uv.y) < .01 || max(uv.x, uv.y) > .99) return 1.;
  float turn = grain(gl_FragCoord.xy) * 6.2832, gap = 0., hits = 0.;
  for (int i = 0; i < 8; i++) {
    float a = turn + float(i) * 2.4, r = sqrt((float(i) + .5) / 8.) * 26. / uShadowBox.z;
    float z = (.5 - texture(uShadow, uv + r * vec2(cos(a), sin(a))).r) * 3000.;
    if (z > p.z + bias) { gap += z - p.z; hits++; }
  }
  if (hits < .5) return 1.;
  float soft = clamp(gap / hits * .34, 1.6, 42.) / uShadowBox.z * .5, lit = 0.;
  for (int i = 0; i < 14; i++) {
    float a = turn + float(i) * 2.4, r = sqrt((float(i) + .5) / 14.) * soft;
    lit += step((.5 - texture(uShadow, uv + r * vec2(cos(a), sin(a))).r) * 3000., p.z + bias);
  }
  return mix(1., lit / 14., 1. / (1. + gap / hits / 330.));
}

float studio(vec3 r, vec3 lamp) {
  float strips = smoothstep(.55, 1., sin(r.x * 5.5 + r.y * 3.4 + .8)) * .55;
  return .34 + strips + 1.15 * pow(max(dot(r, normalize(KEY)), 0.), 9.)
    + uTouch.w * 2.6 * pow(max(dot(r, lamp), 0.), 26.);
}
const vec3 GOLD = vec3(.98, .7, .34);
vec3 material(vec3 base, vec3 n, vec3 p, float foil, float gloss, float shadow) {
  vec3 view = normalize(uCamera - p), lamp = uTouch.xyz - p;
  float reach = 1. / (1. + dot(lamp, lamp) / 76000.); lamp = normalize(lamp);
  float key = max(dot(n, normalize(KEY)), 0.) / .68 * candle();
  vec3 light = vec3(.42, .385, .385) + vec3(.59, .57, .53) * key * shadow
    + WARM * uTouch.w * reach * .85 * max(dot(n, lamp), 0.);
  vec3 c = base * light;
  vec3 mirror = reflect(-view, n);
  float glint = pow(max(dot(mirror, normalize(KEY)), 0.), 42.) * shadow
    + uTouch.w * reach * pow(max(dot(mirror, lamp), 0.), 60.) * 1.4;
  c += WARM * glint * gloss;
  return mix(c, GOLD * studio(mirror, lamp) * mix(.42, 1., shadow), foil);
}
float star8(vec2 p, float r) {
  p = abs(p); if (p.y > p.x) p = p.yx;
  float a = p.y - (r - p.x) * .1;
  vec2 q = vec2(p.x + p.y, p.x - p.y) * .7071; q = abs(q);
  return min(a, q.y - (r * .62 - q.x) * .13);
}
vec4 lining(vec2 p) {
  vec2 q = vec2(p.x + p.y, p.x - p.y) / 40.;
  vec2 cell = (fract(q) - .5) * 28.3;
  vec2 upright = vec2(cell.x + cell.y, cell.x - cell.y) * .7071;
  float w = max(fwidth(p.x) + fwidth(p.y), .001) * .7;
  float s = smoothstep(w, -w, star8(upright, 6.5));
  vec2 g = (.5 - abs(fract(q) - .5)) * 28.3;
  float net = smoothstep(.45 + w, .45 - w, min(g.x, g.y)) * .55;
  return vec4(vec3(.36, .055, .1) * (.9 + .12 * noise(p * 1.7)), max(s, net) * .9);
}
vec3 finish(vec3 c) {
  c *= uExposure;
  // мягко ограничиваем яркость
  float m = max(c.r, max(c.g, c.b));
  c *= m > .84 ? (.84 + .16 * (1. - exp(-(m - .84) / .16))) / m : 1.;
  return c + (grain(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 160.;
}`;

export const plate = {
  vertex: `in vec3 aPosition; void main() { gl_Position = vec4(aPosition.xy, 0., 1.); }`,
  fragment: optics + `
uniform vec2 uView; uniform float uRatio, uFocus, uHush;
uniform vec4 uCover;       // позиция и размер
uniform vec2 uEye;
uniform sampler2D uPlate, uDepth;
uniform vec4 uBox[2];      // центр и половина размера
uniform vec3 uBoxSoft[2];  // размытие, сила, поворот
uniform vec3 uBauble[3];
uniform vec4 uSpill;       // свет из окна
out vec4 color;
vec2 erf2(vec2 x) { vec2 s = sign(x), a = abs(x); x = 1. + (.278393 + (.230389 + .078108 * a * a) * a) * a; x *= x; return s - s / (x * x); }
float box(vec2 p, vec4 b, vec3 s) {
  p -= b.xy; float c = cos(s.z), t = sin(s.z); p = vec2(c * p.x + t * p.y, c * p.y - t * p.x);
  vec2 k = .7071 / vec2(s.x), hi = erf2((p + b.zw) * k), lo = erf2((p - b.zw) * k);
  return .25 * (hi.x - lo.x) * (hi.y - lo.y) * s.y;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uView.y * uRatio - gl_FragCoord.y) / uRatio;
  vec2 uv = (p - uCover.xy) / uCover.zw, shift = uEye / uCover.zw * 30.;
  float d = texture(uDepth, uv).r;
  for (int i = 0; i < 3; i++) d = mix(d, texture(uDepth, uv - shift * (d - .25)).r, .6);
  vec2 at = uv - shift * (d - .25);
  vec3 c = vec3(0.); float blur = uFocus * (1. - .25 * d);
  if (blur < .02) c = texture(uPlate, at).rgb;
  else {
    float a0 = grain(gl_FragCoord.xy) * 6.2832;
    for (int i = 0; i < 10; i++) {
      float a = a0 + float(i) * 2.4, r = sqrt((float(i) + .5) / 10.) * blur * 13.;
      c += textureLod(uPlate, at + r * vec2(cos(a), sin(a)) / uCover.zw, log2(1. + blur * 5.)).rgb;
    }
    c /= 10.;
  }
  float l = luma(c), velvet = 1. - smoothstep(.1, .4, d);
  vec2 lamp = (p - uTouch.xy) / min(uView.x, 900.);
  float pool = exp(-dot(lamp, lamp) * 5.);
  c *= .84 + .16 * candle() + pool * uTouch.w * (.25 + velvet * .9 * smoothstep(.02, .2, l));
  float sweep = exp(-pow((p.x * .8 + p.y * .6) / uView.x - mod(uTime * .06, 2.4) + .45, 2.) * 26.);
  c += c * sweep * velvet * .5;
  for (int i = 0; i < 3; i++) {
    vec2 q = (at - uBauble[i].xy) * uCover.zw / (uBauble[i].z * uCover.z);
    float r2 = dot(q, q);
    if (r2 < 1.) {
      vec3 n = vec3(q, sqrt(1. - r2)), v = vec3(0., 0., 1.);
      vec3 wp = vec3(uCover.xy + uBauble[i].xy * uCover.zw, 40.);
      vec3 lampDir = normalize(uTouch.xyz - wp), m = reflect(-v, n);
      c += WARM * (pow(max(dot(m, lampDir), 0.), 36.) * uTouch.w * .8 + pow(max(dot(m, normalize(KEY + vec3(sin(uTime * .3) * .14, 0., 0.))), 0.), 70.) * .3) * smoothstep(1., .75, r2) * (1. - uFocus * .4);
    }
  }
  vec2 o = p - uSpill.xy;
  c += vec3(.55, .2, .08) * uSpill.w * exp(-dot(o, o) / (uSpill.z * uSpill.z)) * .32;
  c *= 1. - box(p, uBox[0], uBoxSoft[0]); c *= 1. - box(p, uBox[1], uBoxSoft[1]);
  c *= mix(1., shade(vec3(p, 0.), 5.), .55);
  vec2 e = p / uView - .5;
  c *= 1. - dot(e, e) * .85;
  color = vec4(finish(c * uHush), 1.);
}`,
};

export const depth = {
  vertex: `in vec3 aPosition; uniform vec4 uShadowBox;
void main() { gl_Position = vec4((aPosition.xy + aPosition.z * vec2(.34, .5) - uShadowBox.xy) / uShadowBox.z, -aPosition.z / 1500., 1.); }`,
  fragment: 'void main() {}',
};

export const sway = `
vec2 breeze(vec2 uv, float t) {
  float up = clamp(1. - uv.y, 0., 1.), out_ = abs(uv.x - .5) * 2.;
  float gust = sin(t * .62) * .6 + sin(t * .97 + 1.7) * .4;
  return vec2(gust * .0075 * pow(up, 1.6) + .0016 * out_ * sin(t * 1.9 + uv.y * 17.), .0022 * out_ * sin(t * 1.3 + uv.x * 9. + uv.y * 5.));
}`;

export const paper = {
  vertex: camera + `
in vec3 aPosition, aNormal; in vec2 aUv; out vec3 vP, vN; out vec2 vUv;
void main() { vP = aPosition; vN = aNormal; vUv = aUv; gl_Position = project(aPosition); }`,
  fragment: optics + sway + `
uniform int uKind;         // 0 конверт, 1 письмо, 2 створка, 3 печать, 4 подкладка
uniform sampler2D uArt, uFoil, uTree;
uniform vec2 uSize, uTexel, uEye;
uniform vec3 uAcross;      // направление u
uniform vec4 uWindow;      // центр x, верх, половина ширины, высота
uniform vec3 uFrame;       // отступ, сгибы, складка
uniform float uOpen, uLit, uStar, uCrack, uPiece, uMute, uPress, uPacket;
uniform vec4 uTreeBox;     // центр x, низ, ширина, глубина
uniform vec4 uBall[34];
in vec3 vP, vN; in vec2 vUv; out vec4 color;

float arch(vec2 p, float grow) {
  p.x -= uWindow.x; float y = p.y - uWindow.y - uWindow.z, w = uWindow.z + grow;
  float d = y < 0. ? length(vec2(p.x, y)) - w : abs(p.x) - w;
  return max(d, p.y - uWindow.y - uWindow.w - grow);
}
float stroke(float d, float w, float aa) { return smoothstep(w + aa, w - aa, abs(d)); }
vec4 treeAt(vec2 uv, float lod) {
  if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return vec4(0.);
  return textureLod(uTree, uv, lod);
}

vec3 diorama(vec2 q) {
  vec3 ray = vec3((vP.xy - uCamera.xy) / (uCamera.z - vP.z) - uEye * .3, 1.);
  float depth = uTreeBox.w; vec2 far = q + ray.xy * depth;
  float lift = uWindow.y + uWindow.w;
  vec2 c = vec2(uWindow.x, uWindow.y + uWindow.w * .5);
  float lod = max(0., log2(864. / uTreeBox.z * fwidth(q.x)) - .35);
  // фон
  vec2 b = (far - c) / uWindow.w;
  float warm = exp(-dot(b * vec2(1.5, 1.), b * vec2(1.5, 1.)) * 5.);
  vec3 col = mix(vec3(.05, .006, .022), vec3(.25, .035, .06), warm * (.35 + .65 * uLit));
  col += vec3(.75, .32, .1) * warm * warm * uLit * .34;
  for (int i = 0; i < 15; i++) {
    float f = float(i); vec2 s = vec2(hash(vec2(f, 3.1)), hash(vec2(f, 7.7)));
    vec2 o = uWindow.xy + vec2((s.x * 2. - 1.) * uWindow.z * 1.15, s.y * uWindow.w * .82);
    float r = uWindow.z * (.05 + .085 * hash(vec2(f, 1.9)));
    float k = length(q + ray.xy * depth * (.95 + .5 * s.x) - o) / r;
    float disc = smoothstep(1., .86, k) * (.5 + .5 * smoothstep(.3, 1., k));
    col += mix(vec3(.9, .42, .13), vec3(.85, .13, .12), step(.68, s.y)) * disc * (.05 + .13 * uLit) * (.65 + .35 * sin(uTime * (.4 + s.x) + f));
  }
  // пол и отражение
  vec2 at = q + ray.xy * depth * .5;
  float ground = smoothstep(-.012, .05, (at.y - uTreeBox.y) / uWindow.w + .035);
  vec3 floor_ = mix(vec3(.11, .014, .03), vec3(.4, .12, .055), exp(-pow((at.x - uTreeBox.x) / uWindow.z, 2.) * 2.) * (.2 + .8 * uLit));
  col = mix(col, floor_, ground);
  vec2 tuv = vec2((at.x - uTreeBox.x) / uTreeBox.z + .5, 1. + (at.y - uTreeBox.y) / (uTreeBox.z * 4. / 3.));
  vec2 mir = vec2(tuv.x + (noise(vec2(q.x * .12, q.y * .5)) - .5) * .016, 2. - tuv.y * 1.0);
  vec4 back = treeAt(vec2(mir.x, 1. - (1. - mir.y) * 1.6), lod + 2.5);
  col = mix(col, back.rgb * (.25 + .75 * uLit), back.a * ground * .42 * exp(-max(tuv.y - 1., 0.) * 6.));
  col *= 1. - .75 * exp(-pow((tuv.x - .5) * 2.7, 2.) - pow((tuv.y - .985) * 22., 2.));
  // ёлка и шары
  vec2 uv = tuv - breeze(tuv, uTime);
  vec3 spark = vec3(0.); vec2 warp = vec2(0.);
  vec2 iso = vec2(uv.x, uv.y * 4. / 3.);
  for (int i = 0; i < 34; i++) {
    vec4 o = uBall[i]; vec2 e = iso - o.xy; float r = o.z;
    if (dot(e, e) > r * r * 4.) continue;
    float keep = 1. - smoothstep(r * 1.05, r * 1.75, length(e));
    float swing = o.w * keep; vec2 hook = e + vec2(0., r * 1.35);
    warp += vec2(-hook.y, hook.x) * swing;
    vec2 n2 = (e + vec2(-hook.y, hook.x) * swing) / r; float r2 = dot(n2, n2);
    if (r2 < 1.) {
      vec3 n = vec3(n2, sqrt(1. - r2)), m = reflect(vec3(ray.xy * .6, -1.), n);
      vec3 lamp = normalize(vec3(uTouch.xy - vP.xy, 380.));
      spark += (WARM * 1.1 * uTouch.w * pow(max(dot(m, lamp), 0.), 46.)
        + vec3(1., .62, .3) * uLit * .22 * pow(1. - n.z, 2.5) * (.6 + .4 * sin(uTime * 1.4 + float(i) * 2.))) * smoothstep(1., .8, r2);
    }
  }
  uv += vec2(warp.x, warp.y * .75);
  vec4 t = treeAt(uv, lod);
  float front = smoothstep(-.1, .06, uLit * 1.16 - (1. - tuv.y));
  vec3 tone = t.rgb;
  float bulb = smoothstep(.55, .9, tone.r) * smoothstep(.12, .4, tone.r - tone.b);
  vec3 dark = tone * vec3(.3, .22, .34) * (1. - bulb * .6);
  float pulse = .94 + .06 * sin(uTime * 1.1 + tuv.y * 6.);
  vec3 lit = tone * mix(vec3(1.), vec3(1.2, 1.06, .86), .7) * 1.12 * pulse + tone * tone * vec3(.35, .22, .08);
  float edge = abs(tuv.x - .5) / (.08 + .43 * tuv.y);
  lit *= 1.1 - .32 * edge * edge;
  vec3 tr = mix(dark, lit, front) + spark * t.a * (.35 + .65 * front);
  float topStar = smoothstep(.135, .11, tuv.y);
  tr = mix(tr, tone * (.42 + 1.05 * uStar), topStar);
  col = col * (1. - t.a) + tr;
  // снег
  for (int i = 0; i < 3; i++) {
    float f = float(i), size = uWindow.z / (3.2 - f * .6);
    vec2 s = (q + ray.xy * depth * (.4 - f * .17)) / size + vec2(sin(uTime * .3 + f) * .3, -uTime * (.1 + f * .035)) + f * 7.3;
    vec2 id = floor(s), g = fract(s) - .5; float h = hash(id + f * 13.);
    g -= (vec2(hash(id + 4.1), hash(id + 9.2)) - .5) * .7;
    col += vec3(1., .92, .82) * smoothstep(.035 + f * .012, .01, length(g)) * step(.45, h) * (.28 + .3 * uLit);
  }
  // стенки ниши
  if (arch(far, 0.) > 0.) {
    float lo = 0., hi = depth;
    for (int i = 0; i < 7; i++) { float m = (lo + hi) * .5; if (arch(q + ray.xy * m, 0.) > 0.) hi = m; else lo = m; }
    vec2 h = q + ray.xy * hi;
    float into = hi / depth;
    if (h.y < lift - 1.5) {
      vec3 wall = mix(vec3(.34, .06, .085), vec3(.12, .015, .035), into) * (.55 + .8 * uLit * smoothstep(0., .8, into));
      wall = mix(wall, vec3(.98, .72, .4) * .9, smoothstep(.045, .02, abs(into - .07)) * .8);
      col = wall;
    }
  }
  float rim = -arch(q, 0.);
  col *= .5 + .5 * smoothstep(0., uWindow.z * .22, rim + max(0., q.y - uWindow.y - uWindow.w * .6) * .1);
  return col;
}

void main() {
  vec3 view = normalize(uCamera - vP), n = normalize(vN);
  bool front = dot(n, view) > 0.;
  vec3 T = normalize(uAcross - n * dot(uAcross, n)), B = cross(n, T);
  float shadow = shade(vP + n * (front ? 2. : -2.), uKind == 3 ? 6. : uKind == 1 ? 5. : 2.5);
  if (!front) n = -n;
  vec3 c; float alpha = 1.;
  if (uKind == 4 || (uKind == 0 && !front)) {
    vec4 l = lining(vUv * uSize);
    c = material(l.rgb * .86, n, vP, l.a, .07, shadow);
    if (uKind == 4) c *= .34 + .5 * smoothstep(0., .5, vUv.y) * shadow;
  } else if (uKind == 0) {
    vec3 t = textureGrad(uArt, vUv, dFdx(vUv) * .8, dFdy(vUv) * .8).rgb;
    float foil = smoothstep(.22, .42, t.g) * smoothstep(1.12, 1.45, t.r / (t.b + .02));
    vec2 g = vec2(luma(texture(uArt, vUv + vec2(uTexel.x, 0.)).rgb) - luma(texture(uArt, vUv - vec2(uTexel.x, 0.)).rgb),
                  luma(texture(uArt, vUv + vec2(0., uTexel.y)).rgb) - luma(texture(uArt, vUv - vec2(0., uTexel.y)).rgb));
    vec2 w = vec2(luma(textureLod(uArt, vUv + vec2(uTexel.x * 4., 0.), 2.).rgb) - luma(textureLod(uArt, vUv - vec2(uTexel.x * 4., 0.), 2.).rgb),
                  luma(textureLod(uArt, vUv + vec2(0., uTexel.y * 4.), 2.).rgb) - luma(textureLod(uArt, vUv - vec2(0., uTexel.y * 4.), 2.).rgb));
    vec2 slope = (g * 1.1 + w * 2.2) * (1. - foil * .5);
    vec3 m = normalize(n + T * slope.x * 1.5 + B * slope.y * 1.5);
    vec2 fuv = vec2((vUv.x - .5) / .56 + .5, (vUv.y - .06) / .44);
    if (uPiece > .5 && all(greaterThan(fuv, vec2(0.))) && all(lessThan(fuv, vec2(1.)))) {
      float s = texture(uFoil, fuv).a, e = 1.6 / 512.;
      vec2 k = vec2(texture(uFoil, fuv + vec2(e, 0.)).a - texture(uFoil, fuv - vec2(e, 0.)).a, texture(uFoil, fuv + vec2(0., e * 2.)).a - texture(uFoil, fuv - vec2(0., e * 2.)).a);
      m = normalize(m + (T * k.x + B * k.y) * .55 + vec3(texture(uFoil, fuv).r - .5, .5 - texture(uFoil, fuv).g, 0.) * s * .7);
      foil = max(foil, s);
    }
    t = mix(t * vec3(.8, .74, .86), t * 1.12, foil);
    c = material(t, m, vP, foil * .8, .16, shadow);
    c += (t * .3 + GOLD * .12) * foil;
  } else if (uKind == 3) {
    float line = .53 + .05 * sin(vUv.x * 9. + 1.) + .07 * (noise(vec2(vUv.x * 11., 2.)) - .5) + .035 * (noise(vec2(vUv.x * 34., 5.)) - .5);
    float side = (line - vUv.y) * (uPiece > 1.5 ? -1. : 1.);
    vec4 t = texture(uArt, vUv); alpha = t.a;
    if (uPiece > .5) alpha *= smoothstep(-.004, .004, side);
    if (alpha < .01) discard;
    vec3 a = front ? t.rgb / max(t.a, .01) : vec3(.3, .02, .035);
    vec2 g = vec2(luma(textureLod(uArt, vUv + vec2(uTexel.x * 2., 0.), 1.).rgb) - luma(textureLod(uArt, vUv - vec2(uTexel.x * 2., 0.), 1.).rgb),
                  luma(textureLod(uArt, vUv + vec2(0., uTexel.y * 2.), 1.).rgb) - luma(textureLod(uArt, vUv - vec2(0., uTexel.y * 2.), 1.).rgb));
    vec2 o = vUv * 2. - 1.; float dome = smoothstep(.55, 1., length(o));
    vec3 m = normalize(n + T * (g.x * 1.7 + o.x * dome * .5) + B * (g.y * 1.7 + o.y * dome * .5));
    float foil = smoothstep(.24, .42, a.g) * smoothstep(1.2, 1.6, a.r / (a.b + .02));
    c = material(a * 1.08, m, vP, foil * .55, 1.1, shadow) + a * foil * .3;
    float hair = smoothstep(.022, .0, abs(side)) * uCrack;
    c = mix(c, uPiece > .5 ? vec3(.62, .06, .05) : vec3(.08, 0., .01), hair * .85);
    c += vec3(1., .5, .16) * hair * uPress * 1.5;
  } else {
    vec2 q = vUv * uSize; float aa = max(fwidth(q.x), fwidth(q.y)) * .75;
    float fibre = noise(q * vec2(.9, .35)) * .5 + noise(q * vec2(.23, 1.1)) * .3 + noise(q * 2.4) * .2;
    vec3 ivory = vec3(.94, .945, .925) * (.975 + .04 * fibre);
    vec3 m = normalize(n + T * (noise(q * 1.3) - .5) * .05 + B * (noise(q * 1.3 + 40.) - .5) * .05);
    float a = arch(q, 0.), foil = 0.;
    if (uKind == 2) {
      if (!front) {
        vec4 l = lining(q);
        foil = l.a; ivory = l.rgb * 1.15;
        float hem = stroke(a + 7., .7, aa); foil = max(foil * step(a, -10.), hem);
      } else foil = max(stroke(a + 9., .7, aa), stroke(a + 13., .4, aa) * .7);
      c = material(ivory, m, vP, foil, .01, shadow);
      if (!front) c += c * WARM * uLit * .5;
      c = mix(c, vec3(1., .9, .72) * (.7 + .3 * shadow), smoothstep(-2.2, -1., a) * .75);
    } else {
      vec2 e = min(q - uFrame.x, uSize - uFrame.x - q);
      if (front) {
        float hair = min(e.x, e.y);
        foil = max(stroke(hair, .55, aa) * .95, stroke(a - 7., .75, aa));
        foil = max(foil, stroke(a - 11.5, .4, aa) * .65);
        foil = max(foil, stroke(a, .5, aa) * (1. - uOpen));
      } else {
        vec2 s = q - vec2(uSize.x * .5, uSize.y * uPacket); s.y = -s.y;
        foil = smoothstep(aa, -aa, star8(s, uSize.x * .034));
        float ring = length(s) - uSize.x * .052; foil = max(foil, stroke(ring, .7, aa));
      }
      vec3 through = ivory * vec3(.44, .37, .28) * (1. - max(dot(m, normalize(KEY)), 0.) / .68) * (1. - foil);
      c = material(ivory * 1.05, m, vP, foil, .008, mix(shadow, 1., mix(.3, .66, uOpen))) + max(through, 0.);
      float unit = uSize.y / uFrame.y, bend = abs(fract(q.y / unit + .5) - .5) * unit;
      if (q.y > unit * .5 && q.y < uSize.y - unit * .5) c *= 1. - .16 * uFrame.z * exp(-bend * bend * .35) + .05 * uFrame.z * exp(-pow(bend - 3., 2.) * .4);
      if (front && uOpen > .001) {
        float glow = exp(-max(a, 0.) / (uWindow.z * .32)) * uOpen;
        c *= 1. + vec3(.1, .02, -.09) * glow * (.3 + .7 * uLit);
        float hole = smoothstep(aa, -aa, a);
        if (hole > 0.) c = mix(c, mix(diorama(q), vec3(1., .93, .78), smoothstep(-1.9, -.7, a) * .7), hole);
      }
      vec2 rim = min(q, uSize - q);
      c = mix(c, c * 1.12, smoothstep(1.4, .4, min(rim.x, rim.y)));
    }
  }
  color = vec4(finish(c * uMute) * alpha, alpha);
}`,
};

export const specks = {
  vertex: camera + `
uniform float uRatio;
layout(location = 0) in vec4 aPlace; layout(location = 1) in vec4 aTint; layout(location = 2) in vec2 aKind;
out vec4 vTint; flat out vec2 vKind;
void main() {
  gl_Position = project(aPlace.xyz); vTint = aTint; vKind = aKind;
  gl_PointSize = min(aPlace.w * uCamera.z / (uCamera.z - aPlace.z) * uRatio, 1000.);
}`,
  fragment: `
uniform vec4 uClip; uniform float uRatio, uExposure; uniform vec2 uView;
in vec4 vTint; flat in vec2 vKind; out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.; float r = length(p), a;
  if (vKind.x > 2.5) {
    vec2 q = vec2(gl_FragCoord.x, uView.y * uRatio - gl_FragCoord.y) / uRatio;
    float y = q.y - uClip.y - uClip.z, d = y < 0. ? length(vec2(q.x - uClip.x, y)) - uClip.z : abs(q.x - uClip.x) - uClip.z;
    if (max(d, q.y - uClip.y - uClip.w) > -1.5) discard;
  }
  float kind = mod(vKind.x, 3.);
  if (kind < .5) a = exp(-r * r * 26.) + .3 * exp(-r * r * 5.) * (1. - r);
  else if (kind < 1.5) {
    float c = cos(vKind.y), s = sin(vKind.y); vec2 q = abs(mat2(c, -s, s, c) * p), d = abs(vec2(q.x + q.y, q.x - q.y)) * .7071;
    a = exp(-r * r * 60.) + .22 * exp(-r * 5.) + (exp(-q.y * 85. - q.x * 3.4) + exp(-q.x * 85. - q.y * 3.4)) * .75 + (exp(-d.y * 95. - d.x * 7.) + exp(-d.x * 95. - d.y * 7.)) * .4;
    a *= smoothstep(1., .55, r);
  } else {
    float t = atan(p.y, p.x) + vKind.y, e = .62 + .2 * sin(t * 3. + vKind.y * 5.) + .1 * sin(t * 5.);
    a = smoothstep(e, e - .12, r) * vTint.a;
    vec3 c = vTint.rgb * (.65 + .9 * smoothstep(.3, -.6, p.x * cos(vKind.y) + p.y)) * uExposure;
    color = vec4(c * a, a); return;
  }
  color = vec4(vTint.rgb * a * vTint.a * smoothstep(1., .8, r) * uExposure, 0.);
}`,
};
