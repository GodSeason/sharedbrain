using Foundation;

namespace SharedBrain.Mobile.Platforms.iOS;

[Register("AppDelegate")]
public class AppDelegate : MauiUIApplicationDelegate
{
    protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();

    public override bool FinishedLaunching(
        UIKit.UIApplication application,
        NSDictionary launchOptions)
    {
        BackgroundComputeScheduler.Register();
        return base.FinishedLaunching(application, launchOptions);
    }
}
