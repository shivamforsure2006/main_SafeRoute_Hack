import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
  Modal,
  TextInput,
  Switch,
  Platform,
  ActivityIndicator,
} from 'react-native';
import {
  ShieldCheck,
  PlusCircle,
  ThumbsUp,
  Flag,
  Building2,
  Users,
  X,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react-native';
import { lightColors, darkColors, getGlassStyle, themeTokens } from '@/theme/tokens';
import { useUserStore } from '@/store';
import { api, IncidentReport } from '@/services/api';
import { appStorage } from '@/services/storage';
import { strings } from '@/i18n/strings';
import { LiquidBackdrop } from '@/components/ui/LiquidGlass';
import { showAppAlert } from '@/components/ui/AppDialog';

export default function SafetyScreen() {
  const isDarkMode = useUserStore((s) => s.isDarkMode);
  const lang = useUserStore((s) => s.language);
  const t = strings[lang] || strings.en;
  const colors = isDarkMode ? darkColors : lightColors;

  const volunteerAvailable = useUserStore((s) => s.volunteerAvailable);
  const toggleVolunteer = useUserStore((s) => s.toggleVolunteer);

  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string | null>(null);

  const [category, setCategory] = useState('poor_lighting');
  const [severity, setSeverity] = useState(2);
  const [locationLabel, setLocationLabel] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);

  useEffect(() => {
    loadReports();
  }, []);

  const loadReports = async () => {
    setIsLoadingReports(true);
    try {
      const list = await api.fetchReports();
      setReports(Array.isArray(list) ? list : []);
    } finally {
      setIsLoadingReports(false);
    }
  };

  const requireSignIn = () => {
    if (useUserStore.getState().isAuthenticated) return true;
    showAppAlert('Sign in required', 'Sign in to add, confirm or flag community reports.', 'info');
    return false;
  };

  const handleConfirmReport = async (id: string) => {
    if (!requireSignIn()) return;
    setReports((prev) => {
      const next = prev.map((r) =>
        r.id === id ? { ...r, confirmations_count: r.confirmations_count + 1 } : r
      );
      appStorage.saveCachedReports(next);
      return next;
    });
    const res = await api.confirmReport(id);
    if (res && typeof res.confirmations_count === 'number') {
      setReports((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, confirmations_count: res.confirmations_count! } : r
        )
      );
    }
  };

  const handleFlagReport = async (id: string) => {
    if (!requireSignIn()) return;
    const res = await api.flagReport(id);
    setReports((prev) => {
      const next = prev
        .map((r) =>
          r.id === id
            ? { ...r, flags_count: res?.flags_count ?? r.flags_count + 1 }
            : r
        )
        .filter((r) => r.flags_count < 3 && !(r.id === id && res?.is_hidden));
      appStorage.saveCachedReports(next);
      return next;
    });
    showAppAlert(
      'Report Flagged',
      res?.is_hidden
        ? 'This report reached 3 flags and has been hidden pending review.'
        : 'Thank you. If 3 users flag this report, it will be automatically hidden.',
      'info'
    );
  };

  const handleSubmitNewReport = async () => {
    if (!requireSignIn()) return;
    if (!locationLabel.trim()) {
      showAppAlert('Required', 'Please enter the location or route where you saw this hazard.', 'danger');
      return;
    }
    if (!description.trim()) {
      showAppAlert('Required', 'Please add a brief description of the safety hazard.', 'danger');
      return;
    }

    setIsSubmitting(true);
    try {
      let lat = 28.6139;
      let lng = 77.2090;
      try {
        const matches = await api.geocodeSearch(locationLabel.trim());
        if (matches && matches.length > 0) {
          lat = matches[0].lat;
          lng = matches[0].lng;
        }
      } catch {}

      const userId = useUserStore.getState().id;
      const payload = {
        category,
        severity,
        lat,
        lng,
        address_label: locationLabel.trim(),
        description: description.trim(),
        is_anonymous: isAnonymous,
        user_id: userId && !userId.startsWith('user-') ? userId : undefined,
      };

      const saved = await api.submitReport(payload);
      const newRep: IncidentReport = saved || {
        id: `rep-${Date.now()}`,
        category,
        severity,
        lat,
        lng,
        address_label: locationLabel.trim(),
        description: description.trim(),
        confirmations_count: 1,
        flags_count: 0,
        created_at: new Date().toISOString(),
      };

      const updatedList = [newRep, ...reports];
      setReports(updatedList);
      await appStorage.saveCachedReports(updatedList);

      setReportModalOpen(false);
      setLocationLabel('');
      setDescription('');
      showAppAlert(
        saved ? 'Report Shared' : 'Report Saved Locally',
        saved
          ? 'Your report is now stored in the shared community database and will warn other travelers on this route.'
          : 'Backend is offline, so your report was cached locally for route warnings on this device.',
        saved ? 'success' : 'info'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const categories = [
    { key: 'poor_lighting', label: t.poor_lighting },
    { key: 'harassment', label: t.harassment },
    { key: 'isolated_area', label: t.isolated_area },
    { key: 'unsafe_crowd', label: t.unsafe_crowd },
    { key: 'stray_animals', label: t.stray_animals },
    { key: 'road_hazard', label: t.road_hazard },
  ];

  const filteredReports = filterCategory
    ? reports.filter((r) => r.category === filterCategory)
    : reports;

  return (
    <SafeAreaView style={styles.container}>
      <LiquidBackdrop />

      <View style={[getGlassStyle(isDarkMode, 'elevated'), styles.header]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.ink }]}>Delhi Safety</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>Safe havens & community reports</Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            onPress={loadReports}
            style={[getGlassStyle(isDarkMode, 'pill'), { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }]}
            accessibilityRole="button"
            accessibilityLabel="Refresh community reports"
          >
            {isLoadingReports ? (
              <ActivityIndicator size="small" color={colors.signal} />
            ) : (
              <RefreshCw size={15} color={colors.signal} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setReportModalOpen(true)}
            style={[styles.addReportBtn, { backgroundColor: colors.danger }]}
            accessibilityRole="button"
            accessibilityLabel="Report an unsafe spot"
          >
            <PlusCircle size={15} color="#ffffff" />
            <Text style={styles.addReportText}>Report Spot</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        <View style={styles.contentMax}>
          {/* Volunteer Responder Card */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.volunteerCard]}>
            <View style={styles.volHeader}>
              <View style={styles.volIconText}>
                <View style={[getGlassStyle(isDarkMode, 'signal'), styles.volIconBubble]}>
                  <Users size={18} color={colors.signal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.volTitle, { color: colors.ink }]}>{t.volunteer_optin}</Text>
                  <Text style={[styles.volSub, { color: colors.muted }]}>{t.volunteer_sub}</Text>
                </View>
              </View>
              <Switch
                value={volunteerAvailable}
                onValueChange={toggleVolunteer}
                trackColor={{ false: colors.lineSubtle, true: colors.signal }}
                thumbColor="#ffffff"
              />
            </View>
            {volunteerAvailable && (
              <View style={[getGlassStyle(isDarkMode, 'safe'), styles.volActiveBox]}>
                <ShieldCheck size={16} color={colors.safe} />
                <Text style={[styles.volActiveText, { color: colors.ink }]}>
                  Active on Delhi volunteer radar. Always call 112 first and never confront anyone alone.
                </Text>
              </View>
            )}
          </View>

          {/* Safe Havens Glass Stat Tiles */}
          <View style={styles.statsRow}>
            <View style={[getGlassStyle(isDarkMode, 'card'), styles.statCard]}>
              <Building2 size={19} color={colors.safe} />
              <Text style={[styles.statNum, { color: colors.ink }]}>15+</Text>
              <Text style={[styles.statLabel, { color: colors.muted }]}>Police Stations</Text>
            </View>
            <View style={[getGlassStyle(isDarkMode, 'card'), styles.statCard]}>
              <ShieldCheck size={19} color={colors.safe} />
              <Text style={[styles.statNum, { color: colors.ink }]}>12+</Text>
              <Text style={[styles.statLabel, { color: colors.muted }]}>24x7 Hospitals</Text>
            </View>
            <View style={[getGlassStyle(isDarkMode, 'card'), styles.statCard]}>
              <Users size={19} color={colors.signal} />
              <Text style={[styles.statNum, { color: colors.ink }]}>15</Text>
              <Text style={[styles.statLabel, { color: colors.muted }]}>Volunteers</Text>
            </View>
          </View>

          {/* Filter Chips */}
          <Text style={[styles.sectionHeading, { color: colors.muted }]}>Recent Hazard Reports</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              onPress={() => setFilterCategory(null)}
              style={[
                filterCategory === null
                  ? { backgroundColor: colors.signal }
                  : getGlassStyle(isDarkMode, 'pill'),
                styles.filterChip,
              ]}
            >
              <Text
                style={{
                  color: filterCategory === null ? '#ffffff' : colors.ink,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                All ({reports.length})
              </Text>
            </TouchableOpacity>

            {categories.map((c) => {
              const active = filterCategory === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  onPress={() => setFilterCategory(c.key)}
                  style={[
                    active ? { backgroundColor: colors.signal } : getGlassStyle(isDarkMode, 'pill'),
                    styles.filterChip,
                  ]}
                >
                  <Text
                    style={{
                      color: active ? '#ffffff' : colors.ink,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Reports List */}
          {filteredReports.length === 0 && (
            <View style={[getGlassStyle(isDarkMode, 'card'), { padding: 24, borderRadius: themeTokens.radii.card, alignItems: 'center' }]}>
              <AlertTriangle size={28} color={colors.muted} />
              <Text style={{ color: colors.ink, fontSize: 15, fontWeight: '700', marginTop: 8 }}>
                No community reports yet
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12.5, textAlign: 'center', marginTop: 4 }}>
                Reports submitted here are saved to the shared database so every traveler is warned on affected routes.
              </Text>
            </View>
          )}
          {filteredReports.map((report) => (
            <View key={report.id} style={[getGlassStyle(isDarkMode, 'card'), styles.reportCard]}>
              <View style={styles.reportHeader}>
                <View style={[getGlassStyle(isDarkMode, 'danger'), styles.categoryPill]}>
                  <AlertTriangle size={12} color={colors.danger} />
                  <Text style={[styles.categoryText, { color: colors.danger }]}>
                    {report.category.replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.severityBadge, { color: colors.muted }]}>
                  Severity {report.severity}/3
                </Text>
              </View>

              <Text style={[styles.reportAddress, { color: colors.ink }]}>
                {report.address_label || 'Delhi Location'}
              </Text>
              <Text style={[styles.reportDesc, { color: colors.muted }]}>{report.description}</Text>

              <View style={[styles.reportDivider, { backgroundColor: colors.lineSubtle }]} />

              <View style={styles.reportFooter}>
                <TouchableOpacity
                  onPress={() => handleConfirmReport(report.id)}
                  style={[getGlassStyle(isDarkMode, 'safe'), styles.confirmBtn]}
                  accessibilityLabel="Confirm this report"
                >
                  <ThumbsUp size={13} color={colors.safe} />
                  <Text style={[styles.confirmText, { color: colors.safe }]}>
                    I've seen this ({report.confirmations_count})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleFlagReport(report.id)}
                  style={styles.flagBtn}
                  accessibilityLabel="Flag inappropriate report"
                >
                  <Flag size={13} color={colors.muted} />
                  <Text style={[styles.flagText, { color: colors.muted }]}>Flag</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Report Unsafe Spot Modal */}
      <Modal visible={reportModalOpen} animationType="slide" transparent={true}>
        <View
          style={[
            styles.modalBackdrop,
            Platform.OS === 'web'
              ? ({ backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' } as any)
              : null,
          ]}
        >
          <View style={[getGlassStyle(isDarkMode, 'elevated'), styles.modalContent]}>
            <View style={[styles.grabber, { backgroundColor: colors.lineSubtle }]} />
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>{t.report_unsafe_spot}</Text>
              <TouchableOpacity
                onPress={() => setReportModalOpen(false)}
                style={[getGlassStyle(isDarkMode, 'pill'), styles.closeModalBtn]}
              >
                <X size={18} color={colors.ink} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.inputLabel, { color: colors.ink }]}>{t.category}</Text>
              <View style={styles.categoryGrid}>
                {categories.map((cat) => {
                  const active = category === cat.key;
                  return (
                    <TouchableOpacity
                      key={cat.key}
                      onPress={() => setCategory(cat.key)}
                      style={[
                        active
                          ? { backgroundColor: colors.signal }
                          : getGlassStyle(isDarkMode, 'pill'),
                        styles.catSelectBtn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.catSelectText,
                          { color: active ? '#ffffff' : colors.ink },
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { color: colors.ink, marginTop: 14 }]}>
                {t.severity}
              </Text>
              <View style={styles.severityRow}>
                {[1, 2, 3].map((lvl) => {
                  const active = severity === lvl;
                  const activeBg =
                    lvl === 3 ? colors.danger : lvl === 2 ? colors.caution : colors.safe;
                  return (
                    <TouchableOpacity
                      key={lvl}
                      onPress={() => setSeverity(lvl)}
                      style={[
                        active ? { backgroundColor: activeBg } : getGlassStyle(isDarkMode, 'pill'),
                        styles.severityBtn,
                      ]}
                    >
                      <Text style={{ color: active ? '#ffffff' : colors.ink, fontWeight: '700' }}>
                        {lvl === 1 ? t.severity_low : lvl === 2 ? t.severity_med : t.severity_high}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { color: colors.ink, marginTop: 14 }]}>Location / Route</Text>
              <TextInput
                value={locationLabel}
                onChangeText={setLocationLabel}
                placeholder="e.g. Hauz Khas Village back lane"
                placeholderTextColor={colors.muted}
                style={[getGlassStyle(isDarkMode, 'subtle'), styles.textInput, { color: colors.ink }]}
              />

              <Text style={[styles.inputLabel, { color: colors.ink, marginTop: 14 }]}>Description</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Describe the condition (e.g. unlit road, broken street lamps)..."
                placeholderTextColor={colors.muted}
                multiline
                numberOfLines={3}
                style={[getGlassStyle(isDarkMode, 'subtle'), styles.textArea, { color: colors.ink }]}
              />

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: colors.ink }]}>{t.anonymous}</Text>
                <Switch
                  value={isAnonymous}
                  onValueChange={setIsAnonymous}
                  trackColor={{ false: colors.lineSubtle, true: colors.signal }}
                />
              </View>

              <TouchableOpacity
                onPress={handleSubmitNewReport}
                style={[styles.submitReportBtn, { backgroundColor: colors.danger, opacity: isSubmitting ? 0.7 : 1 }]}
                disabled={isSubmitting}
              >
                <Text style={styles.submitReportBtnText}>
                  {isSubmitting ? 'Submitting...' : t.submit_report}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative' },
  header: {
    marginTop: 10,
    marginHorizontal: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  title: { fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  sub: { fontSize: 12, marginTop: 1 },
  addReportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  addReportText: { color: '#ffffff', fontSize: 12.5, fontWeight: '700' },
  scrollBody: { padding: 16, paddingBottom: 112 },
  contentMax: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  volunteerCard: {
    padding: 16,
    borderRadius: themeTokens.radii.card,
    marginBottom: 14,
  },
  volHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  volIconText: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 },
  volIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  volTitle: { fontSize: 15, fontWeight: '700' },
  volSub: { fontSize: 12, marginTop: 2 },
  volActiveBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 14,
    marginTop: 12,
  },
  volActiveText: { fontSize: 12, fontWeight: '600', flex: 1, lineHeight: 16 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  statCard: {
    flex: 1,
    padding: 14,
    borderRadius: 20,
    alignItems: 'center',
  },
  statNum: { fontSize: 20, fontWeight: '800', marginTop: 5, letterSpacing: -0.3 },
  statLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center', marginTop: 1 },
  sectionHeading: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginLeft: 4,
  },
  filterRow: { flexDirection: 'row', gap: 8, paddingBottom: 14 },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  reportCard: {
    padding: 16,
    borderRadius: themeTokens.radii.card,
    marginBottom: 12,
  },
  reportHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  categoryText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 },
  severityBadge: { fontSize: 12, fontWeight: '600' },
  reportAddress: { fontSize: 15.5, fontWeight: '800', letterSpacing: -0.2, marginTop: 9 },
  reportDesc: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  reportDivider: { height: 1, marginVertical: 11 },
  reportFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  confirmText: { fontSize: 12, fontWeight: '700' },
  flagBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  flagText: { fontSize: 12, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 9, 20, 0.42)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: themeTokens.radii.sheet,
    borderTopRightRadius: themeTokens.radii.sheet,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: 20,
    paddingTop: 10,
    maxHeight: '90%',
  },
  grabber: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  closeModalBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: { fontSize: 12.5, fontWeight: '700', marginBottom: 7 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catSelectBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  catSelectText: { fontSize: 12, fontWeight: '700' },
  severityRow: { flexDirection: 'row', gap: 10 },
  severityBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 999 },
  textInput: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    fontSize: 14,
  },
  textArea: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    fontSize: 14,
    minHeight: 76,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 14,
  },
  switchLabel: { fontSize: 14, fontWeight: '600' },
  submitReportBtn: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  submitReportBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
