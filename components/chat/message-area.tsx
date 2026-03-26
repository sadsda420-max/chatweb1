'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import Image from 'next/image'

interface Message {
  id: string
  content: string
  sender_id: string
  created_at: string
  type: 'text' | 'image' | 'audio' | 'file' | 'system'
  is_edited: boolean
  is_deleted: boolean
  sender?: {
    id: string
    display_name: string
    full_name: string
    avatar_url?: string
  }
}

interface ConversationInfo {
  id: string
  name?: string
  type: 'private' | 'group'
  avatar_url?: string
  members: {
    id: string
    display_name: string
    full_name: string
    avatar_url?: string
    role: string
  }[]
}

interface MessageAreaProps {
  conversationId?: string
}

export function MessageArea({ conversationId }: MessageAreaProps) {
  const [messages, setMessages] = useState<Message[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [conversationInfo, setConversationInfo] = useState<ConversationInfo | null>(null)
  const [showMembersDialog, setShowMembersDialog] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    const loadUser = async () => {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      setUser(user)
    }
    loadUser()
  }, [])

  useEffect(() => {
    if (!conversationId) {
      setMessages([])
      setConversationInfo(null)
      setLoading(false)
      return
    }

    const loadConversationAndMessages = async () => {
      setLoading(true)
      const supabase = createClient()

      // Load conversation info with members
      const { data: convData } = await supabase
        .from('conversations')
        .select(`
          id,
          name,
          type,
          avatar_url,
          conversation_members (
            role,
            profiles:user_id (
              id,
              display_name,
              full_name,
              avatar_url
            )
          )
        `)
        .eq('id', conversationId)
        .single()

      if (convData) {
        const members = convData.conversation_members?.map((m: any) => ({
          ...m.profiles,
          role: m.role,
        })) || []

        // For private chats, set name to other user's name
        let chatName = convData.name
        let chatAvatar = convData.avatar_url

        if (convData.type === 'private' && user) {
          const otherMember = members.find((m: any) => m.id !== user.id)
          if (otherMember) {
            chatName = otherMember.display_name || otherMember.full_name
            chatAvatar = otherMember.avatar_url
          }
        }

        setConversationInfo({
          id: convData.id,
          name: chatName,
          type: convData.type,
          avatar_url: chatAvatar,
          members,
        })
      }

      // Load messages with sender info
      const { data: messagesData } = await supabase
        .from('messages')
        .select(`
          id,
          content,
          sender_id,
          created_at,
          type,
          is_edited,
          is_deleted,
          sender:sender_id (
            id,
            display_name,
            full_name,
            avatar_url
          )
        `)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })

      if (messagesData) {
        setMessages(messagesData as any[])
      }
      setLoading(false)
      setTimeout(scrollToBottom, 100)
    }

    loadConversationAndMessages()

    // Realtime subscription
    const supabase = createClient()
    const subscription = supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          // Fetch the complete message with sender info
          const { data } = await supabase
            .from('messages')
            .select(`
              id,
              content,
              sender_id,
              created_at,
              type,
              is_edited,
              is_deleted,
              sender:sender_id (
                id,
                display_name,
                full_name,
                avatar_url
              )
            `)
            .eq('id', payload.new.id)
            .single()

          if (data) {
            setMessages((prev) => [...prev, data as any])
            setTimeout(scrollToBottom, 100)
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === payload.new.id
                ? { ...msg, ...payload.new }
                : msg
            )
          )
        }
      )
      .subscribe()

    return () => {
      subscription.unsubscribe()
    }
  }, [conversationId, user])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !conversationId || !user) return

    setSending(true)
    try {
      const supabase = createClient()
      await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: user.id,
        content: newMessage,
        type: 'text',
      })

      // Update conversation updated_at
      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId)

      setNewMessage('')
    } catch (error) {
      console.error('Error sending message:', error)
    } finally {
      setSending(false)
    }
  }

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  if (!conversationId) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
        <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="mb-4 opacity-50">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
        <p className="text-lg font-medium">Sohbet secin</p>
        <p className="text-sm">Mesajlasmaya baslamak icin bir sohbet secin</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Conversation Header */}
      {conversationInfo && (
        <div className="h-16 border-b border-border bg-card px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {conversationInfo.avatar_url ? (
              <Image
                src={conversationInfo.avatar_url}
                alt={conversationInfo.name || 'Sohbet'}
                width={40}
                height={40}
                className="w-10 h-10 rounded-full object-cover"
              />
            ) : (
              <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium ${
                conversationInfo.type === 'group' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
              }`}>
                {getInitials(conversationInfo.name || 'S')}
              </div>
            )}
            <div>
              <h2 className="font-semibold text-foreground">
                {conversationInfo.name || 'Sohbet'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {conversationInfo.type === 'group' 
                  ? `${conversationInfo.members.length} uye`
                  : 'Ozel sohbet'
                }
              </p>
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="1"/>
                  <circle cx="12" cy="5" r="1"/>
                  <circle cx="12" cy="19" r="1"/>
                </svg>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setShowMembersDialog(true)}>
                Uyeleri Gor
              </DropdownMenuItem>
              {conversationInfo.type === 'group' && (
                <DropdownMenuItem className="text-destructive">
                  Gruptan Ayril
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Messages */}
      <ScrollArea className="flex-1 p-4">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            Mesajlar yukleniyor...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            Henuz mesaj yok. Ilk mesaji siz gonderin!
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => {
              const isOwnMessage = message.sender_id === user?.id
              const senderName = message.sender?.display_name || message.sender?.full_name || 'Kullanici'
              
              return (
                <div
                  key={message.id}
                  className={`flex gap-3 ${isOwnMessage ? 'flex-row-reverse' : ''}`}
                >
                  {!isOwnMessage && (
                    message.sender?.avatar_url ? (
                      <Image
                        src={message.sender.avatar_url}
                        alt={senderName}
                        width={32}
                        height={32}
                        className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground flex-shrink-0">
                        {getInitials(senderName)}
                      </div>
                    )
                  )}
                  <div className={`max-w-xs lg:max-w-md ${isOwnMessage ? 'items-end' : 'items-start'}`}>
                    {!isOwnMessage && conversationInfo?.type === 'group' && (
                      <p className="text-xs text-muted-foreground mb-1 ml-1">
                        {senderName}
                      </p>
                    )}
                    <div
                      className={`px-4 py-2 rounded-2xl ${
                        message.is_deleted
                          ? 'bg-muted text-muted-foreground italic'
                          : isOwnMessage
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-foreground'
                      }`}
                    >
                      <p className="text-sm whitespace-pre-wrap">
                        {message.is_deleted ? 'Bu mesaj silindi' : message.content}
                      </p>
                    </div>
                    <p className={`text-xs text-muted-foreground mt-1 ${isOwnMessage ? 'text-right mr-1' : 'ml-1'}`}>
                      {new Date(message.created_at).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {message.is_edited && ' (duzenlendi)'}
                    </p>
                  </div>
                </div>
              )
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </ScrollArea>

      {/* Input */}
      <div className="p-4 border-t border-border bg-card">
        <form onSubmit={handleSendMessage} className="flex gap-2">
          <Input
            type="text"
            placeholder="Mesaj yazin..."
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            disabled={sending}
            className="flex-1"
          />
          <Button type="submit" disabled={sending || !newMessage.trim()}>
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m22 2-7 20-4-9-9-4Z"/>
              <path d="M22 2 11 13"/>
            </svg>
          </Button>
        </form>
      </div>

      {/* Members Dialog */}
      <Dialog open={showMembersDialog} onOpenChange={setShowMembersDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sohbet Uyeleri</DialogTitle>
            <DialogDescription>
              Bu sohbetteki tum uyeler
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="space-y-3">
              {conversationInfo?.members.map((member) => (
                <div key={member.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted">
                  {member.avatar_url ? (
                    <Image
                      src={member.avatar_url}
                      alt={member.display_name || member.full_name}
                      width={40}
                      height={40}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-muted-foreground">
                      {getInitials(member.display_name || member.full_name || 'U')}
                    </div>
                  )}
                  <div className="flex-1">
                    <p className="font-medium text-foreground">
                      {member.display_name || member.full_name || 'Kullanici'}
                      {member.id === user?.id && ' (Sen)'}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {member.role === 'admin' ? 'Yonetici' : 'Uye'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
