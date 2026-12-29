# Azure DevOps pipeline overview

## For Azure DevOps Server users

Currently, this widget is only compatible with Azure DevOps server 2022.2 due to api-version changes in the azure devops extension library.

This issue will be fixed in all versions above or equal to 2.1.0.0 . However, until then, old and new installations of the widget are expected to not work on versions of Azure DevOps server at 2022.1 patch x and lower.

## How it works

This widget allows you to display the various builds executed on a specific pipeline for one, several or all branches.
![Image of the widget](img/widget.png)

You can also filter them by tags to further reduce the scope of the widget and track your release more precisely.

## Configuration

You can configure the following properties of your widget:
- Size: You can increase or reduce the size of your widget to adapt it to the amount of builds or stage you are displaying
- Build definition: You can choose which build definition inside your `Pipelines` blade to use for the widget
- Branch: You can choose one or more branches to monitor with your build. Search for a branch by name, use `Select all` to monitor every branch, or `Clear` to start over. While all branches are selected, use `Clear` before choosing specific ones
- Builds to show: You can specify how many builds you want to display
- Tags: Filter your builds to only display builds tagged with a specific keyword.
- Match any/all: Select if the tags selected should be matched all at once or any of them.
- Show Stages: Allows you to only show the overall result of the build or a breakdown stage by stage.
- Export: You can export the saved configuration, or the one you are currently editing, as a JSON file

![Image of the configuration panel](img/configuration.png)

## Release notes

### 2.2.0.1

Fixed:
- The lists of branches and tags could be cut off, which hid their last items and the `Clear` button
- Long branch and tag names are now displayed completely in the lists
- Tags starting or ending with a space were displayed twice

### 2.2.0.0

New:
- Select several branches at once, with a search box and a `Select all` button
- Export the configuration of the widget as a JSON file
- See why a configuration cannot be saved

Fixed:
- The arrow of the dropdowns was displayed as a square
- The tags of the widget were not updated after changing its configuration
- A build with several of the selected tags was displayed more than once with `Match any`
- Widgets without configuration now display an icon

Changed:
- If the configured branch no longer exists, you must select another one the next time you save the configuration. Previously, the widget switched to all branches
- If a configured tag no longer exists, it stays in the filter and its name is displayed until you remove it

## How you can help to improve this widget

As you can see, while this widget works for simple, linear builds. It is principally focused on release management
making use of a few branches per dashboard.

As such, here is a small list of improvements we would like to implement, and you could help us improve on

### Support for multi-stage display

Sometimes, you can have multiple stage that depends on a single stage and run in parallel. This widget has no way of
displaying this currently. This would likely be implemented through a third party graph library.

### Better UI

Regardless of the previous points. The UI is "Bare bone" and could be heavily improved.
