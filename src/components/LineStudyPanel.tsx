import React, { useEffect, useRef } from "react";
import { Token } from "@/passage/types";
import {
    tokenIdInRange,
    type SelectTokenOpts,
    type TokenRange,
} from "@/passage/selection";

function LineStudyPanel({
    tokens,
    selectedToken,
    highlightRange,
    glossFocused,
    revealKey,
    onSelectToken,
}: {
    tokens: Token[];
    selectedToken: number;
    highlightRange: TokenRange | null;
    /** True when highlight comes from a focused gloss (caption wording). */
    glossFocused: boolean;
    /** Bumps when the interlinear pane becomes the active study tab (phone). */
    revealKey?: string | number;
    onSelectToken: (offset: number, opts?: SelectTokenOpts) => void;
}) {
    const selectedUnitRef = useRef<HTMLButtonElement | null>(null);

    const caption = glossFocused
        ? "Gloss span (aligned study)"
        : highlightRange && highlightRange.start !== highlightRange.end
          ? "Selected span"
          : tokens.length > 0
            ? "Nearby context"
            : "\u00a0";

    useEffect(() => {
        if (selectedToken < 0 || tokens.length === 0) return;
        const target = selectedUnitRef.current;
        if (!target) return;

        // Skip while the interlinear pane is display:none (phone Commentary tab).
        // revealKey re-runs this when that tab becomes active.
        for (
            let el: HTMLElement | null = target;
            el;
            el = el.parentElement
        ) {
            if (getComputedStyle(el).display === "none") return;
        }

        // Page is the scroll container; nearest avoids jumping when already visible.
        target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [selectedToken, tokens, revealKey]);

    return (
        <section className="study-panel study-panel-study" aria-label="Line study">
            <h2>Line study</h2>
            <p className="panel-meta">{caption}</p>
            <div className="panel-body">
                {tokens.length === 0 ? (
                    <p className="panel-empty">
                        Click a unit for nearby context, or a gloss card for that gloss’s
                        full span—aligned original / transliteration / literal.
                    </p>
                ) : (
                    <div className="study-flow">
                        {tokens.map((token) => (
                            <button
                                key={token.offset}
                                ref={
                                    selectedToken === token.offset
                                        ? selectedUnitRef
                                        : undefined
                                }
                                type="button"
                                className={`study-unit${
                                    highlightRange &&
                                    tokenIdInRange(
                                        token.offset,
                                        highlightRange.start,
                                        highlightRange.end
                                    )
                                        ? " tok-in-span"
                                        : ""
                                }`}
                                aria-pressed={selectedToken === token.offset}
                                onClick={(e) =>
                                    onSelectToken(token.offset, {
                                        shiftKey: e.shiftKey,
                                    })
                                }
                            >
                                <span className="o">{token.content || "\u00a0"}</span>
                                <span className="r">
                                    {token.transliteration || "\u00a0"}
                                </span>
                                <span className="t">{token.translation || "\u00a0"}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}

export { LineStudyPanel };
