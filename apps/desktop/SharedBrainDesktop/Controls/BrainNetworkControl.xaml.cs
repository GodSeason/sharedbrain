using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Animation;
using Microsoft.UI.Xaml.Shapes;
using SharedBrainDesktop.Models;
using SharedBrainDesktop.Services;
using Windows.UI.ViewManagement;

namespace SharedBrainDesktop.Controls;

public sealed partial class BrainNetworkControl : UserControl
{
    private IReadOnlyList<ComputeNodeItem> _nodes = [];
    private IReadOnlyList<CampaignItem> _campaigns = [];
    private IReadOnlyList<ComputeJobItem> _jobs = [];
    private IReadOnlyList<WorkReceiptItem> _receipts = [];
    private bool _active;

    public BrainNetworkControl()
    {
        InitializeComponent();
        Loaded += BrainNetworkControl_Loaded;
        Unloaded += BrainNetworkControl_Unloaded;
    }

    private void BrainNetworkControl_Loaded(object sender, RoutedEventArgs e)
    {
        App.LanguageChanged += App_LanguageChanged;
        Render();
    }

    private void BrainNetworkControl_Unloaded(object sender, RoutedEventArgs e) =>
        App.LanguageChanged -= App_LanguageChanged;

    private void App_LanguageChanged(object? sender, EventArgs e) => Render();

    public void SetNetwork(
        IEnumerable<ComputeNodeItem> nodes,
        bool active,
        IEnumerable<CampaignItem>? campaigns = null,
        IEnumerable<ComputeJobItem>? jobs = null,
        IEnumerable<WorkReceiptItem>? receipts = null)
    {
        _nodes = nodes.ToList();
        _campaigns = campaigns?.ToList() ?? [];
        _jobs = jobs?.ToList() ?? [];
        _receipts = receipts?.ToList() ?? [];
        _active = active;
        Render();
    }

    private void Surface_SizeChanged(object sender, SizeChangedEventArgs e) => Render();

    private void Render()
    {
        if (!IsLoaded || Surface.ActualWidth < 240 || Surface.ActualHeight < 240)
            return;

        NetworkCanvas.Children.Clear();
        EmptyMessage.Visibility = _active ? Visibility.Collapsed : Visibility.Visible;

        var width = Surface.ActualWidth;
        var height = Surface.ActualHeight;
        var centerX = width / 2;
        var centerY = height / 2 - 8;
        var accent = ColorHelper.FromArgb(255, 72, 168, 255);
        var violet = ColorHelper.FromArgb(255, 117, 91, 242);
        var muted = ColorHelper.FromArgb(110, 120, 128, 140);
        var motionEnabled = new UISettings().AnimationsEnabled;

        DrawOrbit(centerX, centerY, 250, 250, _active ? accent : muted, 0.18);
        DrawOrbit(centerX, centerY, 330, 190, _active ? violet : muted, 0.12);
        DrawDepthLayer(centerX, centerY - 72, 390, 120, _active ? accent : muted, 0.08);
        DrawDepthLayer(centerX, centerY + 76, 300, 92, _active ? violet : muted, 0.1);
        DrawCore(centerX, centerY, _active, accent, violet, motionEnabled);

        if (!_active) return;

        var meetingBlocks = DrawTaskMeetingBlocks(centerX, centerY, accent, violet);
        DrawReceiptPlane(centerX, centerY, accent);

        var visibleNodes = _nodes.Count > 0
            ? _nodes.Take(10).ToList()
            : [new ComputeNodeItem { Name = Environment.MachineName, Kind = "worker", Status = "online" }];
        var workerNodes = visibleNodes.Where(node => node.Kind != "core").ToList();
        DrawCoreCaption(centerX, centerY, "SharedBrain Cloud");

        var displayNodes = workerNodes;
        for (var index = 0; index < displayNodes.Count; index++)
        {
            var angle = -Math.PI / 2 + (Math.PI * 2 * index / displayNodes.Count);
            var radiusX = Math.Min(270, width * 0.34);
            var radiusY = Math.Min(145, height * 0.32);
            var nodeX = centerX + Math.Cos(angle) * radiusX;
            var nodeY = centerY + Math.Sin(angle) * radiusY;
            var meeting = meetingBlocks.Count > 0
                ? meetingBlocks[index % meetingBlocks.Count]
                : new Windows.Foundation.Point(centerX, centerY - 134);
            DrawMeetingPath(nodeX, nodeY, meeting.X, meeting.Y, accent);
            DrawNode(nodeX, nodeY, displayNodes[index], accent, motionEnabled, index);
            if (motionEnabled)
            {
                DrawPacket(nodeX, nodeY, meeting.X, meeting.Y, accent, index, 0);
                DrawPacket(meeting.X, meeting.Y, nodeX, nodeY, violet, index, 0.55);
            }
        }
    }

    private void DrawDepthLayer(
        double centerX,
        double centerY,
        double width,
        double height,
        Windows.UI.Color color,
        double opacity)
    {
        var plane = new Ellipse
        {
            Width = width,
            Height = height,
            Stroke = new SolidColorBrush(color),
            StrokeThickness = 1,
            Opacity = opacity,
            StrokeDashArray = new DoubleCollection { 2, 7 }
        };
        Canvas.SetLeft(plane, centerX - width / 2);
        Canvas.SetTop(plane, centerY - height / 2);
        Canvas.SetZIndex(plane, -2);
        NetworkCanvas.Children.Add(plane);
    }

    private List<Windows.Foundation.Point> DrawTaskMeetingBlocks(
        double centerX,
        double centerY,
        Windows.UI.Color accent,
        Windows.UI.Color violet)
    {
        var meetingBlocks = new List<(string Label, bool Accepted)>();
        meetingBlocks.AddRange(_jobs
            .Take(5)
            .Select(job => (
                UiLocalizationService.LocalizeText(
                    string.IsNullOrWhiteSpace(job.StageLabel) ? "Tarefa" : job.StageLabel),
                job.Status is "verified" or "completed")));
        if (meetingBlocks.Count == 0)
        {
            meetingBlocks.AddRange(_campaigns
                .Take(4)
                .Select(campaign => (
                    UiLocalizationService.LocalizeText(
                        string.IsNullOrWhiteSpace(campaign.StatusLabel) ? "Campanha" : campaign.StatusLabel),
                    campaign.Status is "delivered" or "awaiting_satisfaction")));
        }
        if (meetingBlocks.Count == 0)
        {
            meetingBlocks.Add(("Tarefa / bloco", _active));
        }

        var points = new List<Windows.Foundation.Point>();
        var count = meetingBlocks.Count;
        var spacing = count <= 1 ? 0 : Math.Min(118, Math.Max(86, 430d / count));
        var startX = centerX - spacing * (count - 1) / 2;
        for (var index = 0; index < count; index++)
        {
            var blockData = meetingBlocks[index];
            var x = startX + index * spacing - 52;
            var y = centerY - 168 + Math.Abs((count - 1) / 2d - index) * 12;
            points.Add(new Windows.Foundation.Point(x + 52, y + 23));
            var block = new Border
            {
                Width = 104,
                Height = 46,
                CornerRadius = new CornerRadius(8),
                Background = new SolidColorBrush(ColorHelper.FromArgb(
                    215,
                    blockData.Accepted ? accent.R : violet.R,
                    blockData.Accepted ? accent.G : violet.G,
                    blockData.Accepted ? accent.B : violet.B)),
                BorderBrush = new SolidColorBrush(ColorHelper.FromArgb(190, 255, 255, 255)),
                BorderThickness = new Thickness(1),
                Child = new TextBlock
                {
                    Text = blockData.Label,
                    FontSize = 10,
                    FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                    Foreground = new SolidColorBrush(Colors.White),
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center,
                    TextTrimming = TextTrimming.CharacterEllipsis
                },
                RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
                RenderTransform = new CompositeTransform
                {
                    SkewX = -8,
                    ScaleY = 0.88
                }
            };
            Canvas.SetLeft(block, x);
            Canvas.SetTop(block, y);
            Canvas.SetZIndex(block, index);
            NetworkCanvas.Children.Add(block);

            NetworkCanvas.Children.Add(new Line
            {
                X1 = x + 52,
                Y1 = y + 46,
                X2 = centerX,
                Y2 = centerY - 70,
                Stroke = new SolidColorBrush(accent),
                StrokeThickness = 1,
                Opacity = 0.22
            });
        }

        var label = new TextBlock
        {
            Text = UiLocalizationService.LocalizeText("Workers mineram jobs nos blocos"),
            FontSize = 11,
            Foreground = new SolidColorBrush(ColorHelper.FromArgb(255, 72, 168, 255))
        };
        Canvas.SetLeft(label, centerX - 108);
        Canvas.SetTop(label, centerY - 202);
        NetworkCanvas.Children.Add(label);

        return points;
    }

    private void DrawReceiptPlane(
        double centerX,
        double centerY,
        Windows.UI.Color accent)
    {
        var visible = _receipts.Take(12).ToList();
        for (var index = 0; index < visible.Count; index++)
        {
            var receipt = visible[index];
            var column = index % 6;
            var row = index / 6;
            var x = centerX - 128 + column * 48 + row * 12;
            var y = centerY + 128 + row * 25;
            var color = receipt.Status == "accepted"
                ? ColorHelper.FromArgb(255, 58, 181, 112)
                : ColorHelper.FromArgb(255, 224, 94, 94);
            var diamond = new Polygon
            {
                Points = new PointCollection
                {
                    new Windows.Foundation.Point(7, 0),
                    new Windows.Foundation.Point(14, 7),
                    new Windows.Foundation.Point(7, 14),
                    new Windows.Foundation.Point(0, 7)
                },
                Fill = new SolidColorBrush(color),
                Stroke = new SolidColorBrush(ColorHelper.FromArgb(180, 255, 255, 255)),
                StrokeThickness = 1,
                Opacity = 0.9
            };
            Canvas.SetLeft(diamond, x);
            Canvas.SetTop(diamond, y);
            NetworkCanvas.Children.Add(diamond);
        }

        if (_jobs.Count > 0)
        {
            var label = new TextBlock
            {
                Text = UiLocalizationService.LocalizeText(
                    $"{_jobs.Count} jobs/blocos · {_receipts.Count} recibos"),
                FontSize = 11,
                Foreground = new SolidColorBrush(accent)
            };
            Canvas.SetLeft(label, centerX - 64);
            Canvas.SetTop(label, centerY + 176);
            NetworkCanvas.Children.Add(label);
        }
    }

    private void DrawOrbit(
        double centerX,
        double centerY,
        double width,
        double height,
        Windows.UI.Color color,
        double opacity)
    {
        var orbit = new Ellipse
        {
            Width = width,
            Height = height,
            Stroke = new SolidColorBrush(color),
            StrokeThickness = 1,
            Opacity = opacity
        };
        Canvas.SetLeft(orbit, centerX - width / 2);
        Canvas.SetTop(orbit, centerY - height / 2);
        NetworkCanvas.Children.Add(orbit);
    }

    private void DrawCore(
        double centerX,
        double centerY,
        bool active,
        Windows.UI.Color accent,
        Windows.UI.Color violet,
        bool motionEnabled)
    {
        var outer = new Ellipse
        {
            Width = 156,
            Height = 156,
            Fill = new SolidColorBrush(active
                ? ColorHelper.FromArgb(28, accent.R, accent.G, accent.B)
                : ColorHelper.FromArgb(20, 120, 128, 140)),
            Stroke = new SolidColorBrush(active ? accent : ColorHelper.FromArgb(130, 120, 128, 140)),
            StrokeThickness = 2,
            RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
            RenderTransform = new ScaleTransform { ScaleX = 1, ScaleY = 1 }
        };
        Canvas.SetLeft(outer, centerX - 78);
        Canvas.SetTop(outer, centerY - 78);
        NetworkCanvas.Children.Add(outer);

        var inner = new Ellipse
        {
            Width = 104,
            Height = 104,
            Fill = new LinearGradientBrush
            {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(1, 1),
                GradientStops =
                {
                    new GradientStop { Color = active ? violet : ColorHelper.FromArgb(255, 112, 118, 128), Offset = 0 },
                    new GradientStop { Color = active ? accent : ColorHelper.FromArgb(255, 82, 88, 98), Offset = 1 }
                }
            }
        };
        Canvas.SetLeft(inner, centerX - 52);
        Canvas.SetTop(inner, centerY - 52);
        NetworkCanvas.Children.Add(inner);

        var glyph = new FontIcon
        {
            Glyph = "\uE95E",
            FontSize = 38,
            Foreground = new SolidColorBrush(Colors.White)
        };
        Canvas.SetLeft(glyph, centerX - 20);
        Canvas.SetTop(glyph, centerY - 25);
        NetworkCanvas.Children.Add(glyph);

        if (active && motionEnabled)
        {
            var storyboard = new Storyboard { RepeatBehavior = RepeatBehavior.Forever, AutoReverse = true };
            var opacity = new DoubleAnimation
            {
                From = 0.3,
                To = 0.85,
                Duration = new Duration(TimeSpan.FromSeconds(1.8)),
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
            };
            Storyboard.SetTarget(opacity, outer);
            Storyboard.SetTargetProperty(opacity, "Opacity");
            storyboard.Children.Add(opacity);
            storyboard.Begin();
        }
    }

    private void DrawCoreCaption(double centerX, double centerY, string machineName)
    {
        var title = new TextBlock
        {
            Text = UiLocalizationService.LocalizeText("NÚCLEO CLOUD"),
            FontSize = 11,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            Foreground = new SolidColorBrush(ColorHelper.FromArgb(255, 72, 168, 255))
        };
        Canvas.SetLeft(title, centerX - 67);
        Canvas.SetTop(title, centerY + 88);
        NetworkCanvas.Children.Add(title);

        var name = new TextBlock
        {
            Text = machineName,
            FontSize = 13,
            MaxWidth = 180,
            TextTrimming = TextTrimming.CharacterEllipsis
        };
        Canvas.SetLeft(name, centerX - 52);
        Canvas.SetTop(name, centerY + 106);
        NetworkCanvas.Children.Add(name);
    }

    private void DrawMeetingPath(
        double nodeX,
        double nodeY,
        double meetingX,
        double meetingY,
        Windows.UI.Color accent)
    {
        NetworkCanvas.Children.Add(new Line
        {
            X1 = nodeX,
            Y1 = nodeY,
            X2 = meetingX,
            Y2 = meetingY,
            Stroke = new SolidColorBrush(accent),
            StrokeThickness = 1.5,
            Opacity = 0.34,
            StrokeDashArray = new DoubleCollection { 3, 5 }
        });
    }

    private void DrawNode(
        double x,
        double y,
        ComputeNodeItem node,
        Windows.UI.Color accent,
        bool motionEnabled,
        int index)
    {
        var online = node.Status == "online";
        var point = new Ellipse
        {
            Width = 34,
            Height = 34,
            Fill = new SolidColorBrush(online
                ? accent
                : ColorHelper.FromArgb(255, 100, 108, 118)),
            Stroke = new SolidColorBrush(ColorHelper.FromArgb(220, 255, 255, 255)),
            StrokeThickness = 2,
            Opacity = online ? 1 : 0.55
        };
        Canvas.SetLeft(point, x - 17);
        Canvas.SetTop(point, y - 17);
        NetworkCanvas.Children.Add(point);

        var icon = new FontIcon
        {
            Glyph = "\uE7F8",
            FontSize = 15,
            Foreground = new SolidColorBrush(Colors.White)
        };
        Canvas.SetLeft(icon, x - 8);
        Canvas.SetTop(icon, y - 10);
        NetworkCanvas.Children.Add(icon);

        var label = new TextBlock
        {
            Text = node.Name,
            FontSize = 12,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            MaxWidth = 150,
            TextTrimming = TextTrimming.CharacterEllipsis
        };
        Canvas.SetLeft(label, x - 54);
        Canvas.SetTop(label, y + 22);
        NetworkCanvas.Children.Add(label);

        var status = new TextBlock
        {
            Text = UiLocalizationService.LocalizeText(online ? "Ativo" : "Offline"),
            FontSize = 11,
            Foreground = new SolidColorBrush(
                online ? ColorHelper.FromArgb(255, 58, 181, 112) : ColorHelper.FromArgb(255, 130, 136, 146))
        };
        Canvas.SetLeft(status, x - 18);
        Canvas.SetTop(status, y + 39);
        NetworkCanvas.Children.Add(status);

        if (motionEnabled && online)
        {
            var pulse = new DoubleAnimation
            {
                From = 0.55,
                To = 1,
                Duration = new Duration(TimeSpan.FromSeconds(1.2 + index * 0.12)),
                AutoReverse = true,
                RepeatBehavior = RepeatBehavior.Forever
            };
            Storyboard.SetTarget(pulse, point);
            Storyboard.SetTargetProperty(pulse, "Opacity");
            var storyboard = new Storyboard();
            storyboard.Children.Add(pulse);
            storyboard.Begin();
        }
    }

    private void DrawPacket(
        double centerX,
        double centerY,
        double nodeX,
        double nodeY,
        Windows.UI.Color accent,
        int index,
        double phase)
    {
        var packet = new Ellipse
        {
            Width = 7,
            Height = 7,
            Fill = new SolidColorBrush(accent),
            Opacity = 0.9
        };
        Canvas.SetLeft(packet, centerX - 3.5);
        Canvas.SetTop(packet, centerY - 3.5);
        NetworkCanvas.Children.Add(packet);

        var duration = TimeSpan.FromSeconds(2.4 + index * 0.18);
        var begin = TimeSpan.FromMilliseconds(index * 280 + duration.TotalMilliseconds * phase);
        var storyboard = new Storyboard { RepeatBehavior = RepeatBehavior.Forever };
        var xAnimation = new DoubleAnimation
        {
            From = centerX - 3.5,
            To = nodeX - 3.5,
            Duration = new Duration(duration),
            BeginTime = begin,
            EnableDependentAnimation = true,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        var yAnimation = new DoubleAnimation
        {
            From = centerY - 3.5,
            To = nodeY - 3.5,
            Duration = new Duration(duration),
            BeginTime = begin,
            EnableDependentAnimation = true,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        Storyboard.SetTarget(xAnimation, packet);
        Storyboard.SetTargetProperty(xAnimation, "(Canvas.Left)");
        Storyboard.SetTarget(yAnimation, packet);
        Storyboard.SetTargetProperty(yAnimation, "(Canvas.Top)");
        storyboard.Children.Add(xAnimation);
        storyboard.Children.Add(yAnimation);
        storyboard.Begin();
    }
}
