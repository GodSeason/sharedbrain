namespace SharedBrain.Mobile.Services;

public sealed class MobileComputePolicy
{
    public bool Enabled { get; private set; }
    public string Mode { get; private set; } = "Equilibrado";

    public async Task SetAsync(bool enabled, string mode)
    {
        Mode = mode;
#if ANDROID
        var intent = new Android.Content.Intent(
            Android.App.Application.Context,
            typeof(Platforms.Android.ComputeForegroundService));
        if (enabled)
            AndroidX.Core.Content.ContextCompat.StartForegroundService(
                Android.App.Application.Context,
                intent);
        else
            Android.App.Application.Context.StopService(intent);
#elif IOS
        if (enabled)
            Platforms.iOS.BackgroundComputeScheduler.Schedule();
        else
            Platforms.iOS.BackgroundComputeScheduler.Cancel();
#endif
        Enabled = enabled;
        await Task.CompletedTask;
    }
}
