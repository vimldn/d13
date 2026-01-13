'use client';

import { useState, useEffect } from 'react';
import { 
  Save, 
  Key, 
  Server, 
  Clock, 
  Zap,
  Shield,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';
import Sidebar from '@/components/Sidebar';

interface Settings {
  tag: string;
  password: string;
  registrantId: string;
  testbed: boolean;
  maxSockets: number;
  preConnectSeconds: number;
  catchWindowMs: number;
  retryAttempts: number;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>({
    tag: '',
    password: '',
    registrantId: '',
    testbed: true,
    maxSockets: 6,
    preConnectSeconds: 30,
    catchWindowMs: 5000,
    retryAttempts: 10,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [testConnection, setTestConnection] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle');

  // In a real app, load from backend
  useEffect(() => {
    // Load from localStorage for demo
    const savedSettings = localStorage.getItem('dropcatcher-settings');
    if (savedSettings) {
      setSettings(JSON.parse(savedSettings));
    }
  }, []);

  const handleSave = async () => {
    setSaving(true);
    
    // In a real app, save to backend
    // For demo, save to localStorage
    localStorage.setItem('dropcatcher-settings', JSON.stringify(settings));
    
    await new Promise(resolve => setTimeout(resolve, 500));
    
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleTestConnection = async () => {
    setTestConnection('testing');
    
    // Simulate connection test
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Random success/fail for demo
    setTestConnection(Math.random() > 0.3 ? 'success' : 'failed');
  };

  return (
    <div className="min-h-screen">
      <Sidebar />
      
      <main className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Settings</h1>
            <p className="text-dark-400">Configure your Nominet EPP credentials and catch settings</p>
          </div>
          
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary inline-flex items-center gap-2"
          >
            {saved ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Saved!
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* EPP Credentials */}
          <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden">
            <div className="px-6 py-4 border-b border-dark-800 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-500/20">
                <Key className="w-5 h-5 text-primary-400" />
              </div>
              <div>
                <h2 className="font-semibold text-white">EPP Credentials</h2>
                <p className="text-xs text-dark-400">Your Nominet TAG and EPP password</p>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Nominet TAG
                </label>
                <input
                  type="text"
                  value={settings.tag}
                  onChange={(e) => setSettings({ ...settings, tag: e.target.value.toUpperCase() })}
                  placeholder="YOUR-TAG"
                  className="input-primary font-mono uppercase"
                />
                <p className="mt-1 text-xs text-dark-500">Your registered Nominet registrar TAG</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  EPP Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={settings.password}
                    onChange={(e) => setSettings({ ...settings, password: e.target.value })}
                    placeholder="••••••••••••"
                    className="input-primary font-mono pr-20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-dark-400 hover:text-dark-200"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="mt-1 text-xs text-dark-500">Your EPP access password from Nominet</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Default Registrant ID
                </label>
                <input
                  type="text"
                  value={settings.registrantId}
                  onChange={(e) => setSettings({ ...settings, registrantId: e.target.value })}
                  placeholder="CONTACT-ID"
                  className="input-primary font-mono"
                />
                <p className="mt-1 text-xs text-dark-500">Contact ID to use for registrations</p>
              </div>

              <div className="flex items-center justify-between p-4 rounded-lg bg-dark-800/50">
                <div className="flex items-center gap-3">
                  <Shield className="w-5 h-5 text-amber-400" />
                  <div>
                    <p className="font-medium text-white">Use Testbed</p>
                    <p className="text-xs text-dark-400">Connect to Nominet's test server</p>
                  </div>
                </div>
                <button
                  onClick={() => setSettings({ ...settings, testbed: !settings.testbed })}
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    settings.testbed ? 'bg-primary-500' : 'bg-dark-600'
                  }`}
                >
                  <span
                    className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      settings.testbed ? 'left-7' : 'left-1'
                    }`}
                  />
                </button>
              </div>

              {/* Test Connection Button */}
              <button
                onClick={handleTestConnection}
                disabled={testConnection === 'testing' || !settings.tag || !settings.password}
                className={`w-full py-3 rounded-lg font-medium transition-colors flex items-center justify-center gap-2 ${
                  testConnection === 'success' 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                    : testConnection === 'failed'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'bg-dark-700 text-dark-200 hover:bg-dark-600'
                }`}
              >
                {testConnection === 'testing' ? (
                  <>
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Testing Connection...
                  </>
                ) : testConnection === 'success' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Connection Successful
                  </>
                ) : testConnection === 'failed' ? (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    Connection Failed
                  </>
                ) : (
                  <>
                    <Server className="w-4 h-4" />
                    Test Connection
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Catch Settings */}
          <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden">
            <div className="px-6 py-4 border-b border-dark-800 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/20">
                <Zap className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="font-semibold text-white">Catch Settings</h2>
                <p className="text-xs text-dark-400">Fine-tune your drop catching performance</p>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Max EPP Sockets
                </label>
                <input
                  type="number"
                  value={settings.maxSockets}
                  onChange={(e) => setSettings({ ...settings, maxSockets: parseInt(e.target.value) || 1 })}
                  min={1}
                  max={6}
                  className="input-primary"
                />
                <p className="mt-1 text-xs text-dark-500">Maximum concurrent EPP connections (1-6)</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Pre-Connect (seconds)
                </label>
                <input
                  type="number"
                  value={settings.preConnectSeconds}
                  onChange={(e) => setSettings({ ...settings, preConnectSeconds: parseInt(e.target.value) || 10 })}
                  min={10}
                  max={120}
                  className="input-primary"
                />
                <p className="mt-1 text-xs text-dark-500">Connect to EPP this many seconds before drop</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Catch Window (ms)
                </label>
                <input
                  type="number"
                  value={settings.catchWindowMs}
                  onChange={(e) => setSettings({ ...settings, catchWindowMs: parseInt(e.target.value) || 1000 })}
                  min={1000}
                  max={30000}
                  className="input-primary"
                />
                <p className="mt-1 text-xs text-dark-500">Time window to attempt catches after drop</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-dark-300 mb-2">
                  Retry Attempts
                </label>
                <input
                  type="number"
                  value={settings.retryAttempts}
                  onChange={(e) => setSettings({ ...settings, retryAttempts: parseInt(e.target.value) || 1 })}
                  min={1}
                  max={50}
                  className="input-primary"
                />
                <p className="mt-1 text-xs text-dark-500">Number of CREATE attempts per catch</p>
              </div>
            </div>
          </div>

          {/* Info Panel */}
          <div className="lg:col-span-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-6">
            <div className="flex gap-4">
              <AlertTriangle className="w-6 h-6 text-amber-400 flex-shrink-0" />
              <div>
                <h3 className="font-semibold text-amber-400 mb-2">Important Information</h3>
                <ul className="space-y-2 text-sm text-amber-200/80">
                  <li>• Ensure your IP address is whitelisted in Nominet's EPP settings</li>
                  <li>• The EPP password is stored locally and never sent to our servers</li>
                  <li>• Use the Testbed for testing before switching to production</li>
                  <li>• You need a valid Nominet membership (£400+VAT/year) and EPP access</li>
                  <li>• Registration fees (approx £5/domain) will be billed by Nominet monthly</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
