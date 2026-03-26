'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Header } from '@/components/chat/header'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/hooks/use-toast'
import { useTheme } from 'next-themes'

export default function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState({
    notification_desktop: true,
    notification_sound: true,
    theme: 'system',
    language: 'tr',
  })

  useEffect(() => {
    const loadSettings = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) return

      const { data } = await supabase
        .from('profiles')
        .select('notification_desktop, notification_sound, theme, language')
        .eq('id', user.id)
        .single()

      if (data) {
        setSettings({
          notification_desktop: data.notification_desktop ?? true,
          notification_sound: data.notification_sound ?? true,
          theme: data.theme || 'system',
          language: data.language || 'tr',
        })
      }

      setLoading(false)
    }

    loadSettings()
  }, [])

  const updateSettings = async (key: string, value: any) => {
    const newSettings = { ...settings, [key]: value }
    setSettings(newSettings)

    // Apply theme change immediately
    if (key === 'theme') {
      setTheme(value)
    }

    setSaving(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) return

      const { error } = await supabase
        .from('profiles')
        .update({ [key]: value })
        .eq('id', user.id)

      if (error) throw error

      toast({
        title: 'Kaydedildi',
        description: 'Ayarlariniz guncellendi',
      })
    } catch (error: any) {
      console.error('Error updating settings:', error)
      toast({
        title: 'Hata',
        description: 'Ayarlar guncellenirken hata olustu',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <div className="flex-1 flex items-center justify-center">
          Yukleniyor...
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <div className="flex-1 p-8">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold text-foreground mb-8">Ayarlar</h1>

          <div className="space-y-6">
            {/* Notification Settings */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                Bildirimler
              </h2>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-foreground">
                      Masaustu Bildirimleri
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Yeni mesajlar icin bildirim alin
                    </p>
                  </div>
                  <Switch
                    checked={settings.notification_desktop}
                    onCheckedChange={(checked) => updateSettings('notification_desktop', checked)}
                    disabled={saving}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-foreground">
                      Mesaj Sesi
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Yeni mesaj geldiginde ses cal
                    </p>
                  </div>
                  <Switch
                    checked={settings.notification_sound}
                    onCheckedChange={(checked) => updateSettings('notification_sound', checked)}
                    disabled={saving}
                  />
                </div>
              </div>
            </div>

            {/* Display Settings */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                Gorunum
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Tema
                  </label>
                  <select
                    value={settings.theme}
                    onChange={(e) => updateSettings('theme', e.target.value)}
                    disabled={saving}
                    className="w-full px-4 py-2 rounded-md border border-input bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="system">Sistem</option>
                    <option value="light">Acik</option>
                    <option value="dark">Koyu</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Dil
                  </label>
                  <select
                    value={settings.language}
                    onChange={(e) => updateSettings('language', e.target.value)}
                    disabled={saving}
                    className="w-full px-4 py-2 rounded-md border border-input bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="tr">Turkce</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Privacy Settings */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                Gizlilik
              </h2>
              <div className="space-y-4">
                <Button variant="outline" className="w-full justify-start">
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2">
                    <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                  </svg>
                  Sifremi Degistir
                </Button>

                <Button variant="outline" className="w-full justify-start">
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="m4.93 4.93 14.14 14.14"/>
                  </svg>
                  Engellenen Kullanicilar
                </Button>
              </div>
            </div>

            {/* Danger Zone */}
            <div className="bg-card border border-destructive/50 rounded-lg p-6">
              <h2 className="text-lg font-semibold text-destructive mb-4">
                Tehlikeli Bolge
              </h2>
              <div className="space-y-4">
                <div>
                  <p className="text-sm text-muted-foreground mb-3">
                    Hesabinizi sildiginizde tum verileriniz kalici olarak silinecektir. Bu islem geri alinamaz.
                  </p>
                  <Button variant="destructive" className="w-full">
                    Hesabimi Sil
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
