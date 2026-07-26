using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop.Pages;

public sealed partial class CampaignsPage : Page
{
    private WorkspaceViewModel ViewModel => App.Workspace;

    public CampaignsPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
    }

    private async void Run_Click(object sender, RoutedEventArgs e)
    {
        if ((sender as Button)?.CommandParameter is string id)
            await ViewModel.RunCampaignAsync(id);
    }

    private async void Accept_Click(object sender, RoutedEventArgs e)
    {
        if ((sender as Button)?.CommandParameter is string id)
            await ViewModel.DecideCampaignAsync(id, "accept");
    }

    private async void Reopen_Click(object sender, RoutedEventArgs e)
    {
        if ((sender as Button)?.CommandParameter is string id)
            await ViewModel.DecideCampaignAsync(id, "reopen");
    }
}
