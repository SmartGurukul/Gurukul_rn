import { FontAwesome5 } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { getStudent } from '../api/students';
import { ScreenHeader } from '../components/ScreenHeader';
import { useAuth } from '../context/AuthContext';
import { useSchoolId } from '../context/SchoolContext';
import { TutorHomeScreen } from '../screens/principal/TutorHomeScreen';
import { colors } from '../theme/colors';
import type { PrincipalStackParamList } from '../types/principal';

type StackNav = NativeStackNavigationProp<PrincipalStackParamList>;

/**
 * The public ("Learner") student home. Open-School students get only the AI Tutor, so there is no
 * tile grid and no bottom tabs - they land on the companion home (their named tutor), under a shared header carrying the
 * greeting and profile. School students keep the regular dashboard (see PrincipalNavigator).
 */
export function LearnerTabs() {
  const { t } = useTranslation();
  const navigation = useNavigation<StackNav>();
  const schoolId = useSchoolId();
  const { session } = useAuth();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getStudent(schoolId, session.ownerId)
      .then((student) => {
        if (active) setName(student.name);
      })
      .catch(() => {
        if (active) setName(null);
      });
    return () => {
      active = false;
    };
  }, [schoolId, session.ownerId]);

  const greeting = t('dashboard.welcome', { name: name ?? session.username });

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={greeting}
        subtitle={t('publicLogin.learnerTag')}
        showBadge={false}
        rightAction={
          <Pressable
            style={styles.profileButton}
            onPress={() => navigation.navigate('Profile')}
            accessibilityRole="button"
            accessibilityLabel={t('learner.profile')}
          >
            <FontAwesome5 name="user" size={18} color={colors.textPrimary} />
          </Pressable>
        }
      />
      <View style={styles.body}>
        <TutorHomeScreen
          embedded
          navigation={navigation as never}
          route={{ key: 'learner-ai-tutor', name: 'TutorHome', params: undefined } as never}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  profileButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
});
