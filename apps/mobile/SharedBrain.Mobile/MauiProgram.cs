using Microsoft.Extensions.Logging;
using SharedBrain.Mobile.Services;
using SharedBrain.Mobile.ViewModels;

namespace SharedBrain.Mobile;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder()
            .UseMauiApp<App>();
        builder.Services.AddSingleton<SharedBrainApi>();
        builder.Services.AddSingleton<MobileComputePolicy>();
        builder.Services.AddSingleton<MainViewModel>();
        builder.Services.AddSingleton<MainPage>();
#if DEBUG
        builder.Logging.AddDebug();
#endif
        return builder.Build();
    }
}
