import { FontAwesome5 } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { createContext, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { getClassSection } from '../api/classSections';
import { getStudent } from '../api/students';
import type { ClassSection } from '../api/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { useAuth } from '../context/AuthContext';
import { useSchoolId } from '../context/SchoolContext';
import { GamificationHubScreen } from '../screens/principal/GamificationHubScreen';
import { ResourcesScreen } from '../screens/principal/ResourcesScreen';
import { TutorSubjectsScreen } from '../screens/principal/TutorSubjectsScreen';
import { colors, spacing } from '../theme/colors';
import type { PrincipalStackParamList } from '../types/principal';

/**
 * The public ("Learner") student home: a 3-tab bottom bar instead of the Quick-Actions dashboard.
 * AI Tutor is the default tab; Resources and Game Hub are the other two. Only public / Open-School
 * students land here (see PrincipalNavigator); school students keep the dashboard. A single shared
 * header carries the greeting and profile; the hosted screens render embedded (their own headers
 * are suppressed) so there is no double header.
 */

type StackNav = NativeStackNavigationProp<PrincipalStackParamList>;

const LearnerCtx = createContext<{ classSection: ClassSection | null; loading: boolean }>({
  classSection: null,
  loading: true,
});

const Tab = createBottomTabNavigator();

function AiTutorTab() {
  const navigation = useNavigation<StackNav>();
  return (
    <TutorSubjectsScreen
      embedded
      navigation={navigation as never}
      route={{ key: 'learner-ai-tutor', name: 'TutorSubjects', params: undefined } as never}
    />
  );
}

function ResourcesTab() {
  const { t } = useTranslation();
  const navigation = useNavigation<StackNav>();
  const { classSection, loading } = useContext(LearnerCtx);
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!classSection) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{t('learner.noClass')}</Text>
      </View>
    );
  }
  return (
    <ResourcesScreen
      embedded
      navigation={navigation as never}
      route={{ key: 'learner-resources', name: 'Resources', params: { classSection } } as never}
    />
  );
}

function GameHubTab() {
  const navigation = useNavigation<StackNav>();
  return (
    <GamificationHubScreen
      embedded
      navigation={navigation as never}
      route={{ key: 'learner-gamehub', name: 'GamificationHub', params: undefined } as never}
    />
  );
}

export function LearnerTabs() {
  const { t } = useTranslation();
  const navigation = useNavigation<StackNav>();
  const schoolId = useSchoolId();
  const { session } = useAuth();

  const [name, setName] = useState<string | null>(null);
  const [classSection, setClassSection] = useState<ClassSection | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getStudent(schoolId, session.ownerId)
      .then(async (student) => {
        if (!active) return;
        setName(student.name);
        if (student.classSectionId) {
          try {
            const cs = await getClassSection(schoolId, student.classSectionId);
            if (active) setClassSection(cs);
          } catch {
            if (active) setClassSection(null);
          }
        }
      })
      .catch(() => {
        if (active) setName(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [schoolId, session.ownerId]);

  const greeting = t('dashboard.welcome', { name: name ?? session.username });

  return (
    <LearnerCtx.Provider value={{ classSection, loading }}>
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
        <Tab.Navigator
          initialRouteName="LearnerAiTutor"
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.primary,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: styles.tabBar,
            tabBarLabelStyle: styles.tabBarLabel,
          }}
        >
          <Tab.Screen
            name="LearnerAiTutor"
            component={AiTutorTab}
            options={{
              tabBarLabel: t('learner.tabs.aiTutor'),
              tabBarIcon: ({ color, size }) => <FontAwesome5 name="robot" size={size - 4} color={color} solid />,
            }}
          />
          <Tab.Screen
            name="LearnerResources"
            component={ResourcesTab}
            options={{
              tabBarLabel: t('learner.tabs.resources'),
              tabBarIcon: ({ color, size }) => <FontAwesome5 name="photo-video" size={size - 4} color={color} solid />,
            }}
          />
          <Tab.Screen
            name="LearnerGameHub"
            component={GameHubTab}
            options={{
              tabBarLabel: t('learner.tabs.gameHub'),
              tabBarIcon: ({ color, size }) => <FontAwesome5 name="trophy" size={size - 4} color={color} solid />,
            }}
          />
        </Tab.Navigator>
      </View>
    </LearnerCtx.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyText: { color: colors.textMuted, fontSize: 15, textAlign: 'center' },
  profileButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  tabBar: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 62, paddingBottom: 8, paddingTop: 6 },
  tabBarLabel: { fontSize: 11, fontWeight: '700' },
});
