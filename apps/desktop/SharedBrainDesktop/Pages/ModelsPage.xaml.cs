using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;

namespace SharedBrainDesktop.Pages;

public sealed partial class ModelsPage : Page
{
    private WorkspaceViewModel ViewModel => App.Workspace;

    public ModelsPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += ModelsPage_Loaded;
    }

    private async void ModelsPage_Loaded(object sender, RoutedEventArgs e)
    {
        await ViewModel.RefreshChatEngineStatusAsync();
        await ViewModel.LoadCloudModelsAsync();
        await ViewModel.LoadLocalModelsAsync();
    }

    private async void RefreshLocalModels_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.LoadLocalModelsAsync();

    private async void InstallRecommendedModel_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.InstallLocalModelAsync(ViewModel.LocalModelCatalog.Recommended.Id);

    private async void InstallLocalModel_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button button && button.Tag is string modelId)
            await ViewModel.InstallLocalModelAsync(modelId);
    }

    private async void BenchmarkLocalModel_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button button && button.Tag is string modelId)
            await ViewModel.BenchmarkLocalModelAsync(modelId);
    }

    private void UseOpenAICompatible_Click(object sender, RoutedEventArgs e)
    {
        ViewModel.ChatProvider = "openai-compatible";
        if (string.IsNullOrWhiteSpace(ViewModel.ChatBaseUrl))
            ViewModel.ChatBaseUrl = "https://api.openai.com/v1";
        if (string.IsNullOrWhiteSpace(ViewModel.ChatApiKeyEnv))
            ViewModel.ChatApiKeyEnv = "OPENAI_API_KEY";
    }

    private void UseCodexLocal_Click(object sender, RoutedEventArgs e)
    {
        ViewModel.ChatProvider = "codex-local";
        ViewModel.ChatBaseUrl = "";
        ViewModel.ChatApiKeyEnv = "";
    }

    private async void ConnectModel_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.ConfigureChatEngineAsync(ApiKeyBox.Password);
        ApiKeyBox.Password = "";
    }

    private async void RefreshCloudModels_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.LoadCloudModelsAsync();

    private async void ConnectCloudModel_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.ConfigureCloudModelAsync(CloudApiKeyBox.Password);
        CloudApiKeyBox.Password = "";
    }

    private async void ActivateMoeRouter_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.ActivateMoeRouterAsync();

    private async void PreviewMoeRoute_Click(object sender, RoutedEventArgs e) =>
        await ViewModel.PreviewMoeRouteAsync();
}
