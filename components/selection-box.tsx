"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import type { Texture } from "../lib/texture";
import Ink from "./ink";

const INK: Texture = { grain: 0, chips: 0, edgeSize: 32, bleed: 14 };
const PLACED: CSSProperties = {
    position: "absolute",
    top: 0,
    left: 0,
    transformOrigin: "0 0",
    pointerEvents: "none",
};
const CENTRED = { x: 10, y: 10, textAnchor: "middle", dominantBaseline: "central" } as const;

const STILL = [
    { at: "", length: "100cqw" },
    { at: "translate(100cqw) rotate(90deg)", length: "100cqh" },
    { at: "translate(100cqw, 100cqh) rotate(180deg)", length: "100cqw" },
    { at: "translate(0, 100cqh) rotate(270deg)", length: "100cqh" },
];

/** A selection frame: an edge from each corner, a badge before the first. */
export default function SelectionBox({
    corners,
    color = "currentColor",
    square = 16,
    punch = square / 4,
    badge,
    badgeColor = color,
    glyphColor,
    glyphClassName,
}: {
    /** nw, ne, sw, se in px; without them the frame goes around the parent, which must be a size container */
    corners?: number[][];
    color?: string;
    /** px, at each corner */
    square?: number;
    /** px, the radius of the hole in each square */
    punch?: number;
    /** a string is a glyph on a disc */
    badge?: ReactNode;
    badgeColor?: string;
    /** without one, the glyph is cut out of the disc */
    glyphColor?: string;
    glyphClassName?: string;
}) {
    const cut = `cut-${useId().replace(/[^\w-]/g, "")}`;
    const edges = corners
        ? [
              [0, 1],
              [1, 3],
              [3, 2],
              [2, 0],
          ].map(([a, b]) => {
              const [from, to] = [corners[a], corners[b]];
              return {
                  at: `translate(${from[0]}px, ${from[1]}px) rotate(${Math.atan2(to[1] - from[1], to[0] - from[0])}rad)`,
                  length: `${Math.hypot(to[0] - from[0], to[1] - from[1])}px`,
              };
          })
        : STILL;
    const before = `${edges[0].at} translate(-22px) translate(-50%, -50%)`;
    return (
        <>
            {edges.map(({ at, length }, i) => (
                <Ink
                    key={i}
                    html
                    texture={INK}
                    color={color}
                    blend="normal"
                    style={{
                        ...PLACED,
                        width: `calc(${length} + 8px)`,
                        transform: `${at} translate(-8px, -8px)`,
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            height: 16,
                            paddingRight: 8,
                        }}
                    >
                        <div
                            style={{
                                flex: "none",
                                width: square,
                                height: square,
                                margin: `0 ${(16 - square) / 2}px`,
                                background: "currentColor",
                                mask: `radial-gradient(circle, transparent ${punch}px, #000 ${punch + 0.5}px)`,
                            }}
                        />
                        <div style={{ flexGrow: 1, height: 2, background: "currentColor" }} />
                    </div>
                </Ink>
            ))}
            {badge && (
                <Ink
                    html
                    texture={INK}
                    color={badgeColor}
                    blend="normal"
                    style={{ ...PLACED, transform: before }}
                >
                    {typeof badge === "string" ? (
                        <svg
                            viewBox="0 0 20 20"
                            width="20"
                            height="20"
                            display="block"
                            className={glyphClassName}
                        >
                            {!glyphColor && (
                                <mask id={cut}>
                                    <rect width="20" height="20" fill="#fff" />
                                    <text {...CENTRED} stroke="#000" strokeWidth="0.6">
                                        {badge}
                                    </text>
                                </mask>
                            )}
                            <circle
                                cx="10"
                                cy="10"
                                r="10"
                                fill="currentColor"
                                mask={glyphColor ? undefined : `url(#${cut})`}
                            />
                        </svg>
                    ) : (
                        badge
                    )}
                </Ink>
            )}
            {typeof badge === "string" && glyphColor && (
                <Ink
                    html
                    texture={INK}
                    color={glyphColor}
                    blend="normal"
                    style={{ ...PLACED, transform: before }}
                >
                    <svg
                        viewBox="0 0 20 20"
                        width="20"
                        height="20"
                        display="block"
                        className={glyphClassName}
                    >
                        <text {...CENTRED} fill="currentColor">
                            {badge}
                        </text>
                    </svg>
                </Ink>
            )}
        </>
    );
}
