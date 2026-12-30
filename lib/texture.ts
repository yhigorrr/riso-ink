/** How an ink sits on the paper, all 0-100 unless noted. */
export type Texture = {
    grain: number;
    chips: number;
    edgeSize: number;
    bleed: number;
    /** how far ink soaks past its edge, in px */
    spread?: number;
    /** grain recipe; classic stretches with its element, the rest keep their size */
    mode?: "classic" | "fine" | "soft" | "screen";
    /** texture px per print px, 1 is life size */
    scale?: number;
    /** round specks, for a print seen enlarged; classic only */
    round?: boolean;
    mottle?: number;
    /** stripes of thinner ink across the sheet */
    banding?: number;
    overprint?: number;
    /** halftone pitch in px */
    spacing?: number;
};

export const SEED = 31;

export const TEXTURES = {
    pen: { grain: 5, chips: 0, edgeSize: 25, bleed: 20 },
    poster: { grain: 25, chips: 2, edgeSize: 40, bleed: 30 },
} satisfies Record<string, Texture>;

/** Edge noise in cycles per px: an edgeSize of 0 is 1, 100 is 0.1 (~10px). */
export const edgeFrequency = (texture: Texture) => 10 ** (-texture.edgeSize / 100);
export const bleedScale = (texture: Texture) => texture.bleed * 0.085;
export const edgeContrast = (texture: Texture) => 1 + texture.bleed * 0.035;
