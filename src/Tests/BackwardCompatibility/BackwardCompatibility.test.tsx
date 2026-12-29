import React from "react";
import {render} from "@testing-library/react";
import {Widget} from "../../widget";
import {ConfigurationWidget} from "../../configuration";
import {WidgetState} from "../../State";
import {delay, getWidgetSettings, resetMocks} from "../../__mocks__/Common";
import {spyWidgetCallBackAccessor} from "../../__mocks__/azure-devops-extension-sdk";
import {IWidgetConfigurationContext} from "../../__mocks__/@tucrail/azure-devops-extension-api/Dashboard";
import {createDefinition, mockGetBuilds, mockGetDefinitions, mockGetTags} from "../../__mocks__/@tucrail/azure-devops-extension-api/Build";
import {createBranchStat, mockGetBranches} from "../../__mocks__/@tucrail/azure-devops-extension-api/Git";

jest.mock('../../Common');

/**
 * Configurations as 2.1.0.1 saved them: one branch or "all", tags separated by commas.
 * 2.1.0.1 did not save any version, which getWidgetSettings reproduces.
 */
const savedBy2101 = {
    buildDefinition: 42,
    buildBranch: "refs/heads/master",
    definitionName: "CI Pipeline",
    buildCount: 5,
    defaultTag: "all",
    showStages: true,
    matchAnyTag: false
};

describe("Configuration saved by 2.1.0.1", () => {
    beforeEach(() => {
        resetMocks();
        mockGetBuilds.mockClear();
        mockGetDefinitions.mockReturnValue([createDefinition(42, "CI Pipeline")]);
        mockGetBranches.mockReturnValue([createBranchStat("develop"), createBranchStat("master")]);
        mockGetTags.mockReturnValue(["prd", "uat"]);
    });

    const master = "refs/heads/master";

    test.each([
        ["a single branch", {}, [{branchName: master, tagFilters: undefined}]],
        ["all branches", {buildBranch: "all"}, [{branchName: undefined, tagFilters: undefined}]],
        ["all of several tags", {defaultTag: "prd,uat"}, [{branchName: master, tagFilters: ["prd", "uat"]}]],
        ["any of several tags", {defaultTag: "prd,uat", matchAnyTag: true},
            [{branchName: master, tagFilters: ["prd"]}, {branchName: master, tagFilters: ["uat"]}]],
        ["any tag without tags", {matchAnyTag: true}, [{branchName: master, tagFilters: undefined}]]
    ])("Widget requests the expected builds for %s", async (_name, overrides, expectedRequests) => {
        const settings = getWidgetSettings({...savedBy2101, ...overrides});
        const {container} = render(<Widget/>);
        await delay(1);
        const widget = spyWidgetCallBackAccessor as unknown as Widget;

        await widget.preload(settings);
        await widget.load(settings);

        expect(mockGetBuilds.mock.calls.map(([request]) => request))
            .toEqual(expectedRequests.map(request => ({...request, top: 5})));
        expect(container.querySelector(".inner-title")!.textContent).toEqual("CI Pipeline");
    });

    async function openAndSave(configuration: object): Promise<any> {
        render(<ConfigurationWidget/>);
        await delay(1);
        const widget = spyWidgetCallBackAccessor as unknown as ConfigurationWidget;
        await widget.load(getWidgetSettings(configuration), new IWidgetConfigurationContext());
        await delay(20);
        return widget.onSave();
    }

    test.each([
        ["a single branch", {}],
        ["all branches", {buildBranch: "all"}],
        ["several tags", {defaultTag: "prd,uat", matchAnyTag: true}],
        ["a tag deleted since then", {defaultTag: "deleted"}],
        ["hidden stages", {showStages: false}]
    ])("Opening and saving the configuration pane changes nothing for %s", async (_name, overrides) => {
        const configuration = {...savedBy2101, ...overrides};

        const result = await openAndSave(configuration);

        expect(result.isValid).toEqual(true);
        expect(JSON.parse(result.customSettings.data)).toEqual(configuration);
    });

    // 2.1.0.1 silently fell back to "all" here
    test("A branch deleted since then must be selected again", async () => {
        const result = await openAndSave({...savedBy2101, buildBranch: "refs/heads/deleted"});

        expect(result.isValid).toEqual(false);
    });

    test("Older configurations with numbers saved as strings and without matchAnyTag are normalized", () => {
        const {matchAnyTag, ...older} = {...savedBy2101, buildDefinition: "42", buildCount: "5"};

        const state = WidgetState.fromWidgetConfigurationSettings(older as any, undefined);

        expect(state).toMatchObject({selectedBuildDefinitionId: 42, buildCount: 5, matchAnyTagSelected: false});
    });
});
