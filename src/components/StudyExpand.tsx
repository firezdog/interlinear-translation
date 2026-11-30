import React, { useState } from "react";
import { Gloss, Token } from "@/passage/types";
import type { PassageIndex } from "@/passage/indexPassage";
import { LineStudyPanel } from "@/components/LineStudyPanel";
import { WordPanel } from "@/components/WordPanel";
import { GlossPanel } from "@/components/GlossPanel";
import type { SelectTokenOpts, TokenRange } from "@/passage/selection";

type StudyTab = "interlinear" | "commentary" | "word";

function StudyExpand({
    studyTokens,
    wordToken,
    index,
    selectedGlosses,
    selectedToken,
    selectionRange,
    highlightRange,
    focusedGloss,
    onSelectToken,
    onSelectGloss,
    onAddGloss,
    onUpdateGloss,
    onUpdateToken,
}: {
    studyTokens: Token[];
    wordToken: Token | null;
    index: PassageIndex;
    selectedGlosses: Gloss[];
    selectedToken: number;
    selectionRange: TokenRange | null;
    highlightRange: TokenRange | null;
    focusedGloss: Gloss | null;
    onSelectToken: (offset: number, opts?: SelectTokenOpts) => void;
    onSelectGloss: (gloss: Gloss) => void;
    onAddGloss: (content: string) => void;
    onUpdateGloss: (id: string, content: string) => void;
    onUpdateToken: (
        offset: number,
        patch: { transliteration?: string; translation?: string }
    ) => void;
}) {
    const [tab, setTab] = useState<StudyTab>("interlinear");

    return (
        <aside
            className="study-expand"
            data-tab={tab}
            aria-label="Study"
        >
            <div className="study-expand-tabs" role="tablist" aria-label="Study view">
                <button
                    type="button"
                    role="tab"
                    className={`study-expand-tab${tab === "interlinear" ? " is-on" : ""}`}
                    aria-selected={tab === "interlinear"}
                    onClick={() => setTab("interlinear")}
                >
                    Interlinear
                </button>
                <button
                    type="button"
                    role="tab"
                    className={`study-expand-tab${tab === "commentary" ? " is-on" : ""}`}
                    aria-selected={tab === "commentary"}
                    onClick={() => setTab("commentary")}
                >
                    Commentary
                </button>
                <button
                    type="button"
                    role="tab"
                    className={`study-expand-tab${tab === "word" ? " is-on" : ""}`}
                    aria-selected={tab === "word"}
                    onClick={() => setTab("word")}
                >
                    Word
                </button>
            </div>
            <div className="study-expand-panels">
                <div className="study-expand-pane study-expand-pane-interlinear">
                    <LineStudyPanel
                        tokens={studyTokens}
                        selectedToken={selectedToken}
                        highlightRange={highlightRange}
                        glossFocused={focusedGloss != null}
                        revealKey={tab}
                        onSelectToken={onSelectToken}
                    />
                </div>
                <div className="study-expand-pane study-expand-pane-commentary">
                    <GlossPanel
                        index={index}
                        glosses={selectedGlosses}
                        selectedToken={selectedToken}
                        selectionRange={selectionRange}
                        focusedGloss={focusedGloss}
                        revealKey={tab}
                        onSelectGloss={onSelectGloss}
                        onAddGloss={onAddGloss}
                        onUpdateGloss={onUpdateGloss}
                    />
                </div>
                <div className="study-expand-pane study-expand-pane-word">
                    <WordPanel token={wordToken} onUpdateToken={onUpdateToken} />
                </div>
            </div>
        </aside>
    );
}

export { StudyExpand };
