'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Header } from '@/components/chat/header'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/hooks/use-toast'
import Image from 'next/image'

export default function ProfilePage() {
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    bio: '',
    phone: '',
  })

  useEffect(() => {
    const loadProfile = async () => {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) return

      setUser(user)

      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (data) {
        setProfile(data)
        const nameParts = (data.full_name || '').split(' ')
        setFormData({
          firstName: nameParts[0] || data.display_name || '',
          lastName: nameParts.slice(1).join(' ') || '',
          bio: data.bio || '',
          phone: data.phone || '',
        })
      }

      setLoading(false)
    }

    loadProfile()
  }, [])

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Hata',
        description: 'Lutfen bir resim dosyasi secin',
        variant: 'destructive',
      })
      return
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: 'Hata',
        description: 'Dosya boyutu 2MB dan kucuk olmalidir',
        variant: 'destructive',
      })
      return
    }

    setUploading(true)
    try {
      const supabase = createClient()
      const fileExt = file.name.split('.').pop()
      const fileName = `${user.id}-${Date.now()}.${fileExt}`
      const filePath = `avatars/${fileName}`

      // Upload to Supabase Storage
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { upsert: true })

      if (uploadError) throw uploadError

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      // Update profile
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id)

      if (updateError) throw updateError

      setProfile({ ...profile, avatar_url: publicUrl })
      toast({
        title: 'Basarili',
        description: 'Profil fotografi guncellendi',
      })
    } catch (error: any) {
      console.error('Error uploading avatar:', error)
      toast({
        title: 'Hata',
        description: error.message || 'Fotograf yuklenirken hata olustu',
        variant: 'destructive',
      })
    } finally {
      setUploading(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setSaving(true)
    try {
      const supabase = createClient()
      const { error } = await supabase.from('profiles').update({
        full_name: `${formData.firstName} ${formData.lastName}`.trim(),
        display_name: formData.firstName,
        bio: formData.bio,
        phone: formData.phone,
        updated_at: new Date().toISOString(),
      }).eq('id', user.id)

      if (error) throw error

      setProfile({
        ...profile,
        full_name: `${formData.firstName} ${formData.lastName}`.trim(),
        display_name: formData.firstName,
        bio: formData.bio,
        phone: formData.phone,
      })

      toast({
        title: 'Basarili',
        description: 'Profil bilgileri guncellendi',
      })
    } catch (error: any) {
      console.error('Error updating profile:', error)
      toast({
        title: 'Hata',
        description: error.message || 'Profil guncellenirken hata olustu',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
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
          <h1 className="text-3xl font-bold text-foreground mb-8">Profil</h1>

          <div className="bg-card border border-border rounded-lg p-8">
            {/* Avatar */}
            <div className="mb-8">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                Profil Fotografi
              </h2>
              <div className="flex items-center gap-4">
                {profile?.avatar_url ? (
                  <Image
                    src={profile.avatar_url}
                    alt="Avatar"
                    width={96}
                    height={96}
                    className="w-24 h-24 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center">
                    <span className="text-2xl font-semibold text-muted-foreground">
                      {formData.firstName?.[0] || 'U'}
                    </span>
                  </div>
                )}
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleAvatarUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <Button
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    {uploading ? 'Yukleniyor...' : 'Fotograf Yukle'}
                  </Button>
                  <p className="text-xs text-muted-foreground mt-2">
                    JPG, PNG veya GIF. Maks 2MB.
                  </p>
                </div>
              </div>
            </div>

            {/* Profile Form */}
            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Ad
                  </label>
                  <Input
                    type="text"
                    value={formData.firstName}
                    onChange={(e) =>
                      setFormData({ ...formData, firstName: e.target.value })
                    }
                    placeholder="Adiniz"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Soyad
                  </label>
                  <Input
                    type="text"
                    value={formData.lastName}
                    onChange={(e) =>
                      setFormData({ ...formData, lastName: e.target.value })
                    }
                    placeholder="Soyadiniz"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  E-posta
                </label>
                <Input
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className="bg-muted"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Telefon
                </label>
                <Input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  placeholder="+90 5XX XXX XX XX"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Biyografi
                </label>
                <Textarea
                  value={formData.bio}
                  onChange={(e) =>
                    setFormData({ ...formData, bio: e.target.value })
                  }
                  placeholder="Kendinizi tanitin..."
                  rows={4}
                />
              </div>

              <Button type="submit" disabled={saving}>
                {saving ? 'Kaydediliyor...' : 'Degisiklikleri Kaydet'}
              </Button>
            </form>
          </div>

          {/* Account Info */}
          <div className="bg-card border border-border rounded-lg p-8 mt-6">
            <h2 className="text-lg font-semibold text-foreground mb-4">
              Hesap Bilgileri
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Hesap Olusturulma</span>
                <span className="text-foreground">
                  {profile?.created_at 
                    ? new Date(profile.created_at).toLocaleDateString('tr-TR')
                    : '-'
                  }
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Son Guncelleme</span>
                <span className="text-foreground">
                  {profile?.updated_at 
                    ? new Date(profile.updated_at).toLocaleDateString('tr-TR')
                    : '-'
                  }
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Dogrulama Durumu</span>
                <span className={profile?.is_verified ? 'text-green-500' : 'text-muted-foreground'}>
                  {profile?.is_verified ? 'Dogrulanmis' : 'Dogrulanmamis'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
