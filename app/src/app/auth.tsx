import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { lightColors, darkColors, getGlassStyle, themeTokens } from '@/theme/tokens';
import { useUserStore } from '@/store';
import { api } from '@/services/api';
import { LiquidBackdrop } from '@/components/ui/LiquidGlass';
import { showAppAlert } from '@/components/ui/AppDialog';

export default function AuthScreen() {
  const router = useRouter();
  const user = useUserStore();
  const isDarkMode = user.isDarkMode;
  const colors = isDarkMode ? darkColors : lightColors;

  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    try {
      await action();
    } catch (e) {
      showAppAlert('Sign in failed', e instanceof Error ? e.message : 'Please try again.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const res = await api.requestCode(identifier.trim());
      setCodeSent(true);
      showAppAlert(
        'Code sent',
        res.dev_code ? `Development code: ${res.dev_code}` : 'Enter the 6-digit code we sent you.',
        'info'
      );
    });

  const verify = () =>
    run(async () => {
      await user.verifyCode(identifier.trim(), code.trim(), name.trim() || undefined);
      router.replace('/(tabs)');
    });

  const inputStyle = [getGlassStyle(isDarkMode, 'subtle'), styles.input, { color: colors.ink }];

  return (
    <SafeAreaView style={styles.container}>
      <LiquidBackdrop />
      <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
        <View style={styles.innerWrap}>
          <View style={styles.brandContainer}>
            <View style={[getGlassStyle(isDarkMode, 'safe'), styles.logoShield]}>
              <ShieldCheck size={44} color={colors.safe} />
            </View>
            <Text style={[styles.brandTitle, { color: colors.ink }]}>SafeRoute Delhi</Text>
            <Text style={[styles.brandTagline, { color: colors.muted }]}>
              Safety-first navigation for Delhi NCR
            </Text>
          </View>

          <View style={[getGlassStyle(isDarkMode, 'elevated'), styles.authCard]}>
            <Text style={[styles.authCardTitle, { color: colors.ink }]}>Sign in</Text>
            <Text style={[styles.authCardSubtitle, { color: colors.muted }]}>
              We send a one-time code to your email or phone.
            </Text>

            <Text style={[styles.inputLabel, { color: colors.ink }]}>Email or mobile number</Text>
            <TextInput
              value={identifier}
              onChangeText={(v) => {
                setIdentifier(v);
                setCodeSent(false);
                setCode('');
              }}
              autoCapitalize="none"
              placeholder="you@example.com or +91XXXXXXXXXX"
              placeholderTextColor={colors.muted}
              style={inputStyle}
            />

            {codeSent && (
              <>
                <Text style={[styles.inputLabel, { color: colors.ink }]}>Your name (new accounts)</Text>
                <TextInput value={name} onChangeText={setName} maxLength={100} style={inputStyle} />
                <Text style={[styles.inputLabel, { color: colors.ink }]}>6-digit code</Text>
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  keyboardType="numeric"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  style={inputStyle}
                />
              </>
            )}

            <TouchableOpacity
              onPress={codeSent ? verify : sendCode}
              style={[styles.actionSubmitBtn, { backgroundColor: colors.signal }]}
              disabled={loading}
              accessibilityRole="button"
            >
              <Text style={styles.actionSubmitText}>
                {loading ? 'Please wait...' : codeSent ? 'Verify & sign in' : 'Send code'}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={() => router.replace('/(tabs)')} style={styles.skipBtn}>
            <Text style={[styles.skipBtnText, { color: colors.muted }]}>Continue without signing in →</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative' },
  scrollBody: { padding: 20, paddingBottom: 48, flexGrow: 1, justifyContent: 'center' },
  innerWrap: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  brandContainer: { alignItems: 'center', marginTop: 12, marginBottom: 22 },
  logoShield: {
    width: 84,
    height: 84,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  brandTitle: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  brandTagline: { fontSize: 14, marginTop: 4, fontWeight: '500' },
  authCard: {
    padding: 22,
    borderRadius: 28,
    marginBottom: 14,
  },
  authCardTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  authCardSubtitle: { fontSize: 12.5, marginTop: 4, marginBottom: 18, lineHeight: 18 },
  inputLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: themeTokens.radii.input,
    fontSize: 14,
    marginBottom: 12,
  },
  actionSubmitBtn: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  actionSubmitText: { color: '#ffffff', fontSize: 14.5, fontWeight: '700' },
  skipBtn: { alignItems: 'center', paddingVertical: 10 },
  skipBtnText: { fontSize: 13, fontWeight: '600' },
});
