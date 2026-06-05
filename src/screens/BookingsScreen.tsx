import React, { useState, useCallback } from 'react';
import { useRouter } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Alert, RefreshControl, Image, Linking,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { useAuth } from '../hooks/useAuth';
import { ScreenHeader } from '../components/UI';
import { Colors, Spacing, Radius } from '../constants/theme';

// ── Types ──────────────────────────────────────────────────────────
interface Booking {
  id: string;
  start_date: string;
  end_date: string;
  total_price: number;
  status: string;
  created_at: string;
  renter_id: string;
  owner_id: string;
  car: { brand: string; model: string; year: number; images: string[] } | null;
  renter: { full_name: string; phone: string } | null;
}

interface Bid {
  id: string;
  car_id: string;
  offered_price: number;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  start_date: string;
  end_date: string;
  created_at: string;
  car: { brand: string; model: string; year: number; images: string[]; price_per_day: number; owner_id: string } | null;
}

const BOOKING_STATUS: Record<string, { label: string; color: string; icon: string }> = {
  pending:   { label: 'En attente', color: Colors.warning,   icon: 'clock-outline' },
  accepted:  { label: 'Accepté',    color: Colors.success,   icon: 'check-circle-outline' },
  rejected:  { label: 'Refusé',     color: Colors.danger,    icon: 'close-circle-outline' },
  active:    { label: 'En cours',   color: Colors.info,      icon: 'car-clock' },
  completed: { label: 'Terminé',    color: Colors.textMuted, icon: 'flag-checkered' },
  cancelled: { label: 'Annulé',     color: Colors.danger,    icon: 'cancel' },
};

const BID_STATUS: Record<string, { label: string; color: string; icon: string }> = {
  pending:  { label: 'En attente', color: Colors.warning,   icon: 'clock-outline' },
  accepted: { label: 'Acceptée',   color: Colors.success,   icon: 'check-circle-outline' },
  rejected: { label: 'Refusée',    color: Colors.danger,    icon: 'close-circle-outline' },
  expired:  { label: 'Expirée',    color: Colors.textMuted, icon: 'timer-off-outline' },
};

// ── Helpers ────────────────────────────────────────────────────────
const fmt = (d: string) =>
  new Date(d).toLocaleDateString('fr-DZ', { day: '2-digit', month: 'short' });
const daysDiff = (a: string, b: string) =>
  Math.max(1, Math.ceil((new Date(b).getTime() - new Date(a).getTime()) / 86400000));
const openWhatsApp = (phone: string) => {
  const clean = phone.replace(/\D/g, '');
  const num = clean.startsWith('0') ? '213' + clean.slice(1) : clean;
  Linking.openURL(`https://wa.me/${num}`).catch(() => {});
};

// ── Screen ─────────────────────────────────────────────────────────
export default function BookingsScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const isOwner = profile?.role === 'owner';

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bids, setBids] = useState<Bid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'all' | 'pending' | 'active' | 'completed'>('all');

  // ── Fetch for OWNER: bookings table ──
  const fetchBookings = useCallback(async () => {
    if (!profile?.id) return;
    const { data, error } = await supabase
      .from('bookings')
      .select('*, car:cars(brand, model, year, images), renter:profiles!renter_id(full_name, phone)')
      .eq('owner_id', profile.id)
      .order('created_at', { ascending: false });
    if (error) console.warn('[BookingsScreen] bookings error:', error.message);
    setBookings((data as any) ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [profile?.id]);

  // ── Fetch for RENTER: bids table ──
  const fetchBids = useCallback(async () => {
    if (!profile?.id) return;
    const { data, error } = await supabase
      .from('bids')
      .select('id, car_id, offered_price, status, start_date, end_date, created_at, car:cars(brand, model, year, images, price_per_day, owner_id)')
      .eq('renter_id', profile.id)
      .order('created_at', { ascending: false });
    if (error) console.warn('[BookingsScreen] bids error:', error.message);
    setBids((data as any) ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      if (isOwner) fetchBookings();
      else fetchBids();
    }, [isOwner, fetchBookings, fetchBids])
  );

  const onRefresh = () => {
    setRefreshing(true);
    if (isOwner) fetchBookings();
    else fetchBids();
  };

  // ── Owner actions ──
  const handleAccept = async (id: string) => {
    await supabase.from('bookings').update({ status: 'accepted' }).eq('id', id);
    fetchBookings();
    Alert.alert('✅ Réservation acceptée !', 'Le locataire a été notifié.');
  };

  const handleReject = async (id: string) => {
    Alert.alert('Refuser la réservation ?', 'Cette action est irréversible.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Refuser', style: 'destructive',
        onPress: async () => {
          await supabase.from('bookings').update({ status: 'rejected' }).eq('id', id);
          fetchBookings();
        },
      },
    ]);
  };

  // ── Renter: cancel pending bid ──
  const handleCancelBid = async (bidId: string) => {
    Alert.alert('Annuler cette offre ?', 'Votre offre sera supprimée.', [
      { text: 'Non', style: 'cancel' },
      {
        text: 'Oui, annuler', style: 'destructive',
        onPress: async () => {
          await supabase.from('bids').delete().eq('id', bidId);
          fetchBids();
        },
      },
    ]);
  };

  // ── Filtering ──
  const filteredBookings = tab === 'all' ? bookings : bookings.filter(b => {
    if (tab === 'pending')   return b.status === 'pending';
    if (tab === 'active')    return ['accepted', 'active'].includes(b.status);
    if (tab === 'completed') return ['completed', 'cancelled', 'rejected'].includes(b.status);
    return true;
  });

  const filteredBids = tab === 'all' ? bids : bids.filter(b => {
    if (tab === 'pending')   return b.status === 'pending';
    if (tab === 'active')    return b.status === 'accepted';
    if (tab === 'completed') return ['rejected', 'expired'].includes(b.status);
    return true;
  });

  const pendingCount = isOwner
    ? bookings.filter(b => b.status === 'pending').length
    : bids.filter(b => b.status === 'pending').length;

  // ── Owner booking card ──
  const BookingCard = ({ booking }: { booking: Booking }) => {
    const status = BOOKING_STATUS[booking.status] ?? { label: booking.status, color: Colors.textMuted, icon: 'help-circle-outline' };
    const days = daysDiff(booking.start_date, booking.end_date);
    const isPending = booking.status === 'pending';

    return (
      <View style={[styles.card, { borderLeftColor: status.color }]}>
        <View style={styles.cardHeader}>
          <View style={[styles.iconWrap, { backgroundColor: status.color + '18' }]}>
            {booking.car?.images?.[0] ? (
              <Image source={{ uri: booking.car.images[0] }} style={styles.carThumb} />
            ) : (
              <MaterialCommunityIcons name="car-outline" size={22} color={status.color} />
            )}
          </View>
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.carName}>
              {booking.car?.brand} {booking.car?.model} {booking.car?.year}
            </Text>
            <View style={styles.dateRow}>
              <MaterialCommunityIcons name="calendar-range-outline" size={12} color={Colors.textMuted} />
              <Text style={styles.dateText}>  {fmt(booking.start_date)} → {fmt(booking.end_date)}</Text>
              <View style={styles.daysPill}><Text style={styles.daysText}>{days}j</Text></View>
            </View>
          </View>
          <View style={[styles.statusBadge, { borderColor: status.color + '50', backgroundColor: status.color + '15' }]}>
            <MaterialCommunityIcons name={status.icon as any} size={11} color={status.color} />
            <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        {booking.renter && (
          <View style={styles.renterSection}>
          <TouchableOpacity
            style={styles.renterRow}
            onPress={() => booking.renter?.phone && openWhatsApp(booking.renter.phone)}
            activeOpacity={0.7}
          >
            <View style={styles.renterAvatar}>
              <Text style={styles.renterInitial}>{booking.renter.full_name?.[0]?.toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.renterName}>{booking.renter.full_name}</Text>
              <Text style={styles.renterPhone}>{booking.renter.phone}</Text>
            </View>
            <MaterialCommunityIcons name="whatsapp" size={20} color="#25D366" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.msgBtn}
            onPress={() => router.push({
              pathname: '/chat/[id]' as any,
              params: {
                id: booking.car_id,
                otherId: booking.renter_id,
                otherName: booking.renter?.full_name ?? 'Locataire',
                carName: `${booking.car?.brand ?? ''} ${booking.car?.model ?? ''}`,
              },
            })}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="chat-outline" size={14} color={Colors.primary} />
            <Text style={styles.msgBtnText}>Message</Text>
          </TouchableOpacity>
          </View>
        )}

        <View style={styles.priceRow}>
          <Text style={styles.priceLabel}>Total</Text>
          <Text style={styles.priceValue}>{booking.total_price?.toLocaleString()} DA</Text>
        </View>

        {isPending && (
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.rejectBtn} onPress={() => handleReject(booking.id)}>
              <MaterialCommunityIcons name="close" size={15} color={Colors.danger} />
              <Text style={styles.rejectBtnText}>Refuser</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.acceptBtn} onPress={() => handleAccept(booking.id)} activeOpacity={0.85}>
              <LinearGradient colors={[Colors.success, '#27AE60']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.acceptGradient}>
                <MaterialCommunityIcons name="check" size={15} color="#fff" />
                <Text style={styles.acceptBtnText}>Accepter</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  // ── Renter bid card ──
  const BidCard = ({ bid }: { bid: Bid }) => {
    const status = BID_STATUS[bid.status] ?? { label: bid.status, color: Colors.textMuted, icon: 'help-circle-outline' };
    const days = daysDiff(bid.start_date, bid.end_date);
    const pricePerDay = bid.car?.price_per_day ?? 0;
    const savings = pricePerDay > 0 ? ((pricePerDay * days - bid.offered_price) / (pricePerDay * days) * 100).toFixed(0) : null;

    return (
      <View style={[styles.card, { borderLeftColor: status.color }]}>
        <View style={styles.cardHeader}>
          <View style={styles.iconWrap}>
            {bid.car?.images?.[0] ? (
              <Image source={{ uri: bid.car.images[0] }} style={styles.carThumb} />
            ) : (
              <MaterialCommunityIcons name="car-outline" size={22} color={status.color} />
            )}
          </View>
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.carName}>
              {bid.car?.brand} {bid.car?.model} {bid.car?.year}
            </Text>
            <View style={styles.dateRow}>
              <MaterialCommunityIcons name="calendar-range-outline" size={12} color={Colors.textMuted} />
              <Text style={styles.dateText}>  {fmt(bid.start_date)} → {fmt(bid.end_date)}</Text>
              <View style={styles.daysPill}><Text style={styles.daysText}>{days}j</Text></View>
            </View>
          </View>
          <View style={[styles.statusBadge, { borderColor: status.color + '50', backgroundColor: status.color + '15' }]}>
            <MaterialCommunityIcons name={status.icon as any} size={11} color={status.color} />
            <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        {/* Bid amount + base price comparison */}
        <View style={styles.bidPriceSection}>
          <View style={{ flex: 1 }}>
            <Text style={styles.priceLabel}>Votre offre</Text>
            <Text style={styles.priceValue}>{bid.offered_price.toLocaleString()} DA</Text>
          </View>
          {pricePerDay > 0 && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.priceLabel}>Prix affiché</Text>
              <Text style={styles.basePriceText}>{(pricePerDay * days).toLocaleString()} DA</Text>
              {savings && Number(savings) > 0 && (
                <View style={styles.savingsBadge}>
                  <Text style={styles.savingsText}>-{savings}%</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Status message */}
        {bid.status === 'accepted' && (
          <View style={styles.statusMsg}>
            <MaterialCommunityIcons name="party-popper" size={16} color={Colors.success} />
            <Text style={[styles.statusMsgText, { color: Colors.success }]}>
              Félicitations ! Votre offre a été acceptée.
            </Text>
          </View>
        )}
        {bid.status === 'rejected' && (
          <View style={styles.statusMsg}>
            <MaterialCommunityIcons name="information-outline" size={16} color={Colors.danger} />
            <Text style={[styles.statusMsgText, { color: Colors.danger }]}>
              Votre offre n'a pas été retenue.
            </Text>
          </View>
        )}
        {bid.status === 'pending' && (
          <TouchableOpacity style={styles.cancelBidBtn} onPress={() => handleCancelBid(bid.id)}>
            <MaterialCommunityIcons name="close-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={styles.cancelBidText}>Annuler cette offre</Text>
          </TouchableOpacity>
        )}
        {bid.car?.owner_id && (
          <TouchableOpacity
            style={styles.msgBtn}
            onPress={() => router.push({
              pathname: '/chat/[id]' as any,
              params: {
                id: bid.car_id,
                otherId: bid.car!.owner_id,
                otherName: 'Propriétaire',
                carName: `${bid.car?.brand ?? ''} ${bid.car?.model ?? ''}`,
              },
            })}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="chat-outline" size={14} color={Colors.primary} />
            <Text style={styles.msgBtnText}>Contacter le propriétaire</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const tabs = [
    { key: 'all',       label: 'Tout',        icon: 'view-list-outline' },
    { key: 'pending',   label: 'En attente',  icon: 'clock-outline' },
    { key: 'active',    label: 'Actif',       icon: 'check-circle-outline' },
    { key: 'completed', label: 'Terminé',     icon: 'flag-checkered' },
  ] as const;

  const items = isOwner ? filteredBookings : filteredBids;
  const isEmpty = items.length === 0;

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />

      <ScreenHeader
        title="Réservations"
        subtitle={pendingCount > 0 ? `${pendingCount} en attente` : isOwner ? 'Vos réservations' : 'Vos offres'}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {tabs.map(t => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[styles.tabChip, active && styles.tabChipActive]}
              activeOpacity={0.75}
            >
              <MaterialCommunityIcons name={t.icon as any} size={13} color={active ? Colors.primary : Colors.textMuted} />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {loading ? (
          <View style={styles.empty}>
            <Text style={{ color: Colors.textMuted, fontSize: 14 }}>Chargement...</Text>
          </View>
        ) : isEmpty ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons
                name={isOwner ? 'calendar-blank-outline' : 'gavel'}
                size={40}
                color={Colors.textMuted}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {tab === 'all'
                ? isOwner ? 'Aucune réservation' : 'Aucune offre placée'
                : tab === 'pending' ? 'Aucun élément en attente'
                : tab === 'active' ? 'Aucun élément actif'
                : 'Aucun élément terminé'}
            </Text>
            <Text style={styles.emptyText}>
              {isOwner
                ? 'Les réservations acceptées apparaîtront ici.'
                : 'Parcourez les voitures et placez vos offres.'}
            </Text>
          </View>
        ) : isOwner ? (
          filteredBookings.map(b => <BookingCard key={b.id} booking={b} />)
        ) : (
          filteredBids.map(b => <BidCard key={b.id} bid={b} />)
        )}
        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabs: { paddingHorizontal: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.sm },
  tabChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: Radius.full, borderWidth: 1,
    borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  tabChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primary + '15' },
  tabText: { fontSize: 12, fontWeight: '600', color: Colors.textMuted },
  tabTextActive: { color: Colors.primary },
  scroll: { padding: Spacing.md, gap: Spacing.md },
  card: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3,
    padding: Spacing.md, gap: Spacing.sm,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15, shadowRadius: 8, elevation: 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  iconWrap: {
    width: 52, height: 52, borderRadius: Radius.md,
    backgroundColor: Colors.surfaceLight,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
  },
  carThumb: { width: 52, height: 52 },
  carName: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary, marginBottom: 4 },
  dateRow: { flexDirection: 'row', alignItems: 'center' },
  dateText: { fontSize: 12, color: Colors.textMuted },
  daysPill: {
    marginLeft: 6, backgroundColor: Colors.surfaceLight,
    borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 1,
  },
  daysText: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    borderRadius: Radius.full, borderWidth: 1,
    paddingHorizontal: 8, paddingVertical: 4, marginLeft: Spacing.sm,
  },
  statusText: { fontSize: 11, fontWeight: '700' },
  renterRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.surfaceLight, borderRadius: Radius.md, padding: 10,
  },
  renterAvatar: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: Colors.primary + '30',
    alignItems: 'center', justifyContent: 'center',
  },
  renterInitial: { fontSize: 14, fontWeight: '800', color: Colors.primary },
  renterName: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  renterPhone: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  priceRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm,
  },
  bidPriceSection: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm,
  },
  priceLabel: { fontSize: 12, color: Colors.textSecondary, marginBottom: 2 },
  priceValue: { fontSize: 20, fontWeight: '800', color: Colors.primary },
  basePriceText: { fontSize: 13, color: Colors.textMuted, textDecorationLine: 'line-through' },
  savingsBadge: {
    marginTop: 3, backgroundColor: Colors.success + '20',
    borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2,
  },
  savingsText: { fontSize: 11, fontWeight: '700', color: Colors.success },
  statusMsg: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.surfaceLight, borderRadius: Radius.md, padding: 10,
  },
  statusMsgText: { fontSize: 13, fontWeight: '600', flex: 1 },
  renterSection: { gap: Spacing.xs },
  cancelBidBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
  },
  cancelBidText: { fontSize: 12, color: Colors.textMuted, fontWeight: '600' },
  msgBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.primary + '50',
    backgroundColor: Colors.primary + '10',
  },
  msgBtnText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  rejectBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, height: 42, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.danger,
  },
  rejectBtnText: { color: Colors.danger, fontWeight: '700', fontSize: 14 },
  acceptBtn: { flex: 2, borderRadius: Radius.md, overflow: 'hidden' },
  acceptGradient: {
    height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  acceptBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  empty: { alignItems: 'center', paddingVertical: 80 },
  emptyIcon: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary, marginBottom: 6 },
  emptyText: { fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
});

