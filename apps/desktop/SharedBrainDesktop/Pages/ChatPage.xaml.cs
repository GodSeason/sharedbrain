using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;
using Windows.Storage.Pickers;

namespace SharedBrainDesktop.Pages;

public sealed partial class ChatPage : Page
{
    private WorkspaceViewModel ViewModel => App.Workspace;

    public ChatPage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += ChatPage_Loaded;
    }

    private async void ChatPage_Loaded(object sender, RoutedEventArgs e)
    {
        await ViewModel.LoadChatHistoryAsync();
        ScrollToLatest();
    }

    private async void Send_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.SendChatMessageAsync();
        ScrollToLatest();
    }

    private void OpenModels_Click(object sender, RoutedEventArgs e) =>
        Frame.Navigate(typeof(ModelsPage));

    private void OpenModelsFromFlyout_Click(object sender, RoutedEventArgs e) =>
        Frame.Navigate(typeof(ModelsPage));

    private void OpenUniBrain_Click(object sender, RoutedEventArgs e) =>
        Frame.Navigate(typeof(LiveTreePage));

    private void OpenMemory_Click(object sender, RoutedEventArgs e) =>
        Frame.Navigate(typeof(MemoryPage));

    private void NewChat_Click(object sender, RoutedEventArgs e)
    {
        ViewModel.StartNewChat();
        ScrollToLatest();
    }

    private async void AttachAuthorizedFile_Click(object sender, RoutedEventArgs e)
    {
        if (App.MainWindow is null) return;
        var picker = new FileOpenPicker
        {
            SuggestedStartLocation = PickerLocationId.Downloads,
            CommitButtonText = "Autorizar e anexar"
        };
        foreach (var fileType in new[]
        {
            ".md", ".markdown", ".txt", ".json", ".csv", ".log", ".xml", ".svg",
            ".html", ".css", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".cs", ".xaml",
            ".yaml", ".yml", ".toml", ".sql", ".ps1", ".cmd", ".sh",
            ".pdf", ".docx", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"
        })
        {
            picker.FileTypeFilter.Add(fileType);
        }
        var hwnd = WinRT.Interop.WindowNative.GetWindowHandle(App.MainWindow);
        WinRT.Interop.InitializeWithWindow.Initialize(picker, hwnd);
        var file = await picker.PickSingleFileAsync();
        if (file is null) return;
        var imported = await ViewModel.ImportAuthorizedSourceFileAsync(file.Path, file.DisplayName);
        if (imported is not null && !ViewModel.HasError)
        {
            ViewModel.SetChatPrompt(
                $"Use a fonte autorizada \"{imported.SourceName}\" como contexto. Ela foi importada como {imported.MediaType} com status {imported.ExtractionStatus}. Resuma o que posso aproveitar dela no SharedBrain.");
        }
    }

    private void QuickMemory_Click(object sender, RoutedEventArgs e) =>
        ViewModel.SetChatPrompt(
            "Use a memória do SharedBrain para resumir o contexto atual do projeto e sugerir o próximo passo mais importante.");

    private void QuickPlan_Click(object sender, RoutedEventArgs e) =>
        ViewModel.SetChatPrompt(
            "Planeje a próxima entrega do produto com base no contexto, nas campanhas e no UniBrain.");

    private void QuickMining_Click(object sender, RoutedEventArgs e) =>
        ViewModel.SetChatPrompt(
            "Explique quais jobs úteis este PC pode minerar agora e quais limites de recursos devo configurar.");

    private void CreateCampaignPrompt_Click(object sender, RoutedEventArgs e) =>
        ViewModel.SetChatPrompt(
            "Crie uma campanha UniBrain para transformar esta conversa em uma entrega de longo prazo com arquitetura, implementação, QA, performance e revisão. Defina objetivo, especialistas, checkpoints e critério de satisfação humana.");

    private void ScrollToLatest()
    {
        var latest = ViewModel.ChatMessages.LastOrDefault();
        if (latest is not null) MessagesList.ScrollIntoView(latest);
    }
}
