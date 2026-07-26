using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.Models;

namespace SharedBrainDesktop.Pages;

public sealed partial class ComputePage : Page
{
    public ComputePage()
    {
        InitializeComponent();
        DataContext = App.Workspace;
    }

    private async void SavePolicy_Click(object sender, Microsoft.UI.Xaml.RoutedEventArgs e)
    {
        if ((sender as Button)?.CommandParameter is ComputeNodeItem node)
        {
            await App.Workspace.UpdateComputePolicyAsync(node);
        }
    }
}
