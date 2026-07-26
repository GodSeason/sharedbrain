using Microsoft.UI.Xaml;
using Windows.Graphics;

namespace SharedBrainDesktop;

public sealed partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        ApplyLanguage();
        App.LanguageChanged += App_LanguageChanged;
        ExtendsContentIntoTitleBar = true;
        SetTitleBar(AppTitleBar);
        AppWindow.SetIcon("Assets/AppIcon.ico");
        AppWindow.Resize(new SizeInt32(1440, 900));
        RootFrame.Navigate(typeof(MainPage));
        Closed += (_, _) => App.LanguageChanged -= App_LanguageChanged;
    }

    private void App_LanguageChanged(object? sender, EventArgs e) => ApplyLanguage();

    private void ApplyLanguage() =>
        AppTitleBar.Subtitle = App.Texts.Get("window.subtitle");
}
