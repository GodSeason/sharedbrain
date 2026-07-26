using Microsoft.UI.Xaml.Controls;

namespace SharedBrainDesktop.Pages;

public sealed partial class MemoryPage : Page
{
    public MemoryPage()
    {
        InitializeComponent();
        DataContext = App.Workspace;
    }

    private async void Sync_Click(object sender, Microsoft.UI.Xaml.RoutedEventArgs e) =>
        await App.Workspace.SyncAsync();
}
