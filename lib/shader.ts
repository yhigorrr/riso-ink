import { RISO_GLSL } from "./glsl";

export const VERT = `#version 300 es
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Up to four plates onto one sheet; at is in CSS px, unit is texture px per CSS px. */
export const PRINT_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D plate0, plate1, plate2, plate3;
const int FINE = 0, SCREEN = 2, CLASSIC = 3;
uniform int count, seed, textureMode, surface;
uniform float textureScale, mottle, overprint, spacing;
uniform float unit, detail, grain, chips, edge, bleed, contrast;
uniform vec4 density;
uniform vec3 inks[4];
uniform vec2 size;
uniform vec3 paperX[64], paperY[64];
uniform float zoom[64], coverageValues[64];
uniform int members[4];
out vec4 color;
${RISO_GLSL}
int member(sampler2D plate, vec2 at) {
    float r = bleed * 0.5 / unit;
    vec2 taps[5] = vec2[5](vec2(0.0), vec2(r, 0.0), vec2(-r, 0.0), vec2(0.0, r), vec2(0.0, -r));
    for (int t = 0; t < 5; t++) {
        vec2 rg = texture(plate, (at + taps[t]) * unit / size).rg;
        if (rg.r > 0.05) return int(floor(rg.g / rg.r * 15.0 + 0.5));
    }
    return 0;
}
float classic(sampler2D plate, int i, int j, int s, vec2 at, vec2 paper) {
    if (surface == 1) return risoTook(at * unit, s, grain, chips, 0.0, ivec2(0));
    vec2 q = paper * unit * vec2(edge, edge * 4.0 / 3.0);
    vec2 shift = (risoWobble(q, s, ivec2(0)) - 0.5) * bleed / unit;
    mat2 undo = mat2(paperX[j].x, paperY[j].x, paperX[j].y, paperY[j].y);
    if (undo != mat2(1.0)) shift = inverse(undo) * shift;
    float alpha = texture(plate, (at + shift) * unit / size).r;
    alpha = clamp((alpha - 0.5) * contrast + 0.5, 0.0, 1.0);
    if (alpha == 0.0) return 0.0;
    float soft = clamp((zoom[j] - 1.0) * 2.0, 0.0, 1.0);
    return alpha * density[i] * coverageValues[j] * risoTook(paper * unit, s, grain, chips, soft, ivec2(0));
}
float cover(sampler2D plate, int i, vec2 at) {
    if (members[i] == 0 && surface == 0) return 0.0;
    int s = seed + i * 197;
    int j = i * 16 + (members[i] > 1 ? min(member(plate, at), members[i] - 1) : 0);
    vec3 h = vec3(at, 1.0);
    vec2 paper = vec2(dot(paperX[j], h), dot(paperY[j], h));
    if (textureMode == CLASSIC) return classic(plate, i, j, s, at, paper);
    paper /= max(vec2(length(paperX[j].xy), length(paperY[j].xy)), vec2(0.001));
    if (surface == 1) paper = at;
    vec2 q = paper * unit * vec2(edge, edge * 4.0 / 3.0);
    vec2 shift = (risoWobble(q, s, ivec2(0)) - 0.5) * bleed / unit;
    mat2 undo = mat2(paperX[j].x, paperY[j].x, paperX[j].y, paperY[j].y);
    if (undo != mat2(1.0)) {
        mat2 forward = inverse(undo);
        shift = mat2(normalize(forward[0]), normalize(forward[1])) * shift;
    }
    float alpha = texture(plate, (at + shift) * unit / size).r;
    alpha = clamp((alpha - 0.5) * contrast + 0.5, 0.0, 1.0);
    if (surface == 1) alpha = 1.0;
    vec2 p = paper * unit / textureScale;
    if (alpha == 0.0 || risoChipped(p, s, chips, ivec2(0))) return 0.0;
    float cloud = risoSmooth(p / 25.0, s + 12, ivec2(0));
    float fine = risoNoise(int(floor(p.x)), int(floor(p.y)), s);
    float tone;
    if (textureMode == FINE) {
        float f = (risoSmooth(p * 0.62, s + 12, ivec2(0)) + 0.5 * risoSmooth(p * 1.24, s + 19, ivec2(0)) + 0.25 * risoSmooth(p * 2.48, s + 26, ivec2(0))) / 1.75;
        tone = clamp(f * grain * 4.5 + 1.0 - grain * 2.15, 0.0, 1.0);
    } else {
        if (fine < grain * 0.012) return 0.0;
        tone = 1.0 - grain * 0.35 * fine;
    }
    float coverage = (surface == 1 ? 1.0 : density[i] * coverageValues[j]) * tone * (1.0 - mottle * 0.5 * cloud);
    if (textureMode == SCREEN) {
        float a = float(i == 0 ? 15 : i == 1 ? 75 : i == 2 ? 45 : 0) * 0.01745329252;
        vec2 screen = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / spacing;
        float radius = sqrt(coverage / 3.14159265);
        return alpha * clamp((radius - length(fract(screen) - 0.5)) * spacing + 0.5, 0.0, 1.0);
    }
    float base = 0.94 - overprint * 0.45;
    return alpha * (1.0 - (1.0 - coverage * base) * (1.0 - coverage * overprint));
}
void main() {
    vec2 at = vec2(gl_FragCoord.x, size.y * detail - gl_FragCoord.y) / (unit * detail);
    if (surface == 1) { color = vec4(0.0, 0.0, 0.0, cover(plate0, 0, at)); return; }
    float c[4] = float[4](cover(plate0, 0, at), 0.0, 0.0, 0.0);
    if (count > 1) c[1] = cover(plate1, 1, at);
    if (count > 2) c[2] = cover(plate2, 2, at);
    if (count > 3) c[3] = cover(plate3, 3, at);
    vec3 page = vec3(1.0);
    float bare = 1.0;
    for (int i = 0; i < 4; i++) {
        if (i >= count) break;
        page *= mix(vec3(1.0), inks[i], c[i]);
        bare *= 1.0 - c[i];
    }
    color = vec4(page - bare, 1.0 - bare);
}`;

/** A wrapping tile for HTML: the grain as alpha, or the edge wobble in red and green. */
export const TILE_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform int seed, wobble;
uniform float scale, grain, chips;
uniform vec2 freq;
uniform ivec2 tile, cells;
out vec4 color;
${RISO_GLSL}
void main() {
    vec2 at = vec2(gl_FragCoord.x, float(tile.y) * scale - gl_FragCoord.y) / scale;
    color = wobble == 1
        ? vec4(risoWobble(at * freq, seed, cells), 0.0, 1.0)
        : vec4(0.0, 0.0, 0.0, risoTook(at, seed, grain, chips, 0.0, tile));
}`;

export function link(gl: WebGL2RenderingContext, frag: string) {
    const program = gl.createProgram()!;
    for (const [type, src] of [
        [gl.VERTEX_SHADER, VERT],
        [gl.FRAGMENT_SHADER, frag],
    ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    console.error(gl.getProgramInfoLog(program));
}
