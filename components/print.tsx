"use client";

import {
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
    type CSSProperties,
    type ReactNode,
    type Ref,
} from "react";
import { Printed } from "../lib/context";
import { PRINT_FRAG, assemble } from "../lib/shader";
import { SEED, bleedScale, edgeContrast, edgeFrequency } from "../lib/texture";
import type { Texture } from "../lib/texture";

const MEMBERS = 16;

export type PrintHandle = {
    /** reprints one element's plate, or all */
    reprint: (el?: HTMLElement) => void;
    exportPng: (paper: string, background?: string) => Promise<Blob>;
    exportTexture: () => Promise<Blob>;
    inked: (x: number, y: number) => HTMLElement[];
};

// the canvas reads any CSS colour back as hex: https://html.spec.whatwg.org/multipage/canvas.html#fill-and-stroke-styles
function rgb(ctx: CanvasRenderingContext2D, colour: string) {
    ctx.fillStyle = colour;
    return [1, 3, 5].map((i) => parseInt(ctx.fillStyle.toString().slice(i, i + 2), 16) || 0);
}

function draw(ctx: CanvasRenderingContext2D, el: HTMLElement, box: DOMRect, dpr: number) {
    const cs = getComputedStyle(el);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { translate, rotate, scale, transform, transformOrigin } = cs;
    const user = el.style.transform;
    const props = ["translate", "rotate", "scale", "transform"] as const;
    const inline = props.map((p) => el.style[p]);
    for (const p of props) el.style[p] = "none";
    const e = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const t = range.getBoundingClientRect();
    props.forEach((p, i) => (el.style[p] = inline[i]));
    // CSS order: translate (% of the plate's box), rotate, scale, transform: https://drafts.csswg.org/css-transforms-2/#ctm
    const [tx = "0", ty = "0"] = translate === "none" ? [] : translate.split(" ");
    const px = (v: string, size: number) =>
        v.endsWith("%") ? (parseFloat(v) / 100) * size : parseFloat(v);
    const place = (edited: boolean) =>
        new DOMMatrix()
            .translate(px(tx, e.width), px(ty, e.height))
            .multiply(
                new DOMMatrix(
                    [
                        rotate !== "none" && `rotate(${rotate})`,
                        scale !== "none" && `scale(${scale.replace(" ", ",")})`,
                        edited && transform !== "none" && transform,
                    ]
                        .filter(Boolean)
                        .join(" "),
                ),
            );
    const matrix = place(true);
    const [ox, oy] = transformOrigin.split(" ").map(parseFloat);
    const x = e.left - box.left + ox;
    const y = e.top - box.top + oy;
    let paper = [1, 0, 0, 0, 1, 0];
    let zoom = 1;
    if (user) {
        const d = matrix.multiply(place(false).inverse());
        const det = d.a * d.d - d.b * d.c;
        zoom = Math.sqrt(Math.abs(det));
        const [ax, ay, bx, by] = [d.d / det, -d.c / det, -d.b / det, d.a / det];
        const snap = (v: number) => Math.round(v * dpr) / dpr;
        const [mx, my] = [x + snap(d.e), y + snap(d.f)];
        paper = [ax, ay, x - ax * mx - ay * my, bx, by, y - bx * mx - by * my];
    }
    ctx.translate(x, y);
    ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    ctx.translate(-x, -y);
    if (el instanceof HTMLCanvasElement) {
        ctx.drawImage(el, e.left - box.left, e.top - box.top, e.width, e.height);
        return { paper, zoom };
    }
    const shape = el.dataset.shape;
    if (shape) {
        ctx.translate(e.left - box.left, e.top - box.top);
        ctx.scale(e.width / 100, e.height / 100);
        ctx.fill(new Path2D(shape), "evenodd");
        return { paper, zoom };
    }
    const text = el.textContent ?? "";
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    const m = ctx.measureText(text);
    const content = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    ctx.fillText(
        text,
        t.left - box.left,
        t.top - box.top + (t.height - content) / 2 + m.fontBoundingBoxAscent,
    );
    return { paper, zoom };
}

function pngBlob(canvas: HTMLCanvasElement, error: string) {
    return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(error))), "image/png"),
    );
}

export default function Print({
    texture,
    seed = SEED,
    sheet,
    blend = "multiply",
    mixing = "multiply",
    ref,
    onPrint,
    className = "",
    children,
}: {
    texture: Texture;
    seed?: number;
    sheet?: [number, number];
    blend?: CSSProperties["mixBlendMode"];
    /** how inks overlap: a flat multiply, layered in print order, or opaque for a stronger top ink */
    mixing?: "multiply" | "layered" | "opaque";
    ref?: Ref<PrintHandle>;
    onPrint?: () => void;
    className?: string;
    children: ReactNode;
}) {
    const boxRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [printed, setPrinted] = useState(false);
    const latest = useRef({
        texture,
        onPrint,
        seed,
        sheet,
        mixing,
        size: [0, 0] as [number, number],
        reprint: (() => {}) as (el?: HTMLElement) => void,
        printNow: (() => {}) as (detail?: number) => void,
        surface: (() => {}) as (enabled: boolean) => void,
        inked: (() => []) as (x: number, y: number) => HTMLElement[],
    });

    useImperativeHandle(
        ref,
        () => ({
            reprint: (el?: HTMLElement) => latest.current.reprint(el),
            inked: (x: number, y: number) => latest.current.inked(x, y),
            exportTexture: async () => {
                latest.current.printNow(1);
                const source = canvasRef.current!;
                if (!source.dataset.ready) throw new Error("The print is not ready.");
                const output = document.createElement("canvas");
                output.width = source.width;
                output.height = source.height;
                try {
                    latest.current.surface(true);
                    output.getContext("2d")!.drawImage(source, 0, 0);
                } finally {
                    latest.current.surface(false);
                    latest.current.printNow();
                }
                return pngBlob(output, "Could not export texture.");
            },
            exportPng: async (paper: string, background?: string) => {
                await document.fonts.ready;
                latest.current.printNow();
                const source = canvasRef.current!;
                if (!source.width || !source.height || !source.dataset.ready)
                    throw new Error("The print is not ready.");
                const [sw, sh] = latest.current.size;
                const output = document.createElement("canvas");
                output.width = Math.round(sw);
                output.height = Math.round(sh);
                const ctx = output.getContext("2d")!;
                ctx.fillStyle = paper;
                ctx.fillRect(0, 0, output.width, output.height);
                if (background) {
                    const image = new Image();
                    image.src = background;
                    await image.decode();
                    ctx.drawImage(image, 0, 0, output.width, output.height);
                }
                latest.current.printNow(1);
                ctx.globalCompositeOperation = "multiply";
                ctx.drawImage(source, 0, 0);
                latest.current.printNow();
                return pngBlob(output, "Could not export this print.");
            },
        }),
        [],
    );

    useEffect(() => {
        const box = boxRef.current!;
        const canvas = canvasRef.current!;
        const gl = canvas.getContext("webgl2", {
            antialias: false,
            preserveDrawingBuffer: true,
        });
        const program = gl && assemble(gl, PRINT_FRAG);
        if (!gl || !program) return;
        let ready = false;
        const uniform = (name: string) => gl.getUniformLocation(program, name);
        const textures = [0, 1, 2, 3].map((i) => {
            const texture = gl.createTexture();
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, null);
            return texture;
        });
        const ctx = document.createElement("canvas").getContext("2d")!;
        const colours: number[][] = [];
        const hitMasks = [0, 1, 2, 3].map(() =>
            document.createElement("canvas").getContext("2d", { willReadFrequently: true })!,
        );
        let drums: [string, HTMLElement[]][] = [];
        const paperX = new Float32Array(4 * MEMBERS * 3);
        const paperY = new Float32Array(4 * MEMBERS * 3);
        const zooms = new Float32Array(4 * MEMBERS);
        const coverageValues = new Float32Array(4 * MEMBERS);
        let dirty: HTMLElement | "all" | null = null;
        let sw = 0;
        let sh = 0;

        const print = (fixed?: number) => {
            if (!ready) return;
            const { texture, seed, sheet, mixing } = latest.current;
            const elements = [...box.querySelectorAll<HTMLElement>("[data-plate]")];
            let plates: [string, HTMLElement[]][];
            if (elements.some((el) => el.dataset.ink !== undefined)) {
                plates = [0, 1, 2, 3].map((i) => {
                    const els = elements.filter((el) => Number(el.dataset.ink) === i);
                    return [els[0] ? getComputedStyle(els[0]).color : "#ffffff", els];
                });
            } else {
                const byColour = new Map<string, HTMLElement[]>();
                for (const el of elements) {
                    const c = getComputedStyle(el).color;
                    byColour.set(c, [...(byColour.get(c) ?? []), el]);
                }
                plates = [...byColour].slice(0, 4);
                if (!plates.length) return;
            }
            const r = box.getBoundingClientRect();
            if (!r.width || !r.height) return;
            sw = sheet ? sheet[0] : r.width;
            sh = sheet ? sheet[1] : r.height;
            latest.current.size = [sw, sh];
            const unit = sheet ? sw / r.width : 1;
            const maxDetail = Math.min(
                matchMedia("(pointer: coarse)").matches ? 3 : 5,
                Math.floor((gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(sw, sh)) * 4) / 4,
            );
            const detail =
                fixed ??
                (sheet
                    ? Math.min(
                          maxDetail,
                          Math.max(
                              1,
                              Math.ceil((box.offsetWidth * devicePixelRatio) / (sw / 4)) / 4,
                          ),
                      )
                    : Math.min(devicePixelRatio, 2));
            const w = Math.round(sw * detail);
            const h = Math.round(sh * detail);
            const only = dirty;
            dirty = null;
            const same = (a: HTMLElement[], b?: HTMLElement[]) =>
                a.length === b?.length && a.every((el, k) => el === b[k]);
            const all =
                only === "all" ||
                canvas.width !== w ||
                canvas.height !== h ||
                plates.length !== drums.length ||
                plates.some(([, els], i) => !same(els, drums[i][1]));
            drums = plates;
            if (all) {
                canvas.width = ctx.canvas.width = w;
                canvas.height = ctx.canvas.height = h;
                colours.length = plates.length;
                paperX.fill(0);
                paperY.fill(0);
                zooms.fill(1);
                coverageValues.fill(1);
            }
            plates.forEach(([colour, els], i) => {
                if (!all && !els.includes(only as HTMLElement)) return;
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, w, h);
                els.forEach((el, k) => {
                    const m = Math.min(k, MEMBERS - 1);
                    ctx.fillStyle = `rgb(255 ${Math.round((m * 255) / (MEMBERS - 1))} 0)`;
                    const { paper, zoom } = draw(ctx, el, r, unit * detail);
                    const j = i * MEMBERS + m;
                    paperX.set(paper.slice(0, 3), j * 3);
                    paperY.set(paper.slice(3), j * 3);
                    zooms[j] = zoom;
                    coverageValues[j] = Number(el.dataset.coverage ?? 100) / 100;
                });
                gl.activeTexture(gl.TEXTURE0 + i);
                gl.bindTexture(gl.TEXTURE_2D, textures[i]);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, ctx.canvas);
                colours[i] = rgb(ctx, colour);
                const mask = hitMasks[i];
                mask.canvas.width = Math.round(sw / 4);
                mask.canvas.height = Math.round(sh / 4);
                mask.drawImage(ctx.canvas, 0, 0, mask.canvas.width, mask.canvas.height);
            });
            const density = [0, 1, 2, 3].map(
                (i) => Number(plates[i]?.[1][0]?.dataset.plate ?? 0) / 100,
            );
            gl.uniform1i(uniform("count"), plates.length);
            gl.uniform1i(uniform("seed"), seed);
            gl.uniform1i(uniform("mixing"), { multiply: 0, layered: 1, opaque: 2 }[mixing]);
            gl.uniform1f(uniform("unit"), unit);
            gl.uniform1f(uniform("detail"), detail);
            gl.uniform2f(uniform("size"), w / detail, h / detail);
            gl.uniform1f(uniform("grain"), texture.grain / 100);
            gl.uniform1f(uniform("chips"), texture.chips / 100);
            gl.uniform1f(uniform("edge"), edgeFrequency(texture));
            gl.uniform1f(uniform("bleed"), bleedScale(texture));
            gl.uniform1f(uniform("contrast"), edgeContrast(texture));
            gl.uniform1f(uniform("spread"), texture.spread ?? 0);
            gl.uniform1f(uniform("banding"), (texture.banding ?? 0) / 100);
            gl.uniform1i(
                uniform("textureMode"),
                { fine: 0, soft: 1, screen: 2, classic: 3 }[texture.mode ?? "classic"],
            );
            gl.uniform1f(uniform("textureScale"), texture.scale ?? 1);
            gl.uniform1i(uniform("rounded"), texture.round ? 1 : 0);
            gl.uniform1f(uniform("mottle"), (texture.mottle ?? texture.grain) / 100);
            gl.uniform1f(uniform("overprint"), (texture.overprint ?? 0) / 100);
            gl.uniform1f(uniform("spacing"), texture.spacing ?? 4);
            gl.uniform4fv(uniform("density"), density);
            gl.uniform1iv(
                uniform("members"),
                [0, 1, 2, 3].map((i) => plates[i]?.[1].length ?? 0),
            );
            gl.uniform3fv(uniform("paperX"), paperX);
            gl.uniform3fv(uniform("paperY"), paperY);
            gl.uniform1fv(uniform("zoom"), zooms);
            gl.uniform1fv(uniform("coverageValues"), coverageValues);
            gl.uniform3fv(
                uniform("inks"),
                [0, 1, 2, 3].flatMap((i) => colours[i]?.map((v) => v / 255) ?? [1, 1, 1]),
            );
            gl.viewport(0, 0, w, h);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            canvas.dataset.ready = "true";
            setPrinted(true);
            latest.current.onPrint?.();
        };

        let frame = 0;
        let live = true;
        const reprint = (el?: HTMLElement) => {
            const only = el ?? "all";
            dirty = dirty === null || dirty === only ? only : "all";
            if (live && !frame)
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    print();
                });
        };
        latest.current.reprint = reprint;
        latest.current.printNow = (detail) => {
            dirty = "all";
            print(detail);
        };
        latest.current.inked = (x, y) => {
            if (dirty !== null) {
                cancelAnimationFrame(frame);
                frame = 0;
                print();
            }
            const bounds = box.getBoundingClientRect();
            if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom)
                return [];
            const mx = Math.floor(((x - bounds.left) * sw) / bounds.width / 4),
                my = Math.floor(((y - bounds.top) * sh) / bounds.height / 4);
            const hits: HTMLElement[] = [];
            drums.forEach(([, elements], i) => {
                if (!elements.length || Number(elements[0].dataset.plate) === 0) return;
                const { data } = hitMasks[i].getImageData(mx - 2, my - 2, 5, 5);
                let best = 0;
                for (let j = 4; j < data.length; j += 4) if (data[j] > data[best]) best = j;
                if (data[best] <= 64) return;
                const index = Math.round((data[best + 1] / data[best]) * (MEMBERS - 1));
                const hit = elements[Math.min(index, elements.length - 1)];
                if (Number(hit.dataset.coverage) > 0) hits.push(hit);
            });
            return hits.sort((a, b) =>
                a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1,
            );
        };
        latest.current.surface = (enabled) => {
            gl.uniform1i(uniform("surface"), enabled ? 1 : 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        const parallel = gl.getExtension("KHR_parallel_shader_compile");
        const begin = () => {
            if (!live) return;
            if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
                requestAnimationFrame(begin);
                return;
            }
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                console.error(gl.getProgramInfoLog(program));
                return;
            }
            gl.useProgram(program);
            [0, 1, 2, 3].forEach((i) => gl.uniform1i(uniform(`plate${i}`), i));
            ready = true;
            reprint();
        };
        begin();
        const all = () => reprint();
        document.fonts.ready.then(all);
        document.fonts.addEventListener("loadingdone", all);
        const observer = new ResizeObserver(all);
        observer.observe(box);
        return () => {
            live = false;
            cancelAnimationFrame(frame);
            observer.disconnect();
            document.fonts.removeEventListener("loadingdone", all);
            textures.forEach((texture) => gl.deleteTexture(texture));
            gl.getAttachedShaders(program)?.forEach((shader) => gl.deleteShader(shader));
            gl.deleteProgram(program);
        };
    }, []);

    useEffect(() => {
        latest.current = { ...latest.current, texture, onPrint, seed, sheet, mixing };
        latest.current.reprint();
    });

    return (
        <div ref={boxRef} className={className}>
            <Printed.Provider value={printed}>{children}</Printed.Provider>
            <canvas
                ref={canvasRef}
                aria-hidden
                style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    pointerEvents: "none",
                    mixBlendMode: blend,
                }}
            />
        </div>
    );
}
