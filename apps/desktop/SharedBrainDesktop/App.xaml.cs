using System.Globalization;
using Microsoft.UI.Xaml;
using SharedBrainDesktop.Services;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop;

public partial class App : Application
{
    private Window? _window;

    public static DesktopPreferencesService Preferences { get; } = new();
    public static UiTextService Texts { get; } = new(Preferences.Current.Language);
    public static Window? MainWindow { get; private set; }
    public static LiveRuntimeService Runtime { get; } = new();
    public static LiveApiService Api { get; } = new(Runtime);
    public static WorkspaceViewModel Workspace { get; } = new(Api);
    public static ElementTheme RequestedElementTheme { get; private set; } =
        Preferences.Current.Theme switch
        {
            "light" => ElementTheme.Light,
            "system" => ElementTheme.Default,
            _ => ElementTheme.Dark
        };

    public static event EventHandler? LanguageChanged;

    public App()
    {
        ApplyCulture(Texts.EffectiveLanguage);
        InitializeComponent();
    }

    protected override void OnLaunched(Microsoft.UI.Xaml.LaunchActivatedEventArgs args)
    {
        _window = new MainWindow();
        MainWindow = _window;
        ApplyTheme(RequestedElementTheme);
        _window.Closed += (_, _) =>
        {
            MainWindow = null;
            Runtime.Dispose();
        };
        _window.Activate();
    }

    public static void ApplyTheme(ElementTheme theme)
    {
        RequestedElementTheme = theme;
        Preferences.SetTheme(theme switch
        {
            ElementTheme.Light => "light",
            ElementTheme.Default => "system",
            _ => "dark"
        });
        if (Current is App app &&
            app._window?.Content is FrameworkElement root)
        {
            root.RequestedTheme = theme;
        }
    }

    public static void ApplyLanguage(string language)
    {
        Preferences.SetLanguage(language);
        Texts.SetLanguage(language);
        ApplyCulture(Texts.EffectiveLanguage);
        LanguageChanged?.Invoke(null, EventArgs.Empty);
    }

    private static void ApplyCulture(string language)
    {
        try
        {
            var culture = CultureInfo.GetCultureInfo(language);
            CultureInfo.CurrentCulture = culture;
            CultureInfo.CurrentUICulture = culture;
            CultureInfo.DefaultThreadCurrentCulture = culture;
            CultureInfo.DefaultThreadCurrentUICulture = culture;
        }
        catch (CultureNotFoundException)
        {
            // O fallback pt-BR do UiTextService mantém a interface utilizável.
        }
    }
}
