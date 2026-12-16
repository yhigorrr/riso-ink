"use client";

import {
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
    type CSSProperties,
    type HTMLAttributes,
    type ReactNode,
} from "react";
import { Printed } from "../lib/context";
import { SEED, TEXTURES, bleedScale, edgeContrast, type Texture } from "../lib/texture";
import { TILE, grainTile, wobbleTile } from "../lib/tiles";

export type Shared = {
    color?: string;
    /** 0-100: how much ink took */
    density?: number;
    className?: string;
    style?: CSSProperties;
    children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, "color" | "id" | "slot" | "className" | "style" | "children">;

export type OnPage = {
    texture?: Texture | keyof typeof TEXTURES;
    seed?: number;
    blend?: CSSProperties["mixBlendMode"];
    as?: "div" | "span";
    /** px or a CSS length beyond the element that its children spill into */
    room?: number | string;
};

export type InPrint = {
    slot?: number;
    coverage?: number;
    /** an even-odd SVG path in a 100 x 100 box */
    shape?: string;
    id?: string;
};

function Plate({
    color,
    density = 100,
    className,
    style,
    children,
    slot,
    coverage = 100,
    shape,
    id,
    ...rest
}: Shared & InPrint) {
    const printed = useContext(Printed);
    return (
        <span
            {...rest}
            data-element={id}
            data-ink={slot}
            data-coverage={coverage}
            data-plate={density}
            data-shape={shape}
            className={className}
            style={{
                whiteSpace: "nowrap",
                ...style,
                color,
                mixBlendMode: "multiply",
                opacity: printed ? 0 : 1,
            }}
        >
            {shape ? (
                <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    style={{
                        display: "block",
                        width: "100%",
                        height: "100%",
                        fill: "currentColor",
                    }}
                >
                    <path d={shape} fillRule="evenodd" />
                </svg>
            ) : (
                children
            )}
        </span>
    );
}

function Mark({
    texture = "pen",
    color = "currentColor",
    density = 100,
    seed = SEED,
    blend = "multiply",
    as: Tag = "div",
    room = 0,
    className,
    style,
    children,
    ...rest
}: Shared & OnPage) {
    const { grain, chips, edgeSize, bleed } =
        typeof texture === "string" ? TEXTURES[texture] : texture;
    const id = `ink-${useId().replace(/[^\w-]/g, "")}`;
    const [tiles, setTiles] = useState<{ grain: string | null; wobble: string | null }>();
    const tag = useRef<HTMLDivElement & HTMLSpanElement>(null);
    useEffect(() => {
        let live = true;
        const ink = { grain, chips, edgeSize, bleed };
        const near = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                near.disconnect();
                void Promise.all([
                    grain > 0 || chips > 0 ? grainTile(ink, seed) : null,
                    bleed > 0 ? wobbleTile(ink, seed) : null,
                ]).then(([grain, wobble]) => live && setTiles({ grain, wobble }));
            },
            { rootMargin: "200px" },
        );
        near.observe(tag.current!);
        return () => {
            live = false;
            near.disconnect();
        };
    }, [grain, chips, edgeSize, bleed, seed]);

    const scale = bleedScale({ grain, chips, edgeSize, bleed });
    const contrast = edgeContrast({ grain, chips, edgeSize, bleed });
    const least = Math.ceil(scale / 2) + 1;
    const pad =
        typeof room === "number"
            ? `${Math.max(room, least)}px`
            : `round(up, max(${room}, ${least}px), 1px)`;
    const rough = tiles?.wobble;
    const laid = (url: string | null | undefined) =>
        url ? `url(${url}) ${pad} ${pad} / ${TILE[0]}px ${TILE[1]}px` : undefined;
    return (
        <Tag
            {...rest}
            ref={tag}
            className={className}
            style={{
                ...style,
                mixBlendMode: blend,
                opacity: density < 100 ? density / 100 : undefined,
            }}
        >
            {rough && (
                <svg
                    aria-hidden
                    width="0"
                    height="0"
                    style={{ position: "absolute", pointerEvents: "none" }}
                >
                    <filter
                        id={id}
                        x="0"
                        y="0"
                        width="1"
                        height="1"
                        colorInterpolationFilters="sRGB"
                    >
                        <feDisplacementMap
                            in="SourceGraphic"
                            in2="SourceGraphic"
                            scale={scale}
                            xChannelSelector="R"
                            yChannelSelector="G"
                            result="rough"
                        />
                        <feColorMatrix
                            in="rough"
                            type="matrix"
                            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0"
                            result="shape"
                        />
                        <feComponentTransfer in="shape" result="sharp">
                            <feFuncA
                                type="linear"
                                slope={contrast}
                                intercept={(1 - contrast) / 2}
                            />
                        </feComponentTransfer>
                        <feFlood style={{ floodColor: color }} result="colour" />
                        <feComposite in="colour" in2="sharp" operator="in" />
                    </filter>
                </svg>
            )}
            <span
                style={{
                    display: "grid",
                    minHeight: "100%",
                    margin: `calc(-1 * ${pad})`,
                    padding: pad,
                    background: laid(rough),
                    filter: rough ? `url(#${id})` : undefined,
                    mask: laid(tiles?.grain),
                    WebkitMask: laid(tiles?.grain),
                }}
            >
                <span
                    style={{
                        display: "block",
                        // anchors what's inside, filtered or not: https://www.w3.org/TR/filter-effects-1/#FilterProperty
                        position: "relative",
                        color: rough ? "#00f" : color,
                        mixBlendMode: rough ? "lighten" : undefined,
                    }}
                >
                    {children}
                </span>
            </span>
        </Tag>
    );
}

export default function Ink({
    html,
    texture,
    seed,
    blend,
    as,
    room,
    slot,
    coverage,
    shape,
    id,
    ...shared
}: Shared &
    OnPage &
    InPrint & {
        /** stays HTML inside a Print */
        html?: boolean;
    }) {
    const inPrint = useContext(Printed) !== null;
    return inPrint && !html ? (
        <Plate {...shared} slot={slot} coverage={coverage} shape={shape} id={id} />
    ) : (
        <Mark {...shared} texture={texture} seed={seed} blend={blend} as={as} room={room} />
    );
}
