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
const int FINE = 0, SCREEN = 2, CLASSIC = 3, MULTIPLY = 0, OPAQUE = 2;
const float SCATTER = 4.0;
uniform int count, seed, textureMode, surface, mixing, rounded;
uniform float textureScale, mottle, overprint, spacing;
uniform float unit, detail, grain, chips, edge, bleed, contrast, spread, banding;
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
float sharp(float alpha) { return clamp((alpha - 0.5) * contrast + 0.5, 0.0, 1.0); }
const vec3 TAPS[12] = vec3[12](
    vec3(0.204, 0.000, 0.920), vec3(-0.261, 0.239, 0.779), vec3(0.040, -0.455, 0.659),
    vec3(0.329, 0.429, 0.558), vec3(-0.603, -0.107, 0.472), vec3(0.571, -0.363, 0.400),
    vec3(-0.191, 0.711, 0.338), vec3(-0.364, -0.702, 0.287), vec3(0.791, 0.289, 0.243),
    vec3(-0.822, 0.339, 0.205), vec3(0.396, -0.847, 0.174), vec3(0.293, 0.934, 0.147)
);
float tap(sampler2D plate, vec2 uv, mat2 turned, int k) {
    return textureLod(plate, uv + turned * TAPS[k].xy / size, 0.0).r;
}
float peak(vec4 v) { return max(max(v.x, v.y), max(v.z, v.w)); }
float shade(vec4 a, vec4 b, vec4 c, float above) {
    vec4 limit = vec4(above * 0.875);
    return max(peak(a * step(a, limit)), max(peak(b * step(b, limit)), peak(c * step(c, limit))));
}
vec4 reached(vec4 v, float tone) { return clamp((v / max(tone, 0.001) - 1.0) * 8.0 + 1.0, 0.0, 1.0); }
float averaged(vec4 a, vec4 b, vec4 c) {
    vec4 wa = vec4(TAPS[0].z, TAPS[1].z, TAPS[2].z, TAPS[3].z);
    vec4 wb = vec4(TAPS[4].z, TAPS[5].z, TAPS[6].z, TAPS[7].z);
    vec4 wc = vec4(TAPS[8].z, TAPS[9].z, TAPS[10].z, TAPS[11].z);
    return (dot(wa, a) + dot(wb, b) + dot(wc, c)) / dot(wa + wb + wc, vec4(1.0));
}
float held(vec4 a, vec4 b, vec4 c, float tone) {
    return tone * min(1.0, 2.0 * averaged(reached(a, tone), reached(b, tone), reached(c, tone)));
}
float laid(sampler2D plate, vec2 at, int s) {
    vec2 uv = at * unit / size;
    if (spread <= 0.0) return sharp(textureLod(plate, uv, 0.0).r);
    float turn = risoNoise(int(gl_FragCoord.x), int(gl_FragCoord.y), s + 77) * 6.2831853;
    mat2 turned = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * spread;
    vec4 a = vec4(tap(plate, uv, turned, 0), tap(plate, uv, turned, 1), tap(plate, uv, turned, 2), tap(plate, uv, turned, 3));
    vec4 b = vec4(tap(plate, uv, turned, 4), tap(plate, uv, turned, 5), tap(plate, uv, turned, 6), tap(plate, uv, turned, 7));
    vec4 c = vec4(tap(plate, uv, turned, 8), tap(plate, uv, turned, 9), tap(plate, uv, turned, 10), tap(plate, uv, turned, 11));
    float tone = shade(a, b, c, 2.0);
    float most = held(a, b, c, tone);
    tone = shade(a, b, c, tone);
    most = max(most, held(a, b, c, tone));
    tone = shade(a, b, c, tone);
    return max(max(most, held(a, b, c, tone)), averaged(a, b, c));
}
float took(vec2 cell, mat2 pixel, int s, float soft) {
    float n = clamp(ceil(max(length(pixel[0]), length(pixel[1])) - 0.01), 1.0, 3.0);
    float sum = 0.0;
    for (int k = 0; k < 9; k++) {
        vec2 o = vec2(k % 3, k / 3);
        if (o.x < n && o.y < n) sum += risoTook(cell + pixel * ((o + 0.5) / n - 0.5), s, grain, chips, soft, ivec2(0));
    }
    return sum / (n * n);
}
float classic(sampler2D plate, int i, int j, int s, vec2 at, vec2 paper) {
    if (surface == 1) return risoTook(at * unit, s, grain, chips, 0.0, ivec2(0));
    vec2 q = paper * unit * vec2(edge, edge * 4.0 / 3.0);
    vec2 shift = (risoWobble(q, s, ivec2(0)) - 0.5) * bleed / unit;
    mat2 undo = mat2(paperX[j].x, paperY[j].x, paperX[j].y, paperY[j].y);
    if (undo != mat2(1.0)) shift = inverse(undo) * shift;
    float alpha = laid(plate, at + shift, s);
    if (alpha == 0.0) return 0.0;
    float soft = rounded == 1 ? 1.0 : clamp((zoom[j] - 1.0) * 2.0, 0.0, 1.0);
    mat2 pixel = mat2(paperX[j].x, paperY[j].x, paperX[j].y, paperY[j].y) / (detail * textureScale);
    return alpha * density[i] * coverageValues[j] * took(paper * unit / textureScale, pixel, s, soft);
}
float specked(ivec2 cell, int s) {
    return float(textureMode != FINE && risoNoise(cell.x, cell.y, s) < grain * 0.012);
}
float missed(vec2 p, int s) {
    if (spread <= 0.0) return max(risoChip(p, s, chips, ivec2(0), 0.0), specked(ivec2(floor(p)), s));
    float soft = 0.5 * spread / textureScale;
    ivec2 cell = ivec2(floor(p - 0.5));
    vec2 f = clamp((fract(p - 0.5) - 0.5) / soft + 0.5, 0.0, 1.0);
    float speck = mix(
        mix(specked(cell, s), specked(cell + ivec2(1, 0), s), f.x),
        mix(specked(cell + ivec2(0, 1), s), specked(cell + ivec2(1, 1), s), f.x),
        f.y
    );
    return 1.0 - (1.0 - risoChip(p, s, chips, ivec2(0), soft)) * (1.0 - speck);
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
    float alpha = laid(plate, at + shift, s);
    if (surface == 1) alpha = 1.0;
    vec2 p = paper * unit / textureScale;
    if (alpha > 0.0) alpha *= 1.0 - missed(p, s);
    if (alpha == 0.0) return 0.0;
    float cloud = risoSmooth(p / 25.0, s + 12, ivec2(0));
    float fine = risoNoise(int(floor(p.x)), int(floor(p.y)), s);
    float tone;
    if (textureMode == FINE) {
        float f = (risoSmooth(p * 0.62, s + 12, ivec2(0)) + 0.5 * risoSmooth(p * 1.24, s + 19, ivec2(0)) + 0.25 * risoSmooth(p * 2.48, s + 26, ivec2(0))) / 1.75;
        tone = clamp(f * grain * 4.5 + 1.0 - grain * 2.15, 0.0, 1.0);
    } else {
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
float pressed(sampler2D plate, int i, vec2 at) {
    float band = risoFractal(vec2(0.5, at.y * unit / 14.0), seed + i * 197 + 31, ivec2(0));
    return cover(plate, i, at) * (1.0 - banding * band);
}
vec3 decoded(vec3 v) {
    return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v));
}
vec3 encoded(vec3 v) {
    return mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v));
}
void main() {
    vec2 at = vec2(gl_FragCoord.x, size.y * detail - gl_FragCoord.y) / (unit * detail);
    if (surface == 1) { color = vec4(0.0, 0.0, 0.0, cover(plate0, 0, at)); return; }
    float c[4] = float[4](pressed(plate0, 0, at), 0.0, 0.0, 0.0);
    if (count > 1) c[1] = pressed(plate1, 1, at);
    if (count > 2) c[2] = pressed(plate2, 2, at);
    if (count > 3) c[3] = pressed(plate3, 3, at);
    vec3 page = vec3(1.0);
    float bare = 1.0;
    for (int i = 0; i < 4; i++) {
        if (i >= count) break;
        bare *= 1.0 - c[i];
        if (mixing == MULTIPLY) { page *= mix(vec3(1.0), inks[i], c[i]); continue; }
        vec3 ink = decoded(inks[i]);
        vec3 tint = pow(mix(vec3(1.0), pow(ink, vec3(1.0 / SCATTER)), c[i]), vec3(SCATTER));
        vec3 under = page;
        page *= tint;
        if (mixing == OPAQUE) page += 0.04 * (1.0 - under) * (1.0 - tint);
        page = mix(page, ink, (mixing == OPAQUE ? 0.06 : 0.03) * c[i]);
    }
    if (mixing != MULTIPLY) {
        page = encoded(page);
        bare = min(bare, min(page.r, min(page.g, page.b)));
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

export function assemble(gl: WebGL2RenderingContext, frag: string) {
    const program = gl.createProgram()!;
    for (const [type, src] of [
        [gl.VERTEX_SHADER, VERT],
        [gl.FRAGMENT_SHADER, frag],
    ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return program;
}

export function link(gl: WebGL2RenderingContext, frag: string) {
    const program = assemble(gl, frag);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    console.error(gl.getProgramInfoLog(program));
}
