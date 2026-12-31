import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { HomeScreen } from '../screens/HomeScreen';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { ChatsListScreen } from '../screens/ChatsListScreen';
import { ChatThreadScreen } from '../screens/ChatThreadScreen';
import { ContactsScreen } from '../screens/ContactsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { MiniPlayer } from '../components/MiniPlayer';
import { NowPlayingModal } from '../screens/NowPlayingModal';
import { useSocial } from '../context/SocialContext';
import { colors } from '../theme/colors';

const Tab = createBottomTabNavigator();
const ChatStack = createNativeStackNavigator();

const ChatsStackScreen = () => (
  <ChatStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
    <ChatStack.Screen name="ChatsList" component={ChatsListScreen} />
    <ChatStack.Screen name="ChatThread" component={ChatThreadScreen} />
  </ChatStack.Navigator>
);

const PlayMeNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.bgElevated,
    text: '#FFFFFF',
    border: colors.border,
    primary: colors.pink,
  },
};

export const AppNavigator: React.FC = () => {
  const { totalUnread, friendRequests } = useSocial();
  const [showPlayer, setShowPlayer] = useState(false);

  return (
    <View style={styles.root}>
      <NavigationContainer theme={PlayMeNavTheme}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarStyle: {
              backgroundColor: colors.bgElevated,
              borderTopColor: colors.border,
              height: 62,
              paddingBottom: 8,
              paddingTop: 6,
            },
            tabBarActiveTintColor: colors.pinkSoft,
            tabBarInactiveTintColor: colors.textDim,
            tabBarIcon: ({ color, size }) => {
              const map: Record<string, keyof typeof Ionicons.glyphMap> = {
                Home: 'home',
                Discover: 'compass',
                Library: 'library',
                ChatsTab: 'chatbubbles',
                Contacts: 'people',
                Settings: 'settings',
              };
              return <Ionicons name={map[route.name] || 'ellipse'} size={size - 2} color={color} />;
            },
          })}
        >
          <Tab.Screen name="Home" component={HomeScreen} />
          <Tab.Screen name="Discover" component={DiscoverScreen} />
          <Tab.Screen name="Library" component={LibraryScreen} />
          <Tab.Screen
            name="ChatsTab"
            component={ChatsStackScreen}
            options={{
              title: 'Chats',
              tabBarBadge: totalUnread > 0 ? (totalUnread > 99 ? '99+' : totalUnread) : undefined,
              tabBarBadgeStyle: { backgroundColor: colors.pink, color: '#fff', fontSize: 10 },
            }}
          />
          <Tab.Screen
            name="Contacts"
            component={ContactsScreen}
            options={{
              tabBarBadge: friendRequests.length > 0 ? friendRequests.length : undefined,
              tabBarBadgeStyle: { backgroundColor: colors.purple, color: '#fff', fontSize: 10 },
            }}
          />
          <Tab.Screen name="Settings" component={SettingsScreen} />
        </Tab.Navigator>
      </NavigationContainer>

      {/* Floating Mini Player above tab bar */}
      <View style={styles.miniPlayerWrap}>
        <MiniPlayer onExpand={() => setShowPlayer(true)} />
      </View>

      <NowPlayingModal visible={showPlayer} onClose={() => setShowPlayer(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  miniPlayerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 62,
  },
});
