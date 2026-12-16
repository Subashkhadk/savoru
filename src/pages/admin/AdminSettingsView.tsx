import React, { useState, useEffect } from 'react';
import adminApi from '../../services/adminApi';
import {
  ShieldAlert,
  Server,
  ToggleLeft,
  ToggleRight,
  Save,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Lock,
  Flag,
  Info,
  UserCheck,
} from 'lucide-react';

interface SettingsData {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  requireRegistrationApproval: boolean;
  appTimezone?: string;
  featureFlags: {
    kujiEnabled?: boolean;
    mapEnabled?: boolean;
    communityEnabled?: boolean;
    aiAssistantEnabled?: boolean;
    [key: string]: boolean | undefined;
  };
}

export const AdminSettingsView: React.FC = () => {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const res = await adminApi.getSettings();
      setSettings(res.data.settings);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.response?.data?.error || 'Failed to fetch settings' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;

    try {
      setSaving(true);
      setStatusMsg(null);
      const res = await adminApi.updateSettings({
        maintenanceMode: settings.maintenanceMode,
        maintenanceMessage: settings.maintenanceMessage,
        allowNewRegistrations: settings.allowNewRegistrations,
        requireRegistrationApproval: settings.requireRegistrationApproval,
        appTimezone: settings.appTimezone || 'Asia/Tokyo',
        featureFlags: settings.featureFlags,
      });
      setSettings(res.data.settings);
      setStatusMsg({ type: 'success', text: 'Application settings updated and synced live!' });
      setTimeout(() => setStatusMsg(null), 4000);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.response?.data?.error || 'Failed to update settings' });
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = (flagName: string) => {
    if (!settings) return;
    setSettings({
      ...settings,
      featureFlags: {
        ...settings.featureFlags,
        [flagName]: !settings.featureFlags[flagName],
      },
    });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-400">
        <RefreshCw className="w-8 h-8 animate-spin mb-3 text-red-500" />
        <p className="text-sm">Loading platform configuration...</p>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="p-8 text-center text-slate-400">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-2" />
        <p>Could not load platform settings.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full">
      <div>
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          <Server className="w-5 h-5 text-red-500" />
          System Settings & Runtime Policies
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Control registration approvals, maintenance mode, and platform feature flags.
        </p>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-3 text-xs ${
            statusMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/10 border-red-500/30 text-red-400'
          }`}
        >
          {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {/* Maintenance Mode */}
        <div className={`p-5 rounded-2xl border ${settings.maintenanceMode ? 'bg-red-950/20 border-red-500/50' : 'bg-slate-900/60 border-slate-800'}`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className={`w-5 h-5 ${settings.maintenanceMode ? 'text-red-400' : 'text-slate-400'}`} />
                <h3 className="text-sm font-semibold text-slate-200">System Maintenance Mode</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Restrict public access during maintenance while keeping Administrator consoles online.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSettings({ ...settings, maintenanceMode: !settings.maintenanceMode })}
              className={settings.maintenanceMode ? 'text-red-500' : 'text-slate-600 hover:text-slate-400'}
            >
              {settings.maintenanceMode ? <ToggleRight className="w-10 h-10" /> : <ToggleLeft className="w-10 h-10" />}
            </button>
          </div>
          {settings.maintenanceMode && (
            <textarea
              value={settings.maintenanceMessage}
              onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })}
              rows={2}
              className="mt-3 w-full bg-slate-950 border border-red-500/40 rounded-xl px-3 py-2 text-xs text-slate-200"
              placeholder="Maintenance notice..."
            />
          )}
        </div>

        {/* Registrations & Approval */}
        <div className="p-5 rounded-2xl border bg-slate-900/60 border-slate-800 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-200">Allow Public Registrations</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Allow new users to submit account registrations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSettings({ ...settings, allowNewRegistrations: !settings.allowNewRegistrations })}
              className={settings.allowNewRegistrations ? 'text-emerald-500' : 'text-slate-600'}
            >
              {settings.allowNewRegistrations ? <ToggleRight className="w-10 h-10" /> : <ToggleLeft className="w-10 h-10" />}
            </button>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-200">Automatic Account Approval</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                New registrations with valid details are automatically set to <strong>approved</strong> and gain immediate access to posting, liking, and commenting.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold flex-shrink-0">
              Enabled
            </span>
          </div>
        </div>

        {/* Feature Flags */}
        <div className="p-5 rounded-2xl border bg-slate-900/60 border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-semibold text-slate-200">Platform Feature Flags</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { key: 'kujiEnabled', label: 'Food Kuji Lottery', desc: 'Budget food capsule gacha' },
              { key: 'aiAssistantEnabled', label: 'SAVORU AI Concierge', desc: 'AI culinary assistant' },
              { key: 'communityEnabled', label: 'Community Feed & Posting', desc: 'Photo/video food sharing' },
              { key: 'mapEnabled', label: 'Explore Food Map', desc: 'Interactive map discovery' },
            ].map(({ key, label, desc }) => {
              const isEnabled = settings.featureFlags[key] !== false;
              return (
                <div
                  key={key}
                  onClick={() => toggleFlag(key)}
                  className={`p-3.5 rounded-xl border cursor-pointer flex items-center justify-between ${
                    isEnabled ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-950/40 border-slate-800 opacity-60'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-slate-200">{label}</p>
                    <p className="text-[11px] text-slate-400">{desc}</p>
                  </div>
                  {isEnabled ? <ToggleRight className="w-7 h-7 text-emerald-400" /> : <ToggleLeft className="w-7 h-7 text-slate-600" />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Meal Planner Calendar Week Timezone */}
        <div className="p-5 rounded-2xl border bg-slate-900/60 border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-200">Meal Planner Calendar Week Timezone</h3>
            <p className="text-xs text-slate-400 mt-1">
              Controls when Monday–Sunday weekly meal plans roll over into a fresh week.
            </p>
          </div>
          <select
            value={settings.appTimezone || 'Asia/Tokyo'}
            onChange={(e) => setSettings({ ...settings, appTimezone: e.target.value })}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-semibold text-slate-100 focus:outline-none"
          >
            <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
            <option value="UTC">UTC</option>
            <option value="Asia/Kathmandu">Asia/Kathmandu (NPT)</option>
            <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
            <option value="America/New_York">America/New_York (ET)</option>
            <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
            <option value="Europe/London">Europe/London (GMT/BST)</option>
            <option value="Australia/Sydney">Australia/Sydney (AEST)</option>
          </select>
        </div>

        <div className="p-5 rounded-2xl border bg-slate-900/60 border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-300">
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
            <span className="text-slate-500 block">Database & Uploads</span>
            <span className="font-mono text-emerald-400 font-semibold">/data/savoru_db.json & /data/uploads</span>
          </div>
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
            <span className="text-slate-500 block">Realtime Engine</span>
            <span className="font-mono text-amber-300 font-semibold">WebSocket /ws/social</span>
          </div>
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-400 flex-shrink-0" />
            <span className="text-[11px]">Optional Cloudinary, Resend Email, Stripe & Gemini configured via env vars.</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-lg disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default AdminSettingsView;
