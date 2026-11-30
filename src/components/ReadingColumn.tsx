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

    const expandSegmentStart =
        selectedToken >= 0
            ? paragraphs.find((para) =>
                  tokenIdInRange(
                      selectedToken,
                      para.segment.start,
                      para.segment.end
                  )
              )?.segment.start
            : undefined;

    const renderOrigRuns = (runs: Run[], keyPrefix: string) => (
        <p className="reading-orig" dir="auto">
            {runs.map((run, i) => {
                if (run.type === "text") {
                    return (
                        <React.Fragment key={`${keyPrefix}-t-${i}`}>
                            {run.value}
                        </React.Fragment>
                    );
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
                return (
                    <button
                        key={token.offset}
                        type="button"
                        className={cls}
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
            })}
        </p>
    );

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

    return (
        <div className="reading-column" dir="auto">
            {paragraphs.map((para) => {
                const focus = segmentInFocus(
                    para.segment,
                    selectedToken,
                    highlightRange
                );
                const showExpand = expandSegmentStart === para.segment.start;

                let beforeRuns = para.runs;
                let afterRuns: Run[] = [];
                if (showExpand) {
                    const splitAt = para.runs.findIndex(
                        (run) =>
                            run.type === "token" &&
                            run.token.offset === selectedToken
                    );
                    if (splitAt >= 0) {
                        beforeRuns = para.runs.slice(0, splitAt + 1);
                        afterRuns = para.runs.slice(splitAt + 1);
                    }
                }
                const beforeTokenRuns = beforeRuns.filter(
                    (r): r is TokenRun => r.type === "token"
                );
                const afterTokenRuns = afterRuns.filter(
                    (r): r is TokenRun => r.type === "token"
                );

                return (
                    <div
                        key={`${para.segment.start}-${para.segment.end}`}
                        className={`reading-para${focus ? " is-focus" : ""}`}
                    >
                        {para.label != null && para.label !== "" ? (
                            <span className="reading-para-label">{para.label}</span>
                        ) : null}
                        {renderOrigRuns(beforeRuns, `b-${para.segment.start}`)}
                        {renderTranslit(beforeTokenRuns, {
                            reserveWhenOff: true,
                        })}
                        {showExpand ? studyExpand : null}
                        {afterRuns.length > 0 ? (
                            <>
                                {renderOrigRuns(
                                    afterRuns,
                                    `a-${para.segment.start}`
                                )}
                                {renderTranslit(afterTokenRuns, {
                                    reserveWhenOff: false,
                                })}
                            </>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}

export { ReadingColumn };
