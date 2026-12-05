import React, { useMemo } from "react";
import type { Gloss, Token } from "@/passage/types";
import type { PassageIndex } from "@/passage/indexPassage";
import {
    projectPassage,
    type Run,
    type TokenRun,
} from "@/passage/projectPassage";
import { StudyExpand } from "@/components/StudyExpand";
import {
    segmentInFocus,
    tokenIdInRange,
    type SelectTokenOpts,
    type TokenRange,
} from "@/passage/selection";

const STUDY_CHUNK_SIZE = 10;

function ReadingColumn({
    index,
    selectedToken,
    highlightRange,
    showTransliteration,
    onSelectToken,
    studyTokens,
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
    onSelectToken: (offset: number, opts?: SelectTokenOpts) => void;
    studyTokens: Token[];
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
    const { paragraphs } = useMemo(() => projectPassage(index), [index]);
    const glossesByToken = index.glossesByToken;

    const tokenHighlighted = (tokenId: number) =>
        !!highlightRange &&
        tokenIdInRange(tokenId, highlightRange.start, highlightRange.end);

    const studyExpand = (
        <StudyExpand
            studyTokens={studyTokens}
            wordToken={wordToken}
            index={index}
            selectedGlosses={selectedGlosses}
            selectedToken={selectedToken}
            selectionRange={selectionRange}
            highlightRange={highlightRange}
            focusedGloss={focusedGloss}
            onSelectToken={onSelectToken}
            onSelectGloss={onSelectGloss}
            onAddGloss={onAddGloss}
            onUpdateGloss={onUpdateGloss}
            onUpdateToken={onUpdateToken}
        />
    );

    const renderOrigRuns = (
        runs: Run[],
        keyPrefix: string,
        expandHook: number
    ) => {
        let tokenCount = 0;
        const nodes: React.ReactNode[] = [];

        for (let i = 0; i < runs.length; i++) {
            const run = runs[i];
            if (run.type === "text") {
                nodes.push(
                    <React.Fragment key={`${keyPrefix}-t-${i}`}>
                        {run.value}
                    </React.Fragment>
                );
                continue;
            }

            const token = run.token;
            const hasGloss =
                (glossesByToken.get(token.offset) ?? []).length > 0;
            const cls = [
                "tok",
                hasGloss ? "tok-has-gloss" : "",
                tokenHighlighted(token.offset) ? "tok-in-span" : "",
            ]
                .filter(Boolean)
                .join(" ");
            const hook = Math.floor(tokenCount / STUDY_CHUNK_SIZE);
            tokenCount += 1;

            nodes.push(
                <button
                    key={token.offset}
                    type="button"
                    className={cls}
                    data-study-hook={hook}
                    aria-pressed={selectedToken === token.offset}
                    onClick={(e) =>
                        onSelectToken(token.offset, {
                            shiftKey: e.shiftKey,
                        })
                    }
                >
                    {token.content}
                </button>
            );

            if (
                tokenCount % STUDY_CHUNK_SIZE === 0 &&
                expandHook === hook
            ) {
                nodes.push(
                    <React.Fragment key={`${keyPrefix}-hook-${hook}`}>
                        {studyExpand}
                    </React.Fragment>
                );
            }
        }

        if (tokenCount > 0 && tokenCount % STUDY_CHUNK_SIZE !== 0) {
            const hook = Math.floor((tokenCount - 1) / STUDY_CHUNK_SIZE);
            if (expandHook === hook) {
                nodes.push(
                    <React.Fragment key={`${keyPrefix}-hook-${hook}`}>
                        {studyExpand}
                    </React.Fragment>
                );
            }
        }

        return (
            <div className="reading-orig" dir="auto">
                {nodes}
            </div>
        );
    };

    const renderTranslit = (
        tokenRuns: TokenRun[],
        opts: { reserveWhenOff: boolean }
    ) => {
        if (!showTransliteration && !opts.reserveWhenOff) return null;
        return (
            <div
                className={`translit-subline${showTransliteration ? "" : " is-off"}`}
                aria-hidden={!showTransliteration}
                dir="auto"
            >
                {showTransliteration
                    ? tokenRuns.map(({ token }, i) =>
                          token.transliteration ? (
                              <React.Fragment key={token.offset}>
                                  {i > 0 ? " " : null}
                                  <button
                                      type="button"
                                      className={`tok${
                                          tokenHighlighted(token.offset)
                                              ? " tok-in-span"
                                              : ""
                                      }`}
                                      aria-pressed={
                                          selectedToken === token.offset
                                      }
                                      onClick={(e) =>
                                          onSelectToken(token.offset, {
                                              shiftKey: e.shiftKey,
                                          })
                                      }
                                  >
                                      {token.transliteration}
                                  </button>
                              </React.Fragment>
                          ) : null
                      )
                    : "\u00a0"}
            </div>
        );
    };

    return (
        <div className="reading-column" dir="auto">
            {paragraphs.map((para) => {
                const focus = segmentInFocus(
                    para.segment,
                    selectedToken,
                    highlightRange
                );
                const selectedIdx = para.tokenRuns.findIndex(
                    (r) => r.token.offset === selectedToken
                );
                const expandHook =
                    selectedIdx >= 0
                        ? Math.floor(selectedIdx / STUDY_CHUNK_SIZE)
                        : -1;

                return (
                    <div
                        key={`${para.segment.start}-${para.segment.end}`}
                        className={`reading-para${focus ? " is-focus" : ""}`}
                    >
                        {para.label != null && para.label !== "" ? (
                            <span className="reading-para-label">{para.label}</span>
                        ) : null}
                        {renderOrigRuns(
                            para.runs,
                            `${para.segment.start}`,
                            expandHook
                        )}
                        {renderTranslit(para.tokenRuns, {
                            reserveWhenOff: true,
                        })}
                    </div>
                );
            })}
        </div>
    );
}

export { ReadingColumn };
