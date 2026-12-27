import { rgb } from 'd3';
import fragment from './light-show.frag?raw';

const vertex = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(corner, 0., 1.);
}`;

function programFor(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Light show unavailable:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

// Only the centres move. Compute their orbits once per frame, not once per pixel.
function moveDrops(drops, scene, t) {
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, b = i * 4.7;
    const radius = .051 + .066 * (.5 + .5 * Math.sin(i * 7.9 + .4 * t));
    if (scene === 0) {
      drops[i * 3] = .42 * Math.sin(a + t * (.43 + i * .04));
      drops[i * 3 + 1] = .43 * Math.cos(b - t * (.75 - i * .037));
    } else {
      drops[i * 3] = .38 * Math.cos(a) + .065 * Math.sin(t + b);
      drops[i * 3 + 1] = .56 * Math.sin(i * 1.74 + t * (.38 + .025 * i));
    }
    drops[i * 3 + 2] = radius * radius;
  }
}

export function lightShow(canvas) {
  // The drawing buffer and the snapshot texture must both have an alpha channel.
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
  if (!gl) return null;
  const program = programFor(gl);
  if (!program) return null;
  gl.useProgram(program);
  const uniform = name => gl.getUniformLocation(program, name);
  const size = uniform('resolution'), clock = uniform('time'), style = uniform('scene');
  const tint = uniform('tint'), blend = uniform('fade'), positions = uniform('drops[0]');
  const drops = new Float32Array(14 * 3);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  return {
    theme(color, custom) {
      const { r, g, b } = rgb(color);
      gl.uniform4f(tint, r / 255, g / 255, b / 255, custom ? .46 : .12);
    },
    draw(index, time, fade) {
      const scene = index % 5;
      if (scene === 0 || scene === 2) {
        moveDrops(drops, scene, time);
        gl.uniform3fv(positions, drops);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(clock, time);
      gl.uniform1i(style, scene);
      gl.uniform1f(blend, fade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    snapshot() {
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, canvas.width, canvas.height, 0);
    },
  };
}
