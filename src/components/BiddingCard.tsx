import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  Alert, ActivityIndicator, Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { Colors, Spacing, Radius, Shadow } from '../constants/theme';

interface Bid {
  id: string;
  renter_id: string;
  offered_price: number;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  created_at: string;
  renter: { full_name: string; phone: string } | null;
}

interface BiddingCardProps {
  carId: string;
  ownerId: string;
  ownerPhone: string;
  startDate: string;
  endDate: string;
  basePrice: number;
  renterId: string;
  isOwner: boolean;
  onBidAccepted?: () => void;
}

export function BiddingCard({
  carId, ownerId, ownerPhone, startDate, endDate,
  basePrice, renterId, isOwner, onBidAccepted,
}: BiddingCardProps) {
  const [bids, setBids] = useState<Bid[]>([]);
  const [myBid, setMyBid] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [myExistingBid, setMyExistingBid] = useState<Bid | null>(null);

  const fetchBids = useCallback(async () => {
    setFetching(true);
    const { data } = await supabase
      .from('bids')
      .select('*, renter:profiles!renter_id(full_name, phone)')
      .eq('car_id', carId)
      .eq('start_date', startDate)
      .eq('end_date', endDate)
      .order('offered_price', { ascending: false });
    if (data) {
      setBids(data);
      const mine = data.find((b) => b.renter_id === renterId && b.status === 'pending') ?? null;
      setMyExistingBid(mine);
    }
    setFetching(false);
  }, [carId, startDate, endDate, renterId]);

  useEffect(() => { fetchBids(); }, [fetchBids]);

  const placeBid = async () => {
    const amount = parseFloat(myBid);
    if (!myBid || isNaN(amount) || amount < basePrice) {
      Alert.alert('Prix invalide', `L'offre doit être au minimum ${basePrice.toLocaleString()} DA`);
      return;
    }
    if (myExistingBid) {
      Alert.alert('Offre existante', "Annulez votre offre actuelle avant d'en placer une nouvelle.");
      return;
    }
    setLoading(true);
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const { error } = await supabase.from('bids').insert({
      car_id: carId,
      renter_id: renterId,
      start_date: startDate,
      end_date: endDate,
      offered_price: amount,
      expires_at: expiresAt,
    });
    setLoading(false);
    if (error) { Alert.alert('Erreur', error.message); } else { setMyBid(''); fetchBids(); }
  };

  const cancelMyBid = async () => {
    if (!myExistingBid) return;
    await supabase.from('bids').delete().eq('id', myExistingBid.id);
    fetchBids();
  };

  const acceptBid = async (bid: Bid) => {
    Alert.alert(
      'Accepter cette offre ?',
      `Confirmer l'offre de ${bid.offered_price.toLocaleString()} DA de ${bid.renter?.full_name ?? 'ce locataire'} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Accepter',
          onPress: async () => {
            setLoading(true);
            const { error: e1 } = await supabase.from('bids').update({ status: 'accepted' }).eq('id', bid.id);
            if (e1) { Alert.alert('Erreur', e1.message); setLoading(false); return; }
            await supabase.from('bids').update({ status: 'rejected' })
              .eq('car_id', carId).eq('start_date', startDate).eq('end_date', endDate).neq('id', bid.id);
            const { error: e2 } = await supabase.from('bookings').insert({
              car_id: carId,
              renter_id: bid.renter_id,
              owner_id: ownerId,
              start_date: startDate,
              end_date: endDate,
              total_price: bid.offered_price,
              commission: bid.offered_price * 0.1,
              status: 'accepted',
            });
            setLoading(false);
            if (e2) { Alert.alert('Erreur réservation', e2.message); return; }
            fetchBids();
            onBidAccepted?.();
            Alert.alert('✅ Offre acceptée !', 'Réservation confirmée. Contactez le locataire via WhatsApp pour les détails du contrat.');
          },
        },
      ]
    );
  };

  const rejectBid = async (bidId: string) => {
    await supabase.from('bids').update({ status: 'rejected' }).eq('id', bidId);
    fetchBids();
  };

  const openWhatsApp = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    const number = clean.startsWith('0') ? '213' + clean.slice(1) : clean;
    Linking.openURL(`https://wa.me/${number}`).catch(() => Alert.alert('WhatsApp non disponible'));
  };

  const STATUS_COLOR: Record<string, string> = {
    pending: Colors.warning,
    accepted: Colors.success,
    rejected: Colors.danger,
    expired: Colors.textMuted,
  };
  const STATUS_LABEL: Record<string, string> = {
    pending: 'En attente',
    accepted: 'Acceptée ✓',
    rejected: 'Refusée',
    expired: 'Expirée',
  };

  if (fetching) {
    return (
      <View style={styles.loadingBox}>
        <ActivityIndicator color={Colors.primary} />
        <Text style={styles.loadingText}>Chargement des offres...</Text>
      </View>
    );
  }

  return (
    <View>
      {/* Header */}
      <View style={styles.headRow}>
        <View>
          <Text style={styles.headTitle}>💸 Système d'offres</Text>
          <Text style={styles.headSub}>Prix de départ : {basePrice.toLocaleString()} DA</Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{bids.filter(b => b.status === 'pending').length}</Text>
          <Text style={styles.countLabel}> offres</Text>
        </View>
      </View>

      {/* RENTER: place bid or show existing */}
      {!isOwner && (
        myExistingBid ? (
          <View style={styles.myBidBox}>
            <View style={{ flex: 1 }}>
              <Text style={styles.myBidLabel}>VOTRE OFFRE</Text>
              <Text style={styles.myBidAmount}>{myExistingBid.offered_price.toLocaleString()} DA</Text>
              <Text style={[styles.myBidStatus, { color: STATUS_COLOR[myExistingBid.status] }]}>
                {STATUS_LABEL[myExistingBid.status]}
              </Text>
            </View>
            {myExistingBid.status === 'pending' && (
              <TouchableOpacity style={styles.cancelBidBtn} onPress={cancelMyBid}>
                <MaterialCommunityIcons name="close" size={14} color={Colors.danger} />
                <Text style={styles.cancelBidText}>Annuler</Text>
              </TouchableOpacity>
            )}
            {myExistingBid.status === 'accepted' && (
              <TouchableOpacity style={styles.waBtn} onPress={() => openWhatsApp(ownerPhone)}>
                <MaterialCommunityIcons name="whatsapp" size={18} color="#25D366" />
                <Text style={styles.waText}>WhatsApp</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.placeBidBox}>
            <Text style={styles.placeBidLabel}>Votre offre (minimum {basePrice.toLocaleString()} DA)</Text>
            <View style={styles.bidInputRow}>
              <TextInput
                style={styles.bidInput}
                placeholder={`${basePrice.toLocaleString()} DA`}
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
                value={myBid}
                onChangeText={setMyBid}
              />
              <TouchableOpacity
                style={[styles.submitBidBtn, (loading || !myBid) && { opacity: 0.5 }]}
                onPress={placeBid}
                disabled={loading || !myBid}
              >
                <LinearGradient
                  colors={[Colors.primary, Colors.primaryDark]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={styles.submitBidGradient}
                >
                  <Text style={styles.submitBidText}>{loading ? '...' : 'Proposer'}</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
            <Text style={styles.bidHint}>
              💡 Le propriétaire acceptera l'offre qu'il préfère. Pour les papiers et détails, contactez via WhatsApp.
            </Text>
          </View>
        )
      )}

      {/* BIDS LIST */}
      {bids.length === 0 ? (
        <View style={styles.emptyBids}>
          <MaterialCommunityIcons name="gavel" size={32} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Aucune offre pour le moment</Text>
          {!isOwner && <Text style={styles.emptyHint}>Soyez le premier à proposer un prix !</Text>}
        </View>
      ) : (
        <View style={styles.bidsList}>
          <Text style={styles.listTitle}>{isOwner ? 'Offres reçues' : 'Offres en cours'}</Text>
          {bids.map((bid, i) => (
            <View key={bid.id} style={[
              styles.bidRow,
              bid.status === 'accepted' && styles.bidRowAccepted,
              bid.status === 'rejected' && styles.bidRowRejected,
            ]}>
              <View style={[styles.rankBadge, { backgroundColor: i === 0 && bid.status === 'pending' ? Colors.primary : Colors.surfaceLight }]}>
                <Text style={[styles.rankText, { color: i === 0 && bid.status === 'pending' ? '#fff' : Colors.textMuted }]}>
                  #{i + 1}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.bidName}>
                  {isOwner ? (bid.renter?.full_name ?? 'Locataire') : bid.renter_id === renterId ? 'Vous' : `Offre #${i + 1}`}
                </Text>
                <Text style={[styles.bidStatusText, { color: STATUS_COLOR[bid.status] }]}>
                  {STATUS_LABEL[bid.status]}
                </Text>
              </View>
              <Text style={styles.bidAmount}>{bid.offered_price.toLocaleString()} DA</Text>
              {isOwner && bid.status === 'pending' && (
                <View style={styles.ownerActions}>
                  <TouchableOpacity style={styles.acceptBtn} onPress={() => acceptBid(bid)} disabled={loading}>
                    <MaterialCommunityIcons name="check" size={15} color="#fff" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.rejectBtn} onPress={() => rejectBid(bid.id)}>
                    <MaterialCommunityIcons name="close" size={15} color={Colors.danger} />
                  </TouchableOpacity>
                  {bid.renter?.phone && (
                    <TouchableOpacity style={styles.waBtnSmall} onPress={() => openWhatsApp(bid.renter!.phone)}>
                      <MaterialCommunityIcons name="whatsapp" size={15} color="#25D366" />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Owner WhatsApp banner */}
      {isOwner && bids.some(b => b.status === 'accepted') && (
        <View style={styles.waBanner}>
          <MaterialCommunityIcons name="information-outline" size={16} color={Colors.info} />
          <Text style={styles.waBannerText}>Utilisez WhatsApp pour les détails du contrat et la remise des clés.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingBox: { alignItems: 'center', paddingVertical: Spacing.xl, gap: Spacing.sm },
  loadingText: { color: Colors.textMuted, fontSize: 13 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  headTitle: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  headSub: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  countBadge: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: Colors.primary + '18', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  countText: { fontSize: 18, fontWeight: '900', color: Colors.primary },
  countLabel: { fontSize: 11, color: Colors.textMuted },
  myBidBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primary + '12', borderWidth: 1, borderColor: Colors.primary + '35', borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.md },
  myBidLabel: { fontSize: 10, color: Colors.textMuted, fontWeight: '700', letterSpacing: 0.8, marginBottom: 2 },
  myBidAmount: { fontSize: 22, fontWeight: '900', color: Colors.primary },
  myBidStatus: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  cancelBidBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: Colors.danger + '50', borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 6 },
  cancelBidText: { fontSize: 12, color: Colors.danger, fontWeight: '700' },
  placeBidBox: { backgroundColor: Colors.surfaceLight, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border, padding: Spacing.md, marginBottom: Spacing.md },
  placeBidLabel: { fontSize: 12, fontWeight: '700', color: Colors.textSecondary, marginBottom: 8 },
  bidInputRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  bidInput: { flex: 1, backgroundColor: Colors.background, color: Colors.textPrimary, paddingHorizontal: Spacing.md, height: 48, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, fontSize: 16, fontWeight: '700' },
  submitBidBtn: { borderRadius: Radius.md, overflow: 'hidden' },
  submitBidGradient: { paddingHorizontal: 20, height: 48, alignItems: 'center', justifyContent: 'center' },
  submitBidText: { color: Colors.textInverse, fontWeight: '800', fontSize: 14 },
  bidHint: { fontSize: 11, color: Colors.textMuted, marginTop: 8, lineHeight: 16 },
  emptyBids: { alignItems: 'center', paddingVertical: Spacing.xl, gap: 6 },
  emptyText: { fontSize: 13, color: Colors.textMuted, fontWeight: '600' },
  emptyHint: { fontSize: 12, color: Colors.textMuted },
  bidsList: { gap: Spacing.sm },
  listTitle: { fontSize: 12, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 },
  bidRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.surfaceLight, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border, padding: 10 },
  bidRowAccepted: { borderColor: Colors.success + '60', backgroundColor: Colors.success + '08' },
  bidRowRejected: { opacity: 0.45 },
  rankBadge: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 12, fontWeight: '800' },
  bidName: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  bidStatusText: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  bidAmount: { fontSize: 14, fontWeight: '800', color: Colors.primary },
  ownerActions: { flexDirection: 'row', gap: 6 },
  acceptBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.success, alignItems: 'center', justifyContent: 'center' },
  rejectBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.danger + '18', borderWidth: 1, borderColor: Colors.danger + '40', alignItems: 'center', justifyContent: 'center' },
  waBtnSmall: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#25D36618', borderWidth: 1, borderColor: '#25D36640', alignItems: 'center', justifyContent: 'center' },
  waBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#25D36618', borderWidth: 1, borderColor: '#25D36640', borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 6 },
  waText: { fontSize: 12, color: '#25D366', fontWeight: '700' },
  waBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.info + '12', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.info + '30', padding: 10, marginTop: Spacing.md },
  waBannerText: { fontSize: 12, color: Colors.info, flex: 1, lineHeight: 16 },
});
