import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Image, Dimensions, Platform, Linking, Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useAuth } from '../../src/hooks/useAuth';
import { BiddingCard } from '../../src/components/BiddingCard';
import { Colors, Spacing, Radius, Shadow } from '../../src/constants/theme';

const { width } = Dimensions.get('window');

interface Car {
  id: string;
  brand: string;
  model: string;
  year: number;
  price_per_day: number;
  wilaya: string;
  description: string;
  images: string[];
  category: string;
  transmission: string;
  fuel: string;
  seats: number;
  is_available: boolean;
  owner_id: string;
  owner: { full_name: string; phone: string; avatar_url: string | null; wilaya: string };
}

type MCIName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export default function CarDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, user } = useAuth();
  const [car, setCar] = useState<Car | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);

  // Date picker state
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [showPicker, setShowPicker] = useState<'start' | 'end' | null>(null);
  const [tempDate, setTempDate] = useState<Date>(new Date());

  const fetchCar = useCallback(async () => {
    const { data, error } = await supabase
      .from('cars')
      .select('*, owner:profiles!owner_id(full_name, phone, avatar_url, wilaya)')
      .eq('id', id)
      .single();
    if (error) console.warn('[CarDetail] fetch error:', error.message);
    if (data) setCar(data);
    setLoading(false);
  }, [id]);

  useEffect(() => { fetchCar(); }, [fetchCar]);

  const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  const toISO = (d: Date) => d.toISOString().split('T')[0];

  const days = startDate && endDate
    ? Math.max(0, Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000))
    : 0;
  const basePrice = days * (car?.price_per_day ?? 0);

  const openWhatsApp = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    const number = clean.startsWith('0') ? '213' + clean.slice(1) : clean;
    Linking.openURL(`https://wa.me/${number}`).catch(() => {});
  };

  if (loading || !car) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />
        <MaterialCommunityIcons name="car-clock" size={40} color={Colors.textMuted} />
        <Text style={{ color: Colors.textMuted, marginTop: 12 }}>Chargement...</Text>
      </View>
    );
  }

  const isOwner = user?.id === car.owner_id;
  const canBid = !isOwner && car.is_available && profile?.is_verified;
  const datesSelected = !!(startDate && endDate && days > 0);

  const Spec = ({ icon, label, value }: { icon: MCIName; label: string; value: string }) => (
    <View style={styles.specItem}>
      <View style={styles.specIconWrap}>
        <MaterialCommunityIcons name={icon} size={20} color={Colors.primary} />
      </View>
      <Text style={styles.specValue}>{value}</Text>
      <Text style={styles.specLabel}>{label}</Text>
    </View>
  );

  const DateBtn = ({ label, date, which }: { label: string; date: Date | null; which: 'start' | 'end' }) => (
    <TouchableOpacity
      style={[styles.datePicker, date && styles.datePickerFilled]}
      onPress={() => { setTempDate(date ?? new Date()); setShowPicker(which); }}
      activeOpacity={0.8}
    >
      <MaterialCommunityIcons
        name={which === 'start' ? 'calendar-start' : 'calendar-end'}
        size={18}
        color={date ? Colors.primary : Colors.textMuted}
      />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text style={styles.dateLabel}>{label}</Text>
        <Text style={[styles.dateValue, !date && { color: Colors.textMuted }]}>
          {date ? fmt(date) : 'Sélectionner'}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0A0A0F', '#0F0F1A']} style={StyleSheet.absoluteFillObject} />

      {/* Native DateTimePicker */}
      {showPicker && (
        Platform.OS === 'ios' ? (
          <Modal transparent animationType="slide" visible={!!showPicker}>
            <View style={styles.pickerModal}>
              <View style={styles.pickerSheet}>
                <View style={styles.pickerHeader}>
                  <Text style={styles.pickerTitle}>
                    {showPicker === 'start' ? 'Date de début' : 'Date de fin'}
                  </Text>
                  <TouchableOpacity onPress={() => {
                    if (showPicker === 'start') setStartDate(tempDate);
                    else setEndDate(tempDate);
                    setShowPicker(null);
                  }}>
                    <Text style={styles.pickerDone}>Confirmer</Text>
                  </TouchableOpacity>
                </View>
                <DateTimePicker
                  value={tempDate}
                  mode="date"
                  display="spinner"
                  minimumDate={showPicker === 'end' && startDate ? startDate : new Date()}
                  onChange={(_, d) => { if (d) setTempDate(d); }}
                  style={{ backgroundColor: Colors.background }}
                  textColor={Colors.textPrimary}
                />
              </View>
            </View>
          </Modal>
        ) : (
          <DateTimePicker
            value={tempDate}
            mode="date"
            display="default"
            minimumDate={showPicker === 'end' && startDate ? startDate : new Date()}
            onChange={(_, d) => {
              setShowPicker(null);
              if (d) {
                if (showPicker === 'start') setStartDate(d);
                else setEndDate(d);
              }
            }}
          />
        )
      )}

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Gallery */}
        <View style={styles.gallery}>
          {car.images?.length > 0 ? (
            <ScrollView
              horizontal pagingEnabled showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setActiveImage(Math.round(e.nativeEvent.contentOffset.x / width))}
            >
              {car.images.map((img, i) => (
                <Image key={i} source={{ uri: img }} style={styles.galleryImage} resizeMode="cover" />
              ))}
            </ScrollView>
          ) : (
            <View style={[styles.galleryImage, styles.galleryPlaceholder]}>
              <MaterialCommunityIcons name="car-outline" size={72} color={Colors.textMuted} />
            </View>
          )}
          <LinearGradient
            colors={['rgba(10,10,15,0.65)', 'transparent', 'rgba(10,10,15,0.5)']}
            style={StyleSheet.absoluteFillObject}
          />
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          {car.images?.length > 1 && (
            <View style={styles.dots}>
              {car.images.map((_, i) => (
                <View key={i} style={[styles.dot, i === activeImage && styles.dotActive]} />
              ))}
            </View>
          )}
          <View style={[styles.availChip, { backgroundColor: car.is_available ? Colors.success + 'DD' : Colors.danger + 'DD' }]}>
            <MaterialCommunityIcons name={car.is_available ? 'check-circle' : 'close-circle'} size={12} color="#fff" />
            <Text style={styles.availText}>{car.is_available ? 'Disponible' : 'Indisponible'}</Text>
          </View>
        </View>

        <View style={styles.content}>
          {/* Title & price */}
          <View style={styles.titleBlock}>
            <View style={{ flex: 1 }}>
              <Text style={styles.carTitle}>{car.brand} {car.model}</Text>
              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="map-marker-outline" size={13} color={Colors.textMuted} />
                <Text style={styles.carMeta}>{car.wilaya}</Text>
                <Text style={styles.metaDot}>·</Text>
                <MaterialCommunityIcons name="calendar-outline" size={13} color={Colors.textMuted} />
                <Text style={styles.carMeta}>{car.year}</Text>
              </View>
            </View>
            <View style={styles.priceChip}>
              <Text style={styles.priceChipAmount}>{car.price_per_day?.toLocaleString()}</Text>
              <Text style={styles.priceChipUnit}>DA/j</Text>
            </View>
          </View>

          <View style={styles.ratingRow}>
            {[1, 2, 3, 4, 5].map((s) => (
              <MaterialCommunityIcons key={s} name={s <= 4 ? 'star' : 'star-half-full'} size={14} color={Colors.warning} />
            ))}
            <Text style={styles.ratingLabel}>4.8 · 24 avis</Text>
          </View>

          {/* Specs */}
          <View style={styles.specsCard}>
            <Spec icon="car-shift-pattern" label="Boîte" value={car.transmission === 'manual' ? 'Manuelle' : 'Auto'} />
            <View style={styles.specDivider} />
            <Spec icon="gas-station" label="Carburant" value={car.fuel === 'diesel' ? 'Diesel' : car.fuel === 'electrique' ? 'Électrique' : 'Essence'} />
            <View style={styles.specDivider} />
            <Spec icon="account-group-outline" label="Places" value={String(car.seats)} />
            <View style={styles.specDivider} />
            <Spec icon="tag-outline" label="Catégorie" value={car.category} />
          </View>

          {car.description ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>À propos</Text>
              <Text style={styles.descText}>{car.description}</Text>
            </View>
          ) : null}

          {/* Owner card */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Propriétaire</Text>
            <View style={styles.ownerRow}>
              <View style={styles.ownerAvatar}>
                <Text style={styles.ownerInitial}>{car.owner?.full_name?.[0]?.toUpperCase() ?? '?'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ownerName}>{car.owner?.full_name}</Text>
                <View style={styles.ownerLocRow}>
                  <MaterialCommunityIcons name="map-marker-outline" size={12} color={Colors.textMuted} />
                  <Text style={styles.ownerLoc}>{car.owner?.wilaya}</Text>
                </View>
              </View>
              {car.owner?.phone && (
                <TouchableOpacity
                  style={styles.waContactBtn}
                  onPress={() => openWhatsApp(car.owner!.phone)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="whatsapp" size={18} color="#25D366" />
                  <Text style={styles.waContactText}>WhatsApp</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* ── RENTER: Date selection + bidding ── */}
          {!isOwner && car.is_available && (
            <>
              {!profile?.is_verified ? (
                <View style={styles.section}>
                  <View style={styles.verifyBanner}>
                    <View style={[styles.verifyIconBox, { backgroundColor: Colors.warning + '20' }]}>
                      <MaterialCommunityIcons name="shield-account-outline" size={28} color={Colors.warning} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.verifyTitle}>Vérification requise</Text>
                      <Text style={styles.verifySub}>Vérifiez votre identité pour pouvoir faire une offre.</Text>
                    </View>
                    <TouchableOpacity onPress={() => router.push('/profile/verify')} style={styles.verifyBtn}>
                      <Text style={styles.verifyBtnText}>Vérifier</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <>
                  {/* Date picker section */}
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>📅 Choisir les dates</Text>
                    <View style={styles.datesRow}>
                      <DateBtn label="Début" date={startDate} which="start" />
                      <MaterialCommunityIcons name="arrow-right" size={16} color={Colors.textMuted} style={{ marginTop: 18 }} />
                      <DateBtn label="Fin" date={endDate} which="end" />
                    </View>
                    {datesSelected && (
                      <View style={styles.durationRow}>
                        <MaterialCommunityIcons name="clock-outline" size={14} color={Colors.primary} />
                        <Text style={styles.durationText}>
                          {days} jour{days > 1 ? 's' : ''} · Prix de départ : <Text style={styles.durationPrice}>{basePrice.toLocaleString()} DA</Text>
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Bidding section — shown only when dates are selected */}
                  {datesSelected && (
                    <View style={styles.section}>
                      <BiddingCard
                        carId={car.id}
                        ownerId={car.owner_id}
                        ownerPhone={car.owner?.phone ?? ''}
                        startDate={toISO(startDate!)}
                        endDate={toISO(endDate!)}
                        basePrice={basePrice}
                        renterId={user!.id}
                        isOwner={false}
                      />
                    </View>
                  )}
                </>
              )}
            </>
          )}

          {/* ── OWNER: See bids on this car ── */}
          {isOwner && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>📋 Offres reçues sur cette voiture</Text>
              <OwnerBidsView carId={car.id} ownerId={car.owner_id} />
            </View>
          )}

          <View style={{ height: 40 }} />
        </View>
      </ScrollView>
    </View>
  );
}

// Owner view: show all incoming bids (any date range)
function OwnerBidsView({ carId, ownerId }: { carId: string; ownerId: string }) {
  const [bids, setBids] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('bids')
        .select('*, renter:profiles!renter_id(full_name, phone)')
        .eq('car_id', carId)
        .in('status', ['pending', 'accepted'])
        .order('created_at', { ascending: false });
      if (data) setBids(data);
      setLoading(false);
    })();
  }, [carId]);

  const openWhatsApp = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    const number = clean.startsWith('0') ? '213' + clean.slice(1) : clean;
    Linking.openURL(`https://wa.me/${number}`).catch(() => {});
  };

  const acceptBid = async (bid: any) => {
    await supabase.from('bids').update({ status: 'accepted' }).eq('id', bid.id);
    await supabase.from('bids').update({ status: 'rejected' })
      .eq('car_id', carId).eq('start_date', bid.start_date).eq('end_date', bid.end_date).neq('id', bid.id);
    await supabase.from('bookings').insert({
      car_id: carId, renter_id: bid.renter_id, owner_id: ownerId,
      start_date: bid.start_date, end_date: bid.end_date,
      total_price: bid.offered_price, commission: bid.offered_price * 0.1, status: 'accepted',
    });
    setBids(prev => prev.map(b => b.id === bid.id ? { ...b, status: 'accepted' } : b.start_date === bid.start_date && b.end_date === bid.end_date ? { ...b, status: 'rejected' } : b));
  };

  const rejectBid = async (bidId: string) => {
    await supabase.from('bids').update({ status: 'rejected' }).eq('id', bidId);
    setBids(prev => prev.filter(b => b.id !== bidId));
  };

  if (loading) return <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Chargement...</Text>;
  if (bids.length === 0) return (
    <View style={{ alignItems: 'center', paddingVertical: 20, gap: 6 }}>
      <MaterialCommunityIcons name="gavel" size={28} color={Colors.textMuted} />
      <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Aucune offre reçue</Text>
    </View>
  );

  const STATUS_COLOR: Record<string, string> = { pending: Colors.warning, accepted: Colors.success, rejected: Colors.danger };
  const STATUS_LABEL: Record<string, string> = { pending: 'En attente', accepted: 'Acceptée ✓', rejected: 'Refusée' };

  return (
    <View style={{ gap: Spacing.sm }}>
      {bids.map((bid) => (
        <View key={bid.id} style={[styles.ownerBidRow, bid.status === 'accepted' && styles.bidRowAccepted]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.obName}>{bid.renter?.full_name ?? 'Locataire'}</Text>
            <Text style={styles.obDates}>{bid.start_date} → {bid.end_date}</Text>
            <Text style={[styles.obStatus, { color: STATUS_COLOR[bid.status] }]}>{STATUS_LABEL[bid.status]}</Text>
          </View>
          <Text style={styles.obPrice}>{bid.offered_price?.toLocaleString()} DA</Text>
          {bid.status === 'pending' && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity style={styles.acceptBtn} onPress={() => acceptBid(bid)}>
                <MaterialCommunityIcons name="check" size={15} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.rejectBtn} onPress={() => rejectBid(bid.id)}>
                <MaterialCommunityIcons name="close" size={15} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          )}
          {bid.renter?.phone && (
            <TouchableOpacity style={styles.waBtnSmall} onPress={() => openWhatsApp(bid.renter.phone)}>
              <MaterialCommunityIcons name="whatsapp" size={15} color="#25D366" />
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}


const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  gallery: { height: 300, position: 'relative' },
  galleryImage: { width, height: 300 },
  galleryPlaceholder: { backgroundColor: Colors.surfaceLight, alignItems: 'center', justifyContent: 'center' },
  backBtn: {
    position: 'absolute', top: Platform.OS === 'ios' ? 56 : 44, left: Spacing.md,
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(10,10,15,0.65)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  dots: { position: 'absolute', bottom: 14, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { backgroundColor: Colors.primary, width: 20, borderRadius: 3 },
  availChip: {
    position: 'absolute', bottom: 14, right: Spacing.md,
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  availText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  content: { padding: Spacing.md },
  titleBlock: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  carTitle: { fontSize: 24, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -0.5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  carMeta: { fontSize: 13, color: Colors.textMuted },
  metaDot: { color: Colors.border, marginHorizontal: 2 },
  priceChip: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center', ...Shadow.glow,
  },
  priceChipAmount: { fontSize: 18, fontWeight: '900', color: Colors.textInverse },
  priceChipUnit: { fontSize: 10, fontWeight: '600', color: Colors.textInverse + 'AA', marginTop: 1 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: Spacing.md },
  ratingLabel: { fontSize: 13, color: Colors.textSecondary, marginLeft: 4 },
  specsCard: {
    flexDirection: 'row', backgroundColor: Colors.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.border, padding: Spacing.md, marginBottom: Spacing.md, ...Shadow.card,
  },
  specItem: { flex: 1, alignItems: 'center', gap: 5 },
  specIconWrap: { width: 40, height: 40, borderRadius: Radius.md, backgroundColor: Colors.primary + '15', alignItems: 'center', justifyContent: 'center' },
  specValue: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary, textAlign: 'center' },
  specLabel: { fontSize: 10, fontWeight: '600', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  specDivider: { width: 1, backgroundColor: Colors.border, marginVertical: 4 },
  section: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: Colors.border, padding: Spacing.md, marginBottom: Spacing.md, ...Shadow.card,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },
  descText: { fontSize: 14, color: Colors.textSecondary, lineHeight: 22 },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  ownerAvatar: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: Colors.primary + '20', borderWidth: 2, borderColor: Colors.primary + '40',
    alignItems: 'center', justifyContent: 'center',
  },
  ownerInitial: { fontSize: 20, fontWeight: '800', color: Colors.primary },
  ownerName: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary },
  ownerLocRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
  ownerLoc: { fontSize: 12, color: Colors.textMuted },
  waContactBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#25D36618', borderWidth: 1, borderColor: '#25D36640',
    borderRadius: Radius.lg, paddingHorizontal: 12, paddingVertical: 8,
  },
  waContactText: { fontSize: 13, fontWeight: '700', color: '#25D366' },
  // Date picker
  datesRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  datePicker: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surfaceLight, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 12, paddingVertical: 10,
  },
  datePickerFilled: { borderColor: Colors.primary + '60', backgroundColor: Colors.primary + '08' },
  dateLabel: { fontSize: 10, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  dateValue: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary, marginTop: 2 },
  durationRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm,
    backgroundColor: Colors.primary + '10', borderRadius: Radius.md, padding: 10,
  },
  durationText: { fontSize: 13, color: Colors.textSecondary },
  durationPrice: { fontWeight: '800', color: Colors.primary },
  // iOS date picker modal
  pickerModal: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  pickerSheet: { backgroundColor: Colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 34 },
  pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerTitle: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  pickerDone: { fontSize: 16, fontWeight: '700', color: Colors.primary },
  // Owner bids
  ownerBidRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.surfaceLight, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.border, padding: 10,
  },
  bidRowAccepted: { borderColor: Colors.success + '60', backgroundColor: Colors.success + '08' },
  obName: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary },
  obDates: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  obStatus: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  obPrice: { fontSize: 15, fontWeight: '900', color: Colors.primary, marginRight: 4 },
  acceptBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.success, alignItems: 'center', justifyContent: 'center' },
  rejectBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.danger + '18', borderWidth: 1, borderColor: Colors.danger + '40', alignItems: 'center', justifyContent: 'center' },
  waBtnSmall: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#25D36618', borderWidth: 1, borderColor: '#25D36640', alignItems: 'center', justifyContent: 'center' },
  // Verify banner
  verifyBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.warning + '12', borderWidth: 1, borderColor: Colors.warning + '35', borderRadius: Radius.lg, padding: Spacing.md },
  verifyIconBox: { width: 48, height: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  verifyTitle: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary, marginBottom: 2 },
  verifySub: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  verifyBtn: { backgroundColor: Colors.warning, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 8 },
  verifyBtnText: { fontSize: 13, fontWeight: '700', color: '#000' },
});

