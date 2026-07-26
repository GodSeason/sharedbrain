using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.Models;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop.Pages;

public sealed partial class WorkspacePage : Page
{
    private WorkspaceViewModel ViewModel => App.Workspace;

    public WorkspacePage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += WorkspacePage_Loaded;
    }

    private async void WorkspacePage_Loaded(object sender, RoutedEventArgs e) =>
        await ViewModel.LoadWorkspaceIdeAsync();

    private async void RefreshWorkspace_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.LoadWorkspaceIdeAsync();

    private async void WorkspaceFiles_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (e.AddedItems.FirstOrDefault() is WorkspaceFileItem file)
            await ViewModel.OpenWorkspaceFileAsync(file.Path);
    }

    private async void WorkspaceSearch_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (e.AddedItems.FirstOrDefault() is WorkspaceSearchResult result)
            await ViewModel.OpenWorkspaceFileAsync(result.Path);
    }

    private async void SearchWorkspace_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.SearchWorkspaceAsync();

    private async void PreviewDiff_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.PreviewWorkspaceDiffAsync();

    private async void ApplyPatch_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.ApplySelectedWorkspacePatchAsync();

    private async void QueueTerminal_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.QueueWorkspaceTerminalAsync();
}
