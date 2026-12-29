import * as SDK from "azure-devops-extension-sdk";
import {ObservableValue} from "azure-devops-ui/Core/Observable";
import {Observer} from "azure-devops-ui/Observer";
import {MessageCard, MessageCardSeverity} from "azure-devops-ui/MessageCard";
import {ISelectionRange} from "azure-devops-ui/Utilities/Selection";
import {Location} from "azure-devops-ui/Utilities/Position";
import {Dropdown, DropdownCallout, IDropdownCalloutProps} from "azure-devops-ui/Dropdown";
import {Button} from "azure-devops-ui/Button";
import { Toggle } from "azure-devops-ui/Toggle";
import {
    WidgetConfigurationSave,
    IWidgetConfiguration,
    IWidgetConfigurationContext,
    WidgetSettings, WidgetStatusHelper, WidgetStatus
} from "@tucrail/azure-devops-extension-api/Dashboard";

import React = require("react")
import {
    ConfigurationEvent,
    CustomSettings, SaveStatus
} from "@tucrail/azure-devops-extension-api/Dashboard";
import "azure-devops-ui/Core/override.css";
import "./configuration.scss"
import {IListBoxItem} from "azure-devops-ui/ListBox";
import {
    BuildDefinition3_2,
    BuildRestClient
} from "@tucrail/azure-devops-extension-api/Build";
import {GitRestClient} from "@tucrail/azure-devops-extension-api/Git";
import {CommonServiceIds, IProjectPageService, getClient} from "@tucrail/azure-devops-extension-api/Common";
import {TextField} from "azure-devops-ui/TextField";
import {Checkbox} from "azure-devops-ui/Checkbox";
import {DropdownMultiSelection} from "azure-devops-ui/Utilities/DropdownSelection";
import {exportToJsonFile, getSelectionString, restoreSelection, stringsToItems, tagsToItems} from "./Utils";
import {ConfigurationWidgetState, IProps, WidgetConfigurationSettings} from "./State";
import {showRootComponent} from "./Common";
import {startsWith} from "azure-devops-ui/Core/Util/String";

/**
 * Width of the list of tags: the whole pane except what is left of the dropdown and a margin on the
 * right. The dropdown cuts off a list that does not fit in the pane.
 */
const getTagListWidth = () => document.documentElement.clientWidth - 70;

/**
 * Aligns the list with the left of its dropdown. By default it is aligned with the right, which only
 * leaves the space on the left of a narrow dropdown.
 */
const renderLeftAlignedCallout = (props: IDropdownCalloutProps) =>
    <DropdownCallout {...props}
                     anchorOrigin={{horizontal: Location.start, vertical: Location.end}}
                     dropdownOrigin={{horizontal: Location.start, vertical: Location.start}}/>;

export class ConfigurationWidget extends React.Component<IProps, ConfigurationWidgetState> implements IWidgetConfiguration{
    //#region fields

    private projectId = "";
    private buildDefinitionItems : IListBoxItem[] = [];
    private selectedBuildDefinition = new ObservableValue<string>("");
    // Reason of the last failed save, because WidgetConfigurationSave.Invalid() cannot carry a message
    private validationError = new ObservableValue<string>("");
    private tagDropdownMultiSelection = new DropdownMultiSelection();
    private branchDropdownMultiSelection = new DropdownMultiSelection();

    private widgetConfigurationContext?: IWidgetConfigurationContext;
    private workingConfigurationData: string = "{}";
    private persistedConfigurationData: string = "{}";

    private branchItems : IListBoxItem[] = [];

    private tagItems : IListBoxItem[] = [];

    // The dropdowns are disabled until their items are loaded: a list that is opened before that
    // does not adapt its position to the items, which are then cut off
    private branchesLoaded = false;
    private tagsLoaded = false;

    //#endregion



    constructor(props : IProps) {
        super(props)
        this.state = ConfigurationWidgetState.getEmptyObject();
    }

    //#region Widget events

    public componentDidMount() {
        SDK.init().then(() =>
        {
            SDK.register('DeploymentsWidget.Configuration', this
            )
            SDK.resize(350, 500)
            console.info("Initializing configuration widget state")
            //this.initializeState().then();
        })
    }

    componentDidUpdate(_prevProps: Readonly<IProps>, _prevState: Readonly<ConfigurationWidgetState>, _snapshot?: any) {
        try {
            this.validateConfiguration().then();
        }
        catch (e)
        {
            console.error(e)
        }
    }

    async onSave(): Promise<SaveStatus> {
        const result = await this.validateConfiguration(true);
        if (result.isValid && (result as any).customSettings) {
            this.workingConfigurationData = (result as any).customSettings.data;
            this.persistedConfigurationData = (result as any).customSettings.data;
            console.info("Configuration saved successfully");
        }
        return result;
    }

    async preload(_widgetSettings: WidgetSettings) {
        return WidgetStatusHelper.Success();
    }

    async load(
        widgetSettings: WidgetSettings,
        widgetConfigurationContext: IWidgetConfigurationContext
    ): Promise<WidgetStatus> {
        this.widgetConfigurationContext = widgetConfigurationContext;
        return this.handleSettings(widgetSettings, false);
    }

    async reload(
        widgetSettings: WidgetSettings
    ): Promise<WidgetStatus> {
        return this.handleSettings(widgetSettings, true);
    }

    private async handleSettings(widgetSettings: WidgetSettings, isReload: boolean): Promise<WidgetStatus> {
        try {
            if (widgetSettings.customSettings.data) {
                this.workingConfigurationData = widgetSettings.customSettings.data;
                this.persistedConfigurationData = widgetSettings.customSettings.data;
            }
            await this.setStateFromWidgetSettings(widgetSettings);
            return WidgetStatusHelper.Success();
        } catch (e) {
            console.error(`Failed ${isReload ? "reloading" : "loading"} configuration: ` + e)
            if (isReload) {
                return WidgetStatusHelper.Failure((e as any).toString());
            }
            return WidgetStatusHelper.Success((e as any).toString());
        }
    }

    //#endregion

    //#region State management

    /**
     * Converts the widget settings to the state of the widget component
     * @param widgetSettings The widget settings to convert
     * @private
     */
    private async setStateFromWidgetSettings(widgetSettings: WidgetSettings) {
        const settings = widgetSettings.customSettings.data;
        if(settings === null || settings === undefined || typeof settings === "undefined")
        {
            await this.initializeState();
        }
        else {
            const configuration = JSON.parse(settings) as WidgetConfigurationSettings;
            this.selectedBuildDefinition.value = configuration.definitionName;

            this.setState(ConfigurationWidgetState.fromWidgetConfigurationSettings(configuration),
                async () => {
                    await this.initializeState();
                });
        }


    }

    /**
     * Fills the branch dropdown with the branches of the selected build definition
     * @param definitionRepositoryId The repository id of the selected build definition
     * @param buildBranch The currently selected branch
     * @private
     */
    private async fillBranchesDropDown(definitionRepositoryId: string, buildBranch: string) {
        this.branchItems = [];
        this.branchesLoaded = false;
        this.branchDropdownMultiSelection.clear();
        this.branchDropdownMultiSelection.clearUnselectable();
        const codeClient = getClient<GitRestClient>(GitRestClient);

        const repositoryBranches = await codeClient.getBranches(definitionRepositoryId,
            this.projectId, undefined);

        const branchesArray = repositoryBranches.map((branch) => startsWith(branch.name, '/refs/heads/') ?
            branch.name : `refs/heads/${branch.name}`)
            .filter((value, index, self) => self.indexOf(value) === index);

        console.info(`Starting to populate the branch dropdown. ${branchesArray.length} branches to add`);

        this.branchItems = stringsToItems(branchesArray, b => b.replace("refs/heads/", ""));
        this.branchesLoaded = true;

        this.restoreBranchSelection(buildBranch);

        this.setState({
            isBranchDropdownDisabled: false
        });
    }

    private restoreBranchSelection(buildBranch: string) {
        const idTransformer = (b: string) => b.trim().startsWith("refs/heads/") ? b.trim() : `refs/heads/${b.trim()}`;
        const foundAny = restoreSelection(this.branchDropdownMultiSelection, this.branchItems, buildBranch, {
            makeAllUnselectable: true,
            idTransformer
        });

        if (buildBranch === "all") {
            this.setState({ selectedBranches: "all" });
        } else if (foundAny) {
            this.setState({
                selectedBranches: buildBranch.split(",").map(b => idTransformer(b))
                    .filter(b => this.branchItems.some(item => item.id === b)).join(",")
            });
        } else {
            this.setState({ selectedBranches: "none" });
        }
    }

    /**
     * Fills the tag dropdown with the tags of the selected build definition
     * @private
     */
    private async fillTagsDropDown() {
        const buildClient = getClient<BuildRestClient>(BuildRestClient);
        const tags = await buildClient.getTags(this.projectId);

        console.info(`Starting to populate the tag dropdown. ${tags.length} tags to add`);
        this.tagItems = tagsToItems(tags, this.state.selectedTag);
        this.tagsLoaded = true;

        restoreSelection(this.tagDropdownMultiSelection, this.tagItems, this.state.selectedTag);
        // Uses the exact names of the items, which can contain spaces that were not saved
        this.setState({ selectedTag: getSelectionString(this.tagDropdownMultiSelection, this.tagItems) });
    }

    /**
     * Initializes the state of the widget dropdowns on load
     * @private
     */
    private async initializeState() {
        const projectService = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService)
        console.info("Initializing project and build definitions list")
        const project = await projectService.getProject()
        console.info(`Project id is ${project?.id}`)
        this.projectId = project?.id!;
        const buildClient = getClient<BuildRestClient>(BuildRestClient);
        const buildDefinitions = await buildClient.getDefinitions(project!.id, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
            undefined, undefined, undefined, undefined, true, undefined, undefined);

        // Emptied in place because the dropdown keeps a reference to this array
        this.buildDefinitionItems.length = 0;
        await Promise.all(buildDefinitions.map(async (definition) => {
            this.buildDefinitionItems.push({
                id: definition.id.toString(),
                text: definition.name,
                data: definition
            });
            if(definition.id === this.state.selectedBuildDefinitionId)
            {
                this.selectedBuildDefinition.value = definition.name;
                this.setState({
                    isBranchDropdownDisabled: false
                });
                await this.fillBranchesDropDown(this.getDataAsBuildReference(definition).repository.id.toString(),
                    this.state.selectedBranches);
                await this.fillTagsDropDown();
            }
        }));
    }

    /**
     * Validates the configuration of the widget
     * @param showErrors Shows the errors to the user. Only for saves: this method also runs on every
     * state change, when the user may not have finished filling in the configuration
     * @private
     */
    private async validateConfiguration(showErrors: boolean = false) : Promise<SaveStatus>
    {
        const updateValidationError = (message: string) => {
            // Errors that are already visible are kept up to date while the user fixes them
            if (showErrors || this.validationError.value !== "") {
                this.validationError.value = message;
            }
        };
        try {
            const configuration = this.prepareConfiguration();
            const errorMessage = this.getValidationError(configuration);

            if(errorMessage !== "")
            {
                console.error("Invalid configuration: \n" +
                    errorMessage);
                updateValidationError(errorMessage.trim());
                return WidgetConfigurationSave.Invalid();
            }
            else {
                const customSettings: CustomSettings = {
                    data: JSON.stringify(configuration)
                };
                console.info("Configuration is valid");
                updateValidationError("");
                this.workingConfigurationData = customSettings.data;
                await this.widgetConfigurationContext?.notify(ConfigurationEvent.ConfigurationChange,
                    ConfigurationEvent.Args(customSettings));
                return  WidgetConfigurationSave.Valid(customSettings);
            }
        }
        catch (e) {
            console.error(e);
            updateValidationError("An unexpected error occurred while validating the configuration.");
            return WidgetConfigurationSave.Invalid();
        }
    }

    private prepareConfiguration(): WidgetConfigurationSettings {
        let branchName = this.state.selectedBranches;
        if(branchName !== "all" && branchName !== "none" && branchName !== "") {
            branchName = branchName.split(",")
                .map(b => b.trim().startsWith("refs/heads/") ? b.trim() : `refs/heads/${b.trim()}`)
                .join(",");
        }
        let configuration = ConfigurationWidgetState
            .toWidgetConfigurationSettings(this.state, this.selectedBuildDefinition.value)
        configuration.buildBranch = branchName;
        WidgetConfigurationSettings.normalizeSettings(configuration);
        return configuration;
    }

    private getValidationError(configuration: WidgetConfigurationSettings): string {
        let errorMessage = "";
        if(configuration.buildDefinition === -1)
        {
            errorMessage += "The build definition selected is invalid \n";
        }
        if(configuration.buildBranch === "" || configuration.buildBranch === "none")
        {
            errorMessage += "At least one branch must be selected \n";
        }
        if((configuration.buildCount as number) < 1 || (configuration.buildCount as number) > 50)
        {
            errorMessage += "The number of builds to show must be between 1 and 50 \n";
        }
        return errorMessage;
    }

    //#endregion

    //#region Event handlers

    /**
     * Event handler for when the build definition dropdown is changed
     * @param _event
     * @param selectedDropdown
     */
    private onBuildDropdownChange = async (_event: React.SyntheticEvent<HTMLElement>, selectedDropdown: IListBoxItem) => {
        this.branchDropdownMultiSelection.clear();
        this.branchDropdownMultiSelection.clearUnselectable();
        this.tagDropdownMultiSelection.clear();
        this.setState({
            isBranchDropdownDisabled: true,
            selectedTag: 'all',
            selectedBranches: "none"
        });
        this.selectedBuildDefinition.value = selectedDropdown.text || "";
        console.info(`Selected new build definition ${this.selectedBuildDefinition.value}`);
        this.setState({
            selectedBuildDefinitionId: this.getDataAsBuildReference(selectedDropdown.data!).id,
            selectedBranches: "none"
        });
        this.buildDefinitionItems!.find(d =>
            Number(this.getDataAsBuildReference(d).id) === Number(this.getDataAsBuildReference(selectedDropdown.data!).id));
        await this.fillBranchesDropDown(this.getDataAsBuildReference(selectedDropdown.data!).repository.id.toString(), 'none');
        await this.fillTagsDropDown();
    };

    /**
     * Event handler for when the build count is changed. Also controls the min and max value of the input field
     * @param _event
     * @param newValue
     */
    private onBuildCountChanged = (_event:  React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>, newValue : string) => {
        if(isNaN(parseInt(newValue, 10)))
        {
            return;
        }
        else if(parseInt(newValue, 10) < 1 || parseInt(newValue, 10) > 50)
        {
            return;
        }
        this.setState({
            buildCount: parseInt(newValue, 10)

        });
        this.validateConfiguration().then();
    }

    /**
     * Event handler for when the show stages checkbox is changed
     * @param _event
     * @param checked
     */
    private onShowStagesChanged = (_event: (React.MouseEvent<HTMLElement, MouseEvent> | React.KeyboardEvent<HTMLElement>), checked: boolean) => {
        this.setState({
            showStages: checked
        });
        this.validateConfiguration().then();
    };

    /**
     * Event handler for when the branch dropdown is changed
     * @param _event
     * @param _selectedDropdown
     */
    private onBranchDropdownChange = (_event: React.SyntheticEvent<HTMLElement>, _selectedDropdown: IListBoxItem) => {
        // Keyboard activation raises this event even for unselectable items
        if (this.state.selectedBranches === "all") {
            return;
        }
        this.setState({
            selectedBranches: getSelectionString(this.branchDropdownMultiSelection, this.branchItems, "none")
        });
    };

    /**
     * Makes every branch unselectable while "all" is selected. The dropdown calls this each time it
     * opens and discards the ranges set through addUnselectable.
     */
    private getUnselectableBranchRanges = (items: IListBoxItem[]): ISelectionRange[] =>
        this.state.selectedBranches === "all" && items.length > 0
            ? [{ beginIndex: 0, endIndex: items.length - 1 }]
            : [];

    private onClearBranchDropdownSelectionClicked() {
        this.branchDropdownMultiSelection.clear();
        this.branchDropdownMultiSelection.clearUnselectable();
        this.setState({ selectedBranches: "none" });
    }

    private onSelectAllBranchesClicked() {
        if (this.branchItems.length === 0) {
            return;
        }
        this.branchDropdownMultiSelection.clear();
        this.branchDropdownMultiSelection.clearUnselectable();
        this.branchDropdownMultiSelection.addUnselectable(0, this.branchItems.length);
        this.setState({ selectedBranches: "all" });
    }


    /**
     * Event handler for when the tag dropdown is changed
     * @param _event
     * @param _selectedDropdown
     */
    private onTagDropdownChange = (_event: React.SyntheticEvent<HTMLElement>, _selectedDropdown: IListBoxItem) => {
        this.setState({
            selectedTag: getSelectionString(this.tagDropdownMultiSelection, this.tagItems)
        });
    }

    private onClearTagDropdownSelectionClicked()
    {
        this.tagDropdownMultiSelection.clear();
        this.setState({
            selectedTag: "all"
        });
    }

    private onTagToggleChange = (_event: React.SyntheticEvent<HTMLElement>, checked: boolean) => {
        this.setState({
            matchAnyTagSelected: this.state.matchAnyTagSelected === undefined ? true : checked
        })
    }

    private onExportSavedConfig = () => {
        exportToJsonFile(this.persistedConfigurationData, "widget-configuration-saved.json");
        console.info("Saved configuration exported");
    };

    private onExportWorkingConfig = () => {
        exportToJsonFile(this.workingConfigurationData, "widget-configuration-working.json");
        console.info("Working configuration exported");
    };

    //#endregion

    //#region Helper methods

    private getDataAsBuildReference(data: {}) : BuildDefinition3_2 {
        return data as BuildDefinition3_2;
    }

    //#endregion


    //#region render
    public render() {
        return this.state && (
            <div className={"widget-configuration"}>
                <Observer validationError={this.validationError}>
                    {(props: { validationError: string }) =>
                        props.validationError !== "" ? (
                            <MessageCard className={"validation-error"} severity={MessageCardSeverity.Error}>
                                {props.validationError}
                            </MessageCard>
                        ) : null
                    }
                </Observer>
                <div id={"build_definition"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <label>Build Definition: </label>
                    <Dropdown items={this.buildDefinitionItems}
                              noItemsText={"No build definition was found"}
                              className={"dropdown-element"}
                              placeholder={this.state.selectedBuildDefinitionId === -1 ? "Select a build definition" : this.selectedBuildDefinition.value}
                              onSelect={this.onBuildDropdownChange}

                    required={true}/>

                </div>

                <div id={"branch"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <label>Branch: </label>
                    <Dropdown role={"branch-dropdown"}
                              items={this.branchItems}
                              noItemsText={"No branch was found"}
                              containerClassName={"full-width"}
                              className={"dropdown-element full-width"}
                              showFilterBox={true}
                              filterPlaceholderText={"Search branches..."}
                              actions={[
                                  {
                                      className: "bolt-dropdown-action-right-button",
                                      disabled: this.branchItems.length === 0,
                                      iconProps: { iconName: "CheckList" },
                                      text: "Select all",
                                      onClick: () => {
                                          this.onSelectAllBranchesClicked();
                                      }
                                  },
                                  {
                                      className: "bolt-dropdown-action-right-button",
                                      disabled: this.branchDropdownMultiSelection.selectedCount === 0 && !(this.state.selectedBranches === "all"),
                                      iconProps: { iconName: "Clear" },
                                      text: "Clear",
                                      onClick: () => {
                                          this.onClearBranchDropdownSelectionClicked();
                                      }
                                  }
                              ]}
                              placeholder={this.state.selectedBranches === "" ? "Select a branch" :
                                  this.state.selectedBranches === "none" ? "No branches selected" :
                                  this.state.selectedBranches === "all" ? "All branches" :
                                  this.state.selectedBranches.split(",").map(b => b.replace("refs/heads/", "")).join(", ")}
                              onSelect={this.onBranchDropdownChange}
                              disabled={this.state.isBranchDropdownDisabled || !this.branchesLoaded}
                              getUnselectableRanges={this.getUnselectableBranchRanges}
                              selection={this.branchDropdownMultiSelection}/>

                </div>
                <div id={"build_count"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <TextField
                        value={this.state.buildCount.toString()}
                        inputType={"number"}
                        onChange={this.onBuildCountChanged}
                        required={true}
                        className={"dropdown-element"}
                        label={"Builds to show"}/>

                </div>
                <div id={"tags"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <label>Tags: </label>
                    <Dropdown role={"tag-dropdown"}
                              items={this.tagItems}
                              disabled={!this.tagsLoaded}
                              minCalloutWidth={getTagListWidth()}
                              renderCallout={renderLeftAlignedCallout}
                              className={"dropdown-element"}
                              actions={[
                                  {
                                      className: "bolt-dropdown-action-right-button",
                                      disabled: this.tagDropdownMultiSelection.selectedCount === 0,
                                      iconProps: { iconName: "Clear" },
                                      text: "Clear",
                                      onClick: () => {
                                          this.onClearTagDropdownSelectionClicked();
                                      }
                                  }
                              ]}
                              noItemsText={"No tag was found"}
                              placeholder={this.state?.selectedTag === "" ? "Select a tag" : this.state?.selectedTag ?? "all"}
                              onSelect={this.onTagDropdownChange}
                              selection={this.tagDropdownMultiSelection}
                              />

                    <Toggle offText={"Match all"}
                            onText={"Match any"}
                            checked={this.state.matchAnyTagSelected}
                            onChange={this.onTagToggleChange }>
                    </Toggle>

                </div>
                <div id={"show stages"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <Checkbox
                        checked={this.state.showStages}
                        className={"dropdown-element"}
                        onChange={this.onShowStagesChanged}
                        label={"Show Stages"}
                    ></Checkbox>
                </div>
                <div id={"export saved configuration"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <Button text="Export Saved Configuration" onClick={this.onExportSavedConfig} iconProps={{iconName: "Save"}} />
                </div>

                <div id={"export working configuration"} className="flex-row" style={{margin: "8px", alignItems: "center"}}>
                    <Button text="Export Working Configuration" onClick={this.onExportWorkingConfig} iconProps={{iconName: "Save"}} />
                </div>


            </div>
        )
    }

    //#endregion
}

showRootComponent(<ConfigurationWidget/>);
