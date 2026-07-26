using Microsoft.UI.Xaml.Controls;

namespace SharedBrainDesktop.Pages;

public sealed partial class AuditPage : Page
{
    public AuditPage()
    {
        InitializeComponent();
        DataContext = App.Workspace;
    }
}
