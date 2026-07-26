using Android.App;
using Android.Content;
using Android.OS;
using AndroidX.Core.App;

namespace SharedBrain.Mobile.Platforms.Android;

[Service(
    ForegroundServiceType = ForegroundService.TypeDataSync,
    Exported = false,
    StopWithTask = true)]
public sealed class ComputeForegroundService : Service
{
    private const int NotificationId = 4402;
    private const string ChannelId = "sharedbrain-compute";

    public override void OnCreate()
    {
        base.OnCreate();
        if (Build.VERSION.SdkInt >= BuildVersionCodes.O)
        {
            var channel = new NotificationChannel(
                ChannelId,
                "SharedBrain processing",
                NotificationImportance.Low)
            {
                Description = "Visible processing status and stop control."
            };
            ((NotificationManager)GetSystemService(NotificationService)!)
                .CreateNotificationChannel(channel);
        }
    }

    public override StartCommandResult OnStartCommand(
        Intent? intent,
        StartCommandFlags flags,
        int startId)
    {
        var stopIntent = new Intent(this, typeof(StopComputeReceiver))
            .SetAction(StopComputeReceiver.ActionStop);
        var stopPending = PendingIntent.GetBroadcast(
            this,
            0,
            stopIntent,
            PendingIntentFlags.Immutable | PendingIntentFlags.UpdateCurrent);
        var notification = new NotificationCompat.Builder(this, ChannelId)
            .SetContentTitle("SharedBrain está processando")
            .SetContentText("Toque em parar ou remova a permissão no aplicativo.")
            .SetSmallIcon(Android.Resource.Drawable.IcMediaPlay)
            .SetOngoing(false)
            .SetDeleteIntent(stopPending)
            .AddAction(0, "Parar", stopPending)
            .Build();
        StartForeground(NotificationId, notification);
        return StartCommandResult.Sticky;
    }

    public override IBinder? OnBind(Intent? intent) => null;
}

[BroadcastReceiver(Enabled = true, Exported = false)]
[IntentFilter([ActionStop])]
public sealed class StopComputeReceiver : BroadcastReceiver
{
    public const string ActionStop = "ai.sharedbrain.mobile.STOP_COMPUTE";

    public override void OnReceive(Context? context, Intent? intent)
    {
        if (intent?.Action != ActionStop || context is null) return;
        context.StopService(new Intent(context, typeof(ComputeForegroundService)));
    }
}
