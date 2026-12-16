import { TILE_FRAG, link } from "./shader";
import { edgeFrequency, type Texture } from "./texture";

/** px; every noise lattice wraps at this size, so a tile has no seam */
export const TILE = [650, 975];

const tiles = new Map<string, Promise<string | null>>();
let press: { gl: WebGL2RenderingContext; program: WebGLProgram } | null | undefined;
let last: Promise<unknown> = Promise.resolve();

function tile(
    key: string,
    scale: number,
    set: (gl: WebGL2RenderingContext, program: WebGLProgram) => void,
) {
    const cached = tiles.get(key);
    if (cached) return cached;
    if (press === undefined) {
        const gl = document.createElement("canvas").getContext("webgl2", { antialias: false });
        const program = gl && link(gl, TILE_FRAG);
        press = gl && program ? { gl, program } : null;
    }
    if (!press) return Promise.resolve(null);
    const { gl, program } = press;
    const canvas = gl.canvas as HTMLCanvasElement;
    const made = last.then(
        () =>
            new Promise<string | null>((resolve) => {
                canvas.width = TILE[0] * scale;
                canvas.height = TILE[1] * scale;
                gl.useProgram(program);
                gl.uniform1f(gl.getUniformLocation(program, "scale"), scale);
                gl.uniform2i(gl.getUniformLocation(program, "tile"), TILE[0], TILE[1]);
                set(gl, program);
                gl.viewport(0, 0, canvas.width, canvas.height);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                canvas.toBlob((blob) => {
                    if (!blob) return resolve(null);
                    const url = URL.createObjectURL(blob);
                    const image = new Image();
                    image.src = url;
                    image.decode().then(
                        () => resolve(url),
                        () => resolve(null),
                    );
                });
            }),
    );
    last = made;
    tiles.set(key, made);
    return made;
}

/** The grain and chips as a mask: a blob URL, or null without WebGL2. */
export function grainTile(texture: Texture, seed: number) {
    return tile(
        `grain/${texture.grain}/${texture.chips}/${seed}`,
        Math.min(devicePixelRatio, 2),
        (gl, program) => {
            gl.uniform1i(gl.getUniformLocation(program, "wobble"), 0);
            gl.uniform1i(gl.getUniformLocation(program, "seed"), seed);
            gl.uniform1f(gl.getUniformLocation(program, "grain"), texture.grain / 100);
            gl.uniform1f(gl.getUniformLocation(program, "chips"), texture.chips / 100);
        },
    );
}

/** The edge wobble as a displacement map, red across, green down: a blob URL, or null without WebGL2. */
export function wobbleTile(texture: Texture, seed: number) {
    const edge = edgeFrequency(texture);
    const cells = [
        Math.max(1, Math.round(TILE[0] * edge)),
        Math.max(1, Math.round((TILE[1] * edge * 4) / 3)),
    ];
    return tile(`wobble/${texture.edgeSize}/${seed}`, 1, (gl, program) => {
        gl.uniform1i(gl.getUniformLocation(program, "wobble"), 1);
        gl.uniform1i(gl.getUniformLocation(program, "seed"), seed);
        gl.uniform2f(
            gl.getUniformLocation(program, "freq"),
            cells[0] / TILE[0],
            cells[1] / TILE[1],
        );
        gl.uniform2i(gl.getUniformLocation(program, "cells"), cells[0], cells[1]);
    });
}
