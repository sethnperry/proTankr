// lib/ui/Dot.tsx
//
// The "·" that separates the parts of a banner or heading ("Long Line · reported 14m ago", "Delay · Long Line"). A real element with
// room on both sides, so it keeps its spacing wherever the line sits (a flex row collapses the spaces around a plain "·"), and a
// little larger than the text so it reads as a divider.

import React from "react";

export const DOT_STYLE: React.CSSProperties = { display: "inline-block", margin: "0 0.5em", fontSize: "1.45em", fontWeight: 900, lineHeight: 0, verticalAlign: "middle", opacity: 0.85 };

export function Dot() {
  return <span aria-hidden style={DOT_STYLE}>·</span>;
}
