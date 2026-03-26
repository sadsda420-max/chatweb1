import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  type: 'text' | 'image' | 'audio' | 'file' | 'video' | 'system'
  is_edited: boolean
  is_deleted: boolean
  file_url?: string
  file_name?: string
  file_size?: number
  file_type?: string
  reply_to_id?: string
  created_at: string
  updated_at: string
  sender?: {
    id: string
    display_name: string
    full_name: string
    avatar_url?: string
  }
}

export interface Conversation {
  id: string
  name?: string
  type: 'private' | 'group'
  avatar_url?: string
  description?: string
  created_by: string
  created_at: string
  updated_at: string
}

export function useChat(conversationId?: string) {
  const [messages, setMessages] = useState<Message[]>([])
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadMessages = useCallback(async () => {
    if (!conversationId) {
      setMessages([])
      setConversation(null)
      setLoading(false)
      return
    }

    try {
      const supabase = createClient()
      
      // Load conversation info
      const { data: convData } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', conversationId)
        .single()

      if (convData) {
        setConversation(convData)
      }

      // Load messages with sender info
      const { data, error: err } = await supabase
        .from('messages')
        .select(`
          *,
          sender:sender_id (
            id,
            display_name,
            full_name,
            avatar_url
          )
        `)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })

      if (err) throw err
      setMessages(data || [])
    } catch (err: any) {
      setError(err?.message || 'Error loading messages')
    } finally {
      setLoading(false)
    }
  }, [conversationId])

  useEffect(() => {
    loadMessages()

    if (!conversationId) return

    // Subscribe to real-time updates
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
          // Fetch complete message with sender
          const { data } = await supabase
            .from('messages')
            .select(`
              *,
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
            setMessages((prev) => [...prev, data as Message])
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
              msg.id === payload.new.id ? { ...msg, ...payload.new } : msg
            )
          )
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          setMessages((prev) =>
            prev.filter((msg) => msg.id !== payload.old.id)
          )
        }
      )
      .subscribe()

    return () => {
      subscription.unsubscribe()
    }
  }, [conversationId, loadMessages])

  const sendMessage = async (content: string, type: Message['type'] = 'text') => {
    if (!conversationId) return

    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) throw new Error('Not authenticated')

      const { error: err } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: user.id,
        content,
        type,
      })

      if (err) throw err

      // Update conversation timestamp
      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId)
    } catch (err: any) {
      setError(err?.message || 'Error sending message')
    }
  }

  const editMessage = async (messageId: string, newContent: string) => {
    try {
      const supabase = createClient()
      const { error: err } = await supabase
        .from('messages')
        .update({ content: newContent, is_edited: true })
        .eq('id', messageId)

      if (err) throw err
    } catch (err: any) {
      setError(err?.message || 'Error editing message')
    }
  }

  const deleteMessage = async (messageId: string) => {
    try {
      const supabase = createClient()
      const { error: err } = await supabase
        .from('messages')
        .update({ is_deleted: true, content: '' })
        .eq('id', messageId)

      if (err) throw err
    } catch (err: any) {
      setError(err?.message || 'Error deleting message')
    }
  }

  return { 
    messages, 
    conversation,
    loading, 
    error, 
    sendMessage,
    editMessage,
    deleteMessage,
    refresh: loadMessages
  }
}
