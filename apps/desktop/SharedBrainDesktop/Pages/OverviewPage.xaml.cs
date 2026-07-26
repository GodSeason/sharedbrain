using System.ComponentModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop.Pages;

public sealed partial class OverviewPage : Page
{
    public WorkspaceViewModel ViewModel => App.Workspace;

    public OverviewPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += OverviewPage_Loaded;
        Unloaded += OverviewPage_Unloaded;
    }

    private void OverviewPage_Loaded(object sender, RoutedEventArgs e)
    {
        ViewModel.PropertyChanged += ViewModel_PropertyChanged;
        UpdateMap();
    }

    private void OverviewPage_Unloaded(object sender, RoutedEventArgs e) =>
        ViewModel.PropertyChanged -= ViewModel_PropertyChanged;

    private void ViewModel_PropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(ViewModel.Profile)
            or nameof(ViewModel.Metrics)
            or nameof(ViewModel.IsActivated)
            or nameof(ViewModel.Campaigns)
            or nameof(ViewModel.Jobs)
            or nameof(ViewModel.WorkReceipts)
            or nameof(ViewModel.ComputeNodes))
        {
            UpdateMap();
        }
    }

    private void UpdateMap() =>
        BrainMap.SetNetwork(
            ViewModel.ComputeNodes,
            ViewModel.IsActivated,
            ViewModel.Campaigns,
            ViewModel.Jobs,
            ViewModel.WorkReceipts);

    private async void Activate_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.ActivateAsync();
        UpdateMap();
    }

    private void StopNodeConnection_Click(object sender, RoutedEventArgs e)
    {
        ViewModel.StopNodeConnection();
        UpdateMap();
    }

    private async void Sync_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.SyncAsync();
        UpdateMap();
    }

    private void OpenNetwork_Click(object sender, RoutedEventArgs e)
    {
        if (Frame is not null) Frame.Navigate(typeof(NetworkPage));
    }
}
