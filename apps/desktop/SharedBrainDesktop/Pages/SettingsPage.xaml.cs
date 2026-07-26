using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SharedBrainDesktop.Pages;

public sealed partial class SettingsPage : Page
{
    private bool _isInitializing;

    public SettingsPage()
    {
        _isInitializing = true;
        InitializeComponent();
        DataContext = App.Workspace;
        ApplyLanguage();
        ThemePicker.SelectedIndex = App.RequestedElementTheme switch
        {
            ElementTheme.Light => 1,
            ElementTheme.Default => 2,
            _ => 0
        };
        LanguagePicker.SelectedIndex = App.Texts.LanguagePreference switch
        {
            "en-US" => 1,
            "es-419" => 2,
            "system" => 3,
            _ => 0
        };
        _isInitializing = false;
        App.LanguageChanged += App_LanguageChanged;
        Unloaded += (_, _) => App.LanguageChanged -= App_LanguageChanged;
    }

    private void ThemePicker_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_isInitializing || e.AddedItems.FirstOrDefault() is not ComboBoxItem item)
        {
            return;
        }
        App.ApplyTheme(item.Tag?.ToString() switch
        {
            "light" => ElementTheme.Light,
            "dark" => ElementTheme.Dark,
            _ => ElementTheme.Default
        });
    }

    private void LanguagePicker_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_isInitializing || e.AddedItems.FirstOrDefault() is not ComboBoxItem item)
        {
            return;
        }

        App.ApplyLanguage(item.Tag?.ToString() ?? "pt-BR");
    }

    private void App_LanguageChanged(object? sender, EventArgs e) => ApplyLanguage();

    private void ApplyLanguage()
    {
        var expectedLanguageIndex = App.Texts.LanguagePreference switch
        {
            "en-US" => 1,
            "es-419" => 2,
            "system" => 3,
            _ => 0
        };
        if (LanguagePicker.SelectedIndex != expectedLanguageIndex)
        {
            _isInitializing = true;
            LanguagePicker.SelectedIndex = expectedLanguageIndex;
            _isInitializing = false;
        }

        PageTitle.Text = App.Texts.Get("settings.title");
        PageSubtitle.Text = App.Texts.Get("settings.subtitle");
        StateTitle.Text = App.Texts.Get("settings.state.title");
        DeactivateButton.Content = App.Texts.Get("settings.deactivate");
        AppearanceTitle.Text = App.Texts.Get("settings.appearance.title");
        ThemePicker.Header = App.Texts.Get("settings.theme.header");
        DarkThemeOption.Content = App.Texts.Get("settings.theme.dark");
        LightThemeOption.Content = App.Texts.Get("settings.theme.light");
        SystemThemeOption.Content = App.Texts.Get("settings.theme.system");
        ThemeNote.Text = App.Texts.Get("settings.theme.note");
        LanguagePicker.Header = App.Texts.Get("settings.language.header");
        SystemLanguageOption.Content = App.Texts.Get("settings.language.system");
        LanguageNote.Text = App.Texts.Get("settings.language.note");
        AuthorizedTitle.Text = App.Texts.Get("settings.authorized.title");
        MetricsAuthorization.Content = App.Texts.Get("settings.authorized.metrics");
        WorkspaceAuthorization.Content = App.Texts.Get("settings.authorized.workspace");
        ResourcesAuthorization.Content = App.Texts.Get("settings.authorized.resources");
        BrowserAuthorization.Content = App.Texts.Get("settings.authorized.browser");
        CredentialsAuthorization.Content = App.Texts.Get("settings.authorized.credentials");
        FinancialAuthorization.Content = App.Texts.Get("settings.authorized.financial");
        TransparencyInfo.Title = App.Texts.Get("settings.transparency.title");
        TransparencyInfo.Message = App.Texts.Get("settings.transparency.message");
    }

    private async void Deactivate_Click(object sender, RoutedEventArgs e)
    {
        var dialog = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = App.Texts.Get("settings.dialog.title"),
            Content = App.Texts.Get("settings.dialog.content"),
            PrimaryButtonText = App.Texts.Get("settings.dialog.confirm"),
            CloseButtonText = App.Texts.Get("settings.dialog.cancel"),
            DefaultButton = ContentDialogButton.Close
        };
        if (await dialog.ShowAsync() == ContentDialogResult.Primary)
            await App.Workspace.DeactivateAsync();
    }
}
