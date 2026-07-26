using Microsoft.UI.Xaml.Controls;

namespace SharedBrainDesktop.Pages;

public sealed partial class RewardsPage : Page
{
    public RewardsPage()
    {
        InitializeComponent();
        DataContext = App.Workspace;
    }
}
