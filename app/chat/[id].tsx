import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, KeyboardAvoidingView, Platform,
  ActivityIndicator, SafeAreaView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../src/services/supabase';
import { useAuth } from '../../src/hooks/useAuth';
import { Colors, Spacing, Radius } from '../../src/constants/theme';

// ── Types ──────────────────────────────────────────────────────────
interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  is_read: boolean;
  created_at: string;
}

// ── Helpers ────────────────────────────────────────────────────────
const fmtTime = (d: string) =>
  new Date(d).toLocaleTimeString('fr-DZ', { hour: '2-digit', minute: '2-digit' });

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('fr-DZ', {
    weekday: 'short', day: '2-digit', month: 'short',
  });

// ── Screen ─────────────────────────────────────────────────────────
export default function ChatScreen() {
  const { id: carId, otherId, otherName, carName } = useLocalSearchParams<{
    id: string;
    otherId: string;
    otherName: string;
    carName: string;
  }>();
  const { profile } = useAuth();
  const router = useRouter();

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const flatRef = useRef<FlatList>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Fetch messages ──
  const fetchMessages = useCallback(async () => {
    if (!profile?.id || !carId || !otherId) return;

    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_id, receiver_id, content, is_read, created_at')
      .eq('car_id', carId)
      .or(
        `and(sender_id.eq.${profile.id},receiver_id.eq.${otherId}),` +
        `and(sender_id.eq.${otherId},receiver_id.eq.${profile.id})`
      )
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[Chat] fetch error:', error.message);
    } else {
      setMessages((data as any) ?? []);
    }
    setLoading(false);

    // Mark incoming messages as read
    await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('car_id', carId)
      .eq('sender_id', otherId)
      .eq('receiver_id', profile.id)
      .eq('is_read', false);
  }, [profile?.id, carId, otherId]);

  // ── Realtime subscription ──
  useEffect(() => {
    fetchMessages();

    channelRef.current = supabase
      .channel(`chat_${carId}_${[profile?.id, otherId].sort().join('_')}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `car_id=eq.${carId}` },
        (payload) => {
          const msg = payload.new as Message;
          const involved =
            (msg.sender_id === profile?.id && msg.receiver_id === otherId) ||
            (msg.sender_id === otherId && msg.receiver_id === profile?.id);
          if (!involved) return;

          setMessages((prev) => {
            // Avoid duplicates (optimistic insert)
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });

          // Mark as read if received
          if (msg.sender_id === otherId) {
            supabase
              .from('messages')
              .update({ is_read: true })
              .eq('id', msg.id);
          }
        }
      )
      .subscribe();

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [fetchMessages, carId, otherId, profile?.id]);

  // ── Send message ──
  const sendMessage = async () => {
    const content = text.trim();
    if (!content || !profile?.id || !carId || !otherId || sending) return;

    setText('');
    setSending(true);

    const { error } = await supabase.from('messages').insert({
      sender_id: profile.id,
      receiver_id: otherId,
      car_id: carId,
      content,
    });

    if (error) {
      console.warn('[Chat] send error:', error.message);
      setText(content); // restore on failure
    }
    setSending(false);
  };

  // ── Scroll to bottom when messages change ──
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages.length]);

  // ── Render a single message bubble ──
  const renderItem = ({ item, index }: { item: Message; index: number }) => {
    const isMe = item.sender_id === profile?.id;
    const prev = index > 0 ? messages[index - 1] : null;
    const showDateSep = !prev || fmtDate(item.created_at) !== fmtDate(prev.created_at);

    return (
      <>
        {showDateSep && (
          <View style={styles.dateSep}>
            <View style={styles.dateLine} />
            <Text style={styles.dateLabel}>{fmtDate(item.created_at)}</Text>
            <View style={styles.dateLine} />
          </View>
        )}
        <View style={[styles.row, isMe && styles.rowMe]}>
          <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
            <Text style={[styles.bubbleText, isMe && styles.bubbleTextMe]}>
              {item.content}
            </Text>
            <View style={styles.meta}>
              <Text style={[styles.metaTime, isMe && styles.metaTimeMe]}>
                {fmtTime(item.created_at)}
              </Text>
              {isMe && (
                <MaterialCommunityIcons
                  name={item.is_read ? 'check-all' : 'check'}
                  size={12}
                  color={item.is_read ? Colors.primary : 'rgba(10,10,15,0.4)'}
                />
              )}
            </View>
          </View>
        </View>
      </>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />

      {/* ── Header ── */}
      <SafeAreaView>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
            <MaterialCommunityIcons name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <Text style={styles.headerName} numberOfLines={1}>{otherName ?? 'Utilisateur'}</Text>
            <Text style={styles.headerSub} numberOfLines={1}>{carName ?? ''}</Text>
          </View>
        </View>
      </SafeAreaView>

      {/* ── Messages list ── */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : messages.length === 0 ? (
        <View style={styles.center}>
          <MaterialCommunityIcons name="chat-outline" size={44} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Commencez la conversation</Text>
        </View>
      ) : (
        <FlatList
          ref={flatRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={styles.msgList}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* ── Input bar ── */}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Message..."
          placeholderTextColor={Colors.textMuted}
          multiline
          maxLength={500}
          returnKeyType="default"
          onSubmitEditing={sendMessage}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!text.trim() || sending) && styles.sendBtnOff]}
          onPress={sendMessage}
          disabled={!text.trim() || sending}
          activeOpacity={0.8}
        >
          {sending ? (
            <ActivityIndicator size="small" color={Colors.textInverse} />
          ) : (
            <MaterialCommunityIcons name="send" size={18} color={Colors.textInverse} />
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Styles ─────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { padding: 4 },
  headerInfo: { flex: 1 },
  headerName: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  headerSub: { fontSize: 12, color: Colors.primary, marginTop: 1 },

  // State
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 14, color: Colors.textMuted },

  // Messages
  msgList: { padding: Spacing.md, paddingBottom: Spacing.lg },
  dateSep: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginVertical: Spacing.sm,
  },
  dateLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dateLabel: { fontSize: 11, color: Colors.textMuted },

  row: { flexDirection: 'row', marginVertical: 2 },
  rowMe: { justifyContent: 'flex-end' },

  bubble: {
    maxWidth: '75%', borderRadius: Radius.lg,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  bubbleMe: {
    backgroundColor: Colors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleThem: {
    backgroundColor: Colors.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1, borderColor: Colors.border,
  },
  bubbleText: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  bubbleTextMe: { color: Colors.textInverse },
  meta: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    marginTop: 4, justifyContent: 'flex-end',
  },
  metaTime: { fontSize: 10, color: Colors.textMuted },
  metaTimeMe: { color: 'rgba(10,10,15,0.45)' },

  // Input
  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? 28 : Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.border,
    backgroundColor: Colors.backgroundSecondary,
  },
  input: {
    flex: 1, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.lg, paddingHorizontal: Spacing.md,
    paddingVertical: 10, fontSize: 14, color: Colors.textPrimary,
    maxHeight: 100, backgroundColor: Colors.surface,
  },
  sendBtn: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtnOff: { opacity: 0.4 },
});
