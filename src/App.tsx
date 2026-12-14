import React, { Component, useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Cpu,
  GitCompare,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Mic,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { AboutView } from './components/AboutView';
import { YazEmblem } from './components/AmazighMotifs';
import { CompareView } from './components/CompareView';
import { DashboardView, type NavSection } from './components/DashboardView';
import { GeneratorView } from './components/GeneratorView';
import { HistoryView } from './components/HistoryView';
import { ModelsView } from './components/ModelsView';
import { SettingsView } from './components/SettingsView';
import { api, type CompareApiResponse, type ModelApiEntry } from './lib/api';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_VOICE_PROFILES,
  DEMO_HISTORY_SEED,
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type GenerationParams,
  type GenerationRecord,
  type ModelId,
  type ModelRuntimeConfig,
  type PlatformSettings,
  type VoiceProfile,
} from './shared/models';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F7F6FD] dark:bg-[#0F0D28] text-[#171638] dark:text-white">
          <div className="max-w-md rounded-xl border border-red-300 dark:border-red-800 bg-white dark:bg-[#17143B] p-6 space-y-3">
            <h1 className="text-lg font-bold">Une erreur inattendue est survenue</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#5425CE] text-white text-sm font-medium"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface NotificationItem {
  id: string;
  title: string;
  time: string;
  read: boolean;
}

const NAV_ITEMS: { id: NavSection; label: string; kabLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', kabLabel: 'Tafelwit', icon: LayoutDashboard },
  { id: 'generator', label: 'Générateur TTS', kabLabel: 'Asuffeɣ n taɣect', icon: Mic },
  { id: 'compare', label: 'Comparaison', kabLabel: 'Asmeqren', icon: GitCompare },
  { id: 'models', label: 'Modèles IA', kabLabel: 'Imudilen IA', icon: Cpu },
  { id: 'history', label: 'Historique', kabLabel: 'Amazray', icon: History },
  { id: 'settings', label: 'Paramètres', kabLabel: 'Iɣewwaṛen', icon: Settings },
  { id: 'about', label: 'À propos', kabLabel: 'Ɣef Taqbaylit AI', icon: Info },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsModelFocus, setSettingsModelFocus] = useState<ModelId | null>(null);

  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [models, setModels] = useState<ModelApiEntry[]>(() =>
    MODEL_ORDER.map((id) => ({
      ...MODEL_DEFINITIONS[id],
      config: DEFAULT_PLATFORM_SETTINGS.modelConfigs[id],
      demoPreviewAvailable: DEFAULT_PLATFORM_SETTINGS.demoPreviewEnabled,
    })),
  );
  const [profiles, setProfiles] = useState<VoiceProfile[]>(DEFAULT_VOICE_PROFILES);
  const [history, setHistory] = useState<GenerationRecord[]>(DEMO_HISTORY_SEED);

  const [generatorDraft, setGeneratorDraft] = useState<{
    text: string;
    modelId: ModelId;
    params: GenerationParams;
  } | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: 'init_1',
      title: 'Langue de génération fixée exclusivement sur Kabyle (ISO kab).',
      time: 'Système',
      read: false,
    },
  ]);

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const pushNotification = useCallback(
    (title: string) => {
      if (!settings.uiPreferences.notificationsEnabled) return;
      setNotifications((prev) => [
        {
          id: `notif_${Date.now()}`,
          title,
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          read: false,
        },
        ...prev.slice(0, 14),
      ]);
    },
    [settings.uiPreferences.notificationsEnabled],
  );

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const isDark = settings.uiPreferences.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [settings.uiPreferences.theme]);

  const refreshServerData = useCallback(async () => {
    try {
      const savedSettingsRaw = localStorage.getItem('taqbaylit_settings_v5');
      if (savedSettingsRaw) {
        try {
          const parsed = JSON.parse(savedSettingsRaw) as Partial<PlatformSettings>;
          await api.updateSettings(parsed);
        } catch {
          // Ignore malformed localStorage cache
        }
      } else {
        const legacyRaw =
          localStorage.getItem('taqbaylit_settings_v4') ||
          localStorage.getItem('taqbaylit_settings_v3');
        if (legacyRaw) {
          try {
            const legacy = JSON.parse(legacyRaw) as Partial<PlatformSettings>;
            if (legacy.uiPreferences) {
              await api.updateSettings({ uiPreferences: legacy.uiPreferences });
            }
          } catch {
            // Ignore malformed legacy cache
          }
        }
      }

      const [mRes, sRes, pRes, hRes] = await Promise.all([
        api.getModels(),
        api.getSettings(),
        api.getProfiles(),
        api.getHistory(),
      ]);
      setModels(mRes.models);
      setSettings(sRes.settings);
      setProfiles(pRes.profiles);
      setHistory(hRes.history);
    } catch (err) {
      console.error('Failed to load initial server state:', err);
    }
  }, []);

  useEffect(() => {
    void refreshServerData();
  }, [refreshServerData]);

  const persistLocalSettings = (nextSettings: PlatformSettings) => {
    try {
      localStorage.setItem('taqbaylit_settings_v5', JSON.stringify(nextSettings));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleNavigate = (section: NavSection, modelFocus?: ModelId) => {
    setActiveNav(section);
    setSettingsModelFocus(modelFocus ?? null);
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleUpdateSettings = async (patch: Partial<PlatformSettings>) => {
    const res = await api.updateSettings(patch);
    setSettings(res.settings);
    persistLocalSettings(res.settings);
    const mRes = await api.getModels();
    setModels(mRes.models);
  };

  const handleUpdateModelConfig = async (
    modelId: ModelId,
    patch: Partial<ModelRuntimeConfig>,
  ) => {
    await api.updateModelConfig(modelId, patch);
    const [sRes, mRes] = await Promise.all([api.getSettings(), api.getModels()]);
    setSettings(sRes.settings);
    persistLocalSettings(sRes.settings);
    setModels(mRes.models);
  };

  const handleTestModel = async (modelId: ModelId, endpointUrl?: string) => {
    const res = await api.testModel(modelId, endpointUrl);
    const [sRes, mRes] = await Promise.all([api.getSettings(), api.getModels()]);
    setSettings(sRes.settings);
    persistLocalSettings(sRes.settings);
    setModels(mRes.models);
    pushNotification(`${MODEL_DEFINITIONS[modelId].name} : ${res.message}`);
    return { ok: res.ok, message: res.message };
  };

  const handleResetModel = async (modelId: ModelId) => {
    await api.resetModelConfig(modelId);
    const [sRes, mRes] = await Promise.all([api.getSettings(), api.getModels()]);
    setSettings(sRes.settings);
    persistLocalSettings(sRes.settings);
    setModels(mRes.models);
    pushNotification(`Configuration de ${MODEL_DEFINITIONS[modelId].name} réinitialisée.`);
  };

  const handleGenerate = async (
    text: string,
    modelId: ModelId,
    params: GenerationParams,
  ): Promise<GenerationRecord> => {
    const { record } = await api.generateTTS({ text, modelId, params });
    const hRes = await api.getHistory();
    setHistory(hRes.history);
    pushNotification(
      `Génération terminée (${record.modelName} · ${record.audioDurationSec}s).`,
    );
    return record;
  };

  const handleCompare = async (payload: {
    text: string;
    modelIds: ModelId[];
    commonParams: GenerationParams;
    perModelParams: Partial<Record<ModelId, GenerationParams>>;
  }): Promise<CompareApiResponse> => {
    const res = await api.compareTTS(payload);
    const hRes = await api.getHistory();
    setHistory(hRes.history);
    pushNotification(`Comparaison terminée (${res.results.length} modèles).`);
    return res;
  };

  const handleSaveProfile = async (
    profile: Partial<VoiceProfile> & { name: string; modelId: ModelId },
  ) => {
    const res = await api.saveProfile(profile);
    setProfiles(res.profiles);
  };

  const handleDeleteProfile = async (id: string) => {
    const res = await api.deleteProfile(id);
    setProfiles(res.profiles);
  };

  const handleDeleteHistory = async (id: string) => {
    await api.deleteHistory(id);
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim().toLowerCase();
    if (!q) return;
    if (['omnivoice', 'matoub', 'mms', 'phonnex'].includes(q)) {
      setActiveNav('models');
    } else if (q.includes('param') || q.includes('profil')) {
      setActiveNav('settings');
    } else {
      setActiveNav('history');
    }
  };

  const toggleTheme = () => {
    const nextTheme = settings.uiPreferences.theme === 'dark' ? 'light' : 'dark';
    void handleUpdateSettings({
      uiPreferences: { ...settings.uiPreferences, theme: nextTheme },
    });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppErrorBoundary>
      <div className="min-h-screen flex bg-[#F7F6FD] dark:bg-[#0F0D28] text-[#171638] dark:text-[#F7F6FD]">
        {/* Mobile Sidebar Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* Fixed Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#17143B] text-white border-r border-[#29245A] flex flex-col transition-transform duration-200 lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          aria-label="Navigation principale"
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-[#29245A]">
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="flex items-center gap-2.5 text-left"
            >
              <span className="w-8 h-8 rounded-lg bg-[#5425CE] flex items-center justify-center text-white shrink-0">
                <YazEmblem className="w-4 h-4" />
              </span>
              <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
                Taqbaylit AI
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fermer le menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              const label =
                settings.uiPreferences.uiLanguage === 'kab' ? item.kabLabel : item.label;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#5425CE] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[#29245A] text-xs text-slate-300 space-y-1">
            <p className="font-medium text-white">Langue TTS : Kabyle</p>
            <p className="text-slate-400">Exclusivement Taqbaylit (kab)</p>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
          {/* Topbar */}
          <header className="sticky top-0 z-30 h-16 border-b border-[#E5E2F3] dark:border-[#2C275E] bg-white/90 dark:bg-[#17143B]/90 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1 max-w-md">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Ouvrir la navigation"
                className="lg:hidden p-2 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] text-[#171638] dark:text-white"
              >
                <Menu className="w-4 h-4" />
              </button>

              <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Rechercher un modèle, un texte..."
                  aria-label="Barre de recherche globale"
                  className="w-full rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133] pl-9 pr-3 py-1.5 text-sm text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                />
              </form>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsOpen((o) => !o);
                    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  }}
                  aria-label="Notifications"
                  className="relative p-2 rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="sr-only">{unreadCount} notification(s) non lue(s)</span>
                  )}
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] shadow-lg p-3 z-50">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#EFEFFB] dark:border-[#272258]">
                      <span className="text-xs font-semibold">Notifications</span>
                      <button
                        type="button"
                        onClick={() => setNotificationsOpen(false)}
                        className="text-xs text-slate-500 hover:text-[#5425CE]"
                      >
                        Fermer
                      </button>
                    </div>
                    <ul className="space-y-2 max-h-60 overflow-y-auto">
                      {notifications.map((n) => (
                        <li key={n.id} className="text-xs text-slate-600 dark:text-slate-300">
                          <p className="font-medium text-[#171638] dark:text-white">{n.title}</p>
                          <span className="text-[11px] font-mono text-slate-400">{n.time}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  settings.uiPreferences.theme === 'dark'
                    ? 'Passer en mode clair'
                    : 'Passer en mode sombre'
                }
                className="p-2 rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 transition-colors"
              >
                {settings.uiPreferences.theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-[#FFA34B]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#5425CE]" />
                )}
              </button>

              {/* Temporary Session Profile */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((o) => !o);
                    setNotificationsOpen(false);
                  }}
                  aria-label="Profil de session"
                  className="inline-flex items-center gap-2 p-1 sm:pl-1.5 sm:pr-3 sm:py-1 rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 transition-colors text-xs font-medium whitespace-nowrap"
                >
                  {!avatarFailed ? (
                    <img
                      src="/src/assets/images/kabyle_user_avatar_1797024676973.jpg"
                      alt="Profil utilisateur Taqbaylit AI"
                      onError={() => setAvatarFailed(true)}
                      className="w-7 h-7 rounded-md object-cover"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-md bg-[#5425CE] text-white flex items-center justify-center font-bold">
                      T
                    </span>
                  )}
                  <span className="hidden sm:inline text-[#171638] dark:text-white">
                    Session locale
                  </span>
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] shadow-lg p-3.5 z-50 space-y-2.5">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#171638] dark:text-white">
                        Studio Taqbaylit AI
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Session temporaire en mémoire (sans base de données). Les préférences d’interface restent mémorisées localement.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#EFEFFB] dark:border-[#272258] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleNavigate('settings')}
                        className="px-3 py-1.5 rounded-lg bg-[#5425CE] text-white text-xs font-medium hover:bg-[#431CAD]"
                      >
                        Ouvrir Paramètres
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfileMenuOpen(false)}
                        className="text-xs text-slate-500 hover:text-[#5425CE]"
                      >
                        Fermer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
            {activeNav === 'dashboard' && (
              <DashboardView
                models={models}
                history={history}
                onNavigate={handleNavigate}
                onTestModel={async (id) => {
                  await handleTestModel(id);
                }}
              />
            )}

            {activeNav === 'generator' && (
              <GeneratorView
                models={models}
                settings={settings}
                profiles={profiles}
                initialDraft={generatorDraft}
                onGenerate={handleGenerate}
                onOpenSettings={() => handleNavigate('settings')}
              />
            )}

            {activeNav === 'compare' && (
              <CompareView
                models={models}
                settings={settings}
                onCompare={handleCompare}
              />
            )}

            {activeNav === 'models' && (
              <ModelsView
                models={models}
                onTestModel={async (id) => {
                  await handleTestModel(id);
                }}
                onConfigureModel={(id) => handleNavigate('settings', id)}
              />
            )}

            {activeNav === 'history' && (
              <HistoryView
                history={history}
                onDelete={handleDeleteHistory}
                onReproduce={(rec) => {
                  setGeneratorDraft({
                    text: rec.text,
                    modelId: rec.modelId,
                    params: rec.params,
                  });
                  handleNavigate('generator');
                }}
                onEditParams={(rec) => {
                  setGeneratorDraft({
                    text: rec.text,
                    modelId: rec.modelId,
                    params: rec.params,
                  });
                  handleNavigate('generator');
                }}
              />
            )}

            {activeNav === 'settings' && (
              <SettingsView
                settings={settings}
                profiles={profiles}
                initialModelFocus={settingsModelFocus}
                onUpdateSettings={handleUpdateSettings}
                onUpdateModelConfig={handleUpdateModelConfig}
                onTestModel={handleTestModel}
                onResetModel={handleResetModel}
                onSaveProfile={handleSaveProfile}
                onDeleteProfile={handleDeleteProfile}
              />
            )}

            {activeNav === 'about' && <AboutView />}
          </main>
        </div>
      </div>
    </AppErrorBoundary>
  );
}
