using System.Globalization;

namespace SharedBrainDesktop.Services;

public sealed class UiTextService
{
    private static readonly IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> Languages =
        new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.OrdinalIgnoreCase)
        {
            ["pt-BR"] = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["window.subtitle"] = "Inteligência persistente",
                ["nav.home"] = "Início",
                ["nav.chat"] = "Chat",
                ["nav.models"] = "Modelos",
                ["nav.workspace"] = "Workspace",
                ["nav.mining"] = "Mineração",
                ["nav.unibrain"] = "UniBrain",
                ["nav.campaigns"] = "Campanhas",
                ["nav.resources"] = "Recursos",
                ["nav.sbr"] = "SBR",
                ["nav.memory"] = "Memória",
                ["nav.activity"] = "Atividade",
                ["nav.settings"] = "Configurações",
                ["settings.title"] = "Configurações",
                ["settings.subtitle"] = "Personalize o idioma, a aparência e o controle deste computador.",
                ["settings.state.title"] = "Estado do SharedBrain",
                ["settings.deactivate"] = "Desativar",
                ["settings.appearance.title"] = "Aparência e idioma",
                ["settings.theme.header"] = "Tema",
                ["settings.theme.dark"] = "Escuro",
                ["settings.theme.light"] = "Claro",
                ["settings.theme.system"] = "Usar configuração do Windows",
                ["settings.theme.note"] = "O tema escuro é o padrão em novas instalações.",
                ["settings.language.header"] = "Idioma da interface",
                ["settings.language.system"] = "Usar idioma do Windows",
                ["settings.language.note"] = "A interface muda imediatamente e a escolha fica salva neste computador.",
                ["settings.authorized.title"] = "O que está autorizado",
                ["settings.authorized.metrics"] = "Métricas básicas deste computador",
                ["settings.authorized.workspace"] = "Metadados e texto do workspace autorizado",
                ["settings.authorized.resources"] = "Recursos locais limitados a tarefas úteis conhecidas",
                ["settings.authorized.browser"] = "Histórico do navegador",
                ["settings.authorized.credentials"] = "Credenciais, cookies e chaves",
                ["settings.authorized.financial"] = "Dados financeiros",
                ["settings.transparency.title"] = "Controle e transparência",
                ["settings.transparency.message"] = "Desativar interrompe novas sincronizações e revoga o consentimento atual. A memória já criada permanece local para auditoria e pode ser removida em uma etapa separada.",
                ["settings.dialog.title"] = "Desativar o SharedBrain?",
                ["settings.dialog.content"] = "Novas sincronizações e o processamento local serão interrompidos. A memória existente continuará disponível para auditoria.",
                ["settings.dialog.confirm"] = "Desativar",
                ["settings.dialog.cancel"] = "Cancelar"
            },
            ["en-US"] = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["window.subtitle"] = "Persistent intelligence",
                ["nav.home"] = "Home",
                ["nav.chat"] = "Chat",
                ["nav.models"] = "Models",
                ["nav.workspace"] = "Workspace",
                ["nav.mining"] = "Useful work",
                ["nav.unibrain"] = "UniBrain",
                ["nav.campaigns"] = "Campaigns",
                ["nav.resources"] = "Resources",
                ["nav.sbr"] = "SBR",
                ["nav.memory"] = "Memory",
                ["nav.activity"] = "Activity",
                ["nav.settings"] = "Settings",
                ["settings.title"] = "Settings",
                ["settings.subtitle"] = "Personalize the language, appearance, and controls for this computer.",
                ["settings.state.title"] = "SharedBrain status",
                ["settings.deactivate"] = "Deactivate",
                ["settings.appearance.title"] = "Appearance and language",
                ["settings.theme.header"] = "Theme",
                ["settings.theme.dark"] = "Dark",
                ["settings.theme.light"] = "Light",
                ["settings.theme.system"] = "Use Windows setting",
                ["settings.theme.note"] = "Dark is the default theme for new installations.",
                ["settings.language.header"] = "Interface language",
                ["settings.language.system"] = "Use Windows language",
                ["settings.language.note"] = "The interface updates immediately and your choice is saved on this computer.",
                ["settings.authorized.title"] = "What is authorized",
                ["settings.authorized.metrics"] = "Basic metrics from this computer",
                ["settings.authorized.workspace"] = "Metadata and text from the authorized workspace",
                ["settings.authorized.resources"] = "Local resources limited to known useful tasks",
                ["settings.authorized.browser"] = "Browser history",
                ["settings.authorized.credentials"] = "Credentials, cookies, and keys",
                ["settings.authorized.financial"] = "Financial data",
                ["settings.transparency.title"] = "Control and transparency",
                ["settings.transparency.message"] = "Deactivating stops new syncs and revokes the current consent. Existing memory remains local for auditing and can be removed in a separate step.",
                ["settings.dialog.title"] = "Deactivate SharedBrain?",
                ["settings.dialog.content"] = "New syncs and local processing will stop. Existing memory will remain available for auditing.",
                ["settings.dialog.confirm"] = "Deactivate",
                ["settings.dialog.cancel"] = "Cancel"
            },
            ["es-419"] = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["window.subtitle"] = "Inteligencia persistente",
                ["nav.home"] = "Inicio",
                ["nav.chat"] = "Chat",
                ["nav.models"] = "Modelos",
                ["nav.workspace"] = "Workspace",
                ["nav.mining"] = "Trabajo útil",
                ["nav.unibrain"] = "UniBrain",
                ["nav.campaigns"] = "Campañas",
                ["nav.resources"] = "Recursos",
                ["nav.sbr"] = "SBR",
                ["nav.memory"] = "Memoria",
                ["nav.activity"] = "Actividad",
                ["nav.settings"] = "Configuración",
                ["settings.title"] = "Configuración",
                ["settings.subtitle"] = "Personaliza el idioma, la apariencia y el control de este equipo.",
                ["settings.state.title"] = "Estado de SharedBrain",
                ["settings.deactivate"] = "Desactivar",
                ["settings.appearance.title"] = "Apariencia e idioma",
                ["settings.theme.header"] = "Tema",
                ["settings.theme.dark"] = "Oscuro",
                ["settings.theme.light"] = "Claro",
                ["settings.theme.system"] = "Usar configuración de Windows",
                ["settings.theme.note"] = "El tema oscuro es el predeterminado en instalaciones nuevas.",
                ["settings.language.header"] = "Idioma de la interfaz",
                ["settings.language.system"] = "Usar idioma de Windows",
                ["settings.language.note"] = "La interfaz cambia de inmediato y la preferencia queda guardada en este equipo.",
                ["settings.authorized.title"] = "Lo que está autorizado",
                ["settings.authorized.metrics"] = "Métricas básicas de este equipo",
                ["settings.authorized.workspace"] = "Metadatos y texto del workspace autorizado",
                ["settings.authorized.resources"] = "Recursos locales limitados a tareas útiles conocidas",
                ["settings.authorized.browser"] = "Historial del navegador",
                ["settings.authorized.credentials"] = "Credenciales, cookies y claves",
                ["settings.authorized.financial"] = "Datos financieros",
                ["settings.transparency.title"] = "Control y transparencia",
                ["settings.transparency.message"] = "Desactivar detiene nuevas sincronizaciones y revoca el consentimiento actual. La memoria existente permanece local para auditoría y puede eliminarse en un paso separado.",
                ["settings.dialog.title"] = "¿Desactivar SharedBrain?",
                ["settings.dialog.content"] = "Las nuevas sincronizaciones y el procesamiento local se detendrán. La memoria existente seguirá disponible para auditoría.",
                ["settings.dialog.confirm"] = "Desactivar",
                ["settings.dialog.cancel"] = "Cancelar"
            }
        };

    private string _preference;

    public UiTextService(string languagePreference)
    {
        _preference = DesktopPreferencesService.NormalizeLanguage(languagePreference);
    }

    public string LanguagePreference => _preference;

    public string EffectiveLanguage => ResolveEffectiveLanguage(_preference);

    public void SetLanguage(string languagePreference)
    {
        _preference = DesktopPreferencesService.NormalizeLanguage(languagePreference);
    }

    public string Get(string key)
    {
        var effective = EffectiveLanguage;
        if (Languages.TryGetValue(effective, out var selected) &&
            selected.TryGetValue(key, out var value))
        {
            return value;
        }

        return Languages["pt-BR"].TryGetValue(key, out var fallback)
            ? fallback
            : key;
    }

    private static string ResolveEffectiveLanguage(string preference)
    {
        if (!string.Equals(preference, "system", StringComparison.OrdinalIgnoreCase))
        {
            return Languages.ContainsKey(preference) ? preference : "pt-BR";
        }

        var systemLanguage = CultureInfo.InstalledUICulture.Name;
        if (systemLanguage.StartsWith("en", StringComparison.OrdinalIgnoreCase))
        {
            return "en-US";
        }

        if (systemLanguage.StartsWith("es", StringComparison.OrdinalIgnoreCase))
        {
            return "es-419";
        }

        return "pt-BR";
    }
}
