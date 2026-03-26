'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import Image from 'next/image'

interface Chat {
  id: string
  name: string
  avatar_url?: string
  type: 'private' | 'group'
  last_message?: string
  last_message_at?: string
  unread_count?: number
}

interface Profile {
  id: string
  email: string
  display_name: string
  full_name: string
  avatar_url?: string
}

interface ChatListProps {
  selectedId?: string
  onSelect: (id: string) => void
}

export function ChatList({ selectedId, onSelect }: ChatListProps) {
  const [chats, setChats] = useState<Chat[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [showNewChat, setShowNewChat] = useState(false)
  const [showNewGroup, setShowNewGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [creating, setCreating] = useState(false)
  const [userSearch, setUserSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Profile[]>([])
  const [searching, setSearching] = useState(false)
  const [selectedUsers, setSelectedUsers] = useState<Profile[]>([])
  const [currentUserId, setCurrentUserId] = useState<string>('')

  const loadChats = useCallback(async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return
    setCurrentUserId(user.id)

    // Get conversations where user is a member
    const { data: memberData } = await supabase
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', user.id)

    if (!memberData || memberData.length === 0) {
      setChats([])
      setLoading(false)
      return
    }

    const conversationIds = memberData.map(m => m.conversation_id)

    const { data } = await supabase
      .from('conversations')
      .select(`
        id,
        name,
        avatar_url,
        type,
        updated_at,
        conversation_members (
          user_id,
          profiles:user_id (
            id,
            display_name,
            full_name,
            avatar_url
          )
        ),
        messages (content, created_at)
      `)
      .in('id', conversationIds)
      .order('updated_at', { ascending: false })

    if (data) {
      setChats(
        data.map((chat: any) => {
          // For private chats, get the other user's name
          let chatName = chat.name
          let chatAvatar = chat.avatar_url
          
          if (chat.type === 'private' && chat.conversation_members) {
            const otherMember = chat.conversation_members.find(
              (m: any) => m.user_id !== user.id
            )
            if (otherMember?.profiles) {
              chatName = otherMember.profiles.display_name || otherMember.profiles.full_name || 'Kullanici'
              chatAvatar = otherMember.profiles.avatar_url
            }
          }
          
          return {
            id: chat.id,
            name: chatName || 'Sohbet',
            avatar_url: chatAvatar,
            type: chat.type,
            last_message: chat.messages?.[0]?.content,
            last_message_at: chat.messages?.[0]?.created_at,
          }
        })
      )
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    loadChats()

    // Subscribe to realtime updates for conversations
    const supabase = createClient()
    const subscription = supabase
      .channel('conversations-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
        },
        () => {
          loadChats()
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        () => {
          loadChats()
        }
      )
      .subscribe()

    return () => {
      subscription.unsubscribe()
    }
  }, [loadChats])

  const searchUsers = async (query: string) => {
    if (!query.trim()) {
      setSearchResults([])
      return
    }

    setSearching(true)
    try {
      const supabase = createClient()
      const { data } = await supabase
        .from('profiles')
        .select('id, email, display_name, full_name, avatar_url')
        .neq('id', currentUserId)
        .or(`email.ilike.%${query}%,display_name.ilike.%${query}%,full_name.ilike.%${query}%`)
        .limit(10)

      setSearchResults(data || [])
    } catch (error) {
      console.error('Error searching users:', error)
    } finally {
      setSearching(false)
    }
  }

  useEffect(() => {
    const debounce = setTimeout(() => {
      if (showNewChat || showNewGroup) {
        searchUsers(userSearch)
      }
    }, 300)
    return () => clearTimeout(debounce)
  }, [userSearch, showNewChat, showNewGroup])

  const startPrivateChat = async (targetUser: Profile) => {
    setCreating(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) return

      // Check if private conversation already exists
      const { data: existingMembers } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', user.id)

      if (existingMembers) {
        for (const member of existingMembers) {
          const { data: conv } = await supabase
            .from('conversations')
            .select('id, type')
            .eq('id', member.conversation_id)
            .eq('type', 'private')
            .single()

          if (conv) {
            const { data: otherMember } = await supabase
              .from('conversation_members')
              .select('user_id')
              .eq('conversation_id', conv.id)
              .eq('user_id', targetUser.id)
              .single()

            if (otherMember) {
              // Conversation already exists
              setShowNewChat(false)
              setUserSearch('')
              setSearchResults([])
              onSelect(conv.id)
              return
            }
          }
        }
      }

      // Create new private conversation
      const { data: conversation, error } = await supabase
        .from('conversations')
        .insert({
          type: 'private',
          created_by: user.id,
        })
        .select()
        .single()

      if (error) throw error

      // Add both users as members
      await supabase.from('conversation_members').insert([
        { conversation_id: conversation.id, user_id: user.id, role: 'member' },
        { conversation_id: conversation.id, user_id: targetUser.id, role: 'member' },
      ])

      setShowNewChat(false)
      setUserSearch('')
      setSearchResults([])
      loadChats()
      onSelect(conversation.id)
    } catch (error) {
      console.error('Error creating chat:', error)
    } finally {
      setCreating(false)
    }
  }

  const createGroup = async () => {
    if (!newGroupName.trim()) return

    setCreating(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) return

      // Create conversation
      const { data: conversation, error } = await supabase
        .from('conversations')
        .insert({
          name: newGroupName,
          type: 'group',
          created_by: user.id,
        })
        .select()
        .single()

      if (error) throw error

      // Add creator as admin member
      const members = [
        { conversation_id: conversation.id, user_id: user.id, role: 'admin' },
        ...selectedUsers.map(u => ({
          conversation_id: conversation.id,
          user_id: u.id,
          role: 'member',
        }))
      ]

      await supabase.from('conversation_members').insert(members)

      setNewGroupName('')
      setSelectedUsers([])
      setUserSearch('')
      setSearchResults([])
      setShowNewGroup(false)
      loadChats()
      onSelect(conversation.id)
    } catch (error) {
      console.error('Error creating group:', error)
    } finally {
      setCreating(false)
    }
  }

  const toggleUserSelection = (user: Profile) => {
    setSelectedUsers(prev => {
      const exists = prev.find(u => u.id === user.id)
      if (exists) {
        return prev.filter(u => u.id !== user.id)
      }
      return [...prev, user]
    })
  }

  const filteredChats = chats.filter((chat) =>
    chat.name?.toLowerCase().includes(search.toLowerCase())
  )

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-border">
        <Input
          type="search"
          placeholder="Sohbetleri ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            Yükleniyor...
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-4 text-center">
            <p>Henüz sohbet yok</p>
            <p className="text-sm mt-2">Yeni bir sohbet veya grup baslatin</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredChats.map((chat) => (
              <button
                key={chat.id}
                onClick={() => onSelect(chat.id)}
                className={`w-full p-4 hover:bg-muted transition-colors text-left ${
                  selectedId === chat.id ? 'bg-muted' : ''
                }`}
              >
                <div className="flex gap-3 items-center">
                  {chat.avatar_url ? (
                    <Image
                      src={chat.avatar_url}
                      alt={chat.name}
                      width={48}
                      height={48}
                      className="w-12 h-12 rounded-full object-cover"
                    />
                  ) : (
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-medium ${
                      chat.type === 'group' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                    }`}>
                      {getInitials(chat.name)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-foreground truncate">
                        {chat.name}
                      </h3>
                      {chat.type === 'group' && (
                        <span className="text-xs bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          Grup
                        </span>
                      )}
                    </div>
                    {chat.last_message && (
                      <p className="text-sm text-muted-foreground truncate">
                        {chat.last_message}
                      </p>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="p-4 border-t border-border flex gap-2">
        <Dialog open={showNewChat} onOpenChange={(open) => {
          setShowNewChat(open)
          if (!open) {
            setUserSearch('')
            setSearchResults([])
          }
        }}>
          <DialogTrigger asChild>
            <Button className="flex-1" size="sm">
              Yeni Sohbet
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Sohbet Baslat</DialogTitle>
              <DialogDescription>
                Sohbet baslatmak icin kullanici arayin.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
              <Input
                type="text"
                placeholder="E-posta veya isim ile ara..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <ScrollArea className="h-64">
                {searching ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    Araniyor...
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    {userSearch ? 'Kullanici bulunamadi' : 'Kullanici aramak icin yazin'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {searchResults.map((user) => (
                      <button
                        key={user.id}
                        onClick={() => startPrivateChat(user)}
                        disabled={creating}
                        className="w-full p-3 rounded-lg hover:bg-muted transition-colors flex items-center gap-3 text-left"
                      >
                        {user.avatar_url ? (
                          <Image
                            src={user.avatar_url}
                            alt={user.display_name || user.full_name}
                            width={40}
                            height={40}
                            className="w-10 h-10 rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-muted-foreground">
                            {getInitials(user.display_name || user.full_name || user.email)}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-foreground truncate">
                            {user.display_name || user.full_name || 'Kullanici'}
                          </p>
                          <p className="text-sm text-muted-foreground truncate">
                            {user.email}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showNewGroup} onOpenChange={(open) => {
          setShowNewGroup(open)
          if (!open) {
            setNewGroupName('')
            setSelectedUsers([])
            setUserSearch('')
            setSearchResults([])
          }
        }}>
          <DialogTrigger asChild>
            <Button variant="outline" className="flex-1" size="sm">
              Yeni Grup
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Yeni Grup Olustur</DialogTitle>
              <DialogDescription>
                Grup olusturun ve uyeler ekleyin.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">
                  Grup Adi
                </label>
                <Input
                  type="text"
                  placeholder="Grup adi girin..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Uye Ekle
                </label>
                <Input
                  type="text"
                  placeholder="Kullanici ara..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>

              {selectedUsers.length > 0 && (
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Secilen Uyeler ({selectedUsers.length})
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {selectedUsers.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center gap-1 bg-primary/10 text-primary px-2 py-1 rounded-full text-sm"
                      >
                        <span>{user.display_name || user.full_name || user.email}</span>
                        <button
                          onClick={() => toggleUserSelection(user)}
                          className="hover:bg-primary/20 rounded-full p-0.5"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 6 6 18"/>
                            <path d="m6 6 12 12"/>
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <ScrollArea className="h-48">
                {searching ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    Araniyor...
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground text-sm">
                    {userSearch ? 'Kullanici bulunamadi' : 'Uye eklemek icin arama yapin'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {searchResults.map((user) => {
                      const isSelected = selectedUsers.some(u => u.id === user.id)
                      return (
                        <button
                          key={user.id}
                          onClick={() => toggleUserSelection(user)}
                          className={`w-full p-3 rounded-lg transition-colors flex items-center gap-3 text-left ${
                            isSelected ? 'bg-primary/10' : 'hover:bg-muted'
                          }`}
                        >
                          <Checkbox checked={isSelected} />
                          {user.avatar_url ? (
                            <Image
                              src={user.avatar_url}
                              alt={user.display_name || user.full_name}
                              width={36}
                              height={36}
                              className="w-9 h-9 rounded-full object-cover"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-muted-foreground">
                              {getInitials(user.display_name || user.full_name || user.email)}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-foreground truncate">
                              {user.display_name || user.full_name || 'Kullanici'}
                            </p>
                            <p className="text-sm text-muted-foreground truncate">
                              {user.email}
                            </p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </ScrollArea>

              <Button
                onClick={createGroup}
                disabled={creating || !newGroupName.trim()}
                className="w-full"
              >
                {creating ? 'Olusturuluyor...' : 'Grup Olustur'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
