import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { App } from "@/App";
import * as passageStore from "@/clients/passageStore";
import type { PassageStore } from "@/clients/types";
import { Passage } from "@/passage/types";

const okuPassage: Passage = {
    offset: 0,
    length: 3,
    segments: [{ text: "月日は百代", start: 0, end: 2 }],
    tokens: [
        {
            offset: 0,
            content: "月日",
            charStart: 0,
            charEnd: 2,
            transliteration: "tsukihi",
            translation: "moon / sun",
        },
        {
            offset: 1,
            content: "は",
            charStart: 2,
            charEnd: 3,
            transliteration: "wa",
            translation: "[topic]",
        },
        {
            offset: 2,
            content: "百代",
            charStart: 3,
            charEnd: 5,
            transliteration: "hyakudai",
            translation: "hundred generations",
        },
    ],
    glosses: [
        { id: "full", start: 0, end: 2, content: "full-line gloss" },
        { id: "mid", start: 2, end: 2, content: "mid gloss" },
    ],
};

const jingPassage: Passage = {
    offset: 0,
    length: 3,
    segments: [{ text: "床前 明月 光，", start: 0, end: 2 }],
    tokens: [
        {
            offset: 0,
            content: "床前",
            charStart: 0,
            charEnd: 2,
            transliteration: "chuángqián",
            translation: "before the bed",
        },
        {
            offset: 1,
            content: "明月",
            charStart: 3,
            charEnd: 5,
            transliteration: "míngyuè",
            translation: "bright moon",
        },
        {
            offset: 2,
            content: "光",
            charStart: 6,
            charEnd: 7,
            transliteration: "guāng",
            translation: "light",
        },
    ],
    glosses: [],
};

const ovidPassage: Passage = {
    offset: 0,
    length: 2,
    segments: [{ text: "In nova", start: 0, end: 1 }],
    tokens: [
        {
            offset: 0,
            content: "In",
            charStart: 0,
            charEnd: 2,
            transliteration: "",
            translation: "into",
        },
        {
            offset: 1,
            content: "nova",
            charStart: 3,
            charEnd: 7,
            transliteration: "",
            translation: "new",
        },
    ],
    glosses: [{ id: "ovid-open", start: 0, end: 1, content: "ovid opening" }],
};

/** 12 tokens in one segment → two study hooks (0 after token 9, 1 at end). */
const longProsePassage: Passage = (() => {
    const words = [
        "alpha",
        "bravo",
        "charlie",
        "delta",
        "echo",
        "foxtrot",
        "golf",
        "hotel",
        "india",
        "juliet",
        "kilo",
        "lima",
    ];
    let cursor = 0;
    const tokens = words.map((content, offset) => {
        const charStart = cursor;
        const charEnd = charStart + content.length;
        cursor = charEnd + 1;
        return {
            offset,
            content,
            charStart,
            charEnd,
            transliteration: content,
            translation: content,
        };
    });
    return {
        offset: 0,
        length: words.length,
        segments: [
            {
                text: words.join(" "),
                start: 0,
                end: words.length - 1,
            },
        ],
        tokens,
        glosses: [],
    } satisfies Passage;
})();

const catalogOptions = [
    { key: "oku-no-hosomichi", name: "Oku No Hosomichi" },
    { key: "ovid", name: "Ovid's Metamorphoses" },
    { key: "jing-ye-si", name: "靜夜思 (Jing Ye Si)" },
];

describe("App component", () => {
    const list = jest.fn();
    const read = jest.fn();
    const write = jest.fn();

    beforeEach(() => {
        list.mockReset();
        read.mockReset();
        write.mockReset();
        list.mockResolvedValue(catalogOptions);
        write.mockResolvedValue(undefined);
        jest.spyOn(passageStore, "getPassageStore").mockReturnValue({
            list,
            read,
            write,
        } as unknown as PassageStore);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("loads a passage and renders original tokens in the reading column", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        expect(await screen.findByText("月日")).toBeInTheDocument();
        expect(screen.getByText("は")).toBeInTheDocument();
        expect(screen.getByText("百代")).toBeInTheDocument();
        expect(read).toHaveBeenCalledWith("oku-no-hosomichi", 1);
    });

    it("renders 靜夜思 tokens", async () => {
        read.mockResolvedValue(jingPassage);
        render(<App />);

        fireEvent.change(await screen.findByRole("combobox"), {
            target: { value: "jing-ye-si" },
        });

        expect(await screen.findByText("床前")).toBeInTheDocument();
        expect(screen.getByText("明月")).toBeInTheDocument();
        expect(screen.getByText("光")).toBeInTheDocument();
    });

    it("opens commentary expand in the tapped token's hook with Edit word collapsed, and clears on second click", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        const mid = await screen.findByRole("button", { name: "は" });
        expect(mid).toHaveAttribute("data-study-hook", "0");
        fireEvent.click(mid);

        const expand = screen.getByLabelText("Study");
        const later = screen.getByRole("button", { name: "百代" });
        expect(expand).toBeInTheDocument();
        expect(mid.closest(".reading-para")).toContainElement(expand);
        // Short segment (<10 tokens): expand mounts at the end hook after all tokens.
        expect(
            later.compareDocumentPosition(expand) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        // Commentary is visible immediately; WordPanel is collapsed behind Edit word.
        expect(screen.getByText("full-line gloss")).toBeInTheDocument();
        expect(screen.queryByRole("tab")).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Word")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Edit word" }));
        expect(screen.getByLabelText("Word")).toHaveTextContent("は");
        expect(screen.getByLabelText("Word")).toHaveTextContent("wa");

        fireEvent.click(later);
        // Switching tokens collapses Edit word again and updates commentary.
        expect(screen.queryByLabelText("Word")).not.toBeInTheDocument();
        expect(screen.getByText("full-line gloss")).toBeInTheDocument();
        expect(screen.getByText("mid gloss")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Edit word" }));
        expect(screen.getByLabelText("Word")).toHaveTextContent("百代");
        expect(screen.getByLabelText("Word")).toHaveTextContent("hyakudai");

        fireEvent.click(screen.getByRole("button", { name: "百代" }));
        expect(screen.queryByLabelText("Study")).not.toBeInTheDocument();
        expect(screen.queryByText("full-line gloss")).not.toBeInTheDocument();
        expect(screen.queryByText("mid gloss")).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Word")).not.toBeInTheDocument();
    });

    it("mounts study expand in the designated chunk hook for long segments", async () => {
        read.mockResolvedValue(longProsePassage);
        render(<App />);

        const early = await screen.findByRole("button", { name: "echo" });
        const boundary = screen.getByRole("button", { name: "juliet" });
        const late = screen.getByRole("button", { name: "lima" });
        expect(early).toHaveAttribute("data-study-hook", "0");
        expect(boundary).toHaveAttribute("data-study-hook", "0");
        expect(late).toHaveAttribute("data-study-hook", "1");

        fireEvent.click(early);
        const expandEarly = screen.getByLabelText("Study");
        expect(early.closest(".reading-para")).toContainElement(expandEarly);
        // Hook 0 sits after token 9 (juliet), before later tokens (kilo/lima).
        expect(
            boundary.compareDocumentPosition(expandEarly) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(
            expandEarly.compareDocumentPosition(late) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        fireEvent.click(late);
        const expandLate = screen.getByLabelText("Study");
        expect(
            late.compareDocumentPosition(expandLate) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(
            expandLate.compareDocumentPosition(boundary) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeFalsy();
    });

    it("highlights a gloss span across original, transliteration, and translation when a gloss card is clicked", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        await screen.findByText("百代");
        fireEvent.click(
            screen.getByRole("checkbox", { name: /transliteration/i })
        );
        fireEvent.click(screen.getByRole("checkbox", { name: /translation/i }));

        fireEvent.click(screen.getByRole("button", { name: "百代" }));
        fireEvent.click(screen.getByText("full-line gloss"));

        const focused = screen
            .getByText("full-line gloss")
            .closest(".gloss-card");
        expect(focused).toHaveClass("is-span-focus");
        expect(
            focused!.querySelector("button.field-edit-btn")
        ).toBeInTheDocument();
        expect(
            screen.queryByLabelText("Edit gloss commentary")
        ).not.toBeInTheDocument();

        expect(screen.getByRole("button", { name: "月日" })).toHaveClass(
            "tok-in-span"
        );
        expect(screen.getByRole("button", { name: "tsukihi" })).toHaveClass(
            "tok-in-span"
        );
        expect(screen.getByRole("button", { name: "moon / sun" })).toHaveClass(
            "tok-in-span"
        );
    });

    it("toggles transliteration and translation basket sublines and coordinates hover and click", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        await screen.findByText("月日");
        const translitBox = screen.getByRole("checkbox", {
            name: /transliteration/i,
        });
        const translateBox = screen.getByRole("checkbox", {
            name: /translation/i,
        });
        expect(translitBox).not.toBeChecked();
        expect(translateBox).not.toBeChecked();
        expect(document.querySelector(".basket-sublines")).not.toBeInTheDocument();

        fireEvent.click(translitBox);
        fireEvent.click(translateBox);
        expect(translitBox).toBeChecked();
        expect(translateBox).toBeChecked();

        const origBtn = screen.getByRole("button", { name: "月日" });
        const translitBtn = screen.getByRole("button", { name: "tsukihi" });
        const translateBtn = screen.getByRole("button", { name: "moon / sun" });

        fireEvent.mouseEnter(translateBtn);
        expect(origBtn).toHaveClass("tok-hover");
        expect(translitBtn).toHaveClass("tok-hover");
        expect(translateBtn).toHaveClass("tok-hover");

        fireEvent.mouseLeave(translateBtn);
        expect(origBtn).not.toHaveClass("tok-hover");

        fireEvent.click(translitBtn);
        expect(origBtn).toHaveAttribute("aria-pressed", "true");
        expect(translitBtn).toHaveAttribute("aria-pressed", "true");
        expect(translateBtn).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByLabelText("Study")).toBeInTheDocument();
    });

    it("resets selection when switching passages", async () => {
        read.mockResolvedValueOnce(okuPassage).mockResolvedValueOnce(ovidPassage);
        render(<App />);

        const token = await screen.findByText("百代");
        fireEvent.click(token);
        expect(screen.getByText("mid gloss")).toBeInTheDocument();

        fireEvent.change(screen.getByRole("combobox"), { target: { value: "ovid" } });

        expect(await screen.findByText("In")).toBeInTheDocument();
        expect(screen.queryByText("mid gloss")).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Study")).not.toBeInTheDocument();
        expect(screen.queryByText("百代")).not.toBeInTheDocument();
    });

    it("shows an error when load fails", async () => {
        read.mockRejectedValue(new Error("failed to load passage"));
        render(<App />);

        await waitFor(() => {
            expect(screen.getByText("failed to load passage")).toBeInTheDocument();
        });
        expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    });

    it("shift-click extends a token range and highlights the span", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        fireEvent.click(await screen.findByRole("button", { name: "月日" }));
        fireEvent.click(screen.getByRole("button", { name: "百代" }), {
            shiftKey: true,
        });

        const readingBtns = screen
            .getByLabelText("Study")
            .closest(".reading-para")
            ?.querySelectorAll(".reading-orig > button.tok");
        expect(readingBtns).toHaveLength(3);
        readingBtns?.forEach((btn) => expect(btn).toHaveClass("tok-in-span"));
        expect(screen.getByText(/Span: 月日は百代/)).toBeInTheDocument();
    });

    it("adds an in-memory gloss for the selected range", async () => {
        read.mockResolvedValue(jingPassage);
        render(<App />);

        fireEvent.change(await screen.findByRole("combobox"), {
            target: { value: "jing-ye-si" },
        });

        fireEvent.click(await screen.findByRole("button", { name: "床前" }));
        fireEvent.click(screen.getByRole("button", { name: "光" }), {
            shiftKey: true,
        });

        fireEvent.change(screen.getByLabelText("New gloss commentary"), {
            target: { value: "opening line" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Add gloss" }));

        const focused = screen.getByText("opening line").closest(".gloss-card");
        expect(focused).toHaveClass("is-span-focus");
        expect(
            focused!.querySelector("button.field-edit-btn")
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "床前" })).toHaveClass(
            "tok-in-span"
        );
        expect(screen.getByRole("button", { name: "光" })).toHaveClass(
            "tok-in-span"
        );
    });

    it("edits an existing gloss in memory", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        fireEvent.click(await screen.findByRole("button", { name: "百代" }));
        fireEvent.click(screen.getByText("mid gloss"));

        const focused = screen.getByText("mid gloss").closest(".gloss-card")!;
        fireEvent.click(focused.querySelector("button.field-edit-btn")!);
        const editor = screen.getByLabelText("Edit gloss commentary");
        fireEvent.change(editor, { target: { value: "revised mid gloss" } });
        fireEvent.click(
            Array.from(focused.querySelectorAll("button")).find(
                (b) => b.textContent === "Save"
            )!
        );

        // Save exits edit mode but keeps focus
        expect(
            screen.queryByLabelText("Edit gloss commentary")
        ).not.toBeInTheDocument();
        expect(screen.getByText("revised mid gloss")).toBeInTheDocument();
        expect(
            screen.getByText("revised mid gloss").closest(".gloss-card")
        ).toHaveClass("is-span-focus");
    });

    it("edits word transliteration and literal in memory", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        fireEvent.click(await screen.findByRole("button", { name: "月日" }));
        fireEvent.click(screen.getByRole("button", { name: "Edit word" }));

        const wordPanel = screen.getByLabelText("Word");
        const editBtns = Array.from(
            wordPanel.querySelectorAll("button.field-edit-btn")
        );
        expect(editBtns).toHaveLength(2);

        fireEvent.click(editBtns[0]);
        fireEvent.change(screen.getByLabelText("Edit transliteration"), {
            target: { value: "tsuki-hi" },
        });
        fireEvent.click(
            Array.from(wordPanel.querySelectorAll("button")).find(
                (b) => b.textContent === "Save"
            )!
        );
        expect(wordPanel).toHaveTextContent("tsuki-hi");

        fireEvent.click(
            wordPanel.querySelectorAll("button.field-edit-btn")[1]
        );
        fireEvent.change(screen.getByLabelText("Edit literal"), {
            target: { value: "days and months" },
        });
        fireEvent.keyDown(screen.getByLabelText("Edit literal"), {
            key: "Enter",
            metaKey: true,
        });
        expect(wordPanel).toHaveTextContent("days and months");
    });

    it("disables Save until dirty, then writes the passage", async () => {
        read.mockResolvedValue(okuPassage);
        render(<App />);

        await screen.findByRole("button", { name: "月日" });
        const toolbarSave = screen.getByRole("button", { name: "Save" });
        expect(toolbarSave).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "百代" }));
        fireEvent.click(screen.getByText("mid gloss"));
        const focused = screen.getByText("mid gloss").closest(".gloss-card")!;
        fireEvent.click(focused.querySelector("button.field-edit-btn")!);
        fireEvent.change(screen.getByLabelText("Edit gloss commentary"), {
            target: { value: "persisted mid gloss" },
        });
        fireEvent.click(
            Array.from(focused.querySelectorAll("button")).find(
                (b) => b.textContent === "Save"
            )!
        );

        expect(toolbarSave).not.toBeDisabled();
        expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");

        fireEvent.click(toolbarSave);
        await waitFor(() => {
            expect(write).toHaveBeenCalledWith(
                "oku-no-hosomichi",
                1,
                expect.objectContaining({
                    glosses: expect.arrayContaining([
                        expect.objectContaining({
                            id: "mid",
                            content: "persisted mid gloss",
                        }),
                    ]),
                })
            );
        });
        expect(screen.getByRole("status")).toHaveTextContent("Saved");
        expect(toolbarSave).toBeDisabled();
    });
});
