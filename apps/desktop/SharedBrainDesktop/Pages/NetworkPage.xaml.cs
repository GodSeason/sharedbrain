using System.ComponentModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop.Pages;

public sealed partial class NetworkPage : Page
{
    private WorkspaceViewModel ViewModel => App.Workspace;

    public NetworkPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += NetworkPage_Loaded;
        Unloaded += NetworkPage_Unloaded;
    }

    private void NetworkPage_Loaded(object sender, RoutedEventArgs e)
    {
        ViewModel.PropertyChanged += ViewModel_PropertyChanged;
        UpdateMap();
    }

    private void NetworkPage_Unloaded(object sender, RoutedEventArgs e) =>
        ViewModel.PropertyChanged -= ViewModel_PropertyChanged;

    private void ViewModel_PropertyChanged(object? sender, PropertyChangedEventArgs e) =>
        UpdateMap();

    private void UpdateMap() =>
        NetworkMap.SetNetwork(
            ViewModel.ComputeNodes,
            ViewModel.IsActivated,
            ViewModel.Campaigns,
            ViewModel.Jobs,
            ViewModel.WorkReceipts);

}
