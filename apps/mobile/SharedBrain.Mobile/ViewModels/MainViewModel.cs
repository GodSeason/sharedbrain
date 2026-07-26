using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Windows.Input;
using SharedBrain.Mobile.Services;

namespace SharedBrain.Mobile.ViewModels;

public sealed class MainViewModel : INotifyPropertyChanged
{
    private readonly SharedBrainApi _api;
    private readonly MobileComputePolicy _policy;
    private string _coordinatorUrl = "";
    private string _pairingCode = "";
    private string _selectedMode = "Equilibrado";
    private string _statusMessage = "Pronto para conectar.";
    private bool _isBusy;

    public MainViewModel(SharedBrainApi api, MobileComputePolicy policy)
    {
        _api = api;
        _policy = policy;
        ConnectCommand = new Command(async () => await ConnectAsync());
        ToggleComputeCommand = new Command(async () => await ToggleComputeAsync());
    }

    public IReadOnlyList<string> Modes { get; } = ["Silencioso", "Equilibrado", "Máximo"];
    public string CoordinatorUrl { get => _coordinatorUrl; set => Set(ref _coordinatorUrl, value); }
    public string PairingCode { get => _pairingCode; set => Set(ref _pairingCode, value); }
    public string SelectedMode { get => _selectedMode; set { if (Set(ref _selectedMode, value)) NotifyDerived(); } }
    public string StatusMessage { get => _statusMessage; set => Set(ref _statusMessage, value); }
    public bool IsBusy { get => _isBusy; set => Set(ref _isBusy, value); }
    public int CampaignCount { get; private set; }
    public int OnlineNodes { get; private set; }
    public ICommand ConnectCommand { get; }
    public ICommand ToggleComputeCommand { get; }
    public string ComputeActionLabel => _policy.Enabled ? "Parar processamento" : "Permitir processamento";
    public string ComputeExplanation => DeviceInfo.Platform == DevicePlatform.Android
        ? "Android: o processamento só permanece ativo com uma notificação visível."
        : "iOS: o processamento ocorre com o app aberto ou em janelas oficiais concedidas pelo sistema.";

    private async Task ConnectAsync()
    {
        IsBusy = true;
        try
        {
            await _api.ConnectAsync(CoordinatorUrl, PairingCode);
            StatusMessage = "Dispositivo conectado com segurança.";
            OnlineNodes = 1;
            OnPropertyChanged(nameof(OnlineNodes));
        }
        catch (Exception error)
        {
            StatusMessage = error.Message;
        }
        finally { IsBusy = false; }
    }

    private async Task ToggleComputeAsync()
    {
        await _policy.SetAsync(!_policy.Enabled, SelectedMode);
        StatusMessage = _policy.Enabled
            ? "Processamento permitido dentro dos limites do sistema."
            : "Processamento interrompido.";
        NotifyDerived();
    }

    private void NotifyDerived()
    {
        OnPropertyChanged(nameof(ComputeActionLabel));
        OnPropertyChanged(nameof(ComputeExplanation));
    }

    private bool Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value)) return false;
        field = value;
        OnPropertyChanged(name);
        return true;
    }

    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));

    public event PropertyChangedEventHandler? PropertyChanged;
}
