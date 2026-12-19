import React, { useEffect, useState } from "react";
import { Gloss, Token } from "@/passage/types";
import type { PassageIndex } from "@/passage/indexPassage";
import { WordPanel } from "@/components/WordPanel";
import { GlossPanel } from "@/components/GlossPanel";
import type { TokenRange } from "@/passage/selection";

function StudyExpand({
    wordToken,
    index,
    selectedGlosses,
    selectedToken,
    selectionRange,
    focusedGloss,
    onSelectGloss,
    onAddGloss,
    onUpdateGloss,
    onUpdateToken,
}: {
    wordToken: Token | null;
    index: PassageIndex;
    selectedGlosses: Gloss[];
    selectedToken: number;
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
    const [editWordOpen, setEditWordOpen] = useState(false);

    useEffect(() => {
        setEditWordOpen(false);
    }, [selectedToken]);

    return (
        <aside className="study-expand" aria-label="Study">
            <div className="study-expand-header">
                <button
                    type="button"
                    className={`study-expand-edit-word${editWordOpen ? " is-on" : ""}`}
                    aria-expanded={editWordOpen}
                    onClick={() => setEditWordOpen((open) => !open)}
                >
                    Edit word
                </button>
            </div>
            <div className="study-expand-panels">
                {editWordOpen ? (
                    <WordPanel token={wordToken} onUpdateToken={onUpdateToken} />
                ) : null}
                <GlossPanel
                    index={index}
                    glosses={selectedGlosses}
                    selectedToken={selectedToken}
                    selectionRange={selectionRange}
                    focusedGloss={focusedGloss}
                    onSelectGloss={onSelectGloss}
                    onAddGloss={onAddGloss}
                    onUpdateGloss={onUpdateGloss}
                />
            </div>
        </aside>
    );
}

export { StudyExpand };
