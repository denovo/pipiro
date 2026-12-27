#version 300 es
precision highp float;

uniform vec2 resolution;
uniform float time;
uniform int scene;
uniform vec4 tint;
uniform vec3 drops[14];
uniform sampler2D previous;
uniform float fade;
out vec4 pixel;

const float TAU = 6.28318530718;
const vec3 ink = vec3(.037, .012, .125);
const vec3 cream = vec3(1., .91, .57);
const vec3 poppy = vec3(1., .12, .055);
const vec3 acid = vec3(.97, 1., .15);
const vec3 pink = vec3(1., .045, .49);
const vec3 pool = vec3(.02, .90, .85);

mat2 turn(float a) {
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}

// Oil on a projector plate. Two independently drifting sheets of dye refract
// each other. The narrow bands at their boundaries act like a lit meniscus.
vec3 projector(vec2 p) {
  vec2 q = p + .086 * sin(7. * p.yx + vec2(time, -.83 * time));
  q += .038 * sin(13. * q.yx + 4. * q + .69 * time);
  float oil = 0.;
  for (int i = 0; i < 9; ++i) {
    vec2 d = q - drops[i].xy;
    oil += drops[i].z / (.003 + dot(d, d));
  }
  float depth = log(.12 + oil);
  float dye = sin(8. * q.x + 2. * depth + .6 * time)
            + cos(9. * q.y - 1.4 * depth - time);
  float rim = depth + .22 * dye;
  vec3 light = mix(vec3(.09, .025, .36), vec3(.01, .37, .86), smoothstep(-1.4, .4, dye));
  light = mix(light, pool, smoothstep(.42, 1.2, dye));
  light = mix(light, vec3(.36, .01, .31), smoothstep(-.34, -.09, rim));
  light = mix(light, pink, smoothstep(-.08, .04, rim));
  light = mix(light, poppy, smoothstep(.12, .54, rim + .25 * dye));
  light = mix(light, vec3(1., .51, .015), smoothstep(.47, .73, rim));
  light = mix(light, cream, smoothstep(.75, 1.35, rim));
  light += vec3(.68, .48, .13) * exp(-45. * abs(rim - .08));
  light += vec3(.17, .48, .55) * exp(-37. * abs(rim + .18));
  // Small trapped droplets drift along the larger pools of dye.
  vec2 film = q * 8. + .19 * time;
  vec2 cell = floor(film);
  float seed = fract(52.982 * fract(dot(cell, vec2(.06711, .00584))));
  vec2 centre = .5 + .25 * sin(vec2(13., 29.) * seed + .63 * time);
  float bead = length(fract(film) - centre) - .16 * seed * seed;
  float mask = smoothstep(.35, .85, seed) * smoothstep(.13, .46, abs(rim));
  light = mix(light, light.brg, mask * .63 * (1. - smoothstep(-.025, .025, bead)));
  light += mask * vec3(.63, .58, .27) * exp(-47. * abs(bead));
  return light;
}

// A halftone screen buckles like a sheet of fabric. Sample the wave at the
// centre of each cell so every dot keeps a clean, antialiased edge.
vec3 halftone(vec2 p) {
  vec2 q = turn(.28 + .14 * sin(.7 * time)) * p;
  q += .047 * sin(7. * q.yx + vec2(.9, -1.2) * time);
  q *= 35.;
  vec2 cell = floor(q) + .5;
  float wave = sin(.31 * cell.y + .25 * cell.x - time * 1.65)
             + cos(.45 * length(cell - 9. * vec2(sin(time), cos(.73 * time))) + time);
  float radius = .285 + .13 * wave;
  float d = length(q - cell) - radius;
  float aa = .65 * length(fwidth(q));
  vec3 dye = mix(pool, vec3(.35, .11, 1.), smoothstep(-1.6, -.15, wave));
  dye = mix(dye, pink, smoothstep(-.2, .78, wave));
  dye = mix(dye, cream, smoothstep(.8, 2., wave));
  return mix(ink + .12 * dye, dye, 1. - smoothstep(-aa, aa, d));
}

vec3 vortex(vec2 p) {
  p -= vec2(.17 * cos(.68 * time), .19 * sin(.87 * time));
  float r = max(length(p), .001);
  float a = atan(p.y, p.x);
  float depth = log(r + .025);
  float phase = 7. * a + 15. * depth - 1.85 * time
              + 1.12 * sin(3. * a - 5. * r + time);
  float fold = .5 + .5 * cos(phase);
  float hue = .5 + .5 * sin(2. * a + 4. * depth + time);
  vec3 ribbon = mix(vec3(.37, .065, .98), pink, hue);
  ribbon = mix(ribbon, vec3(1., .56, .025), smoothstep(.52, .88, fold));
  ribbon = mix(ribbon, cream, smoothstep(.89, .99, fold));
  vec3 light = mix(ink, ribbon, smoothstep(.06, .42, fold));
  float width = max(.024, fwidth(fold));
  light += vec3(.16, .7, .85) * (.024 / width) * (1. - smoothstep(0., width, abs(fold - .18)));
  return mix(ink, light, smoothstep(.02, .24, r));
}

// Summing the contributions before thresholding lets wax stretch into necks,
// merge and split without the hard intersections of overlapping circles.
vec3 lava(vec2 p) {
  p.x += .027 * sin(7. * p.y + time);
  float wax = 0.;
  for (int i = 0; i < 14; ++i) {
    vec2 d = p - drops[i].xy;
    d.y *= .84;
    float v = drops[i].z / (drops[i].z + dot(d, d));
    wax += v * v;
  }
  vec3 glass = mix(vec3(.065, .012, .18), vec3(.39, .015, .51), .5 + .5 * cos(p.x * 11. + time));
  glass += vec3(.69, .025, .06) * smoothstep(.035, .31, wax);
  vec3 glow = mix(poppy, vec3(1., .64, .012), smoothstep(.24, .75, wax));
  glow = mix(glow, acid, smoothstep(.74, 1.47, wax));
  glow += vec3(.18, .6, .18) * exp(-29. * abs(wax - .305));
  return mix(glass, glow, smoothstep(.274, .30, wax));
}

// A continuous lens bends a two-colour checkerboard, op-art print style.
vec3 lens(vec2 p) {
  vec2 q = turn(.38) * p;
  vec2 centre = .24 * vec2(sin(.75 * time), cos(.89 * time));
  vec2 d = q - centre;
  float bulge = exp(-10. * dot(d, d));
  q -= .76 * d * bulge;
  q += .042 * sin(q.yx * 11. + vec2(time, -time));
  vec2 grid = cos(TAU * 6.5 * q);
  vec2 edge = max(fwidth(grid) * .6, vec2(.001));
  vec2 band = smoothstep(-edge, edge, grid);
  float tile = mix(band.x, 1. - band.x, band.y);
  vec3 paper = mix(pool, cream, .5 + .5 * sin(9. * q.y + .6 * time));
  return mix(mix(ink, vec3(.23, .025, .51), bulge), paper, tile);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = (gl_FragCoord.xy - .5 * resolution) / max(resolution.x, resolution.y);
  vec3 light;
  if (scene == 0) light = projector(p);
  else if (scene == 1) light = halftone(p);
  else if (scene == 2) light = lava(p);
  else if (scene == 3) light = vortex(p);
  else light = lens(p);

  light = mix(light, tint.rgb * max(light.r, max(light.g, light.b)), tint.a);
  // Leave a darker pool behind the board so bright colours frame the tiles.
  light *= .63 + .37 * smoothstep(.08, .43, length(p));
  if (fade < 1.) {
    vec2 ratio = resolution / vec2(textureSize(previous, 0));
    vec2 from = (uv - .5) * ratio / max(ratio.x, ratio.y) / (1. + .05 * fade) + .5;
    light = mix(texture(previous, from).rgb, light, smoothstep(0., 1., fade));
  }
  pixel = vec4(light, 1.);
}
