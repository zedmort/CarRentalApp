import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Image, ActivityIndicator,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { useAuth } from '../hooks/useAuth';
import { ScreenHeader } from '../components/UI';
import { Colors, Spacing, Radius } from '../constants/theme';

// ── Types ──────────────────────────────────────────────────────────
interface RawMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  car_id: string;
  content: string;
  is_read: boolean;
  created_at: string;
  car: { brand: string; model: string; images: string[] } | null;
  sender: { full_name: string } | null;
  receiver: { full_name: string } | null;
}

interface Conversation {
  key: string;
  car_id: string;
  other_user_id: string;
  other_user_name: string;
  car_brand: string;
  car_model: string;
  car_image: string;
  last_message: string;
  last_message_time: string;
  unread_count: number;
  i_sent_last: boolean;
}

// ── Helpers ────────────────────────────────────────────────────────
const timeAgo = (date: string) => {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `${mins}min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return new Date(date).toLocaleDateString('fr-DZ', { day: '2-digit', month: 'short' });
};

// ── Screen ─────────────────────────────────────────────────────────
export default function MessagesScreen() {
  const { profile } = useAuth();
  const router = useRouter();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const buildConversations = useCallback((data: RawMessage[], userId: string): Conversation[] => {
    const map = new Map<string, Conversation>();

    for (const msg of data) {
      const isSender = msg.sender_id === userId;
      const otherId = isSender ? msg.receiver_id : msg.sender_id;
      const otherName = isSender
        ? (msg.receiver?.full_name ?? 'Utilisateur')
        : (msg.sender?.full_name ?? 'Utilisateur');
      const key = `${msg.car_id}_${[userId, otherId].sort().join('_')}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          car_id: msg.car_id,
          other_user_id: otherId,
          other_user_name: otherName,
          car_brand: msg.car?.brand ?? '',
          car_model: msg.car?.model ?? '',
          car_image: msg.car?.images?.[0] ?? '',
          last_message: msg.content,
          last_message_time: msg.created_at,
          unread_count: (!isSender && !msg.is_read) ? 1 : 0,
          i_sent_last: isSender,
        });
      } else if (!isSender && !msg.is_read) {
        const c = map.get(key)!;
        map.set(key, { ...c, unread_count: c.unread_count + 1 });
      }
    }

    return Array.from(map.values());
  }, []);

  const fetchConversations = useCallback(async () => {
    if (!profile?.id) return;

    const { data, error } = await supabase
      .from('messages')
      .select(
        'id, sender_id, receiver_id, car_id, content, is_read, created_at,' +
        'car:cars(brand, model, images),' +
        'sender:profiles!sender_id(full_name),' +
        'receiver:profiles!receiver_id(full_name)'
      )
      .or(`sender_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      console.warn('[Messages] fetch error:', error.message);
      setLoading(false);
      return;
    }

    setConversations(buildConversations((data as any) ?? [], profile.id));
    setLoading(false);
  }, [profile?.id, buildConversations]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchConversations();

      // Realtime: refresh list on any message change involving this user
      channelRef.current = supabase
        .channel('messages_list')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'messages',
        }, () => { fetchConversations(); })
        .subscribe();

      return () => {
        if (channelRef.current) {
          supabase.removeChannel(channelRef.current);
          channelRef.current = null;
        }
      };
    }, [fetchConversations])
  );

  const openChat = (conv: Conversation) => {
    router.push({
      pathname: '/chat/[id]' as any,
      params: {
        id: conv.car_id,
        otherId: conv.other_user_id,
        otherName: conv.other_user_name,
        carName: `${conv.car_brand} ${conv.car_model}`,
      },
    });
  };

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />

      <ScreenHeader
        title="Messages"
        subtitle={
          conversations.length > 0
            ? `${conversations.length} conversation${conversations.length > 1 ? 's' : ''}`
            : 'Vos conversations'
        }
      />

      {conversations.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <MaterialCommunityIcons name="chat-outline" size={36} color={Colors.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>Aucun message</Text>
          <Text style={styles.emptyText}>
            Commencez une conversation depuis une réservation ou une offre acceptée.
          </Text>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(c) => c.key}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.convRow}
              activeOpacity={0.75}
              onPress={() => openChat(item)}
            >
              {/* Car thumbnail */}
              <View style={styles.thumb}>
                {item.car_image ? (
                  <Image source={{ uri: item.car_image }} style={styles.thumbImg} />
                ) : (
                  <View style={styles.thumbPlaceholder}>
                    <MaterialCommunityIcons name="car" size={20} color={Colors.textMuted} />
                  </View>
                )}
              </View>

              {/* Info */}
              <View style={styles.convInfo}>
                <View style={styles.convTop}>
                  <Text style={styles.convName} numberOfLines={1}>{item.other_user_name}</Text>
                  <Text style={styles.convTime}>{timeAgo(item.last_message_time)}</Text>
                </View>
                <Text style={styles.convCar} numberOfLines={1}>
                  {item.car_brand} {item.car_model}
                </Text>
                <Text
                  style={[styles.convLast, item.unread_count > 0 && styles.convLastUnread]}
                  numberOfLines={1}
                >
                  {item.i_sent_last ? 'Vous: ' : ''}{item.last_message}
                </Text>
              </View>

              {/* Unread badge */}
              {item.unread_count > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {item.unread_count > 9 ? '9+' : item.unread_count}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: 100,
  },
  separator: { height: 1, backgroundColor: Colors.border, marginLeft: 68 },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm + 2,
    gap: Spacing.sm,
  },
  thumb: { width: 52, height: 52, borderRadius: Radius.md, overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  thumbPlaceholder: {
    width: '100%', height: '100%',
    backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  convInfo: { flex: 1 },
  convTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  convName: {
    fontSize: 15, fontWeight: '700', color: Colors.textPrimary,
    flex: 1, marginRight: 8,
  },
  convTime: { fontSize: 12, color: Colors.textMuted },
  convCar: { fontSize: 12, color: Colors.primary, marginBottom: 2 },
  convLast: { fontSize: 13, color: Colors.textSecondary },
  convLastUnread: { color: Colors.textPrimary, fontWeight: '600' },
  badge: {
    backgroundColor: Colors.primary, borderRadius: Radius.full,
    minWidth: 20, height: 20,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: Colors.textInverse },
  empty: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  emptyIcon: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary, marginBottom: 6 },
  emptyText: { fontSize: 14, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
});
