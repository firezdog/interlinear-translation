import React, { useMemo, useState } from "react";
import type { Gloss, Token } from "@/passage/types";
import type { PassageIndex } from "@/passage/indexPassage";
import { projectPassage, type Run } from "@/passage/projectPassage";
import { StudyExpand } from "@/components/StudyExpand";
import {
    segmentInFocus,
    tokenIdInRange,
    type SelectTokenOpts,
    type TokenRange,
} from "@/passage/selection";

/** Tokens per basket. Sublines and the study panel attach at basket boundaries. */
const BASKET_SIZE = 10;

/**
 * A slice of one paragraph's runs holding up to BASKET_SIZE tokens.
 * Text runs belong to the basket of the token before them, so a basket's
 * sublines always render after its complete original text.
 */
type Basket = {
    index: number;
    runs: Run[];
    tokens: Token[];
};

/** Split a paragraph's runs into baskets. The only place the 10-token rule lives. */
function groupIntoBaskets(runs: Run[]): Basket[] {
    const baskets: Basket[] = [];
    let current: Basket = { index: 0, runs: [], tokens: [] };

    for (const run of runs) {
        const startsNewBasket =
            run.type === "token" && current.tokens.length === BASKET_SIZE;
        if (startsNewBasket) {
            baskets.push(current);
            current = { index: baskets.length, runs: [], tokens: [] };
        }
        current.runs.push(run);
        if (run.type === "token") current.tokens.push(run.token);
    }

    if (current.runs.length > 0) baskets.push(current);
    return baskets;
}

function ReadingColumn({
    index,
    selectedToken,
    highlightRange,
    showTransliteration,
    showTranslation,
    onSelectToken,
    wordToken,
    selectedGlosses,
    selectionRange,
    focusedGloss,
    onSelectGloss,
    onAddGloss,
    onUpdateGloss,
    onUpdateToken,
}: {
    index: PassageIndex;
    selectedToken: number;
    highlightRange: TokenRange | null;
    showTransliteration: boolean;
    showTranslation: boolean;
    onSelectToken: (offset: number, opts?: SelectTokenOpts) => void;
    wordToken: Token | null;
    selectedGlosses: Gloss[];
    selectionRange: TokenRange | null;
    focusedGloss: Gloss | null;
    onSelectGloss: (gloss: Gloss) => void;
    onAddGloss: (content: string) => void;
    onUpdateGloss: (id: string, content: string) => void;
    onUpdateToken: (
        offset: number,
        patch: { transliteration?: string; translation?: string }
    ) => void;
}) {
    const [hoveredToken, setHoveredToken] = useState<number>(-1);
    const { paragraphs } = useMemo(() => projectPassage(index), [index]);
    const basketsByParagraph = useMemo(
        () => paragraphs.map((para) => groupIntoBaskets(para.runs)),
        [paragraphs]
    );
    const glossesByToken = index.glossesByToken;

    const tokenHighlighted = (tokenId: number) =>
        !!highlightRange &&
        tokenIdInRange(tokenId, highlightRange.start, highlightRange.end);

    /** Classes shared by every token button, on every layer. */
    const tokenClass = (tokenId: number, hasGloss = false) =>
        [
            "tok",
            hasGloss ? "tok-has-gloss" : "",
            tokenHighlighted(tokenId) ? "tok-in-span" : "",
            hoveredToken === tokenId ? "tok-hover" : "",
        ]
            .filter(Boolean)
            .join(" ");

    /** Hover and click handlers, identical on every layer. */
    const tokenInteraction = (tokenId: number) => ({
        onMouseEnter: () => setHoveredToken(tokenId),
        onMouseLeave: () =>
            setHoveredToken((prev) => (prev === tokenId ? -1 : prev)),
        onClick: (e: React.MouseEvent) =>
            onSelectToken(tokenId, { shiftKey: e.shiftKey }),
    });

    const studyExpand = (
        <StudyExpand
            wordToken={wordToken}
            index={index}
            selectedGlosses={selectedGlosses}
            selectedToken={selectedToken}
            selectionRange={selectionRange}
            focusedGloss={focusedGloss}
            onSelectGloss={onSelectGloss}
            onAddGloss={onAddGloss}
            onUpdateGloss={onUpdateGloss}
            onUpdateToken={onUpdateToken}
        />
    );

    /** One subline row (transliteration or translation) for a basket's tokens. */
    const renderSublineRow = (
        tokens: Token[],
        field: "transliteration" | "translation",
        className: string
    ) => {
        const shown = tokens.filter((t) => !!t[field]);
        return (
            <div className={className} dir="auto">
                {shown.map((token, i) => (
                    <React.Fragment key={token.offset}>
                        {i > 0 ? (
                            <span className="basket-sep" aria-hidden="true">
                                {" · "}
                            </span>
                        ) : null}
                        <button
                            type="button"
                            className={tokenClass(token.offset)}
                            aria-pressed={selectedToken === token.offset}
                            {...tokenInteraction(token.offset)}
                        >
                            {token[field]}
                        </button>
                    </React.Fragment>
                ))}
            </div>
        );
    };

    /** Sublines for one basket, present only when a checkbox is on. */
    const renderSublines = (tokens: Token[]) => {
        if (tokens.length === 0) return null;
        if (!showTransliteration && !showTranslation) return null;
        return (
            <div className="basket-sublines" dir="auto">
                {showTransliteration
                    ? renderSublineRow(tokens, "transliteration", "translit-subline")
                    : null}
                {showTranslation
                    ? renderSublineRow(tokens, "translation", "translate-subline")
                    : null}
            </div>
        );
    };

    /** One original-layer run: prose text, or a token button. */
    const renderRun = (run: Run, i: number, basketIndex: number) => {
        if (run.type === "text") {
            return <React.Fragment key={`t-${i}`}>{run.value}</React.Fragment>;
        }
        const { token } = run;
        const hasGloss = (glossesByToken.get(token.offset) ?? []).length > 0;
        return (
            <button
                key={token.offset}
                type="button"
                className={tokenClass(token.offset, hasGloss)}
                data-study-hook={basketIndex}
                aria-pressed={selectedToken === token.offset}
                {...tokenInteraction(token.offset)}
            >
                {token.content}
            </button>
        );
    };

    /** A basket renders its original text, then its sublines, then the study panel if selected. */
    const renderBasket = (basket: Basket, containsSelected: boolean) => (
        <React.Fragment key={`basket-${basket.index}`}>
            {basket.runs.map((run, i) => renderRun(run, i, basket.index))}
            {renderSublines(basket.tokens)}
            {containsSelected ? studyExpand : null}
        </React.Fragment>
    );

    return (
        <div className="reading-column" dir="auto">
            {paragraphs.map((para, p) => {
                const baskets = basketsByParagraph[p];
                const focus = segmentInFocus(
                    para.segment,
                    selectedToken,
                    highlightRange
                );
                const selectedBasket = baskets.findIndex((basket) =>
                    basket.tokens.some((t) => t.offset === selectedToken)
                );

                return (
                    <div
                        key={`${para.segment.start}-${para.segment.end}`}
                        className={`reading-para${focus ? " is-focus" : ""}`}
                    >
                        {para.label != null && para.label !== "" ? (
                            <span className="reading-para-label">{para.label}</span>
                        ) : null}
                        <div className="reading-orig" dir="auto">
                            {baskets.map((basket) =>
                                renderBasket(basket, basket.index === selectedBasket)
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

export { ReadingColumn };
