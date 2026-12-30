/** The ink itself, for any GLSL ES 3.0 shader; a tile of 0 is unwrapped. */
export const RISO_GLSL = /* glsl */ `
int risoWrap(int v, int p) { return p > 0 ? ((v % p) + p) % p : v; }
float risoNoise(int x, int y, int s) {
    uint n = uint(x ^ s) * 374761393u ^ uint(y) * 668265263u;
    n = (n ^ (n >> 13u)) * 1274126177u;
    return float(n ^ (n >> 16u)) / 4294967295.0;
}
float risoSmooth(vec2 p, int s, ivec2 per) {
    vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
    int x0 = risoWrap(int(i.x), per.x), x1 = risoWrap(int(i.x) + 1, per.x);
    int y0 = risoWrap(int(i.y), per.y), y1 = risoWrap(int(i.y) + 1, per.y);
    return mix(mix(risoNoise(x0, y0, s), risoNoise(x1, y0, s), u.x),
               mix(risoNoise(x0, y1, s), risoNoise(x1, y1, s), u.x), u.y);
}
float risoFractal(vec2 p, int s, ivec2 per) {
    return (risoSmooth(p, s, per) + 0.5 * risoSmooth(p * 2.0, s + 7, per * 2)) / 1.5;
}
vec2 risoWobble(vec2 q, int s, ivec2 per) {
    return vec2(risoFractal(q, s + 54, per), risoFractal(q, s + 55, per));
}
float risoChip(vec2 p, int s, float chips, ivec2 tile, float soft) {
    if (chips <= 0.0) return 0.0;
    ivec2 c = ivec2(floor(p / 13.0));
    ivec2 w = ivec2(risoWrap(c.x, tile.x / 13), risoWrap(c.y, tile.y / 13));
    if (risoNoise(w.x, w.y, s + 940) >= chips) return 0.0;
    vec2 centre = vec2(c) * 13.0 + 4.0 + vec2(risoNoise(w.x, w.y, s + 941), risoNoise(w.x, w.y, s + 942)) * 5.0;
    float r = 1.0 + risoNoise(w.x, w.y, s + 943) * 2.3;
    vec2 d = p - centre;
    d.y /= 0.45 + risoNoise(w.x, w.y, s + 944) * 0.5;
    float reach = r * r * (0.55 + risoSmooth(p * 0.8, s + 945, ivec2(vec2(tile) * 0.8)));
    if (soft <= 0.0) return float(dot(d, d) < reach);
    return 1.0 - smoothstep(sqrt(reach) - soft, sqrt(reach) + soft, length(d));
}
bool risoChipped(vec2 p, int s, float chips, ivec2 tile) {
    return risoChip(p, s, chips, tile, 0.0) > 0.5;
}
float risoTook(vec2 paper, int s, float grain, float chips, float soft, ivec2 tile) {
    vec2 p = floor(paper);
    float fine = risoNoise(risoWrap(int(p.x), tile.x), risoWrap(int(p.y), tile.y), s);
    bool hole = fine < grain * 0.055;
    if (soft > 0.0) {
        vec2 f = paper - p - 0.5;
        hole = hole && mix(max(abs(f.x), abs(f.y)), length(f), soft) < mix(0.5, 0.564, soft);
        float tone = clamp(0.5 + (risoSmooth(paper - 0.5, s, ivec2(0)) - 0.5) * 1.6, 0.0, 1.0);
        fine = mix(fine, tone, soft);
        p = mix(p, paper - 0.5, soft);
    }
    if (hole || risoChipped(p, s, chips, tile)) return 0.0;
    return max(0.0, 1.0 - grain * (0.5 * fine + 0.38 * risoSmooth(p / 25.0, s + 12, tile / 25)));
}
`;
