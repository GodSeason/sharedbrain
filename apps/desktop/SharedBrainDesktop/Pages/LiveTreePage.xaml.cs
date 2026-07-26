using System.Collections.Specialized;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SharedBrainDesktop.ViewModels;
using Windows.Storage.Pickers;

namespace SharedBrainDesktop.Pages;

public sealed partial class LiveTreePage : Page
{
    private bool _webReady;
    private bool _webSourceAssigned;
    public WorkspaceViewModel ViewModel => App.Workspace;

    public LiveTreePage()
    {
        InitializeComponent();
        DataContext = ViewModel;
        Loaded += LiveTreePage_Loaded;
        Unloaded += LiveTreePage_Unloaded;
        UniBrainWebView.NavigationCompleted += (_, _) =>
        {
            _webReady = true;
            PublishGraph();
        };
        UniBrainWebView.WebMessageReceived += UniBrainWebView_WebMessageReceived;
    }

    private async void LiveTreePage_Loaded(object sender, RoutedEventArgs e)
    {
        ViewModel.LiveTreeNodes.CollectionChanged += LiveTree_CollectionChanged;
        ViewModel.LiveTreeEdges.CollectionChanged += LiveTree_CollectionChanged;
        await InitializeUniBrainAsync();
        PublishGraph();
    }

    private void LiveTreePage_Unloaded(object sender, RoutedEventArgs e)
    {
        ViewModel.LiveTreeNodes.CollectionChanged -= LiveTree_CollectionChanged;
        ViewModel.LiveTreeEdges.CollectionChanged -= LiveTree_CollectionChanged;
    }

    private async Task InitializeUniBrainAsync()
    {
        if (_webSourceAssigned) return;
        _webSourceAssigned = true;
        await UniBrainWebView.EnsureCoreWebView2Async();
        ConfigureWebView();
        var htmlPath = Path.Combine(AppContext.BaseDirectory, "Assets", "UniBrain", "unibrain.html");
        UniBrainWebView.Source = new Uri(htmlPath);
    }

    private void ConfigureWebView()
    {
        if (UniBrainWebView.CoreWebView2 is null) return;
        UniBrainWebView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
        UniBrainWebView.CoreWebView2.Settings.IsStatusBarEnabled = false;
        UniBrainWebView.CoreWebView2.NavigationStarting += (_, navigationArgs) =>
        {
            if (Uri.TryCreate(navigationArgs.Uri, UriKind.Absolute, out var uri) &&
                uri.IsFile &&
                uri.LocalPath.EndsWith("unibrain.html", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }
            navigationArgs.Cancel = true;
        };
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        await ViewModel.RefreshAsync();
        PublishGraph();
    }

    private async void ImportTrace_Click(object sender, RoutedEventArgs e)
    {
        if (App.MainWindow is null) return;
        var picker = new FileOpenPicker
        {
            SuggestedStartLocation = PickerLocationId.Downloads,
            CommitButtonText = "Importar"
        };
        picker.FileTypeFilter.Add(".json");
        picker.FileTypeFilter.Add(".txt");
        var hwnd = WinRT.Interop.WindowNative.GetWindowHandle(App.MainWindow);
        WinRT.Interop.InitializeWithWindow.Initialize(picker, hwnd);
        var file = await picker.PickSingleFileAsync();
        if (file is null) return;
        await ViewModel.ImportTraceFileAsync(file.Path, file.DisplayName);
        PublishGraph();
    }

    private void OpenAudit_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement { Tag: string sourceRef })
        {
            OpenSourceRef(sourceRef);
        }
    }

    private void UniBrainWebView_WebMessageReceived(
        WebView2 sender,
        CoreWebView2WebMessageReceivedEventArgs args)
    {
        try
        {
            using var document = JsonDocument.Parse(args.WebMessageAsJson);
            var root = document.RootElement;
            if (root.TryGetProperty("type", out var type) &&
                type.GetString() == "openAudit" &&
                root.TryGetProperty("sourceRef", out var sourceRef))
            {
                OpenSourceRef(sourceRef.GetString() ?? "");
            }
        }
        catch
        {
            // Ignore malformed renderer messages. The WebView is local-only.
        }
    }

    private void LiveTree_CollectionChanged(object? sender, NotifyCollectionChangedEventArgs e) =>
        PublishGraph();

    private void PublishGraph()
    {
        if (!_webReady || UniBrainWebView.CoreWebView2 is null) return;
        var payload = new
        {
            type = "unibrain.snapshot",
            projectId = ViewModel.Trace.ProjectId,
            metrics = ViewModel.Trace.Metrics,
            nodes = ViewModel.LiveTreeNodes.Select(node => new
            {
                node.Id,
                node.Kind,
                node.KindLabel,
                node.Title,
                node.Subtitle,
                node.Status,
                node.Detail,
                node.SourceRef,
                node.X,
                node.Y
            }),
            edges = ViewModel.LiveTreeEdges.Select(edge => new
            {
                edge.Id,
                edge.From,
                edge.To,
                edge.Kind,
                edge.Label
            })
        };
        UniBrainWebView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
    }

    private static void OpenSourceRef(string sourceRef)
    {
        if (string.IsNullOrWhiteSpace(sourceRef)) return;

        var target = sourceRef;
        if (!Path.IsPathRooted(target))
        {
            target = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, target));
            if (!File.Exists(target) && !Directory.Exists(target))
            {
                target = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", sourceRef));
            }
        }
        if (!File.Exists(target) && !Directory.Exists(target)) return;
        Process.Start(new ProcessStartInfo
        {
            FileName = target,
            UseShellExecute = true
        });
    }
}
