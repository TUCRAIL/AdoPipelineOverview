import {DropdownMultiSelection} from "azure-devops-ui/Utilities/DropdownSelection";
import {
    getBranchesToFetch,
    getSelectionString,
    getTagsToFetch,
    restoreSelection,
    stringsToItems,
    tagsToItems
} from "../../Utils";

describe("Utils", () => {
    const items = stringsToItems(["c", "a", "d", "b"]);

    test("stringsToItems - Sorts the items and transforms only their text", () => {
        expect(stringsToItems(["refs/heads/b", "refs/heads/a"], s => s.replace("refs/heads/", ""))).toEqual([
            {id: "refs/heads/a", text: "a"},
            {id: "refs/heads/b", text: "b"}
        ]);
    });

    test.each([
        ["all", ["a", "b"]],
        ["", ["a", "b"]],
        [undefined, ["a", "b"]],
        ["a", ["a", "b"]],
        ["deleted", ["a", "b", "deleted"]],
        ["b,deleted", ["a", "b", "deleted"]],
        ["deleted ", ["a", "b", "deleted "]]
    ])("tagsToItems - Includes the missing tags of '%s'", (selectedTag, expected) => {
        expect(tagsToItems(["b", "a"], selectedTag).map(item => item.id)).toEqual(expected);
    });

    test.each(["release ", "release"])("Tags ending with a space are neither duplicated nor renamed when '%s' is saved", (saved) => {
        const tagItems = tagsToItems(["prd", "release "], saved);
        const selection = new DropdownMultiSelection();
        restoreSelection(selection, tagItems, saved);

        expect(tagItems.map(item => item.id)).toEqual(["prd", "release "]);
        expect(getSelectionString(selection, tagItems)).toEqual("release ");
    });

    test("restoreSelection - Prefers the exact name when tags only differ by a space", () => {
        const tagItems = tagsToItems(["release", "release "], "release ");
        const selection = new DropdownMultiSelection();
        restoreSelection(selection, tagItems, "release ");

        expect(getSelectionString(selection, tagItems)).toEqual("release ");
    });

    describe("getSelectionString", () => {
        test("Joins contiguous and separate ranges", () => {
            const selection = new DropdownMultiSelection();
            selection.select(0, 2);
            selection.select(3, 1, true);

            expect(getSelectionString(selection, items)).toEqual("a,b,d");
        });

        test.each([[undefined, "all"], ["none", "none"]])("Returns the empty value (%s) without selection", (emptyValue, expected) => {
            expect(getSelectionString(new DropdownMultiSelection(), items, emptyValue)).toEqual(expected);
        });
    });

    describe("restoreSelection", () => {
        test.each([
            ["b", true, "b"],
            ["a, d", true, "a,d"],
            ["a,deleted", true, "a"],
            ["deleted", false, ""],
            ["none", false, ""],
            ["", false, ""],
            [undefined, false, ""],
            ["all", true, ""]
        ])("Restoring '%s' returns %s and selects '%s'", (selectionString, expectedResult, expectedSelection) => {
            const selection = new DropdownMultiSelection();
            // Left over from a previous restoration, must never survive
            selection.select(2);

            expect(restoreSelection(selection, items, selectionString)).toEqual(expectedResult);
            expect(getSelectionString(selection, items, "")).toEqual(expectedSelection);
        });

        test("Items made unselectable by 'all' are selectable again after restoring another value", () => {
            const selection = new DropdownMultiSelection();

            restoreSelection(selection, items, "all", {makeAllUnselectable: true});
            expect(selection.unselectableCount).toEqual(items.length);

            restoreSelection(selection, items, "b", {makeAllUnselectable: true});
            expect(selection.unselectableCount).toEqual(0);
            expect(getSelectionString(selection, items)).toEqual("b");
        });
    });

    test.each([
        ["all", [undefined]],
        ["none", []],
        ["", []],
        ["refs/heads/a", ["refs/heads/a"]],
        ["refs/heads/a, refs/heads/b", ["refs/heads/a", "refs/heads/b"]]
    ])("getBranchesToFetch - '%s'", (selectedBranches, expected) => {
        expect(getBranchesToFetch(selectedBranches)).toEqual(expected);
    });

    test.each([
        ["all", [undefined]],
        [undefined, []],
        ["a", ["a"]],
        ["a,b", ["a", "b"]]
    ])("getTagsToFetch - '%s'", (selectedTag, expected) => {
        expect(getTagsToFetch(selectedTag)).toEqual(expected);
    });
});
