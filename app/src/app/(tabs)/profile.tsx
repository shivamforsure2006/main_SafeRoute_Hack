import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  Switch,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '@/services/api';
import {
  User,
  Phone,
  Lock,
  Clock,
  Globe,
  Moon,
  Trash2,
  Edit2,
  Send,
  Plus,
  PlayCircle,
  MessageSquare,
  CheckCircle2,
  Database,
  AlertTriangle,
  RotateCcw,
  LogOut,
  ChevronRight,
} from 'lucide-react-native';
import { lightColors, darkColors, getGlassStyle, themeTokens } from '@/theme/tokens';
import { useUserStore, useTripStore, MAX_TRUSTED_CONTACTS } from '@/store';
import { TrustedContact } from '@/services/api';
import { LiquidBackdrop } from '@/components/ui/LiquidGlass';
import { showAppAlert, showAppConfirm } from '@/components/ui/AppDialog';

export default function ProfileScreen() {
  const router = useRouter();
  const user = useUserStore();
  const trip = useTripStore();
  const isDarkMode = user.isDarkMode;
  const lang = user.language;
  const colors = isDarkMode ? darkColors : lightColors;

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhone, setProfilePhone] = useState(user.phone);
  const [profileEmail, setProfileEmail] = useState(user.email || '');

  const [normalPin, setNormalPin] = useState(user.normalPin);
  const [duressPin, setDuressPin] = useState(user.duressPin);

  const [customTimerInput, setCustomTimerInput] = useState(String(user.checkInTimeout));

  useEffect(() => {
    setProfileName(user.name);
    setProfilePhone(user.phone);
    setProfileEmail(user.email || '');
  }, [user.name, user.phone, user.email]);

  useEffect(() => {
    setNormalPin(user.normalPin);
    setDuressPin(user.duressPin);
  }, [user.normalPin, user.duressPin]);

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactRelation, setContactRelation] = useState('Friend');
  const [contactNotifySms, setContactNotifySms] = useState(true);
  const [contactNotifyEmail, setContactNotifyEmail] = useState(true);

  const handleSaveProfile = () => {
    if (!profileName.trim()) {
      showAppAlert('Required', 'Please enter your name.', 'danger');
      return;
    }
    if (!profilePhone.trim()) {
      showAppAlert('Required', 'Please enter your phone number.', 'danger');
      return;
    }
    user.updateProfile({
      name: profileName.trim(),
      phone: profilePhone.trim(),
      email: profileEmail.trim(),
    });
    setIsEditingProfile(false);
    showAppAlert('Profile Saved', 'Your Name, Phone Number, and Email have been saved.', 'success');
  };

  const handleSavePins = () => {
    if (normalPin.length !== 4 || duressPin.length !== 4) {
      showAppAlert('Error', 'PINs must be exactly 4 digits.', 'danger');
      return;
    }
    if (normalPin === duressPin) {
      showAppAlert('Error', 'Safety Code (Normal PIN) and Duress PIN must be different for security.', 'danger');
      return;
    }
    user.updatePins(normalPin, duressPin);
    showAppAlert('Security Saved', 'Your Safety Code and Duress PIN are securely saved.', 'success');
  };

  const handleSelectTimer = (sec: number) => {
    user.setCheckInTimeout(sec);
    setCustomTimerInput(String(sec));
  };

  const handleSaveCustomTimer = () => {
    const parsed = parseInt(customTimerInput, 10);
    if (isNaN(parsed) || parsed < 10 || parsed > 300) {
      showAppAlert('Invalid Timer', 'Please enter a timer duration between 10 and 300 seconds.', 'danger');
      return;
    }
    user.setCheckInTimeout(parsed);
    showAppAlert(
      'Timer Updated',
      `SOS emergency message timer set to ${parsed} seconds (${(parsed / 60).toFixed(1)} min).`,
      'success'
    );
  };

  const handleOpenAddContact = () => {
    if (user.contacts.length >= MAX_TRUSTED_CONTACTS) {
      showAppAlert(
        'Limit Reached',
        `You can register up to ${MAX_TRUSTED_CONTACTS} trusted emergency contacts.`,
        'danger'
      );
      return;
    }
    setEditingContactId(null);
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setContactRelation('Friend');
    setContactNotifySms(true);
    setContactNotifyEmail(true);
    setContactModalOpen(true);
  };

  const handleOpenEditContact = (c: TrustedContact) => {
    setEditingContactId(c.id);
    setContactName(c.name);
    setContactPhone(c.phone);
    setContactEmail(c.email || '');
    setContactRelation(c.relationship || 'Friend');
    setContactNotifySms(c.notify_sms !== false);
    setContactNotifyEmail(c.notify_email !== false);
    setContactModalOpen(true);
  };

  const handleSaveContact = () => {
    if (!contactName.trim() || !contactPhone.trim()) {
      showAppAlert('Required', 'Please enter contact name and phone number.', 'danger');
      return;
    }

    if (editingContactId) {
      user.updateContact(editingContactId, {
        name: contactName.trim(),
        phone: contactPhone.trim(),
        email: contactEmail.trim(),
        relationship: contactRelation,
        notify_sms: contactNotifySms,
        notify_email: contactNotifyEmail,
      });
      showAppAlert('Contact Updated', `${contactName} updated and saved.`, 'success');
    } else {
      if (user.contacts.length >= MAX_TRUSTED_CONTACTS) {
        showAppAlert(
          'Limit Reached',
          `You can register up to ${MAX_TRUSTED_CONTACTS} trusted emergency contacts.`,
          'danger'
        );
        return;
      }
      const added = user.addContact({
        name: contactName.trim(),
        phone: contactPhone.trim(),
        email: contactEmail.trim(),
        relationship: contactRelation,
        notify_sms: contactNotifySms,
        notify_email: contactNotifyEmail,
        notify_whatsapp: true,
      });
      if (!added) {
        showAppAlert(
          'Limit Reached',
          `You can register up to ${MAX_TRUSTED_CONTACTS} trusted emergency contacts.`,
          'danger'
        );
        return;
      }
      showAppAlert('Contact Added', `${contactName} added to your trusted contacts.`, 'success');
    }

    setContactModalOpen(false);
  };

  const handleDeleteContact = (id: string, name: string) => {
    showAppConfirm({
      title: 'Remove Contact',
      message: `Are you sure you want to remove ${name} from your trusted emergency contacts?`,
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: () => user.removeContact(id),
    });
  };

  const handleSendTestMessage = async (c: TrustedContact) => {
    const channels: string[] = [];
    if (c.notify_sms !== false) channels.push(`SMS (${c.phone})`);
    if (c.email && c.notify_email !== false) channels.push(`Email (${c.email})`);
    const channelStr = channels.length > 0 ? channels.join(' & ') : `SMS (${c.phone})`;

    const ok = user.isAuthenticated && !c.id.startsWith('c-') && (await api.sendTestMessage(c.id));
    showAppAlert(
      ok ? 'Test Requested' : 'Test Not Sent',
      ok
        ? `The server accepted a test SMS to ${c.name} (${channelStr}). Confirm with them that it arrived.`
        : 'Sign in and check your connection, then try again.',
      ok ? 'success' : 'danger'
    );
  };

  const handleSimulateAnomaly = () => {
    trip.triggerCheckIn('Test Anomaly: Unscheduled 2-minute stationary stop detected');
    showAppAlert(
      'Anomaly Alert Triggered',
      `Safety check-in started with vibration! Enter your Safety Code within ${user.checkInTimeout}s to disarm.`,
      'info'
    );
  };

  const handleSignOut = () => {
    showAppConfirm({
      title: 'Sign Out',
      message: 'Sign out of SafeRoute? You can authorize your account again anytime.',
      confirmText: 'Sign Out',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: () => {
        user.logout();
        router.replace('/auth' as any);
      },
    });
  };

  const handleResetDefaults = () => {
    showAppConfirm({
      title: 'Reset Settings',
      message: 'Clear your saved profile, trusted contacts, and reset PINs/timer to defaults?',
      confirmText: 'Reset',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: () => {
        user.resetToDefaults();
        setProfileName('');
        setProfilePhone('');
        setProfileEmail('');
        setNormalPin('1234');
        setDuressPin('9999');
        setCustomTimerInput('60');
        showAppAlert('Reset Complete', 'Saved profile and contacts have been cleared.', 'success');
      },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <LiquidBackdrop />

      {/* Floating Glass Header */}
      <View style={[getGlassStyle(isDarkMode, 'elevated'), styles.header]}>
        <View style={styles.headerIdentity}>
          {user.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.headerAvatar} />
          ) : (
            <View style={[styles.headerAvatarPlaceholder, { backgroundColor: colors.signal }]}>
              <User size={20} color="#ffffff" />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
                {user.name || 'Set Up Profile'}
              </Text>
              {user.authProvider === 'google' && (
                <View style={[styles.googleBadgePill, { backgroundColor: colors.signalSubtle }]}>
                  <Text style={[styles.googleBadgeText, { color: colors.signal }]}>Email Linked</Text>
                </View>
              )}
            </View>
            <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
              {user.phone || user.email || 'Authorize your account to sync'}
            </Text>
          </View>
        </View>

        <View style={styles.headerBtnGroup}>
          <TouchableOpacity
            onPress={() => router.push('/auth' as any)}
            style={[getGlassStyle(isDarkMode, 'pill'), styles.switchAccountHeaderBtn]}
            accessibilityRole="button"
            accessibilityLabel="Switch or Sign In Account"
          >
            <Text style={[styles.switchAccountHeaderText, { color: colors.signal }]}>Account</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/guided-demo')}
            style={[styles.guidedDemoBtn, { backgroundColor: colors.signal }]}
            accessibilityRole="button"
            accessibilityLabel="Run guided demo walkthrough"
          >
            <PlayCircle size={14} color="#ffffff" />
            <Text style={styles.guidedDemoText}>Demo</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        <View style={styles.contentMax}>
          {/* Local Storage Banner */}
          <View style={[getGlassStyle(isDarkMode, 'safe'), styles.storageBadgeBanner]}>
            <Database size={16} color={colors.safe} />
            <Text style={[styles.storageBadgeText, { color: colors.safe }]}>
              Persisted in Local Storage: Profile, trusted contacts, Safety Code & timer remain intact on this device.
            </Text>
          </View>

          {/* Sent Alerts Link Card */}
          <TouchableOpacity
            onPress={() => router.push('/sent-messages')}
            style={[getGlassStyle(isDarkMode, 'card'), styles.alertLogBanner]}
          >
            <View style={[getGlassStyle(isDarkMode, 'signal'), styles.iconBubble]}>
              <MessageSquare size={18} color={colors.signal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.alertLogTitle, { color: colors.ink }]}>Sent Emergency Alerts Log</Text>
              <Text style={[styles.alertLogSub, { color: colors.muted }]}>
                Review dispatched SMS, Email & WhatsApp alerts
              </Text>
            </View>
            <ChevronRight size={18} color={colors.muted} />
          </TouchableOpacity>

          {/* Section 1: User Profile */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <User size={18} color={colors.signal} />
                <Text style={[styles.cardTitle, { color: colors.ink }]}>User Profile</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditingProfile(!isEditingProfile)}
                style={[getGlassStyle(isDarkMode, 'pill'), styles.smallActionBtn]}
              >
                <Edit2 size={12} color={colors.signal} />
                <Text style={[styles.smallActionText, { color: colors.signal }]}>
                  {isEditingProfile ? 'Cancel' : 'Edit'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[getGlassStyle(isDarkMode, 'subtle'), styles.authStatusBanner]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.authStatusTitle, { color: colors.ink }]}>
                  {user.authProvider === 'google'
                    ? 'Email Account Authorized'
                    : user.authProvider === 'phone'
                    ? 'Phone Verified'
                    : 'Not Authorized'}
                </Text>
                <Text style={[styles.authStatusSub, { color: colors.muted }]}>
                  {user.email || user.phone || 'Tap Authorize to add your own account'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push('/auth' as any)}
                style={[getGlassStyle(isDarkMode, 'pill'), styles.switchAuthBtn]}
              >
                <Text style={[styles.switchAuthText, { color: colors.signal }]}>
                  {user.isAuthenticated ? 'Switch' : 'Authorize'}
                </Text>
              </TouchableOpacity>
            </View>

            {isEditingProfile ? (
              <View style={styles.editProfileForm}>
                <Text style={[styles.inputLabel, { color: colors.muted }]}>Full Name</Text>
                <TextInput
                  value={profileName}
                  onChangeText={setProfileName}
                  placeholder="Your Name"
                  placeholderTextColor={colors.muted}
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Phone Number</Text>
                <TextInput
                  value={profilePhone}
                  onChangeText={setProfilePhone}
                  placeholder="+91 98100 12345"
                  placeholderTextColor={colors.muted}
                  keyboardType="phone-pad"
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Email Address</Text>
                <TextInput
                  value={profileEmail}
                  onChangeText={setProfileEmail}
                  placeholder="ananya@example.com"
                  placeholderTextColor={colors.muted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <TouchableOpacity
                  onPress={handleSaveProfile}
                  style={[styles.saveBtn, { backgroundColor: colors.signal }]}
                >
                  <CheckCircle2 size={16} color="#ffffff" />
                  <Text style={styles.saveBtnText}>Save Profile to Storage</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.profileSummaryRow}>
                <View style={[getGlassStyle(isDarkMode, 'subtle'), styles.infoTile]}>
                  <Text style={[styles.profileLabel, { color: colors.muted }]}>Name</Text>
                  <Text style={[styles.profileValue, { color: colors.ink }]}>{user.name}</Text>
                </View>
                <View style={[getGlassStyle(isDarkMode, 'subtle'), styles.infoTile]}>
                  <Text style={[styles.profileLabel, { color: colors.muted }]}>Phone</Text>
                  <Text style={[styles.profileValue, { color: colors.ink }]}>{user.phone}</Text>
                </View>
                {user.email ? (
                  <View style={[getGlassStyle(isDarkMode, 'subtle'), styles.infoTile]}>
                    <Text style={[styles.profileLabel, { color: colors.muted }]}>Email</Text>
                    <Text style={[styles.profileValue, { color: colors.ink }]}>{user.email}</Text>
                  </View>
                ) : null}

                <View style={styles.authActionBtnRow}>
                  <TouchableOpacity
                    onPress={() => router.push('/auth' as any)}
                    style={[getGlassStyle(isDarkMode, 'pill'), styles.accountOptionBtn]}
                  >
                    <User size={13} color={colors.ink} />
                    <Text style={[styles.accountOptionText, { color: colors.ink }]}>Google / Switch</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleSignOut}
                    style={[getGlassStyle(isDarkMode, 'danger'), styles.accountOptionBtn]}
                  >
                    <LogOut size={13} color={colors.danger} />
                    <Text style={[styles.accountOptionText, { color: colors.danger }]}>Sign Out</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* Section 2: SOS Message Timer */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <View style={styles.cardHeaderLeft}>
              <Clock size={18} color={colors.danger} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>
                SOS Message Timer ({user.checkInTimeout}s)
              </Text>
            </View>

            <Text style={[styles.cardExplainer, { color: colors.muted }]}>
              On anomaly detection, SafeRoute alerts you with{' '}
              <Text style={{ fontWeight: '700', color: colors.ink }}>vibration</Text>. If you do not enter your Safety Code within this timer, SOS is dispatched via{' '}
              <Text style={{ fontWeight: '700', color: colors.signal }}>Email & SMS</Text>.
            </Text>

            <View style={styles.timerPillsRow}>
              {[
                { label: '30s', value: 30 },
                { label: '60s (1 min)', value: 60 },
                { label: '90s', value: 90 },
                { label: '120s (2 min)', value: 120 },
              ].map((item) => {
                const active = user.checkInTimeout === item.value;
                return (
                  <TouchableOpacity
                    key={item.value}
                    onPress={() => handleSelectTimer(item.value)}
                    style={[
                      active ? { backgroundColor: colors.signal } : getGlassStyle(isDarkMode, 'pill'),
                      styles.timerPill,
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#ffffff' : colors.ink,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.customTimerRow}>
              <Text style={[styles.customTimerLabel, { color: colors.ink }]}>Custom (sec):</Text>
              <TextInput
                value={customTimerInput}
                onChangeText={setCustomTimerInput}
                keyboardType="numeric"
                placeholder="60"
                placeholderTextColor={colors.muted}
                style={[
                  getGlassStyle(isDarkMode, 'subtle'),
                  styles.customTimerInput,
                  { color: colors.ink },
                ]}
              />
              <TouchableOpacity
                onPress={handleSaveCustomTimer}
                style={[getGlassStyle(isDarkMode, 'pill'), styles.customTimerBtn]}
              >
                <Text style={[styles.customTimerBtnText, { color: colors.signal }]}>Set Timer</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleSimulateAnomaly}
              style={[getGlassStyle(isDarkMode, 'caution'), styles.simulateAnomalyBtn]}
            >
              <AlertTriangle size={15} color={colors.caution} />
              <Text style={[styles.simulateAnomalyText, { color: colors.caution }]}>
                Test Anomaly Vibration & Countdown
              </Text>
            </TouchableOpacity>
          </View>

          {/* Section 3: Trusted Contacts */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <Phone size={18} color={colors.signal} />
                <Text style={[styles.cardTitle, { color: colors.ink }]}>
                  Trusted Contacts ({user.contacts.length}/{MAX_TRUSTED_CONTACTS})
                </Text>
              </View>
              {user.contacts.length < MAX_TRUSTED_CONTACTS && (
                <TouchableOpacity
                  onPress={handleOpenAddContact}
                  style={[styles.addBtnSmall, { backgroundColor: colors.signal }]}
                >
                  <Plus size={14} color="#ffffff" />
                  <Text style={styles.addBtnText}>Add</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={[styles.cardExplainer, { color: colors.muted, marginBottom: 12 }]}>
              Add up to {MAX_TRUSTED_CONTACTS} emergency contacts alerted via Email & SMS if an anomaly check-in goes unanswered.
              {user.contacts.length >= MAX_TRUSTED_CONTACTS
                ? ' Maximum limit reached — delete a contact to add another.'
                : ''}
            </Text>

            {user.contacts.length === 0 && (
              <View style={[getGlassStyle(isDarkMode, 'subtle'), styles.contactCardItem]}>
                <Text style={[styles.contactMeta, { color: colors.muted, textAlign: 'center' }]}>
                  No trusted contacts added yet. Tap &quot;Add&quot; to register up to {MAX_TRUSTED_CONTACTS} emergency contacts.
                </Text>
              </View>
            )}

            {user.contacts.map((c) => (
              <View key={c.id} style={[getGlassStyle(isDarkMode, 'subtle'), styles.contactCardItem]}>
                <View style={styles.contactHeaderLine}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.contactName, { color: colors.ink }]}>{c.name}</Text>
                    <Text style={[styles.contactMeta, { color: colors.muted }]}>
                      {c.relationship} • {c.phone}
                    </Text>
                    {c.email ? (
                      <Text style={[styles.contactEmail, { color: colors.signal }]}>{c.email}</Text>
                    ) : null}
                  </View>

                  <View style={styles.contactActions}>
                    <TouchableOpacity
                      onPress={() => handleSendTestMessage(c)}
                      style={[getGlassStyle(isDarkMode, 'pill'), styles.iconActionBtn]}
                      accessibilityLabel="Send test alert"
                    >
                      <Send size={13} color={colors.signal} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleOpenEditContact(c)}
                      style={[getGlassStyle(isDarkMode, 'pill'), styles.iconActionBtn]}
                      accessibilityLabel="Edit contact"
                    >
                      <Edit2 size={13} color={colors.ink} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleDeleteContact(c.id, c.name)}
                      style={[getGlassStyle(isDarkMode, 'danger'), styles.iconActionBtn]}
                      accessibilityLabel="Delete contact"
                    >
                      <Trash2 size={13} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.channelBadge,
                      {
                        backgroundColor:
                          c.notify_sms !== false ? colors.safeSubtle : colors.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.channelBadgeText,
                        { color: c.notify_sms !== false ? colors.safe : colors.muted },
                      ]}
                    >
                      SMS: {c.notify_sms !== false ? 'On' : 'Off'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.channelBadge,
                      {
                        backgroundColor:
                          c.notify_email !== false && c.email
                            ? colors.signalSubtle
                            : colors.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.channelBadgeText,
                        { color: c.notify_email !== false && c.email ? colors.signal : colors.muted },
                      ]}
                    >
                      Email: {c.notify_email !== false && c.email ? 'On' : 'Off'}
                    </Text>
                  </View>
                </View>
              </View>
            ))}

            {contactModalOpen && (
              <View style={[getGlassStyle(isDarkMode, 'elevated'), styles.addContactForm]}>
                <Text style={[styles.formHeading, { color: colors.ink }]}>
                  {editingContactId ? 'Edit Trusted Contact' : 'Add Trusted Contact'}
                </Text>

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Contact Name</Text>
                <TextInput
                  placeholder="Full Name (e.g., Mom, Priya)"
                  placeholderTextColor={colors.muted}
                  value={contactName}
                  onChangeText={setContactName}
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Phone Number</Text>
                <TextInput
                  placeholder="+91 98111 22233"
                  placeholderTextColor={colors.muted}
                  value={contactPhone}
                  onChangeText={setContactPhone}
                  keyboardType="phone-pad"
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Email Address</Text>
                <TextInput
                  placeholder="priya@example.com"
                  placeholderTextColor={colors.muted}
                  value={contactEmail}
                  onChangeText={setContactEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={[getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }]}
                />

                <Text style={[styles.inputLabel, { color: colors.muted }]}>Relationship</Text>
                <View style={styles.relationPills}>
                  {['Parent', 'Spouse', 'Friend', 'Sibling', 'Colleague'].map((rel) => {
                    const active = contactRelation === rel;
                    return (
                      <TouchableOpacity
                        key={rel}
                        onPress={() => setContactRelation(rel)}
                        style={[
                          active ? { backgroundColor: colors.signal } : getGlassStyle(isDarkMode, 'pill'),
                          styles.relationPill,
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? '#ffffff' : colors.ink,
                            fontSize: 11.5,
                            fontWeight: '700',
                          }}
                        >
                          {rel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: colors.ink }]}>Send SOS via SMS</Text>
                  <Switch
                    value={contactNotifySms}
                    onValueChange={setContactNotifySms}
                    trackColor={{ false: colors.lineSubtle, true: colors.signal }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: colors.ink }]}>Send SOS via Email</Text>
                  <Switch
                    value={contactNotifyEmail}
                    onValueChange={setContactNotifyEmail}
                    trackColor={{ false: colors.lineSubtle, true: colors.signal }}
                  />
                </View>

                <View style={styles.formBtnRow}>
                  <TouchableOpacity
                    onPress={() => setContactModalOpen(false)}
                    style={[getGlassStyle(isDarkMode, 'pill'), styles.formCancelBtn]}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleSaveContact}
                    style={[styles.formSaveBtn, { backgroundColor: colors.signal }]}
                  >
                    <Text style={{ color: '#ffffff', fontWeight: '700' }}>
                      {editingContactId ? 'Update' : 'Save Contact'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* Section 4: Safety Code & Security PINs */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <View style={styles.cardHeaderLeft}>
              <Lock size={18} color={colors.signal} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Safety Code & PINs</Text>
            </View>

            <Text style={[styles.cardExplainer, { color: colors.muted }]}>
              Enter your 4-digit Safety Code to cancel an anomaly countdown. The Duress PIN silently dispatches SOS under coercion.
            </Text>

            <View style={styles.pinInputsRow}>
              <View style={styles.pinInputCol}>
                <Text style={[styles.pinLabel, { color: colors.ink }]}>Safety Code</Text>
                <TextInput
                  value={normalPin}
                  onChangeText={setNormalPin}
                  keyboardType="numeric"
                  maxLength={4}
                  secureTextEntry
                  style={[
                    getGlassStyle(isDarkMode, 'subtle'),
                    styles.pinInput,
                    { color: colors.ink },
                  ]}
                />
                <Text style={[styles.pinHint, { color: colors.muted }]}>Cancels alert</Text>
              </View>

              <View style={styles.pinInputCol}>
                <Text style={[styles.pinLabel, { color: colors.danger }]}>Duress PIN</Text>
                <TextInput
                  value={duressPin}
                  onChangeText={setDuressPin}
                  keyboardType="numeric"
                  maxLength={4}
                  secureTextEntry
                  style={[
                    getGlassStyle(isDarkMode, 'danger'),
                    styles.pinInput,
                    { color: colors.danger },
                  ]}
                />
                <Text style={[styles.pinHint, { color: colors.danger }]}>Silent SOS</Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={handleSavePins}
              style={[styles.savePinsBtn, { backgroundColor: colors.signal }]}
            >
              <Text style={styles.savePinsText}>Save Security PINs</Text>
            </TouchableOpacity>
          </View>

          {/* Section 5: Preferences */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <Text style={[styles.cardTitle, { color: colors.ink, marginBottom: 12 }]}>Preferences</Text>

            <View style={styles.settingRow}>
              <View style={styles.settingLabelWrap}>
                <Globe size={16} color={colors.muted} />
                <Text style={[styles.settingLabel, { color: colors.ink }]}>Language / भाषा</Text>
              </View>
              <View style={styles.timeoutPills}>
                {(['en', 'hi'] as const).map((l) => {
                  const active = lang === l;
                  return (
                    <TouchableOpacity
                      key={l}
                      onPress={() => user.setLanguage(l)}
                      style={[
                        active ? { backgroundColor: colors.signal } : getGlassStyle(isDarkMode, 'pill'),
                        styles.timeoutPill,
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#ffffff' : colors.ink,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {l === 'en' ? 'English' : 'हिंदी'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.lineSubtle }]} />

            <View style={styles.settingRow}>
              <View style={styles.settingLabelWrap}>
                <Moon size={16} color={colors.muted} />
                <Text style={[styles.settingLabel, { color: colors.ink }]}>Dark Liquid Glass</Text>
              </View>
              <Switch
                value={user.isDarkMode}
                onValueChange={user.toggleDarkMode}
                trackColor={{ false: colors.lineSubtle, true: colors.signal }}
                thumbColor="#ffffff"
              />
            </View>
          </View>

          {/* Section 6: Reset */}
          <View style={[getGlassStyle(isDarkMode, 'card'), styles.card]}>
            <Text style={[styles.cardTitle, { color: colors.ink, marginBottom: 6 }]}>
              Storage & Diagnostics
            </Text>
            <Text style={[styles.privacyNotice, { color: colors.muted }]}>
              All customizations are stored on this device. You can clear your saved profile and trusted contacts anytime.
            </Text>

            <TouchableOpacity
              onPress={handleResetDefaults}
              style={[getGlassStyle(isDarkMode, 'pill'), styles.resetDefaultsBtn]}
            >
              <RotateCcw size={15} color={colors.muted} />
              <Text style={[styles.resetDefaultsText, { color: colors.muted }]}>
                Clear Saved Profile & Contacts
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative' },
  header: {
    marginTop: 10,
    marginHorizontal: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    zIndex: 20,
  },
  headerIdentity: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 },
  headerAvatar: { width: 44, height: 44, borderRadius: 22 },
  headerAvatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  sub: { fontSize: 11.5, marginTop: 1 },
  googleBadgePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  googleBadgeText: { fontSize: 10, fontWeight: '800' },
  headerBtnGroup: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  switchAccountHeaderBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  switchAccountHeaderText: { fontSize: 12, fontWeight: '700' },
  guidedDemoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  guidedDemoText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  scrollBody: { padding: 16, paddingBottom: 112 },
  contentMax: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  storageBadgeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  storageBadgeText: { fontSize: 11.5, fontWeight: '600', flex: 1, lineHeight: 16 },
  alertLogBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 22,
    marginBottom: 14,
  },
  iconBubble: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertLogTitle: { fontSize: 14.5, fontWeight: '700' },
  alertLogSub: { fontSize: 12, marginTop: 1 },
  card: {
    padding: 18,
    borderRadius: themeTokens.radii.card,
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16.5, fontWeight: '800', letterSpacing: -0.3 },
  cardExplainer: { fontSize: 12.5, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  smallActionText: { fontSize: 12, fontWeight: '700' },
  authStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 16,
    marginBottom: 12,
  },
  authStatusTitle: { fontSize: 12.5, fontWeight: '800' },
  authStatusSub: { fontSize: 11.5, marginTop: 1 },
  switchAuthBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  switchAuthText: { fontSize: 11.5, fontWeight: '700' },
  profileSummaryRow: { gap: 8 },
  infoTile: { padding: 12, borderRadius: 14 },
  profileLabel: { fontSize: 10.5, textTransform: 'uppercase', fontWeight: '700', letterSpacing: 0.4 },
  profileValue: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  authActionBtnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  accountOptionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
  },
  accountOptionText: { fontSize: 12, fontWeight: '700' },
  editProfileForm: { marginTop: 4 },
  inputLabel: { fontSize: 11, fontWeight: '700', marginBottom: 5, textTransform: 'uppercase', letterSpacing: 0.3 },
  input: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    fontSize: 14,
    marginBottom: 10,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 999,
    marginTop: 4,
  },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13.5 },
  timerPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  timerPill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  customTimerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  customTimerLabel: { fontSize: 13, fontWeight: '600' },
  customTimerInput: {
    width: 74,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
  },
  customTimerBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  customTimerBtnText: { fontSize: 12, fontWeight: '700' },
  simulateAnomalyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 999,
    marginTop: 2,
  },
  simulateAnomalyText: { fontSize: 12.5, fontWeight: '700' },
  addBtnSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  contactCardItem: {
    padding: 13,
    borderRadius: 18,
    marginBottom: 10,
  },
  contactHeaderLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  contactName: { fontSize: 14.5, fontWeight: '700' },
  contactMeta: { fontSize: 12, marginTop: 2 },
  contactEmail: { fontSize: 11.5, marginTop: 2, fontWeight: '600' },
  contactActions: { flexDirection: 'row', gap: 6 },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 9 },
  channelBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  channelBadgeText: { fontSize: 10.5, fontWeight: '700' },
  addContactForm: {
    padding: 16,
    borderRadius: 22,
    marginTop: 10,
  },
  formHeading: { fontSize: 15, fontWeight: '800', marginBottom: 12 },
  relationPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  relationPill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  switchLabel: { fontSize: 13, fontWeight: '600' },
  formBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
  formCancelBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  formSaveBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  pinInputsRow: { flexDirection: 'row', gap: 14, marginTop: 4, marginBottom: 14 },
  pinInputCol: { flex: 1 },
  pinLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  pinInput: {
    paddingVertical: 11,
    textAlign: 'center',
    borderRadius: 16,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 4,
  },
  pinHint: { fontSize: 10.5, marginTop: 5, textAlign: 'center', fontWeight: '600' },
  savePinsBtn: { paddingVertical: 13, borderRadius: 999, alignItems: 'center' },
  savePinsText: { color: '#ffffff', fontSize: 13.5, fontWeight: '700' },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  settingLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  settingLabel: { fontSize: 14, fontWeight: '600' },
  timeoutPills: { flexDirection: 'row', gap: 6 },
  timeoutPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  divider: { height: 1, marginVertical: 6 },
  privacyNotice: { fontSize: 12, lineHeight: 18, marginBottom: 14 },
  resetDefaultsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 999,
  },
  resetDefaultsText: { fontSize: 12.5, fontWeight: '700' },
});
