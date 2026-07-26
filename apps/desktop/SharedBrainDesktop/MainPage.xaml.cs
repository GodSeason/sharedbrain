using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using SharedBrainDesktop.Pages;
using SharedBrainDesktop.Services;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop;

public sealed partial class MainPage : Page
{
    private readonly DispatcherTimer _refreshTimer = new()
    {
        Interval = TimeSpan.FromSeconds(5)
    };
    private bool _localizationRefreshQueued;

    public WorkspaceViewModel ViewModel => App.Workspace;

    public MainPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        ApplyLanguage();
        App.LanguageChanged += App_LanguageChanged;
        ViewModel.PropertyChanged += ViewModel_PropertyChanged;
        _refreshTimer.Tick += RefreshTimer_Tick;
        Unloaded += (_, _) =>
        {
            App.LanguageChanged -= App_LanguageChanged;
            ViewModel.PropertyChanged -= ViewModel_PropertyChanged;
            _refreshTimer.Stop();
        };
    }

    private void App_LanguageChanged(object? sender, EventArgs e)
    {
        ApplyLanguage();
        QueueLocalizationRefresh();
    }

    private void ViewModel_PropertyChanged(
        object? sender,
        System.ComponentModel.PropertyChangedEventArgs e) =>
        QueueLocalizationRefresh();

    private void ApplyLanguage()
    {
        OverviewItem.Content = App.Texts.Get("nav.home");
        ChatItem.Content = App.Texts.Get("nav.chat");
        ModelsItem.Content = App.Texts.Get("nav.models");
        WorkspaceItem.Content = App.Texts.Get("nav.workspace");
        NetworkItem.Content = App.Texts.Get("nav.mining");
        LiveTreeItem.Content = App.Texts.Get("nav.unibrain");
        CampaignsItem.Content = App.Texts.Get("nav.campaigns");
        ComputeItem.Content = App.Texts.Get("nav.resources");
        RewardsItem.Content = App.Texts.Get("nav.sbr");
        MemoryItem.Content = App.Texts.Get("nav.memory");
        ActivityItem.Content = App.Texts.Get("nav.activity");
        SettingsItem.Content = App.Texts.Get("nav.settings");
        UiLocalizationService.Apply(this);
    }

    private async void Navigation_Loaded(object sender, RoutedEventArgs e)
    {
        ApplyLanguage();
        Navigation.SelectedItem = OverviewItem;
        ContentFrame.Navigate(typeof(OverviewPage));
        await ViewModel.InitializeAsync();
        ApplyLanguage();
        QueueLocalizationRefresh();
        _refreshTimer.Start();
    }

    private async void RefreshTimer_Tick(object? sender, object e)
    {
        await ViewModel.RefreshLiveStateAsync();
        QueueLocalizationRefresh();
    }

    private void Navigation_SelectionChanged(
        NavigationView sender,
        NavigationViewSelectionChangedEventArgs args)
    {
        var selectedItem =
            args.SelectedItemContainer as NavigationViewItem ??
            args.SelectedItem as NavigationViewItem;
        var tag = selectedItem?.Tag?.ToString();
        var target = tag switch
        {
            "chat" => typeof(ChatPage),
            "models" => typeof(ModelsPage),
            "workspace" => typeof(WorkspacePage),
            "network" => typeof(NetworkPage),
            "live-tree" => typeof(LiveTreePage),
            "campaigns" => typeof(CampaignsPage),
            "compute" => typeof(ComputePage),
            "rewards" => typeof(RewardsPage),
            "memory" => typeof(MemoryPage),
            "activity" => typeof(AuditPage),
            "settings" => typeof(SettingsPage),
            _ => typeof(OverviewPage)
        };
        if (ContentFrame.CurrentSourcePageType != target)
        {
            ContentFrame.Navigate(target);
        }
    }

    private void ContentFrame_Navigated(object sender, NavigationEventArgs e)
    {
        var item = e.SourcePageType == typeof(NetworkPage)
            ? NetworkItem
            : e.SourcePageType == typeof(ChatPage)
                ? ChatItem
                : e.SourcePageType == typeof(ModelsPage)
                    ? ModelsItem
                    : e.SourcePageType == typeof(WorkspacePage)
                        ? WorkspaceItem
                        : e.SourcePageType == typeof(LiveTreePage)
                            ? LiveTreeItem
                            : e.SourcePageType == typeof(CampaignsPage)
                                ? CampaignsItem
                                : e.SourcePageType == typeof(ComputePage)
                                    ? ComputeItem
                                    : e.SourcePageType == typeof(RewardsPage)
                                        ? RewardsItem
                                        : e.SourcePageType == typeof(MemoryPage)
                                            ? MemoryItem
                                            : e.SourcePageType == typeof(AuditPage)
                                            ? ActivityItem
                                            : e.SourcePageType == typeof(SettingsPage)
                                                ? SettingsItem
                                                : OverviewItem;
        if (!ReferenceEquals(Navigation.SelectedItem, item))
            Navigation.SelectedItem = item;
        QueueLocalizationRefresh();
    }

    private void QueueLocalizationRefresh()
    {
        if (_localizationRefreshQueued)
        {
            return;
        }

        _localizationRefreshQueued = true;
        DispatcherQueue.TryEnqueue(() =>
        {
            _localizationRefreshQueued = false;
            UiLocalizationService.Apply(this);
        });
    }
}
