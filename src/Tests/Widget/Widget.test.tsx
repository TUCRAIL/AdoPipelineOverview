import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import {Widget} from "../../widget";
import React from "react";
import {WidgetSettings} from "@tucrail/azure-devops-extension-api/Dashboard";
import {mockGetProject, spyWidgetCallBackAccessor} from "../../__mocks__/azure-devops-extension-sdk";
import {
    filledWidgetConfiguration, delay, getWidgetSettings, resetMocks
} from "../../__mocks__/Common";
import {BuildResult, createBuild, mockGetBuilds, mockGetTags} from "../../__mocks__/@tucrail/azure-devops-extension-api/Build";
import {WidgetConfigurationSettings} from "../../State";


jest.mock('../../Common');


describe("Widget", () => {
    afterEach(() => {
        resetMocks();
    })

    test('Widget - Render with no configuration', async() => {
        render(
                <Widget></Widget>

        )

        await delay(1);
        const args = getWidgetSettings();

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.load(args);
        await widget.reload(args);

        await delay(1);

        const icon = screen.getByRole("img", {name: "Widget not configured"});
        expect(icon.querySelector(".ms-Icon--Settings")).not.toBeNull();
    })

    test('Widget - Render with filled configuration', async() => {
        render(
            <Widget></Widget>

        )

        await delay(1);
        const args = getWidgetSettings(filledWidgetConfiguration);

        mockGetBuilds.mockReturnValue([
            createBuild(BuildResult.Succeeded)
        ]);

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.preload(args);
        await widget.load(args);

        await delay(1);


    })

    test('Widget - Render with filled configuration and tags', async() => {
        render(
            <Widget></Widget>

        )

        await delay(1);
        const args = getWidgetSettings(filledWidgetConfiguration);

        mockGetBuilds.mockReturnValue([
            createBuild(BuildResult.Succeeded)
        ]);

        mockGetTags.mockReturnValue([
            "tag1",
            "tag2"
        ])

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.preload(args);
        await widget.load(args);
        await widget.reload(args);

        await delay(1);


    })

    it.each([
        true,
        false
    ])('Widget - Render with filled configuration, pre-selected tag and "matchAnyTag" set to %s', async(matchAnyTag) => {
        render(
            <Widget></Widget>

        )

        await delay(1);
        let configuration = filledWidgetConfiguration.clone();
        configuration.defaultTag = "tag1";
        configuration.matchAnyTag = matchAnyTag;
        const args = getWidgetSettings(configuration);

        mockGetBuilds.mockReturnValue([
            createBuild(BuildResult.Succeeded)
        ]);

        mockGetTags.mockReturnValue([
            "tag1",
            "tag2"
        ])

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.preload(args);
        await widget.load(args);

        await delay(1);


    })

    test("Widget - Render tag selection dropdown, select a tag then clear them all", async () => {
        render(
            <Widget></Widget>

        )

        await delay(1);
        const args = getWidgetSettings(filledWidgetConfiguration);

        mockGetBuilds.mockReturnValue([
            createBuild(BuildResult.Succeeded)
        ]);

        mockGetTags.mockReturnValue([
            "tag1",
            "tag2"
        ])

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.preload(args);
        await widget.load(args);
        await widget.reload(args);

        await delay(1);

        await delay(500);

        const tagDropdown = screen.getByRole("button");
        fireEvent.click(tagDropdown);
        await delay(500);
        const tagElementToClick = screen.getByText("tag2", {exact: false});
        fireEvent.click(tagElementToClick);
        const clearElement = screen.getByText("Clear", {exact: false});
        fireEvent.click(clearElement);
    })

    test("Widget - Render with invalid data", async () => {
        render(
            <Widget></Widget>

        )

        await delay(1);
        const args = getWidgetSettings(filledWidgetConfiguration);

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        mockGetProject.mockReturnValue({
            id: "invalidId",
            name: "Invalid project"
        })

        await widget.load(args);
        await widget.reload(args);

        await delay(1);
    });

    it.each([
        ["refs/heads/master,refs/heads/develop", 2],
        ["refs/heads/master", 1]
    ])('Widget - Render with multi-branch configuration: %s makes %d getBuilds call(s)', async(buildBranch, expectedCallCount) => {
        render(
            <Widget></Widget>
        )

        await delay(1);
        // Use a fresh configuration to avoid state pollution from earlier tests
        const configuration = new WidgetConfigurationSettings(1, buildBranch, "definitionName", 5, "all", false, false);
        const args = getWidgetSettings(configuration);

        // Ensure mockGetProject returns a valid project so that preload sets the correct projectId
        mockGetProject.mockReturnValue({ id: "buildClient", name: "buildClient" });
        mockGetBuilds.mockReturnValue([]);
        const callsBefore = mockGetBuilds.mock.calls.length;

        // @ts-ignore
        const widget = spyWidgetCallBackAccessor as Widget;

        await widget.preload(args);
        await widget.load(args);

        // One getBuilds call is expected per branch in the configuration
        expect(mockGetBuilds.mock.calls.length - callsBefore).toEqual(expectedCallCount);
    });

    describe("Reload", () => {
        const configurationWithTag = (tag: string, matchAnyTag: boolean = false) =>
            getWidgetSettings(new WidgetConfigurationSettings(1, "all", "definitionName", 5, tag, true, matchAnyTag));

        async function loadWidget(settings: WidgetSettings) {
            mockGetProject.mockReturnValue({ id: "buildClient", name: "buildClient" });
            const {container} = render(<Widget></Widget>);
            await delay(1);
            const widget = spyWidgetCallBackAccessor as unknown as Widget;
            await widget.preload(settings);
            await widget.load(settings);
            return {
                widget,
                tagInput: () => container.querySelector(".widget-tag-dropdown input") as HTMLInputElement,
                buildRows: () => container.querySelectorAll("#build-container table > tbody > tr")
            };
        }

        test.each([
            ["tag1", "tag2", "tag2"],
            ["tag1", "tag1,tag2", "tag1 (+1)"],
            ["tag1,tag2", "tag2", "tag2"],
            ["tag1", "all", "all"],
            ["all", "tag1", "tag1"],
            ["tag1", "deleted", "deleted"],
            ["tag1", "deleted,tag2", "deleted (+1)"]
        ])("Widget - Changing the configured tags from '%s' to '%s' shows '%s' in the dropdown", async (before, after, expected) => {
            mockGetTags.mockReturnValue(["tag1", "tag2"]);
            const {widget, tagInput} = await loadWidget(configurationWithTag(before));

            await widget.reload(configurationWithTag(after));

            expect(tagInput().value).toEqual(expected);
        });

        test("Widget - A deleted tag stays in the filter until the user removes it", async () => {
            mockGetTags.mockReturnValue(["tag1"]);
            mockGetBuilds.mockClear();
            const {widget, tagInput} = await loadWidget(configurationWithTag("deleted"));
            const lastRequestedTags = () => mockGetBuilds.mock.calls[mockGetBuilds.mock.calls.length - 1][0].tagFilters;
            expect(lastRequestedTags()).toEqual(["deleted"]);

            fireEvent.click(tagInput());
            fireEvent.click(await screen.findByText("tag1"));
            await waitFor(() => expect(lastRequestedTags()).toEqual(["deleted", "tag1"]));

            fireEvent.click(screen.getByText("deleted"));
            await waitFor(() => expect(lastRequestedTags()).toEqual(["tag1"]));
            expect(widget.state.selectedTag).toEqual("tag1");
        });

        test("Widget - The tag dropdown is disabled until the tags are loaded", async () => {
            let finishTags: (tags: string[]) => void = () => {};
            mockGetTags.mockReturnValueOnce(new Promise(resolve => finishTags = resolve));
            const {container} = render(<Widget></Widget>);
            await delay(1);
            const widget = spyWidgetCallBackAccessor as unknown as Widget;
            mockGetProject.mockReturnValue({ id: "buildClient", name: "buildClient" });
            await widget.preload(configurationWithTag("all"));
            const loading = widget.load(configurationWithTag("all"));
            const tagInput = () => container.querySelector(".widget-tag-dropdown input") as HTMLInputElement;
            await waitFor(() => expect(tagInput()).not.toBeNull());
            expect(tagInput().disabled).toEqual(true);

            finishTags(["tag1"]);
            await loading;
            expect(tagInput().disabled).toEqual(false);
        });

        test("Widget - A tag created after the first load is available after a reload", async () => {
            mockGetTags.mockReturnValue([]);
            const {widget, tagInput} = await loadWidget(configurationWithTag("all"));

            mockGetTags.mockReturnValue(["new-tag"]);
            await widget.reload(configurationWithTag("all"));
            fireEvent.click(tagInput());

            expect(await screen.findByText("new-tag")).not.toBeNull();
        });

        test("Widget - A slow older reload does not overwrite a newer one", async () => {
            mockGetTags.mockReturnValue(["tag1", "tag2"]);
            const {widget, tagInput, buildRows} = await loadWidget(configurationWithTag("all"));

            let finishOlderRequest: (builds: object[]) => void = () => {};
            mockGetBuilds.mockReturnValueOnce(new Promise(resolve => finishOlderRequest = resolve));
            const olderReload = widget.reload(configurationWithTag("tag1"));
            await widget.reload(configurationWithTag("tag2"));
            finishOlderRequest([createBuild(BuildResult.Succeeded, 1)]);
            await olderReload;

            expect(tagInput().value).toEqual("tag2");
            expect(buildRows().length).toEqual(0);
        });

        test("Widget - A build matching several tags is shown once, newest build first", async () => {
            mockGetTags.mockReturnValue(["tag1", "tag2"]);
            // The API returns new objects on each call
            mockGetBuilds.mockImplementation(() => [
                createBuild(BuildResult.Succeeded, 1),
                createBuild(BuildResult.Succeeded, 2)
            ]);

            const {buildRows} = await loadWidget(configurationWithTag("tag1,tag2", true));

            expect(buildRows().length).toEqual(2);
            expect(buildRows()[0].textContent).toContain("2");
        });
    });
})
