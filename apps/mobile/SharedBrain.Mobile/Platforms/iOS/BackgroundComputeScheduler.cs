using BackgroundTasks;
using Foundation;

namespace SharedBrain.Mobile.Platforms.iOS;

public static class BackgroundComputeScheduler
{
    public const string TaskIdentifier = "ai.sharedbrain.mobile.useful-work";

    public static void Register()
    {
        BGTaskScheduler.Shared.Register(
            TaskIdentifier,
            null,
            task =>
            {
                if (task is not BGProcessingTask processingTask)
                {
                    task.SetTaskCompleted(false);
                    return;
                }
                processingTask.ExpirationHandler = () =>
                    processingTask.SetTaskCompleted(false);
                _ = ExecuteOfficialWindowAsync(processingTask);
            });
    }

    public static void Schedule()
    {
        var request = new BGProcessingTaskRequest(TaskIdentifier)
        {
            RequiresNetworkConnectivity = true,
            RequiresExternalPower = false,
            EarliestBeginDate = NSDate.FromTimeIntervalSinceNow(15 * 60)
        };
        BGTaskScheduler.Shared.Submit(request, out _);
    }

    public static void Cancel() =>
        BGTaskScheduler.Shared.Cancel(TaskIdentifier);

    private static async Task ExecuteOfficialWindowAsync(BGProcessingTask task)
    {
        // The scheduler grants and can revoke this window at any time.
        // Actual jobs must be short, checkpointed and independently verifiable.
        await Task.Delay(TimeSpan.FromSeconds(1));
        task.SetTaskCompleted(true);
        Schedule();
    }
}
