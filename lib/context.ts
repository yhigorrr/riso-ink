import { createContext } from "react";

/** null on a page; inside a Print, whether the canvas has taken over */
export const Printed = createContext<boolean | null>(null);
